/**
 * Probe Request Parser
 * Parses the serial protocol format: $PR,<timestamp>,<channel>,<rssi>,<mac>,<ssid>*<checksum>
 */

/**
 * Parse a single line of probe request data
 * @param {string} line - Raw serial line
 * @returns {Object|null} Parsed probe request or null if invalid
 */
export function parseProbeRequestLine(line) {
  // Trim whitespace
  const trimmed = line.trim();

  // Validate magic bytes
  if (!trimmed.startsWith("$PR,")) {
    return null;
  }

  // Find checksum delimiter
  const checksumIdx = trimmed.lastIndexOf("*");
  if (checksumIdx === -1) {
    return null;
  }

  // Extract received checksum
  const receivedChecksumStr = trimmed.substring(checksumIdx + 1).trim();
  const receivedChecksum = parseInt(receivedChecksumStr, 16);
  if (isNaN(receivedChecksum)) {
    return null;
  }

  // Calculate checksum over data portion (after $PR, before *)
  // XOR all bytes from position 4 (after $PR,) to checksumIdx
  // Must use UTF-8 bytes to match device-side checksum calculation
  const dataPortion = trimmed.substring(4, checksumIdx);
  const utf8Bytes = new TextEncoder().encode(dataPortion);
  let calculatedChecksum = 0;
  for (let i = 0; i < utf8Bytes.length; i++) {
    calculatedChecksum ^= utf8Bytes[i];
  }

  // Verify checksum
  if (calculatedChecksum !== receivedChecksum) {
    console.log(
      `[Parser] Checksum mismatch: expected ${receivedChecksum.toString(16).padStart(2, "0")}, got ${calculatedChecksum.toString(16).padStart(2, "0")} - line: ${trimmed}`,
    );
    return null;
  }

  // Parse fields (everything between $PR, and *)
  const data = trimmed.substring(4, checksumIdx);
  const parts = data.split(",");

  if (parts.length < 5) {
    return null;
  }

  const timestamp = parseInt(parts[0], 10);
  const channel = parseInt(parts[1], 10);
  const rssi = parseInt(parts[2], 10);
  const mac = parts[3].toUpperCase();
  const ssid = parts[4] || "";

  // Check for startup message: $PR,0,0,-127,00:00:00:00:00:00,SnifferStarted*00
  const isStartupMessage =
    timestamp === 0 &&
    channel === 0 &&
    rssi === -127 &&
    mac === "00:00:00:00:00:00" &&
    ssid === "SnifferStarted";

  return {
    timestamp,
    channel,
    rssi,
    mac,
    ssid,
    isStartupMessage,
  };
}

/**
 * Parse multiple lines of data
 * @param {string} data - Raw serial data
 * @returns {Array} Array of parsed probe requests
 */
/**
 * Parse multiple lines of data
 * @param {string} data - Raw serial data
 * @returns {Object} Object with probes array and startupMessage flag
 */
export function parseSerialData(data) {
  const probes = [];
  let hasStartupMessage = false;
  const lines = data.split("\n");

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const parsed = parseProbeRequestLine(trimmed);
    if (parsed) {
      if (parsed.isStartupMessage) {
        hasStartupMessage = true;
      } else {
        probes.push(parsed);
      }
    }
  }

  return { probes, hasStartupMessage };
}
