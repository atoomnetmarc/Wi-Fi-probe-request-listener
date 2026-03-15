/**
 * Network Analyzer
 * Analyzes relationships between networks - which SSIDs are often seen together
 */

export class NetworkAnalyzer {
  /**
   * @param {Object} ssidManager - SSIDManager instance
   */
  constructor(ssidManager) {
    this.ssidManager = ssidManager;
    this.cooccurrence = new Map(); // ssid -> Map<ssid, count>
    this.timeWindow = 10000; // 10 seconds window
    this.recentSSIDs = []; // SSIDs seen in time window
  }

  /**
   * Add an SSID to tracking (called for each probe)
   * @param {string} ssid - SSID name
   */
  addSSID(ssid) {
    if (!ssid || ssid.trim() === "") {
      return;
    }

    const now = Date.now();

    // Add to recent
    this.recentSSIDs.push({ ssid, time: now });

    // Remove old entries
    this.recentSSIDs = this.recentSSIDs.filter(
      (entry) => now - entry.time < this.timeWindow,
    );

    // Update co-occurrence
    const uniqueRecent = [...new Set(this.recentSSIDs.map((e) => e.ssid))];

    for (const ssid1 of uniqueRecent) {
      for (const ssid2 of uniqueRecent) {
        if (ssid1 !== ssid2) {
          this.incrementCooccurrence(ssid1, ssid2);
        }
      }
    }
  }

  /**
   * Increment co-occurrence count between two SSIDs
   * @param {string} ssid1 - First SSID
   * @param {string} ssid2 - Second SSID
   */
  incrementCooccurrence(ssid1, ssid2) {
    if (!this.cooccurrence.has(ssid1)) {
      this.cooccurrence.set(ssid1, new Map());
    }

    const map = this.cooccurrence.get(ssid1);
    map.set(ssid2, (map.get(ssid2) || 0) + 1);
  }

  /**
   * Get color for a category
   * @param {string} category - Category name
   * @returns {string} Color hex code
   */
  getColorForCategory(category) {
    const colors = {
      thuis: "#4CAF50", // Green
      werk: "#2196F3", // Blue
      openbaar: "#FF9800", // Orange
      educatief: "#9C27B0", // Purple
      iot: "#00BCD4", // Cyan
      onbekend: "#9E9E9E", // Grey
    };
    return colors[category] || colors.onbekend;
  }

  /**
   * Categorize an SSID (simplified version for graph coloring)
   * @param {string} ssid - SSID name
   * @returns {string} Category name
   */
  categorizeSSID(ssid) {
    if (!ssid || ssid.trim() === "") {
      return "onbekend";
    }

    const name = ssid.toLowerCase().trim();

    // Public networks
    const publicKeywords = [
      "starbucks",
      "airport",
      "hotel",
      "mcdonalds",
      "free wifi",
      "guest",
      "public",
    ];
    if (publicKeywords.some((kw) => name.includes(kw))) {
      return "openbaar";
    }

    // Educational
    const eduKeywords = [
      "eduroam",
      "school",
      "universiteit",
      "university",
      "campus",
      "student",
    ];
    if (eduKeywords.some((kw) => name.includes(kw))) {
      return "educatief";
    }

    // Work
    const workKeywords = [
      "office",
      "werk",
      "corporate",
      "company",
      "vpn",
      "enterprise",
    ];
    if (workKeywords.some((kw) => name.includes(kw))) {
      return "werk";
    }

    // IoT
    const iotKeywords = [
      "chromecast",
      "printer",
      "smart",
      "home",
      "tv",
      "speaker",
      "alexa",
    ];
    if (iotKeywords.some((kw) => name.includes(kw))) {
      return "iot";
    }

    // Home (default for short names)
    if (name.length < 15 && !name.includes(" ")) {
      return "thuis";
    }

    return "onbekend";
  }

  /**
   * Get graph data for visualization
   * @returns {Object} Graph data with nodes and edges
   */
  getGraphData() {
    const ssids = this.ssidManager.getSortedList();
    const nodes = [];
    const edges = [];
    const processedEdges = new Set();

    // Create nodes (limit to 50 for performance)
    for (const ssid of ssids.slice(0, 50)) {
      nodes.push({
        id: ssid.name,
        label: ssid.name,
        size: Math.sqrt(ssid.detectionCount) * 5,
        color: this.getColorForCategory(this.categorizeSSID(ssid.name)),
        detections: ssid.detectionCount,
        uniqueDevices: ssid.uniqueMacs.size,
      });
    }

    // Create edges
    for (const [ssid1, connections] of this.cooccurrence) {
      for (const [ssid2, count] of connections) {
        const edgeKey = [ssid1, ssid2].sort().join("-");

        if (!processedEdges.has(edgeKey) && count > 2) {
          edges.push({
            source: ssid1,
            target: ssid2,
            weight: count,
            width: Math.min(count / 5, 5),
          });
          processedEdges.add(edgeKey);
        }
      }
    }

    return { nodes, edges };
  }

  /**
   * Get co-occurrence matrix
   * @returns {Object} Co-occurrence data
   */
  getCooccurrenceMatrix() {
    const matrix = {};
    const ssids = this.ssidManager.getSortedList().slice(0, 20);

    for (const ssid of ssids) {
      matrix[ssid.name] = {};
      for (const otherSsid of ssids) {
        if (ssid.name !== otherSsid.name) {
          const count =
            this.cooccurrence.get(ssid.name)?.get(otherSsid.name) || 0;
          matrix[ssid.name][otherSsid.name] = count;
        }
      }
    }

    return matrix;
  }

  /**
   * Get network clusters based on co-occurrence
   * @returns {Array} Array of SSID clusters
   */
  getClusters() {
    const clusters = [];
    const visited = new Set();

    for (const [ssid, connections] of this.cooccurrence) {
      if (visited.has(ssid)) continue;

      const cluster = [ssid];
      visited.add(ssid);

      // Add strongly connected networks
      for (const [connectedSSID, count] of connections) {
        if (count > 5 && !visited.has(connectedSSID)) {
          cluster.push(connectedSSID);
          visited.add(connectedSSID);
        }
      }

      if (cluster.length > 1) {
        clusters.push({
          id: clusters.length,
          ssids: cluster,
          size: cluster.length,
        });
      }
    }

    return clusters;
  }

  /**
   * Get most connected networks
   * @param {number} limit - Maximum number of networks to return
   * @returns {Array} Most connected networks
   */
  getMostConnected(limit = 10) {
    const connectionCounts = new Map();

    // Count connections for each SSID
    for (const [ssid, connections] of this.cooccurrence) {
      let totalConnections = 0;
      for (const count of connections.values()) {
        totalConnections += count;
      }
      connectionCounts.set(ssid, totalConnections);
    }

    // Sort by connection count
    return Array.from(connectionCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([ssid, count]) => ({
        ssid,
        connections: count,
        uniqueConnections: this.cooccurrence.get(ssid)?.size || 0,
      }));
  }

  /**
   * Get statistics about the network analysis
   * @returns {Object} Network analysis statistics
   */
  getStats() {
    const graphData = this.getGraphData();
    const clusters = this.getClusters();
    const mostConnected = this.getMostConnected(5);

    return {
      totalNodes: graphData.nodes.length,
      totalEdges: graphData.edges.length,
      totalClusters: clusters.length,
      averageClusterSize:
        clusters.length > 0
          ? Math.round(
              (clusters.reduce((sum, c) => sum + c.size, 0) / clusters.length) *
                10,
            ) / 10
          : 0,
      mostConnected: mostConnected,
      cooccurrencePairs: this.cooccurrence.size,
    };
  }

  /**
   * Clear all data
   */
  clear() {
    this.cooccurrence.clear();
    this.recentSSIDs = [];
  }
}
