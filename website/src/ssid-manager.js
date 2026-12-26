/**
 * SSID Manager
 * Tracks probe requests by SSID instead of MAC address
 * Provides detection counters and statistics per SSID
 */

import { ONE_SECOND, ONE_MINUTE, FIVE_MINUTES, TEN_SECONDS } from "./utils.js";

const MAX_SSID_COUNT = 100;

export class SSIDManager {
  /**
   * @param {Object} options
   * @param {number} options.expireTime - Time in ms before an SSID expires (default: 5 min)
   * Note: SSIDs expire after 5 minutes, later than devices (1 minute in DeviceManager).
   * An SSID represents a network that stays. A device MAC address
   * changes more often, because phones randomize their MAC frequently.
   */
  constructor(options = {}) {
    this.expireTime = options.expireTime || FIVE_MINUTES;
    this.rssiHistoryDuration = ONE_MINUTE; // 60 seconds history
    this.rssiHistoryInterval = ONE_SECOND; // Store RSSI every 1 second
    this.ssids = new Map(); // ssid -> SSIDData
  }

  /**
   * Remove oldest SSIDs if we exceed the maximum count
   * Keeps the most recently seen SSIDs
   */
  enforceMaxSSIDCount() {
    if (this.ssids.size <= MAX_SSID_COUNT) {
      return;
    }

    // Sort by lastSeen (oldest first)
    const sorted = Array.from(this.ssids.entries()).sort(
      (a, b) => a[1].lastSeen - b[1].lastSeen,
    );

    // Remove oldest SSIDs until we're at the limit
    const toRemove = sorted.slice(0, this.ssids.size - MAX_SSID_COUNT);
    for (const [ssid] of toRemove) {
      this.ssids.delete(ssid);
    }
  }

  /**
   * Add a probe request to the SSID manager
   * @param {Object} probe - Parsed probe request
   * @returns {Object|null} Result with SSID info, or null if hidden network
   */
  addProbe(probe) {
    // Skip hidden networks (empty SSID)
    if (!probe.ssid || probe.ssid.trim() === "") {
      return null;
    }

    const ssid = probe.ssid;
    let ssidData = this.ssids.get(ssid);
    const isNewSSID = !ssidData;

    if (!ssidData) {
      ssidData = {
        name: ssid,
        detectionCount: 0,
        uniqueMacs: new Set(),
        firstSeen: Date.now(),
        lastSeen: Date.now(),
        lastRssi: probe.rssi, // Last RSSI value for color
        avgRssi: probe.rssi,
        rssiHistory: [],
        lastHistoryUpdate: 0,
        channelDistribution: new Map(),
        probeRate: 0,
        isActive: true,
        recentProbes: [], // For calculating probe rate
      };
      this.ssids.set(ssid, ssidData);

      // Enforce max SSID count after adding new SSID
      this.enforceMaxSSIDCount();
    }

    // Update detection count
    ssidData.detectionCount++;

    // Track unique MAC
    ssidData.uniqueMacs.add(probe.mac);

    // Update timestamps
    ssidData.lastSeen = Date.now();

    // Update last RSSI (for color)
    ssidData.lastRssi = probe.rssi;

    // Update average RSSI (weighted average)
    const weight = 0.1; // Weight for new value
    ssidData.avgRssi = ssidData.avgRssi * (1 - weight) + probe.rssi * weight;

    // Store RSSI in history (at most once per interval)
    const now = Date.now();
    if (now - ssidData.lastHistoryUpdate >= this.rssiHistoryInterval) {
      ssidData.rssiHistory.push({
        time: now,
        rssi: probe.rssi,
        mac: probe.mac,
      });
      ssidData.lastHistoryUpdate = now;
    }

    // Update channel distribution
    const channelCount = ssidData.channelDistribution.get(probe.channel) || 0;
    ssidData.channelDistribution.set(probe.channel, channelCount + 1);

    // Track recent probes for rate calculation
    ssidData.recentProbes.push(now);
    // Keep only last 10 seconds of probes
    const tenSecondsAgo = now - TEN_SECONDS;
    ssidData.recentProbes = ssidData.recentProbes.filter(
      (t) => t > tenSecondsAgo,
    );
    // Calculate probe rate (probes per second)
    ssidData.probeRate = ssidData.recentProbes.length / 10;

    return { ssid, isNewSSID, detectionCount: ssidData.detectionCount };
  }

  /**
   * Get all SSIDs sorted by detection count (highest first)
   * @returns {Array} Array of SSID data objects
   */
  getSortedList() {
    return Array.from(this.ssids.values())
      .sort((a, b) => b.detectionCount - a.detectionCount)
      .map((ssid) => ({
        ...ssid,
        uniqueMacs: ssid.uniqueMacs,
        channelDistribution: ssid.channelDistribution,
        rssiHistory: ssid.rssiHistory || [],
      }));
  }

  /**
   * Get SSIDs sorted by unique device count
   * @returns {Array} Array of SSID data objects
   */
  getSortedListByDevices() {
    return Array.from(this.ssids.values())
      .sort((a, b) => b.uniqueMacs.size - a.uniqueMacs.size)
      .map((ssid) => ({
        ...ssid,
        uniqueMacs: ssid.uniqueMacs,
        channelDistribution: ssid.channelDistribution,
        rssiHistory: ssid.rssiHistory || [],
      }));
  }

  /**
   * Get SSIDs sorted by signal strength
   * @returns {Array} Array of SSID data objects
   */
  getSortedListByRSSI() {
    return Array.from(this.ssids.values())
      .sort((a, b) => b.avgRssi - a.avgRssi)
      .map((ssid) => ({
        ...ssid,
        uniqueMacs: ssid.uniqueMacs,
        channelDistribution: ssid.channelDistribution,
        rssiHistory: ssid.rssiHistory || [],
      }));
  }

  /**
   * Get detailed stats for a specific SSID
   * @param {string} ssid - SSID name
   * @returns {Object|null} SSID data or null if not found
   */
  getSSIDStats(ssid) {
    const data = this.ssids.get(ssid);
    if (!data) return null;

    return {
      ...data,
      uniqueMacs: Array.from(data.uniqueMacs),
      channelDistribution: Object.fromEntries(data.channelDistribution),
      uniqueDeviceCount: data.uniqueMacs.size,
    };
  }

  /**
   * Remove SSIDs that haven't been seen recently
   * @returns {number} Number of SSIDs removed
   */
  cleanup() {
    const now = Date.now();
    let removed = 0;

    this.ssids.forEach((data, ssid) => {
      // Clean up old RSSI history entries (older than 60 seconds)
      if (data.rssiHistory) {
        data.rssiHistory = data.rssiHistory.filter(
          (entry) => now - entry.time < this.rssiHistoryDuration,
        );
      }

      // Clean up old recent probes
      const tenSecondsAgo = now - TEN_SECONDS;
      data.recentProbes = data.recentProbes.filter((t) => t > tenSecondsAgo);

      if (now - data.lastSeen > this.expireTime) {
        this.ssids.delete(ssid);
        removed++;
      }
    });

    return removed;
  }

  /**
   * Get the number of unique SSIDs
   * @returns {number}
   */
  getSSIDCount() {
    return this.ssids.size;
  }

  /**
   * Get total detection count across all SSIDs
   * @returns {number}
   */
  getTotalDetectionCount() {
    let count = 0;
    this.ssids.forEach((d) => (count += d.detectionCount));
    return count;
  }

  /**
   * Get total unique devices across all SSIDs
   * @returns {number}
   */
  getTotalUniqueDevices() {
    const allMacs = new Set();
    this.ssids.forEach((d) => {
      d.uniqueMacs.forEach((mac) => allMacs.add(mac));
    });
    return allMacs.size;
  }

  /**
   * Clear all SSIDs
   */
  clear() {
    this.ssids.clear();
  }

  /**
   * Export SSIDs to a serializable format
   * @returns {Array} Array of SSID objects
   */
  exportData() {
    return Array.from(this.ssids.entries()).map(([ssid, data]) => ({
      name: data.name,
      detectionCount: data.detectionCount,
      uniqueMacs: Array.from(data.uniqueMacs),
      firstSeen: data.firstSeen,
      lastSeen: data.lastSeen,
      lastRssi: data.lastRssi,
      avgRssi: data.avgRssi,
      rssiHistory: data.rssiHistory || [],
      channelDistribution: Object.fromEntries(data.channelDistribution),
      probeRate: data.probeRate,
    }));
  }

  /**
   * Import SSIDs from a serialized format
   * @param {Array} data - Array of SSID objects
   */
  importData(data) {
    this.ssids.clear();
    for (const item of data) {
      this.ssids.set(item.name, {
        name: item.name,
        detectionCount: item.detectionCount,
        uniqueMacs: new Set(item.uniqueMacs),
        firstSeen: item.firstSeen,
        lastSeen: item.lastSeen,
        lastRssi: item.lastRssi || item.avgRssi || -70,
        avgRssi: item.avgRssi,
        rssiHistory: item.rssiHistory || [],
        lastHistoryUpdate: 0,
        channelDistribution: new Map(
          Object.entries(item.channelDistribution || {}).map(
            ([channel, count]) => [Number(channel), count],
          ),
        ),
        probeRate: item.probeRate || 0,
        isActive: true,
        recentProbes: [],
      });
    }

    // Enforce max SSID count after importing (in case saved data had more)
    this.enforceMaxSSIDCount();
  }
}
