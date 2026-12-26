# Wi-Fi Probe Request Visualizer website

This website visualizes Wi-Fi probe requests live. The server sends the data to several browsers at the same time with SSE (Server-Sent Events).

## Setup

```bash
npm install
```

## Running

```bash
# Auto-detect serial port (VID:PID based), port 3000
npm start

# Custom serial port
SERIAL_PORT=/dev/ttyACM0 npm start

# Custom baud rate
BAUD_RATE=921600 npm start

# Custom web port
PORT=8080 npm start

# Combined
SERIAL_PORT=/dev/ttyACM0 BAUD_RATE=921600 PORT=8080 npm start
```

### Auto-Detect

By default, the server finds ESP32 devices by their USB vendor and product ID (VID:PID `303a:1001`). If it finds no device, it retries every 5 seconds. After a USB disconnect, the server reconnects automatically when the device is available again.

### Supported USB Devices

To support other devices, add their VID:PID to the `USB_DEVICES` array in [`server.js`](server.js):

```javascript
const USB_DEVICES = [
  { vendorId: "303a", productId: "1001", name: "Espressif ESP32" },
  // { vendorId: "0403", productId: "6001", name: "FTDI Serial" },
];
```

## Demo Mode

Use `--demo` to run the visualizer with fake data. This is useful for screenshots or demonstrations, because it does not leak real SSIDs.

```bash
# Run with demo data
node server.js --demo

# Combined with other options
PORT=8080 node server.js --demo
```

**Demo mode features:**

- 20 creative fake SSIDs (e.g., "Pretty Fly for a WiFi", "404 Network Not Found")
- ~1 probe per second with a random SSID
- ~4 probes per second without SSID (hidden networks)
- The serial port is disabled
- The MAC address, channel and RSSI are random. Every line has a valid checksum

## Usage

1. Start the server: `npm start`
2. Open `http://localhost:3000` or `http://<your-ip>:3000` in your browser

Several clients can connect at the same time.

## Dev mode (auto-restart on changes)

```bash
npm run dev
```

## Finding your serial port

```bash
# Linux
ls /dev/ttyUSB* /dev/ttyACM*

# macOS
ls /dev/cu.usbserial* /dev/cu.usbmodem*
```

## Network access

The server listens on all network interfaces (`::`, IPv6 and IPv4). Other devices on your network can connect to your computer's IP address.

## Visualizations

The application has these views:

1. **Mood Cloud** - 3D word cloud of SSIDs
2. **Tag Cloud** - Drifting tags of SSIDs. You can drag the tags

An SSID disappears from the views and the header counters 5 minutes after its last probe request. The total probe count stays.

### View Selection

Click the view selector in the header to switch between views. The browser remembers your choice in localStorage.

### Keyboard Shortcuts

- **Ctrl/Cmd + 1**: Select Mood Cloud
- **Ctrl/Cmd + 2**: Select Tag Cloud
- **Escape**: Close the view selector dropdown

## Features

### Smooth Transitions

- Smooth transitions between views (300ms fade)
- Loading indicator during view initialization

### Performance

- Views receive new data at most 30 times per second. Animations run at the refresh rate of the browser
- A view updates only when it is visible
- `destroy()` frees the memory of a view

### Mobile Responsive

- Touch-friendly view selector
- Responsive layout for all views
- Breakpoints: Mobile (max 600px), Tablet (601-1024px), Desktop (1025px+)

### Accessibility

- ARIA labels on view selector
- Keyboard navigation
- Skip link to main content
- Focus management during view switch
- Sufficient color contrast (WCAG AA)

### Error Handling

- User-friendly error messages
- Falls back to the Mood Cloud view on errors
- Graceful degradation

[![License](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](https://opensource.org/licenses/Apache-2.0)
