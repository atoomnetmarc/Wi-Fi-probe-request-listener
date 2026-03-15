/**
 * Privacy Analyzer
 * Analyzes privacy-related statistics from probe request data
 */

export class PrivacyAnalyzer {
  /**
   * @param {Object} ssidManager - SSIDManager instance
   */
  constructor(ssidManager) {
    this.ssidManager = ssidManager;

    // Keyword lists for SSID categorization
    this.categoryKeywords = {
      openbaar: [
        "starbucks",
        "airport",
        "hotel",
        "mcdonalds",
        "kfc",
        "burger",
        "pizza",
        "cafe",
        "restaurant",
        "free wifi",
        "public",
        "guest",
        "wifi",
        "hotspot",
        "lounge",
        "terminal",
        "station",
        "train",
        "bus",
        "metro",
        "mall",
        "shop",
        "store",
        "market",
        "gym",
        "fitness",
        "pool",
        "beach",
        "park",
        "museum",
        "library",
        "bibliotheek",
        "theater",
        "cinema",
        "bioscoop",
        "hospital",
        "ziekenhuis",
        "clinic",
        "dokter",
        "doctor",
        "tandarts",
        "dentist",
      ],
      educatief: [
        "eduroam",
        "school",
        "universiteit",
        "university",
        "campus",
        "student",
        "bibliotheek",
        "library",
        "academy",
        "academie",
        "college",
        "instituut",
        "institute",
        "research",
        "onderzoek",
        "lab",
        "laboratory",
        "studie",
        "study",
        "class",
        "klas",
        "lecture",
        "college",
        "cursus",
        "course",
      ],
      werk: [
        "office",
        "werk",
        "corporate",
        "company",
        "vpn",
        "enterprise",
        "business",
        "kantoor",
        "bedrijf",
        "firma",
        "inc",
        "ltd",
        "bv",
        "nv",
        "group",
        "team",
        "project",
        "meeting",
        "vergadering",
        "conference",
        "board",
        "management",
        "hr",
        "finance",
        "marketing",
        "sales",
        "support",
      ],
      iot: [
        "chromecast",
        "printer",
        "smart",
        "home",
        "tv",
        "speaker",
        "alexa",
        "google home",
        "nest",
        "ring",
        "camera",
        "cam",
        "doorbell",
        "thermostat",
        "light",
        "lamp",
        "bulb",
        "switch",
        "plug",
        "sensor",
        "hub",
        "bridge",
        "gateway",
        "router",
        "modem",
        "ap",
        "access point",
        "iot",
        "device",
        "esp",
        "arduino",
        "raspberry",
        "pi",
        "sonos",
        "bose",
        "jbl",
        "samsung",
        "lg",
        "philips",
        "hue",
        "lifx",
        "wemo",
        "tuya",
        "zigbee",
        "zwave",
      ],
    };
  }

  /**
   * Categorize an SSID based on keywords
   * @param {string} ssid - SSID name
   * @returns {string} Category name
   */
  categorizeSSID(ssid) {
    if (!ssid || ssid.trim() === "") {
      return "onbekend";
    }

    const name = ssid.toLowerCase().trim();

    // Check each category
    for (const [category, keywords] of Object.entries(this.categoryKeywords)) {
      if (keywords.some((kw) => name.includes(kw))) {
        return category;
      }
    }

    // Default: short names without spaces are likely home networks
    if (name.length < 15 && !name.includes(" ")) {
      return "thuis";
    }

    return "onbekend";
  }

  /**
   * Get SSID categories with counts
   * @returns {Object} Categories with SSID counts and lists
   */
  getSSIDCategories() {
    const ssids = this.ssidManager.getSortedList();
    const categories = {
      thuis: { count: 0, ssids: [] },
      werk: { count: 0, ssids: [] },
      openbaar: { count: 0, ssids: [] },
      educatief: { count: 0, ssids: [] },
      iot: { count: 0, ssids: [] },
      onbekend: { count: 0, ssids: [] },
    };

    for (const ssid of ssids) {
      const category = this.categorizeSSID(ssid.name);
      categories[category].count++;
      categories[category].ssids.push({
        name: ssid.name,
        detections: ssid.detectionCount,
      });
    }

    return categories;
  }

  /**
   * Get popular open networks (top 10)
   * @returns {Array} Top 10 open networks
   */
  getPopularOpenNetworks() {
    const ssids = this.ssidManager.getSortedList();
    const openNetworks = ssids
      .filter((ssid) => this.categorizeSSID(ssid.name) === "openbaar")
      .slice(0, 10)
      .map((ssid) => ({
        name: ssid.name,
        detections: ssid.detectionCount,
        uniqueDevices: ssid.uniqueMacs.size,
      }));

    return openNetworks;
  }

  /**
   * Calculate probe rate (probes per second)
   * @returns {number} Probe rate
   */
  calculateProbeRate() {
    const ssids = this.ssidManager.getSortedList();
    let totalRate = 0;

    for (const ssid of ssids) {
      totalRate += ssid.probeRate || 0;
    }

    return totalRate;
  }

  /**
   * Calculate probes per minute
   * @returns {number} Probes per minute
   */
  calculateProbesPerMinute() {
    return this.calculateProbeRate() * 60;
  }

  /**
   * Get hourly activity data
   * @returns {Array} Activity per hour (0-23)
   */
  getHourlyActivity() {
    // This is a placeholder - actual implementation would need historical data
    // For now, return empty array
    return Array(24).fill(0);
  }

  /**
   * Get all privacy statistics
   * @returns {Object} Complete privacy statistics
   */
  getStats() {
    const ssids = this.ssidManager.getSortedList();
    const categories = this.getSSIDCategories();

    // Calculate category distribution
    const totalSSIDs = ssids.length;
    const categoryDistribution = {};
    for (const [category, data] of Object.entries(categories)) {
      categoryDistribution[category] = {
        count: data.count,
        percentage:
          totalSSIDs > 0 ? Math.round((data.count / totalSSIDs) * 100) : 0,
      };
    }

    return {
      // MAC randomization (modern devices can randomize, but we can't determine the actual percentage)
      macRandomization: {
        percentage: null,
        message: "Modern devices can randomize their MAC address",
      },

      // SSID categories
      categories: categories,
      categoryDistribution: categoryDistribution,

      // Open networks
      openNetworks: this.getPopularOpenNetworks(),

      // Probe activity
      probeActivity: {
        total: this.ssidManager.getTotalDetectionCount(),
        rate: this.calculateProbeRate(),
        perMinute: this.calculateProbesPerMinute(),
      },

      // Most searched networks
      topNetworks: ssids.slice(0, 10).map((s) => ({
        name: s.name,
        detections: s.detectionCount,
        category: this.categorizeSSID(s.name),
        uniqueDevices: s.uniqueMacs.size,
      })),

      // Summary statistics
      summary: {
        totalSSIDs: totalSSIDs,
        totalDetections: this.ssidManager.getTotalDetectionCount(),
        averageDetectionsPerSSID:
          totalSSIDs > 0
            ? Math.round(this.ssidManager.getTotalDetectionCount() / totalSSIDs)
            : 0,
      },
    };
  }
}
