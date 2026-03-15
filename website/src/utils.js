/**
 * Shared Utility Functions
 * Common functions used across multiple renderers
 */

// Time constants
export const ONE_SECOND = 1000;
export const TEN_SECONDS = 10 * ONE_SECOND;
export const ONE_MINUTE = 60 * ONE_SECOND;
export const FIVE_MINUTES = 5 * ONE_MINUTE;

// RSSI thresholds
export const RSSI_EXCELLENT = -50;
export const RSSI_GOOD = -65;
export const RSSI_FAIR = -80;

// RSSI normalization range
export const RSSI_MIN = -100;
export const RSSI_MAX = -30;
export const RSSI_RANGE = RSSI_MAX - RSSI_MIN; // 70

// Sparkline dimensions
export const SPARKLINE_WIDTH = 120;
export const SPARKLINE_HEIGHT = 30;
export const SPARKLINE_DURATION = ONE_MINUTE;

/**
 * Get CSS class based on RSSI value
 * @param {number} rssi - Signal strength in dBm
 * @returns {string} CSS class name
 */
export function getRSSIClass(rssi) {
  if (rssi >= RSSI_EXCELLENT) return "rssi-excellent";
  if (rssi >= RSSI_GOOD) return "rssi-good";
  if (rssi >= RSSI_FAIR) return "rssi-fair";
  return "rssi-weak";
}

/**
 * Get color based on RSSI value (CSS variable or hex)
 * @param {number} rssi - Signal strength in dBm
 * @returns {string} CSS color value
 */
export function getRSSIColor(rssi) {
  if (rssi >= RSSI_EXCELLENT) return "var(--accent-cyan)";
  if (rssi >= RSSI_GOOD) return "#4ade80";
  if (rssi >= RSSI_FAIR) return "#fbbf24";
  return "var(--accent-orange)";
}

/**
 * Create an SVG sparkline for RSSI history
 * @param {Array} rssiHistory - Array of {time, rssi} objects
 * @returns {string} SVG string
 */
export function createSparkline(rssiHistory) {
  const emptySparkline = `<svg class="rssi-sparkline" viewBox="0 0 ${SPARKLINE_WIDTH} ${SPARKLINE_HEIGHT}"><line x1="0" y1="15" x2="${SPARKLINE_WIDTH}" y2="15" stroke="var(--text-dim)" stroke-width="1" stroke-dasharray="4 2" opacity="0.3"/></svg>`;

  if (!rssiHistory || rssiHistory.length < 2) {
    return emptySparkline;
  }

  const now = Date.now();

  // Filter to last 60 seconds and normalize
  const data = rssiHistory
    .filter((d) => now - d.time <= SPARKLINE_DURATION)
    .map((d) => ({
      x:
        SPARKLINE_WIDTH -
        ((now - d.time) / SPARKLINE_DURATION) * SPARKLINE_WIDTH,
      y:
        SPARKLINE_HEIGHT -
        ((d.rssi - RSSI_MIN) / RSSI_RANGE) * SPARKLINE_HEIGHT,
    }));

  if (data.length < 2) {
    return emptySparkline;
  }

  // Create path
  let path = `M ${data[0].x} ${data[0].y}`;
  for (let i = 1; i < data.length; i++) {
    path += ` L ${data[i].x} ${data[i].y}`;
  }

  // Get color based on latest RSSI
  const latestRssi = rssiHistory[rssiHistory.length - 1].rssi;
  const color = getRSSIColor(latestRssi);

  return `<svg class="rssi-sparkline" viewBox="0 0 ${SPARKLINE_WIDTH} ${SPARKLINE_HEIGHT}">
    <line x1="0" y1="15" x2="${SPARKLINE_WIDTH}" y2="15" stroke="var(--text-dim)" stroke-width="1" stroke-dasharray="4 2" opacity="0.3"/>
    <path d="${path}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
}
