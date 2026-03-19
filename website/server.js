/**
 * Wi-Fi Probe Request Visualizer - Server
 * Opens serial port, serves static files, and broadcasts data via SSE
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

// --- Path Setup ---
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// --- Dependencies (dynamic import for preflight check) ---
let express, SerialPort, os;

try {
  [express, SerialPort, os] = await Promise.all([
    import("express"),
    import("serialport"),
    import("os"),
  ]);
  express = express.default;
  SerialPort = SerialPort.SerialPort;
} catch (err) {
  console.error(`
╔════════════════════════════════════════════════════════════════════╗
║                        MISSING DEPENDENCIES                        ║
╠════════════════════════════════════════════════════════════════════╣
║                                                                    ║
║   Required npm packages are not installed.                         ║
║                                                                    ║
║   Please run:                                                      ║
║                                                                    ║
║       npm install                                                  ║
║                                                                    ║
╚════════════════════════════════════════════════════════════════════╝
`);
  process.exit(1);
}

// --- Config ---
const PORT = process.env.PORT || 3000;
const SERIAL_PORT = process.env.SERIAL_PORT || null; // null = auto-detect
const BAUD_RATE = parseInt(process.env.BAUD_RATE || "115200", 10);
const DEBUG = process.argv.includes("--debug");
const DEMO = process.argv.includes("--demo");

// --- USB Auto-Detect ---
const USB_DEVICES = [
  { vendorId: "303a", productId: "1001", name: "Espressif ESP32" },
  // Add more devices here, e.g.:
  // { vendorId: "0403", productId: "6001", name: "FTDI Serial" },
];

/**
 * Auto-detect serial port by USB VID:PID
 * @returns {Promise<string|null>} Path to first matching port, or null
 */
async function autoDetectSerialPort() {
  const ports = await SerialPort.list();
  for (const port of ports) {
    for (const device of USB_DEVICES) {
      if (
        port.vendorId === device.vendorId &&
        port.productId === device.productId
      ) {
        console.log(
          `[AutoDetect] Found ${port.path} (${device.name} VID:${port.vendorId} PID:${port.productId})`,
        );
        return port.path;
      }
    }
  }
  return null;
}

// --- Demo Mode: Fake SSIDs ---
const DEMO_SSIDS = [
  "Pretty Fly for a WiFi",
  "Tell My WiFi Love Her",
  "No Internet Here",
  "WiFi of Doom",
  "The Secret Bunker",
  "Loading...",
  "Searching...",
  "Connected",
  "Free Virus Download",
  "Virus Distribution Center",
  "Definitely Not a Honeypot",
  "Click Here for Cookies",
  "404 Network Not Found",
  "Buffering...",
  "Please Wait",
  "Connection Timeout",
  "Access Denied",
  "Unauthorized Access",
  "Security Breach Detected",
  "System Failure",
];

// --- Demo Mode: Random MAC address generator ---
function generateRandomMAC() {
  const hex = "0123456789ABCDEF";
  let mac = "";
  for (let i = 0; i < 6; i++) {
    if (i > 0) mac += ":";
    mac += hex[Math.floor(Math.random() * 16)];
    mac += hex[Math.floor(Math.random() * 16)];
  }
  return mac;
}

// --- Demo Mode: Generate fake probe request line ---
function generateDemoProbe(withSSID = true) {
  const timestamp = Date.now();
  const channel = Math.floor(Math.random() * 13) + 1; // Channels 1-13
  const rssi = Math.floor(Math.random() * 60) - 90; // RSSI between -90 and -30
  const mac = generateRandomMAC();
  const ssid = withSSID
    ? DEMO_SSIDS[Math.floor(Math.random() * DEMO_SSIDS.length)]
    : "";

  // Build data portion for checksum
  const dataPortion = `${timestamp},${channel},${rssi},${mac},${ssid}`;

  // Calculate XOR checksum
  const utf8Bytes = new TextEncoder().encode(dataPortion);
  let checksum = 0;
  for (let i = 0; i < utf8Bytes.length; i++) {
    checksum ^= utf8Bytes[i];
  }

  // Format: $PR,<timestamp>,<channel>,<rssi>,<mac>,<ssid>*<checksum>
  return `$PR,${dataPortion}*${checksum.toString(16).toUpperCase().padStart(2, "0")}\n`;
}

// --- Demo Mode: Start generating fake probes ---
let demoIntervalSSID = null;
let demoIntervalHidden = null;

function startDemoMode() {
  console.log("[Demo] Starting demo mode with fake SSIDs...");

  // Generate 1 probe with SSID per second
  demoIntervalSSID = setInterval(() => {
    const probe = generateDemoProbe(true);
    broadcast("data", { line: probe });
  }, 1000);

  // Generate 4 probes without SSID (hidden) per second (every 250ms)
  demoIntervalHidden = setInterval(() => {
    const probe = generateDemoProbe(false);
    broadcast("data", { line: probe });
  }, 250);

  // Broadcast demo mode status
  broadcast("status", { connected: true, demo: true });
}

function stopDemoMode() {
  if (demoIntervalSSID) {
    clearInterval(demoIntervalSSID);
    demoIntervalSSID = null;
  }
  if (demoIntervalHidden) {
    clearInterval(demoIntervalHidden);
    demoIntervalHidden = null;
  }
}

// --- Express Setup ---
const app = express();
app.use(express.static(__dirname));

// --- SSE Clients ---
const clients = new Set();

function broadcast(event, data) {
  const message = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) {
    res.write(message);
  }
}

// --- SSE Endpoint ---
app.get("/events", (req, res) => {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
    "Access-Control-Allow-Origin": "*",
  });

  // Send initial connection event
  res.write("event: connected\ndata: {}\n\n");

  clients.add(res);

  const ip = req.headers["x-forwarded-for"] || req.socket.remoteAddress;
  const ua = req.headers["user-agent"] || "unknown";
  console.log(`[SSE] Client connected: ${ip} | ${ua} (${clients.size} total)`);

  req.on("close", () => {
    clients.delete(res);
    console.log(`[SSE] Client disconnected: ${ip} (${clients.size} total)`);
  });
});

// --- Serial Port ---
let serialPort = null;
let lineBuffer = "";
const decoder = new TextDecoder("utf-8", { fatal: false });

function processSerialData(text) {
  lineBuffer += text;

  let newlineIndex;
  while ((newlineIndex = lineBuffer.indexOf("\n")) !== -1) {
    const line = lineBuffer.substring(0, newlineIndex + 1);
    lineBuffer = lineBuffer.substring(newlineIndex + 1);

    // Debug: print SSID and hex representation
    if (DEBUG) {
      debugSSID(line.trim());
    }

    // Send raw line to clients - parsing happens client-side
    broadcast("data", { line });
  }
}

/**
 * Debug helper: extract and print SSID with hex representation
 * @param {string} line - Raw serial line
 */
function debugSSID(line) {
  // Only process probe request lines
  if (!line.startsWith("$PR,")) return;

  // Find checksum delimiter
  const checksumIdx = line.lastIndexOf("*");
  if (checksumIdx === -1) return;

  // Parse fields (everything between $PR, and *)
  const data = line.substring(4, checksumIdx);
  const parts = data.split(",");

  if (parts.length < 5) return;

  const mac = parts[3] || "unknown";
  const ssid = parts[4] || "";

  // Skip empty SSIDs (hidden networks)
  if (!ssid) return;

  // Convert SSID to hex representation
  const hex = Array.from(ssid)
    .map((char) => {
      const codePoint = char.codePointAt(0);
      return "U+" + codePoint.toString(16).toUpperCase().padStart(4, "0");
    })
    .join(" ");

  const utf8Hex = Buffer.from(ssid, "utf8")
    .toString("hex")
    .toUpperCase()
    .match(/.{2}/g)
    .join(" ");

  console.log(
    `[DEBUG] MAC: ${mac} | SSID: "${ssid}" | Unicode: ${hex} | UTF-8: ${utf8Hex}`,
  );
  console.log(`[DEBUG] Raw: ${line}`);
}

let isReconnecting = false;

function openSerial(portPath, baudRate) {
  console.log(`[Serial] Opening ${portPath} @ ${baudRate} baud...`);

  serialPort = new SerialPort({
    path: portPath,
    baudRate,
    dataBits: 8,
    parity: "none",
    stopBits: 1,
    autoOpen: false,
  });

  serialPort.on("open", () => {
    console.log("[Serial] Port opened");
    lineBuffer = "";
    isReconnecting = false;
    broadcast("status", { connected: true, port: portPath });
  });

  serialPort.on("error", (err) => {
    console.error("[Serial] Error:", err.message);
    broadcast("status", { connected: false, error: err.message });
  });

  serialPort.on("close", () => {
    console.log("[Serial] Port closed");
    lineBuffer = "";
    broadcast("status", { connected: false });

    // Auto-reconnect every 5 seconds for transient USB disconnects
    if (!isReconnecting) {
      isReconnecting = true;
      console.log("[Serial] Reconnecting in 5 seconds...");
      setTimeout(async () => {
        if (isReconnecting) {
          // Re-detect port if no specific port was configured
          const resolvedPath = portPath || (await autoDetectSerialPort());
          if (resolvedPath) {
            openSerial(resolvedPath, baudRate);
          } else {
            console.log("[Serial] No device found, retrying in 5 seconds...");
            isReconnecting = false; // Reset so we can try auto-detect again
            setTimeout(() => {
              if (isReconnecting === false) isReconnecting = true;
            }, 5000);
          }
        }
      }, 5000);
    }
  });

  serialPort.on("data", (chunk) => {
    const text = decoder.decode(chunk, { stream: true });
    processSerialData(text);
  });

  serialPort.open((err) => {
    if (err) {
      console.error("[Serial] Failed to open:", err.message);
      console.log("[Serial] Retrying in 5 seconds...");
      setTimeout(() => openSerial(portPath, baudRate), 5000);
    }
  });
}

// --- Start Server ---
app.listen(PORT, "::", () => {
  console.log(`\n🚀 Wi-Fi Probe Visualizer Server`);
  console.log(`   http://localhost:${PORT}`);

  // Show all network interfaces
  const interfaces = os.networkInterfaces();
  for (const [name, addrs] of Object.entries(interfaces)) {
    for (const addr of addrs) {
      if (addr.family === "IPv4" && !addr.internal) {
        console.log(`   http://${addr.address}:${PORT} (${name})`);
      } else if (addr.family === "IPv6" && !addr.internal) {
        console.log(`   http://[${addr.address}]:${PORT} (${name})`);
      }
    }
  }
  console.log();
  console.log(`   Demo: ${DEMO ? "ON (--demo)" : "OFF"}`);
  console.log(`   Debug: ${DEBUG ? "ON (--debug)" : "OFF"}`);
  console.log(`   Env: SERIAL_PORT, BAUD_RATE, PORT\n`);

  if (DEMO) {
    console.log(`   [Demo] Using ${DEMO_SSIDS.length} fake SSIDs`);
    console.log(`   [Demo] Generating ~1 probe/sec with SSID`);
    console.log(`   [Demo] Generating ~4 probes/sec hidden (no SSID)\n`);
    startDemoMode();
  } else {
    console.log(`   Serial: auto-detect @ ${BAUD_RATE} baud\n`);
    (async () => {
      const portPath = SERIAL_PORT || (await autoDetectSerialPort());
      if (portPath) {
        openSerial(portPath, BAUD_RATE);
      } else {
        console.log("[Serial] No device found, will retry in 5 seconds...");
        setTimeout(() => {
          (async () => {
            const retryPath = await autoDetectSerialPort();
            if (retryPath) {
              openSerial(retryPath, BAUD_RATE);
            } else {
              console.log("[Serial] Still no device found, retrying...");
            }
          })();
        }, 5000);
      }
    })();
  }
});
