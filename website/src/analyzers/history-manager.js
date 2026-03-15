/**
 * History Manager
 * Manages historical data for timeline visualizations
 * Stores data in localStorage
 */

export class HistoryManager {
  constructor() {
    this.storageKey = "wifi-probe-history";
    this.maxDays = 7; // Keep max 7 days
    this.saveInterval = 10; // Save every 10 probes
    this.probeCount = 0;
    this.data = this.load();
  }

  /**
   * Load data from localStorage
   * @returns {Object} History data
   */
  load() {
    try {
      const saved = localStorage.getItem(this.storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        // Convert SSID arrays back to Sets for each hour
        for (const dateKey of Object.keys(parsed.days || {})) {
          const dayData = parsed.days[dateKey];
          for (const hourKey of Object.keys(dayData.hours || {})) {
            const hourData = dayData.hours[hourKey];
            if (hourData.ssids && Array.isArray(hourData.ssids)) {
              hourData.ssids = new Set(hourData.ssids);
            }
          }
        }
        return parsed;
      }
    } catch (e) {
      console.error("[HistoryManager] Failed to load history:", e);
    }

    return {
      version: 1,
      days: {},
      lastUpdated: Date.now(),
    };
  }

  /**
   * Save data to localStorage
   */
  save() {
    try {
      // Cleanup old data before saving
      this.cleanup();

      // Convert Sets to Arrays for JSON serialization
      const dataToSave = JSON.parse(
        JSON.stringify(this.data, (key, value) => {
          if (value instanceof Set) {
            return Array.from(value);
          }
          return value;
        }),
      );

      localStorage.setItem(this.storageKey, JSON.stringify(dataToSave));
    } catch (e) {
      console.error("[HistoryManager] Failed to save history:", e);

      // Try to handle quota exceeded error
      if (e.name === "QuotaExceededError" || e.code === 22) {
        console.warn(
          "[HistoryManager] localStorage quota exceeded, attempting cleanup...",
        );
        this.cleanup(true); // Aggressive cleanup
        try {
          const dataToSave = JSON.parse(
            JSON.stringify(this.data, (key, value) => {
              if (value instanceof Set) {
                return Array.from(value);
              }
              return value;
            }),
          );
          localStorage.setItem(this.storageKey, JSON.stringify(dataToSave));
        } catch (e2) {
          console.error(
            "[HistoryManager] Failed to save history after cleanup:",
            e2,
          );
        }
      }
    }
  }

  /**
   * Add a probe to history
   * @param {Object} probe - Probe request data
   */
  addProbe(probe) {
    const now = new Date();
    const dateKey = this.formatDate(now);
    const hour = now.getHours();

    // Initialize day if needed
    if (!this.data.days[dateKey]) {
      this.data.days[dateKey] = {
        hours: {},
        total: 0,
      };
    }

    // Initialize hour if needed
    if (!this.data.days[dateKey].hours[hour]) {
      this.data.days[dateKey].hours[hour] = {
        probes: 0,
        ssids: new Set(),
      };
    }

    // Update
    const hourData = this.data.days[dateKey].hours[hour];
    hourData.probes++;

    if (probe.ssid && probe.ssid.trim() !== "") {
      hourData.ssids.add(probe.ssid);
    }

    this.data.days[dateKey].total++;
    this.data.lastUpdated = Date.now();

    // Periodic save (every N probes)
    this.probeCount++;
    if (this.probeCount >= this.saveInterval) {
      this.save();
      this.probeCount = 0;
    }
  }

  /**
   * Get hourly data for a specific date
   * @param {Date} date - Date to get data for (default: today)
   * @returns {Array} Array of 24 hour objects
   */
  getHourlyData(date = new Date()) {
    const dateKey = this.formatDate(date);
    const dayData = this.data.days[dateKey];

    if (!dayData) {
      return Array(24)
        .fill(null)
        .map((_, hour) => ({
          hour,
          probes: 0,
          ssids: [],
        }));
    }

    return Array(24)
      .fill(null)
      .map((_, hour) => {
        const hourData = dayData.hours[hour];
        return {
          hour,
          probes: hourData ? hourData.probes : 0,
          ssids: hourData ? Array.from(hourData.ssids) : [],
        };
      });
  }

  /**
   * Get daily data summary
   * @returns {Array} Array of day objects with totals
   */
  getDailyData() {
    const days = [];

    for (const [dateKey, dayData] of Object.entries(this.data.days)) {
      const uniqueSSIDs = new Set();

      // Collect all unique SSIDs for this day
      for (const hourData of Object.values(dayData.hours)) {
        if (hourData.ssids instanceof Set) {
          for (const ssid of hourData.ssids) {
            uniqueSSIDs.add(ssid);
          }
        }
      }

      days.push({
        date: dateKey,
        total: dayData.total,
        uniqueSSIDs: uniqueSSIDs.size,
        peakHour: this.getPeakHourForDay(dayData),
      });
    }

    // Sort by date (newest first)
    return days.sort((a, b) => new Date(b.date) - new Date(a.date));
  }

  /**
   * Get peak hour for a specific day
   * @param {Object} dayData - Day data object
   * @returns {number} Peak hour (0-23)
   */
  getPeakHourForDay(dayData) {
    let peakHour = 0;
    let maxProbes = 0;

    for (const [hour, hourData] of Object.entries(dayData.hours)) {
      if (hourData.probes > maxProbes) {
        maxProbes = hourData.probes;
        peakHour = parseInt(hour);
      }
    }

    return peakHour;
  }

  /**
   * Get peak hours for a specific date
   * @param {Date} date - Date to get peak hours for (default: today)
   * @param {number} limit - Number of peak hours to return
   * @returns {Array} Top peak hours
   */
  getPeakHours(date = new Date(), limit = 5) {
    const hourlyData = this.getHourlyData(date);

    return hourlyData
      .sort((a, b) => b.probes - a.probes)
      .slice(0, limit)
      .map((h) => ({
        hour: h.hour,
        probes: h.probes,
        label: `${h.hour}:00 - ${h.hour + 1}:00`,
        uniqueSSIDs: h.ssids.length,
      }));
  }

  /**
   * Get SSID frequency by hour
   * @param {Date} date - Date to analyze (default: today)
   * @returns {Object} SSID frequency data per hour
   */
  getSSIDFrequencyByHour(date = new Date()) {
    const dateKey = this.formatDate(date);
    const dayData = this.data.days[dateKey];
    const result = {};

    if (!dayData) {
      return result;
    }

    for (const [hour, hourData] of Object.entries(dayData.hours)) {
      result[hour] = {
        total: hourData.probes,
        ssids: hourData.ssids instanceof Set ? Array.from(hourData.ssids) : [],
        topSSIDs:
          hourData.ssids instanceof Set
            ? Array.from(hourData.ssids).slice(0, 5)
            : [],
      };
    }

    return result;
  }

  /**
   * Get statistics about the history
   * @returns {Object} History statistics
   */
  getStats() {
    const dailyData = this.getDailyData();
    const today = this.getHourlyData();

    const totalProbes = dailyData.reduce((sum, day) => sum + day.total, 0);
    const todayProbes = today.reduce((sum, hour) => sum + hour.probes, 0);

    // Calculate average probes per day
    const avgProbesPerDay =
      dailyData.length > 0 ? Math.round(totalProbes / dailyData.length) : 0;

    // Find busiest day
    const busiestDay =
      dailyData.length > 0
        ? dailyData.reduce(
            (max, day) => (day.total > max.total ? day : max),
            dailyData[0],
          )
        : null;

    return {
      totalDays: dailyData.length,
      totalProbes: totalProbes,
      todayProbes: todayProbes,
      avgProbesPerDay: avgProbesPerDay,
      busiestDay: busiestDay
        ? {
            date: busiestDay.date,
            probes: busiestDay.total,
          }
        : null,
      peakHoursToday: this.getPeakHours(new Date(), 3),
      storageUsed: this.getStorageUsage(),
    };
  }

  /**
   * Get localStorage usage
   * @returns {Object} Storage usage info
   */
  getStorageUsage() {
    try {
      const data = localStorage.getItem(this.storageKey);
      const bytes = data ? new Blob([data]).size : 0;
      return {
        bytes: bytes,
        kb: Math.round((bytes / 1024) * 100) / 100,
        mb: Math.round((bytes / (1024 * 1024)) * 100) / 100,
      };
    } catch (e) {
      return { bytes: 0, kb: 0, mb: 0 };
    }
  }

  /**
   * Cleanup old data
   * @param {boolean} aggressive - If true, keep only 1 day
   */
  cleanup(aggressive = false) {
    const now = new Date();
    const cutoff = new Date(now);
    cutoff.setDate(cutoff.getDate() - (aggressive ? 1 : this.maxDays));

    const keysToDelete = [];
    for (const dateKey of Object.keys(this.data.days)) {
      const date = new Date(dateKey);
      if (date < cutoff) {
        keysToDelete.push(dateKey);
      }
    }

    for (const key of keysToDelete) {
      delete this.data.days[key];
    }

    if (keysToDelete.length > 0) {
      console.log(
        `[HistoryManager] Cleaned up ${keysToDelete.length} old day(s)`,
      );
    }
  }

  /**
   * Format date as YYYY-MM-DD
   * @param {Date} date - Date to format
   * @returns {string} Formatted date string
   */
  formatDate(date) {
    return date.toISOString().split("T")[0];
  }

  /**
   * Clear all history
   */
  clear() {
    this.data = {
      version: 1,
      days: {},
      lastUpdated: Date.now(),
    };
    this.probeCount = 0;

    try {
      localStorage.removeItem(this.storageKey);
    } catch (e) {
      console.error("[HistoryManager] Failed to clear history:", e);
    }
  }
}
