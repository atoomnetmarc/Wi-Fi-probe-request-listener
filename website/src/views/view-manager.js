/**
 * View Manager
 * Manages all registered views and handles view switching
 * Implements smooth transitions, performance optimization, error handling, and keyboard navigation
 */

const VIEW_STORAGE_KEY = "wifi-probe-visualizer-current-view";

export class ViewManager {
  /**
   * @param {HTMLElement} container - DOM element where views will be rendered
   * @param {DeviceManager} deviceManager - Device manager instance
   * @param {SSIDManager} ssidManager - SSID manager instance
   */
  constructor(container, deviceManager, ssidManager) {
    this.container = container;
    this.deviceManager = deviceManager;
    this.ssidManager = ssidManager;
    this.views = new Map(); // name -> { ViewClass, options, label, icon, description }
    this.currentView = null;
    this.currentViewName = null;
    this.onViewChangeCallback = null;
    this.lastUpdate = 0; // For performance throttling
    this.isSwitching = false; // Prevent concurrent view switches

    // Setup keyboard navigation
    this.setupKeyboardNavigation();
  }

  /**
   * Setup keyboard navigation shortcuts
   * Ctrl/Cmd + 1-9 for direct view selection
   * Escape to close dropdown
   */
  setupKeyboardNavigation() {
    document.addEventListener("keydown", (e) => {
      // Ctrl/Cmd + 1-9 for direct view selection
      if ((e.ctrlKey || e.metaKey) && e.key >= "1" && e.key <= "9") {
        e.preventDefault();
        const index = parseInt(e.key) - 1;
        const viewNames = Array.from(this.views.keys());
        if (viewNames[index]) {
          this.switchView(viewNames[index]);
        }
      }

      // Escape to close dropdown
      if (e.key === "Escape") {
        this.closeDropdown();
      }
    });
  }

  /**
   * Close the view selector dropdown
   */
  closeDropdown() {
    const dropdown = document.querySelector(".view-dropdown");
    const selector = document.querySelector(".view-selector");
    if (dropdown && selector) {
      dropdown.classList.remove("open");
      selector.classList.remove("open");
      const toggle = selector.querySelector(".view-selector-toggle");
      if (toggle) {
        toggle.setAttribute("aria-expanded", "false");
      }
    }
  }

  /**
   * Register a new view
   * @param {string} name - Unique identifier for the view
   * @param {typeof import('./base-view.js').BaseView} ViewClass - View class (must extend BaseView)
   * @param {Object} options - View options
   * @param {string} options.label - Display label for the view
   * @param {string} options.icon - Emoji icon for the view
   * @param {string} options.description - Short description of the view
   */
  registerView(name, ViewClass, options = {}) {
    this.views.set(name, {
      ViewClass,
      options,
      label: options.label || name,
      icon: options.icon || "📊",
      description: options.description || "",
    });
  }

  /**
   * Switch to a different view with smooth transitions
   * @param {string} name - Name of the view to switch to
   * @returns {Promise<void>}
   */
  async switchView(name) {
    // Don't switch if already on this view or if already switching
    if (this.currentViewName === name || this.isSwitching) {
      return;
    }

    this.isSwitching = true;

    try {
      // Fade out current view
      if (this.currentView) {
        this.container.style.opacity = "0";
        this.container.style.transition = "opacity 0.3s ease";

        // Wait for fade out
        await new Promise((resolve) => setTimeout(resolve, 300));

        try {
          this.currentView.destroy();
        } catch (error) {
          console.error(
            `Error destroying view '${this.currentViewName}':`,
            error,
          );
        }
        this.currentView = null;
      }

      // Clear container and show loading state
      this.container.innerHTML = `
        <div class="view-loading">
          <div class="loading-spinner"></div>
          <div class="loading-text">Laden...</div>
        </div>
      `;
      this.container.style.opacity = "1";

      // Get view configuration
      const viewConfig = this.views.get(name);
      if (!viewConfig) {
        console.error(
          `View '${name}' not found. Available views:`,
          Array.from(this.views.keys()),
        );
        this.showError(`View '${name}' not found`);
        return;
      }

      // Create new view instance
      this.currentView = new viewConfig.ViewClass(
        this.container,
        this.deviceManager,
        this.ssidManager,
        viewConfig.options,
      );

      // Initialize the view
      await this.currentView.init();
      this.currentViewName = name;

      // Fade in new view
      this.container.style.opacity = "0";
      requestAnimationFrame(() => {
        this.container.style.opacity = "1";
      });

      // Save to localStorage
      this.saveCurrentView(name);

      // Notify callback
      if (this.onViewChangeCallback) {
        this.onViewChangeCallback(name, viewConfig);
      }

      // Focus management for accessibility
      if (this.currentView && this.currentView.container) {
        this.currentView.container.setAttribute("tabindex", "0");
        this.currentView.container.focus();
      }
    } catch (error) {
      console.error(`Error initializing view '${name}':`, error);
      this.showError(`Cannot load view: ${error.message}`);

      // Fallback to mood-cloud view
      if (name !== "mood-cloud") {
        setTimeout(() => this.switchView("mood-cloud"), 2000);
      }
    } finally {
      this.isSwitching = false;
    }
  }

  /**
   * Show error message in container
   * @param {string} message - Error message to display
   */
  showError(message) {
    this.container.innerHTML = `
      <div class="view-error">
        <div class="error-icon">⚠️</div>
        <div class="error-message">
          <h3>Cannot load view</h3>
          <p>${message}</p>
          <button onclick="location.reload()" class="btn btn-primary">Reload</button>
        </div>
      </div>
    `;
    this.container.style.opacity = "1";
  }

  /**
   * Update the current view with new data
   * Throttled to max 30fps (~33ms interval) for performance
   * @param {Object} stats - Statistics object
   */
  update(stats) {
    // Throttle updates to max 30fps (~33ms interval)
    const now = performance.now();
    if (now - this.lastUpdate < 33) {
      return;
    }
    this.lastUpdate = now;

    if (this.currentView && this.currentView.update) {
      try {
        this.currentView.update(stats);
      } catch (error) {
        console.error(`Error updating view '${this.currentViewName}':`, error);
        // Don't crash - continue with next update
      }
    }
  }

  /**
   * Handle window resize for current view
   */
  onResize() {
    if (this.currentView && this.currentView.onResize) {
      try {
        this.currentView.onResize();
      } catch (error) {
        console.error(`Error resizing view '${this.currentViewName}':`, error);
      }
    }
  }

  /**
   * Handle individual probe request for current view
   * @param {Object} probe - Probe request data
   */
  onProbe(probe) {
    if (this.currentView && this.currentView.onProbe) {
      try {
        this.currentView.onProbe(probe);
      } catch (error) {
        console.error(
          `Error handling probe in view '${this.currentViewName}':`,
          error,
        );
      }
    }
  }

  /**
   * Destroy the view manager and current view
   */
  destroy() {
    if (this.currentView) {
      try {
        this.currentView.destroy();
      } catch (error) {
        console.error(
          `Error destroying view '${this.currentViewName}':`,
          error,
        );
      }
      this.currentView = null;
      this.currentViewName = null;
    }
    this.container.innerHTML = "";
  }

  /**
   * Get list of available views
   * @returns {Array<{name: string, label: string, icon: string, description: string}>}
   */
  getAvailableViews() {
    return Array.from(this.views.entries()).map(([name, config]) => ({
      name,
      label: config.label,
      icon: config.icon,
      description: config.description,
    }));
  }

  /**
   * Get current view name
   * @returns {string|null}
   */
  getCurrentView() {
    return this.currentViewName;
  }

  /**
   * Get saved view from localStorage
   * @returns {string|null}
   */
  getSavedView() {
    try {
      return localStorage.getItem(VIEW_STORAGE_KEY);
    } catch (error) {
      console.error("Failed to load saved view from localStorage:", error);
      return null;
    }
  }

  /**
   * Save current view to localStorage
   * @param {string} name - View name to save
   */
  saveCurrentView(name) {
    try {
      localStorage.setItem(VIEW_STORAGE_KEY, name);
    } catch (error) {
      console.error("Failed to save view to localStorage:", error);
    }
  }

  /**
   * Set callback for view changes
   * @param {Function} callback - Function called when view changes (name, viewConfig) => void
   */
  setOnViewChange(callback) {
    this.onViewChangeCallback = callback;
  }

  /**
   * Initialize with saved view or default
   * @param {string} defaultView - Default view name if no saved view
   * @returns {Promise<void>}
   */
  async initializeWithSavedView(defaultView) {
    const savedView = this.getSavedView();
    const viewToLoad =
      savedView && this.views.has(savedView) ? savedView : defaultView;
    await this.switchView(viewToLoad);
  }
}
