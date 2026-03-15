/**
 * Device List Renderer
 * Renders the device list with SSIDs grouped by MAC address
 */

import { getRSSIClass, createSparkline } from "./utils.js";

export class DeviceRenderer {
  /**
   * @param {string} containerId - ID of the container element
   * @param {string} emptyId - ID of the empty state element
   */
  constructor(containerId, emptyId) {
    this.container = document.getElementById(containerId);
    this.emptyElement = document.getElementById(emptyId);
    this.rowElements = new Map();
  }

  /**
   * Create a device row element
   * @param {Object} device - Device data
   * @returns {HTMLElement}
   */
  createRow(device) {
    const row = document.createElement("div");
    row.className = "device-row";
    row.dataset.mac = device.mac;

    const ssidTags = Array.from(device.ssids)
      .map((ssid) => {
        const isNew = device.newSSIDs && device.newSSIDs.has(ssid);
        return `<span class="ssid-tag ${isNew ? "new" : ""}">${ssid}</span>`;
      })
      .join("");

    const sparkline = createSparkline(device.rssiHistory || []);

    row.innerHTML = `
            <div class="rssi-cell ${getRSSIClass(device.rssi)}">${device.rssi} dBm</div>
            <div class="mac-cell">${device.mac}</div>
            <div class="sparkline-cell">${sparkline}</div>
            <div class="ssids-cell">${ssidTags}</div>
            <div class="channel-cell">ch ${device.channel}</div>
        `;

    return row;
  }

  /**
   * Render the initial list
   * @param {Array} deviceList - Array of device objects
   */
  render(deviceList) {
    this.container.innerHTML = "";
    this.rowElements.clear();

    if (deviceList.length === 0) {
      this.container.appendChild(this.emptyElement.cloneNode(true));
      return;
    }

    deviceList.forEach((device) => {
      const row = this.createRow(device);
      this.container.appendChild(row);
      this.rowElements.set(device.mac, row);
    });
  }

  /**
   * Update the list with new data
   * @param {Array} deviceList - Array of device objects
   */
  update(deviceList) {
    // Mark all as potentially expiring
    this.rowElements.forEach((row) => row.classList.add("expiring"));

    // Update or add rows
    deviceList.forEach((device) => {
      const existing = this.rowElements.get(device.mac);

      if (existing) {
        // Update existing row
        existing.classList.remove("expiring");

        // Update RSSI
        const rssiCell = existing.querySelector(".rssi-cell");
        const oldRssi = parseInt(rssiCell.textContent);
        rssiCell.textContent = `${device.rssi} dBm`;
        rssiCell.className = `rssi-cell ${getRSSIClass(device.rssi)}`;

        // Re-sort if RSSI changed significantly
        if (device.rssi !== oldRssi) {
          const rows = Array.from(
            this.container.querySelectorAll(".device-row"),
          );
          let currentPos = -1;
          let newPos = -1;

          for (let i = 0; i < rows.length; i++) {
            if (rows[i] === existing) currentPos = i;
            const rowMac = rows[i].dataset.mac;
            const rowDevice = deviceList.find((d) => d.mac === rowMac);
            if (rowDevice && rowDevice.rssi < device.rssi && newPos === -1) {
              newPos = i;
            }
          }

          if (newPos !== -1 && newPos < currentPos) {
            this.container.insertBefore(existing, rows[newPos]);
          } else if (newPos === -1 && currentPos < rows.length - 1) {
            this.container.appendChild(existing);
          }
        }

        // Update channel
        existing.querySelector(".channel-cell").textContent =
          `ch ${device.channel}`;

        // Update sparkline
        const sparklineCell = existing.querySelector(".sparkline-cell");
        if (sparklineCell) {
          sparklineCell.innerHTML = createSparkline(device.rssiHistory || []);
        }

        // Update SSIDs
        const ssidsCell = existing.querySelector(".ssids-cell");
        const currentTags = new Set(
          Array.from(ssidsCell.querySelectorAll(".ssid-tag")).map(
            (t) => t.textContent,
          ),
        );

        // Add new SSIDs
        device.ssids.forEach((ssid) => {
          if (!currentTags.has(ssid)) {
            const tag = document.createElement("span");
            tag.className = "ssid-tag new";
            tag.textContent = ssid;
            ssidsCell.appendChild(tag);
          }
        });

        // Highlight animation for new SSIDs
        if (device.newSSIDs && device.newSSIDs.size > 0) {
          ssidsCell.querySelectorAll(".ssid-tag.new").forEach((tag) => {
            tag.classList.remove("new");
            void tag.offsetWidth;
            tag.classList.add("new");
          });
        }

        // Row highlight for returning device
        if (existing.classList.contains("expiring")) {
          existing.classList.remove("new");
          void existing.offsetWidth;
          existing.classList.add("new");
        }
      } else {
        // Add new row
        const row = this.createRow(device);
        row.classList.add("new");

        // Insert in sorted position
        const rows = Array.from(this.container.querySelectorAll(".device-row"));
        let inserted = false;

        for (let i = 0; i < rows.length; i++) {
          const existingMac = rows[i].dataset.mac;
          const existingDevice = deviceList.find((d) => d.mac === existingMac);
          if (existingDevice && device.rssi > existingDevice.rssi) {
            this.container.insertBefore(row, rows[i]);
            inserted = true;
            break;
          }
        }

        if (!inserted) this.container.appendChild(row);
        this.rowElements.set(device.mac, row);
      }
    });

    // Remove expired
    const currentMACs = new Set(deviceList.map((d) => d.mac));
    this.rowElements.forEach((row, mac) => {
      if (!currentMACs.has(mac)) {
        row.remove();
        this.rowElements.delete(mac);
      }
    });

    // Clear empty state
    const empty = this.container.querySelector(".empty-state");
    if (empty && deviceList.length > 0) empty.remove();
  }
}
