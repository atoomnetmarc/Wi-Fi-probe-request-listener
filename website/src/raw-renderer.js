/**
 * Raw Data Renderer
 * Displays the raw serial data stream
 */

export class RawDataRenderer {
  /**
   * @param {string} containerId - ID of the container element
   * @param {number} maxLines - Maximum number of lines to keep (default: 30)
   */
  constructor(containerId, maxLines = 30) {
    this.container = document.getElementById(containerId);
    this.maxLines = maxLines;
    this.lineElements = [];
  }

  /**
   * Add raw serial data to the display
   * @param {string} rawData - Raw serial text data
   */
  addRawData(rawData) {
    const now = new Date();
    const timestamp = now.toLocaleTimeString();

    // Split by newlines and add each line
    const lines = rawData.split("\n").filter((line) => line.trim());

    for (const line of lines) {
      const lineEl = document.createElement("div");
      lineEl.className = "raw-line";
      lineEl.innerHTML = `
        <span class="raw-timestamp">[${timestamp}]</span>
        <span class="raw-data">${this.escapeHtml(line)}</span>
      `;

      this.container.prepend(lineEl);
      this.lineElements.push(lineEl);

      if (this.lineElements.length > this.maxLines) {
        const oldLine = this.lineElements.shift();
        oldLine.remove();
      }
    }
  }

  /**
   * Escape HTML special characters
   * @param {string} text - Text to escape
   * @returns {string} Escaped text
   */
  escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
  }

  /**
   * Clear all lines
   */
  clear() {
    this.container.innerHTML = "";
    this.lineElements = [];
  }
}
