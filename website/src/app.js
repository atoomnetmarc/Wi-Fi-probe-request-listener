/**
 * Wi-Fi Probe Request Visualizer - Main Application
 * Coordinates SSE connection, parsing, device management, and rendering
 */

import { SSEClient } from "./sse-client.js";
import { parseSerialData } from "./parser.js";
import { DeviceManager } from "./device-manager.js";
import { ViewManager } from "./views/view-manager.js";
import { MoodCloudView } from "./views/mood-cloud-view.js";
import { TagCloudView } from "./views/tag-cloud-view.js";
import { PrivacyAnalyzer } from "./analyzers/privacy-analyzer.js";
import { NetworkAnalyzer } from "./analyzers/network-analyzer.js";
import { HistoryManager } from "./analyzers/history-manager.js";

const STORAGE_KEY = "wifi-probe-visualizer-state";

class App {
  constructor() {
    // Core components
    this.sse = new SSEClient();
    this.deviceManager = new DeviceManager();

    // View Manager
    this.viewManager = new ViewManager(
      document.getElementById("viewContainer"),
      this.deviceManager,
      this.deviceManager.getSSIDManager(),
    );

    // Analyzers
    this.privacyAnalyzer = new PrivacyAnalyzer(
      this.deviceManager.getSSIDManager(),
    );
    this.networkAnalyzer = new NetworkAnalyzer(
      this.deviceManager.getSSIDManager(),
    );
    this.historyManager = new HistoryManager();

    // State
    this.totalProbes = 0;
    this.updateInterval = null;
    this.probeTimestamps = []; // Track probe timestamps for rate calculation
    this.PROBE_RATE_WINDOW = 5000; // 5 second window for rate calculation

    // DOM Elements
    this.statusDot = document.getElementById("statusDot");
    this.statusText = document.getElementById("statusText");
    this.clearDataBtn = document.getElementById("clearDataBtn");

    this.totalSSIDsEl = document.getElementById("totalSSIDs");
    this.totalProbesEl = document.getElementById("totalProbes");
    this.totalDetectionsEl = document.getElementById("totalDetections");

    // View selector elements
    this.viewSelectorToggle = document.getElementById("viewSelectorToggle");
    this.viewDropdown = document.getElementById("viewDropdown");
    this.currentViewIcon = document.getElementById("currentViewIcon");
    this.currentViewLabel = document.getElementById("currentViewLabel");

    this.init();
  }

  async init() {
    // Event listeners
    this.clearDataBtn.addEventListener("click", () => this.clear());

    // View selector event listeners
    this.setupViewSelector();

    // SSE callbacks
    this.sse.onConnect(() => this.onConnected());
    this.sse.onDisconnect(() => this.onDisconnected());
    this.sse.onData((data) => this.onData(data));

    // Load saved state from localStorage
    this.loadState();

    // Register views
    this.registerViews();

    // Initialize with saved view or default
    await this.viewManager.initializeWithSavedView("mood-cloud");

    // Auto-connect to SSE
    this.statusDot.className = "status-dot listening";
    this.statusText.textContent = "Connecting...";
    this.sse.connect();

    // Start update loop
    this.updateInterval = setInterval(() => {
      this.deviceManager.markOld();
      this.deviceManager.cleanup();
      this.updateStats();
    }, 1000);

    // Handle window resize
    window.addEventListener("resize", () => {
      this.viewManager.onResize();
    });
  }

  /**
   * Register all available views
   */
  registerViews() {
    // Mood Cloud view
    this.viewManager.registerView("mood-cloud", MoodCloudView, {
      label: "Mood Cloud",
      icon: "☁️",
      description: "3D word cloud",
    });

    // Tag Cloud view
    this.viewManager.registerView("tag-cloud", TagCloudView, {
      label: "Tag Cloud",
      icon: "🏷️",
      description: "Drifting tags",
    });
  }

  /**
   * Setup view selector UI
   */
  setupViewSelector() {
    // Toggle dropdown
    this.viewSelectorToggle.addEventListener("click", (e) => {
      e.stopPropagation();
      this.toggleViewDropdown();
    });

    // Close dropdown when clicking outside
    document.addEventListener("click", (e) => {
      if (
        !this.viewSelectorToggle.contains(e.target) &&
        !this.viewDropdown.contains(e.target)
      ) {
        this.closeViewDropdown();
      }
    });

    // Set callback for view changes
    this.viewManager.setOnViewChange((name, config) => {
      this.updateViewSelectorUI(name, config);
    });
  }

  /**
   * Toggle view dropdown
   */
  toggleViewDropdown() {
    const isOpen = this.viewDropdown.classList.contains("open");
    if (isOpen) {
      this.closeViewDropdown();
    } else {
      this.openViewDropdown();
    }
  }

  /**
   * Open view dropdown
   */
  openViewDropdown() {
    this.viewDropdown.classList.add("open");
    this.viewSelectorToggle.parentElement.classList.add("open");
    this.populateViewDropdown();
  }

  /**
   * Close view dropdown
   */
  closeViewDropdown() {
    this.viewDropdown.classList.remove("open");
    this.viewSelectorToggle.parentElement.classList.remove("open");
  }

  /**
   * Populate view dropdown with available views
   */
  populateViewDropdown() {
    const views = this.viewManager.getAvailableViews();
    const currentView = this.viewManager.getCurrentView();

    this.viewDropdown.innerHTML = views
      .map(
        (view) => `
      <button class="view-option ${view.name === currentView ? "active" : ""}"
              data-view="${view.name}">
        <span class="view-option-icon">${view.icon}</span>
        <div>
          <div class="view-option-label">${view.label}</div>
          ${view.description ? `<div class="view-option-description">${view.description}</div>` : ""}
        </div>
      </button>
    `,
      )
      .join("");

    // Add click handlers
    this.viewDropdown.querySelectorAll(".view-option").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const viewName = btn.dataset.view;
        await this.viewManager.switchView(viewName);
        this.closeViewDropdown();
      });
    });
  }

  /**
   * Update view selector UI after view change
   */
  updateViewSelectorUI(name, config) {
    this.currentViewIcon.textContent = config.icon;
    this.currentViewLabel.textContent = config.label;
  }

  clear() {
    this.deviceManager.clear();
    this.totalProbes = 0;
    this.probeTimestamps = [];
    this.networkAnalyzer.clear();
    this.historyManager.clear();
    this.updateStats();
    this.saveState();
  }

  onConnected() {
    this.statusDot.className = "status-dot connected";
    this.statusText.textContent = "Connected";
  }

  onDisconnected() {
    this.statusDot.className = "status-dot";
    this.statusText.textContent = "Reconnecting...";
  }

  onData(data) {
    // Parse and process all probes
    const { probes, hasStartupMessage } = parseSerialData(data);

    // Show notification when sniffer starts
    if (hasStartupMessage) {
      console.log("[App] Sniffer started - device is ready");
      this.showToast("Sniffer started - listening for probe requests");
    }

    for (const probe of probes) {
      this.totalProbes++;
      this.probeTimestamps.push(Date.now()); // Track timestamp for rate calculation
      this.deviceManager.addProbe(probe);

      // Update analyzers
      this.historyManager.addProbe(probe);
      if (probe.ssid && probe.ssid.trim() !== "") {
        this.networkAnalyzer.addSSID(probe.ssid);
      }

      // Send probe to view manager (for views that need individual probes)
      this.viewManager.onProbe(probe);

      // Trigger twinkle for probes without SSID (if current view supports it)
      if (!probe.ssid || probe.ssid.trim() === "") {
        const currentView = this.viewManager.currentView;
        if (currentView && currentView.triggerTwinkle) {
          currentView.triggerTwinkle(2, probe.rssi);
        }
      }
    }

    // Update stats
    this.updateStats();

    // Save state to localStorage
    this.saveState();
  }

  updateStats() {
    const ssidManager = this.deviceManager.getSSIDManager();

    // Update header stats
    this.totalSSIDsEl.textContent = ssidManager.getSSIDCount();
    this.totalProbesEl.textContent = this.totalProbes;
    this.totalDetectionsEl.textContent = ssidManager.getTotalDetectionCount();

    // Create stats object for view
    const stats = {
      totalProbes: this.totalProbes,
      totalSSIDs: ssidManager.getSSIDCount(),
      totalDetections: ssidManager.getTotalDetectionCount(),
      probeRate: this.calculateProbeRate(),
    };

    // Update current view
    this.viewManager.update(stats);
  }

  /**
   * Calculate probe rate (probes per second) using a sliding window
   * @returns {number}
   */
  calculateProbeRate() {
    const now = Date.now();

    // Remove timestamps older than the window
    this.probeTimestamps = this.probeTimestamps.filter(
      (timestamp) => now - timestamp < this.PROBE_RATE_WINDOW,
    );

    // Calculate rate: probes in window / window duration in seconds
    if (this.probeTimestamps.length === 0) {
      return 0;
    }

    const rate = this.probeTimestamps.length / (this.PROBE_RATE_WINDOW / 1000);
    return rate;
  }

  showToast(message, isError = false) {
    const container = document.getElementById("toastContainer");
    const toast = document.createElement("div");
    toast.className = `toast ${isError ? "error" : ""}`;
    toast.innerHTML = `<span>${isError ? "❌" : "✅"}</span><span>${message}</span>`;
    container.appendChild(toast);

    setTimeout(() => toast.remove(), 3000);
  }

  /**
   * Save current state to localStorage
   */
  saveState() {
    try {
      const state = {
        totalProbes: this.totalProbes,
        devices: this.deviceManager.exportDevices(),
        ssids: this.deviceManager.exportSSIDs(),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      console.error("Failed to save state to localStorage:", error);
    }
  }

  /**
   * Load state from localStorage
   */
  loadState() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return;

      const state = JSON.parse(saved);
      this.totalProbes = state.totalProbes || 0;
      this.deviceManager.importDevices(state.devices || []);
      if (state.ssids) {
        this.deviceManager.importSSIDs(state.ssids);
      }
      this.updateStats();
    } catch (error) {
      console.error("Failed to load state from localStorage:", error);
    }
  }
}

// Initialize app when DOM is ready
document.addEventListener("DOMContentLoaded", () => {
  window.app = new App();
});
