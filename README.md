# Wi-Fi Probe Request Listener

A combination of firmware for an ESP32-C3 that captures Wi-Fi probe requests and a web application for real-time visualization.

![](screenshot-tag-cloud.png)

## Features

- **ESP32-C3 firmware** — Captures Wi-Fi probe requests in promiscuous mode and streams them over USB serial
- **Real-time visualization** — Web interface with Server-Sent Events (SSE) for live updates
- **Multiple views** — Tag cloud, mood cloud, raw data, and SSID-based visualizations
- **Privacy & network analyzers** — Insights into devices, networks, and patterns
- **History tracking** — View probe request history over time
- **Multi-client support** — Multiple browsers can connect simultaneously

## Architecture

```
ESP32-C3 ──serial──▶ Node.js server ──SSE──▶ Browser clients
```

The ESP32-C3 captures Wi-Fi management frames, filters for probe requests, and outputs them via serial protocol (see [`serial_protocol.md`](serial_protocol.md)). The Node.js server reads the serial data and broadcasts it to connected browsers via SSE.

## Quick Start

### 1. Flash the firmware

Build and flash the ESP32-C3 firmware using PlatformIO:

```bash
cd firmware
pio run --target upload
```

See [`firmware/`](firmware/) for details.

### 2. Start the web server

```bash
cd website
npm install
npm start
```

See [`website/README.md`](website/README.md) for configuration options (custom serial port, baud rate, web port).

### 3. Open the visualization

Navigate to `http://localhost:3000` in your browser.

## Project Structure

```
├── firmware/              # ESP32-C3 firmware (PlatformIO / C++)
│   └── src/main.cpp       # Wi-Fi sniffer and serial output
├── website/               # Node.js web application
│   ├── server.js          # Express server with SSE
│   └── src/               # Application modules (renderers, analyzers)
├── serial_protocol.md     # Serial protocol specification
└── README.md
```

## Serial Protocol

Probe requests are transmitted as single-line frames:

```
$PR,<timestamp_ms>,<channel>,<rssi>,<mac>,<ssid>*<checksum>
```

See [`serial_protocol.md`](serial_protocol.md) for the full specification.

## License

[![License](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](https://opensource.org/licenses/Apache-2.0)
