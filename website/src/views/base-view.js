/**
 * Base View - Abstract base class for all visualization views
 * All views must extend this class and implement the required methods
 */

export class BaseView {
  /**
   * @param {HTMLElement} container - DOM element where the view will be rendered
   * @param {DeviceManager} deviceManager - Device manager instance
   * @param {SSIDManager} ssidManager - SSID manager instance
   * @param {Object} options - View-specific options
   */
  constructor(container, deviceManager, ssidManager, options = {}) {
    if (new.target === BaseView) {
      throw new Error(
        "BaseView is an abstract class and cannot be instantiated directly",
      );
    }

    this.container = container;
    this.deviceManager = deviceManager;
    this.ssidManager = ssidManager;
    this.options = options;
    this.isInitialized = false;
  }

  /**
   * Initialize the view
   * Must be implemented by subclasses
   * @returns {Promise<void>}
   */
  async init() {
    throw new Error("init() must be implemented by subclass");
  }

  /**
   * Update the view with new data
   * Must be implemented by subclasses
   * @param {Object} stats - Statistics object
   * @param {number} stats.totalProbes - Total probe count
   * @param {number} stats.totalSSIDs - Total SSID count
   * @param {number} stats.totalDetections - Total detection count
   * @param {number} stats.probeRate - Probes per second
   */
  update(stats) {
    throw new Error("update() must be implemented by subclass");
  }

  /**
   * Clean up resources when view is destroyed
   * Must be implemented by subclasses
   * Important: Remove event listeners, cancel animation frames, dispose of Three.js resources
   */
  destroy() {
    throw new Error("destroy() must be implemented by subclass");
  }

  /**
   * Handle window resize
   * Optional - can be overridden by subclasses
   */
  onResize() {
    // Default implementation does nothing
  }

  /**
   * Handle individual probe request
   * Optional - can be overridden by subclasses
   * @param {Object} probe - Probe request data
   */
  onProbe(probe) {
    // Default implementation does nothing
  }

  /**
   * Get view-specific statistics
   * Optional - can be overridden by subclasses
   * @returns {Object} View-specific stats
   */
  getStats() {
    return {};
  }
}
