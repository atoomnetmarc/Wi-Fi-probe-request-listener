/**
 * Mood Cloud View
 * Wraps the existing MoodCloudRenderer in a BaseView class
 */

import { BaseView } from "./base-view.js";
import { MoodCloudRenderer } from "../mood-cloud-renderer.js";

export class MoodCloudView extends BaseView {
  /**
   * @param {HTMLElement} container - DOM element where the view will be rendered
   * @param {DeviceManager} deviceManager - Device manager instance
   * @param {SSIDManager} ssidManager - SSID manager instance
   * @param {Object} options - View-specific options
   */
  constructor(container, deviceManager, ssidManager, options = {}) {
    super(container, deviceManager, ssidManager, options);
    this.renderer = null;
    this.canvasContainer = null;
    this.legend = null;
    this.boundOnResize = this.onResize.bind(this);
  }

  /**
   * Initialize the Mood Cloud view
   * @returns {Promise<void>}
   */
  async init() {
    if (this.isInitialized) return;

    // Clear container (removes loading state)
    this.container.innerHTML = "";

    // Create canvas container
    this.canvasContainer = document.createElement("div");
    this.canvasContainer.className = "mood-cloud-canvas";
    this.canvasContainer.id = "moodCloudCanvas";
    this.container.appendChild(this.canvasContainer);

    // Initialize the existing MoodCloudRenderer
    this.renderer = new MoodCloudRenderer("moodCloudCanvas");
    this.renderer.init();

    // Add legend
    this.addLegend();

    // Handle resize
    window.addEventListener("resize", this.boundOnResize);

    this.isInitialized = true;
  }

  /**
   * Update the view with new data
   * @param {Object} stats - Statistics object
   */
  update(stats) {
    if (this.renderer && this.isInitialized) {
      const sortedSSIDs = this.ssidManager.getSortedList();
      this.renderer.update(sortedSSIDs);
    }
  }

  /**
   * Clean up resources when view is destroyed
   */
  destroy() {
    // Remove resize listener
    window.removeEventListener("resize", this.boundOnResize);

    // Dispose of renderer
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer = null;
    }

    // Clear container
    this.container.innerHTML = "";

    this.canvasContainer = null;
    this.legend = null;
    this.isInitialized = false;
  }

  /**
   * Handle window resize
   */
  onResize() {
    if (this.renderer && this.renderer.onResize) {
      this.renderer.onResize();
    }
  }

  /**
   * Add legend to the view
   */
  addLegend() {
    this.legend = document.createElement("div");
    this.legend.className = "mood-cloud-legend";
    this.legend.innerHTML = `
      <div class="legend-item">
        <span class="legend-color" style="background: #00f5d4"></span>
        <span>Excellent</span>
      </div>
      <div class="legend-item">
        <span class="legend-color" style="background: #4ade80"></span>
        <span>Good</span>
      </div>
      <div class="legend-item">
        <span class="legend-color" style="background: #fbbf24"></span>
        <span>Fair</span>
      </div>
      <div class="legend-item">
        <span class="legend-color" style="background: #ff6b35"></span>
        <span>Weak</span>
      </div>
    `;
    this.container.appendChild(this.legend);
  }

  /**
   * Trigger twinkle effect (for probes without SSID)
   * @param {number} count - Number of particles to twinkle
   * @param {number} rssi - RSSI value for color
   */
  triggerTwinkle(count = 2, rssi = -70) {
    if (this.renderer && this.renderer.triggerTwinkle) {
      this.renderer.triggerTwinkle(count, rssi);
    }
  }
}
