/**
 * SSID List Renderer
 * Renders the SSID list with detection counters and statistics
 */

import { getRSSIClass, createSparkline } from "./utils.js";

export class SSIDRenderer {
  /**
   * @param {string} containerId - ID of the container element
   * @param {string} emptyId - ID of the empty state element
   */
  constructor(containerId, emptyId) {
    this.container = document.getElementById(containerId);
    this.emptyElement = document.getElementById(emptyId);
    this.rowElements = new Map();
    this.sortMode = "detectionCount"; // detectionCount, uniqueDevices, rssi
  }

  /**
   * Get CSS class based on detection count
   * @param {number} count - Detection count
   * @returns {string} CSS class name
   */
  getDetectionClass(count) {
    if (count >= 100) return "detection-high";
    if (count >= 50) return "detection-medium";
    if (count >= 10) return "detection-low";
    return "detection-minimal";
  }

  /**
   * Create a detection count bar
   * @param {number} count - Detection count
   * @param {number} maxCount - Maximum count for scaling
   * @returns {string} HTML string
   */
  createDetectionBar(count, maxCount) {
    const percentage = maxCount > 0 ? (count / maxCount) * 100 : 0;
    const colorClass = this.getDetectionClass(count);
    return `
      <div class="detection-bar-container">
        <div class="detection-bar ${colorClass}" style="width: ${percentage}%"></div>
        <span class="detection-count">${count}</span>
      </div>
    `;
  }

  /**
   * Create an SSID row element
   * @param {Object} ssidData - SSID data
   * @param {number} maxCount - Maximum detection count for scaling
   * @returns {HTMLElement}
   */
  createRow(ssidData, maxCount) {
    const row = document.createElement("div");
    row.className = "ssid-row";
    row.dataset.ssid = ssidData.name;

    const detectionBar = this.createDetectionBar(
      ssidData.detectionCount,
      maxCount,
    );
    const sparkline = createSparkline(ssidData.rssiHistory || []);
    const uniqueDevices = ssidData.uniqueMacs ? ssidData.uniqueMacs.size : 0;

    // Get top channels
    const topChannels = Array.from(ssidData.channelDistribution.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([ch, count]) => `ch${ch}`)
      .join(", ");

    row.innerHTML = `
      <div class="ssid-name-cell">
        <span class="ssid-name">${ssidData.name}</span>
        <span class="ssid-status ${ssidData.isActive ? "active" : "inactive"}"></span>
      </div>
      <div class="detection-cell">${detectionBar}</div>
      <div class="devices-cell">
        <span class="device-count">${uniqueDevices}</span>
        <span class="device-label">devices</span>
      </div>
      <div class="rssi-cell ${getRSSIClass(ssidData.avgRssi)}">
        ${Math.round(ssidData.avgRssi)} dBm
      </div>
      <div class="sparkline-cell">${sparkline}</div>
      <div class="rate-cell">
        <span class="rate-value">${ssidData.probeRate.toFixed(1)}</span>
        <span class="rate-label">/sec</span>
      </div>
      <div class="channels-cell">${topChannels || "-"}</div>
    `;

    return row;
  }

  /**
   * Render the initial list
   * @param {Array} ssidList - Array of SSID data objects
   */
  render(ssidList) {
    this.container.innerHTML = "";
    this.rowElements.clear();

    if (ssidList.length === 0) {
      if (this.emptyElement) {
        this.container.appendChild(this.emptyElement.cloneNode(true));
      }
      return;
    }

    const maxCount = Math.max(...ssidList.map((s) => s.detectionCount), 1);

    ssidList.forEach((ssidData) => {
      const row = this.createRow(ssidData, maxCount);
      this.container.appendChild(row);
      this.rowElements.set(ssidData.name, row);
    });
  }

  /**
   * Update the list with new data
   * @param {Array} ssidList - Array of SSID data objects
   */
  update(ssidList) {
    // Mark all as potentially expiring
    this.rowElements.forEach((row) => row.classList.add("expiring"));

    const maxCount = Math.max(...ssidList.map((s) => s.detectionCount), 1);

    // Update or add rows
    ssidList.forEach((ssidData) => {
      const existing = this.rowElements.get(ssidData.name);

      if (existing) {
        // Update existing row
        existing.classList.remove("expiring");

        // Update detection count bar
        const detectionCell = existing.querySelector(".detection-cell");
        if (detectionCell) {
          detectionCell.innerHTML = this.createDetectionBar(
            ssidData.detectionCount,
            maxCount,
          );
        }

        // Update device count
        const deviceCount = existing.querySelector(".device-count");
        if (deviceCount) {
          const uniqueDevices = ssidData.uniqueMacs
            ? ssidData.uniqueMacs.size
            : 0;
          deviceCount.textContent = uniqueDevices;
        }

        // Update RSSI
        const rssiCell = existing.querySelector(".rssi-cell");
        if (rssiCell) {
          rssiCell.textContent = `${Math.round(ssidData.avgRssi)} dBm`;
          rssiCell.className = `rssi-cell ${getRSSIClass(ssidData.avgRssi)}`;
        }

        // Update sparkline
        const sparklineCell = existing.querySelector(".sparkline-cell");
        if (sparklineCell) {
          sparklineCell.innerHTML = createSparkline(ssidData.rssiHistory || []);
        }

        // Update probe rate
        const rateValue = existing.querySelector(".rate-value");
        if (rateValue) {
          rateValue.textContent = ssidData.probeRate.toFixed(1);
        }

        // Update channels
        const channelsCell = existing.querySelector(".channels-cell");
        if (channelsCell) {
          const topChannels = Array.from(ssidData.channelDistribution.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, 3)
            .map(([ch, count]) => `ch${ch}`)
            .join(", ");
          channelsCell.textContent = topChannels || "-";
        }

        // Re-sort if needed
        this.resortRow(existing, ssidData, ssidList);
      } else {
        // Add new row
        const row = this.createRow(ssidData, maxCount);
        row.classList.add("new");

        // Insert in sorted position
        const rows = Array.from(this.container.querySelectorAll(".ssid-row"));
        let inserted = false;

        for (let i = 0; i < rows.length; i++) {
          const existingSsid = rows[i].dataset.ssid;
          const existingData = ssidList.find((s) => s.name === existingSsid);
          if (
            existingData &&
            ssidData.detectionCount > existingData.detectionCount
          ) {
            this.container.insertBefore(row, rows[i]);
            inserted = true;
            break;
          }
        }

        if (!inserted) this.container.appendChild(row);
        this.rowElements.set(ssidData.name, row);
      }
    });

    // Remove expired
    const currentSSIDs = new Set(ssidList.map((s) => s.name));
    this.rowElements.forEach((row, ssid) => {
      if (!currentSSIDs.has(ssid)) {
        row.remove();
        this.rowElements.delete(ssid);
      }
    });

    // Clear empty state
    const empty = this.container.querySelector(".empty-state");
    if (empty && ssidList.length > 0) empty.remove();
  }

  /**
   * Resort a row based on current sort mode
   * @param {HTMLElement} row - Row element
   * @param {Object} ssidData - SSID data
   * @param {Array} ssidList - Full SSID list
   */
  resortRow(row, ssidData, ssidList) {
    const rows = Array.from(this.container.querySelectorAll(".ssid-row"));
    let currentPos = -1;
    let newPos = -1;

    for (let i = 0; i < rows.length; i++) {
      if (rows[i] === row) currentPos = i;
      const rowSsid = rows[i].dataset.ssid;
      const rowData = ssidList.find((s) => s.name === rowSsid);

      if (rowData) {
        let shouldMove = false;
        if (
          this.sortMode === "detectionCount" &&
          ssidData.detectionCount > rowData.detectionCount
        ) {
          shouldMove = true;
        } else if (this.sortMode === "uniqueDevices") {
          const rowDevices = rowData.uniqueMacs ? rowData.uniqueMacs.size : 0;
          const ssidDevices = ssidData.uniqueMacs
            ? ssidData.uniqueMacs.size
            : 0;
          if (ssidDevices > rowDevices) shouldMove = true;
        } else if (
          this.sortMode === "rssi" &&
          ssidData.avgRssi > rowData.avgRssi
        ) {
          shouldMove = true;
        }

        if (shouldMove && newPos === -1) {
          newPos = i;
        }
      }
    }

    if (newPos !== -1 && newPos < currentPos) {
      this.container.insertBefore(row, rows[newPos]);
    } else if (newPos === -1 && currentPos < rows.length - 1) {
      this.container.appendChild(row);
    }
  }

  /**
   * Set sort mode
   * @param {string} mode - Sort mode: detectionCount, uniqueDevices, rssi
   */
  setSortMode(mode) {
    this.sortMode = mode;
  }
}
