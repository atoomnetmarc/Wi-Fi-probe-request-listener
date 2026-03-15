/**
 * Device Manager
 * Groups probe requests by MAC address and manages device state
 */

import { SSIDManager } from "./ssid-manager.js";
import { ONE_SECOND, ONE_MINUTE } from "./utils.js";

export class DeviceManager {
  /**
   * @param {Object} options
   * @param {number} options.expireTime - Time in ms before a device is considered expired (default: 1 min)
   * Note: DeviceManager uses 1 minute expiry (shorter than SSIDManager's 5 minutes)
   * because devices are transient - a phone may probe briefly then stop.
   * SSIDs persist longer to track network presence over time.
   */
  constructor(options = {}) {
    this.expireTime = options.expireTime || ONE_MINUTE;
    this.rssiHistoryDuration = ONE_MINUTE; // 60 seconds history
    this.rssiHistoryInterval = ONE_SECOND; // Store RSSI every 1 second
    this.devices = new Map(); // mac -> { mac, ssids: Set, rssi, channel, lastSeen, newSSIDs: Set, rssiHistory: Array<{time: number, rssi: number}> }

    // SSID Manager for SSID-centric tracking
    this.ssidManager = new SSIDManager(options);
  }

  /**
   * Add a probe request to the manager
   * @param {Object} probe - Parsed probe request
   * @returns {Object|null} Result with device/ssid info, or null if hidden network
   */
  addProbe(probe) {
    // Skip hidden networks (empty SSID)
    if (!probe.ssid || probe.ssid.trim() === "") {
      return null;
    }

    let device = this.devices.get(probe.mac);
    const isNewDevice = !device;
    const isNewSSID = !device || !device.ssids.has(probe.ssid);

    if (!device) {
      device = {
        mac: probe.mac,
        ssids: new Set(),
        rssi: probe.rssi,
        channel: probe.channel,
        lastSeen: Date.now(),
        newSSIDs: new Set(),
        rssiHistory: [],
        lastHistoryUpdate: 0,
      };
      this.devices.set(probe.mac, device);
    }

    device.ssids.add(probe.ssid);
    device.rssi = probe.rssi;
    device.channel = probe.channel;
    device.lastSeen = Date.now();

    // Store RSSI in history (at most once per interval)
    const now = Date.now();
    if (now - device.lastHistoryUpdate >= this.rssiHistoryInterval) {
      device.rssiHistory.push({ time: now, rssi: probe.rssi });
      device.lastHistoryUpdate = now;
    }

    if (isNewSSID) {
      device.newSSIDs.add(probe.ssid);
    }

    // Also add to SSID Manager
    this.ssidManager.addProbe(probe);

    return { mac: probe.mac, ssid: probe.ssid, isNewDevice, isNewSSID };
  }

  /**
   * Get all devices sorted by RSSI (strongest first)
   * @returns {Array} Array of device objects
   */
  getSortedList() {
    // Return sorted list with RSSI history
    return Array.from(this.devices.values())
      .sort((a, b) => b.rssi - a.rssi)
      .map((device) => ({
        ...device,
        rssiHistory: device.rssiHistory || [],
      }));
  }

  /**
   * Remove devices that haven't been seen recently
   * @returns {number} Number of devices removed
   */
  cleanup() {
    const now = Date.now();
    let removed = 0;

    this.devices.forEach((data, mac) => {
      // Clean up old RSSI history entries (older than 60 seconds)
      if (data.rssiHistory) {
        data.rssiHistory = data.rssiHistory.filter(
          (entry) => now - entry.time < this.rssiHistoryDuration,
        );
      }

      if (now - data.lastSeen > this.expireTime) {
        this.devices.delete(mac);
        removed++;
      }
    });

    // Also cleanup SSID Manager
    this.ssidManager.cleanup();

    return removed;
  }

  /**
   * Get RSSI history for a specific device (last 60 seconds)
   * @param {string} mac - MAC address
   * @returns {Array} Array of {time, rssi} objects
   */
  getRSSIHistory(mac) {
    const device = this.devices.get(mac);
    if (!device || !device.rssiHistory) return [];

    const now = Date.now();
    return device.rssiHistory.filter(
      (entry) => now - entry.time < this.rssiHistoryDuration,
    );
  }

  /**
   * Mark all new SSID flags as old (after render update)
   */
  markOld() {
    this.devices.forEach((data) => {
      data.newSSIDs.clear();
    });
  }

  /**
   * Get the number of unique devices
   * @returns {number}
   */
  getDeviceCount() {
    return this.devices.size;
  }

  /**
   * Get the total number of unique SSIDs across all devices
   * @returns {number}
   */
  getTotalSSIDCount() {
    let count = 0;
    this.devices.forEach((d) => (count += d.ssids.size));
    return count;
  }

  /**
   * Clear all devices
   */
  clear() {
    this.devices.clear();
    this.ssidManager.clear();
  }

  /**
   * Export devices to a serializable format
   * @returns {Array} Array of device objects
   */
  exportDevices() {
    return Array.from(this.devices.entries()).map(([mac, device]) => ({
      mac: device.mac,
      ssids: Array.from(device.ssids),
      rssi: device.rssi,
      channel: device.channel,
      lastSeen: device.lastSeen,
      rssiHistory: device.rssiHistory || [],
    }));
  }

  /**
   * Export SSIDs to a serializable format
   * @returns {Array} Array of SSID objects
   */
  exportSSIDs() {
    return this.ssidManager.exportData();
  }

  /**
   * Import devices from a serialized format
   * @param {Array} devices - Array of device objects
   */
  importDevices(devices) {
    this.devices.clear();
    for (const device of devices) {
      this.devices.set(device.mac, {
        mac: device.mac,
        ssids: new Set(device.ssids),
        rssi: device.rssi,
        channel: device.channel,
        lastSeen: device.lastSeen,
        newSSIDs: new Set(),
        rssiHistory: device.rssiHistory || [],
        lastHistoryUpdate: 0,
      });
    }
  }

  /**
   * Import SSIDs from a serialized format
   * @param {Array} ssids - Array of SSID objects
   */
  importSSIDs(ssids) {
    this.ssidManager.importData(ssids);
  }

  /**
   * Get SSID Manager instance
   * @returns {SSIDManager}
   */
  getSSIDManager() {
    return this.ssidManager;
  }
}
