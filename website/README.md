# Wi-Fi Probe Request Visualizer website

Multi-client visualizer with SSE (Server-Sent Events).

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

By default, the server auto-detects ESP32 devices via USB VID:PID (`303a:1001`). If no device is found, it retries every 5 seconds. After a USB disconnect, the server will automatically reconnect when the device becomes available again.

### Supported USB Devices

Add devices to the `USB_DEVICES` array in [`server.js`](server.js) to support additional VID:PID combinations:

```javascript
const USB_DEVICES = [
  { vendorId: "303a", productId: "1001", name: "Espressif ESP32" },
  // { vendorId: "0403", productId: "6001", name: "FTDI Serial" },
];
```

## Demo Mode

Use `--demo` to run the visualizer with fake data. This is useful for screenshots or demonstrations without leaking real SSIDs.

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
- Serial port is disabled when demo mode is active
- All probe data is randomly generated with valid checksums

## Usage

1. Start server: `npm start`
2. Open browser: `http://localhost:3000` or `http://<your-ip>:3000`
3. Multiple clients can connect simultaneously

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

The server listens on all network interfaces (`0.0.0.0`). Other devices on your network can connect using your computer's IP address.

## Visualizations

The application supports multiple visualization views:

1. **Mood Cloud** - 3D word cloud of SSIDs
2. **Invisible Signals** - Real-time counters
3. **Wi-Fi Heartbeat** - Pulsation animation
4. **Digital Echoes** - Ripple effects
5. **Privacy Awareness** - Privacy dashboard
6. **Digital Footprint** - Today's timeline
7. **Signal Strength Landscape** - 3D landscape
8. **Network Neighborhood** - Connection map
9. **Network DNA** - Spiral visualization

### View Selection

Click on the view selector in the header to switch between visualizations.
The selected view is saved in localStorage.

### Keyboard Shortcuts

- **Ctrl/Cmd + 1-9**: Direct view selection (1 = Mood Cloud, 2 = Invisible Signals, etc.)
- **Escape**: Close the view selector dropdown

## Features

### Smooth Transitions

- Smooth transitions between views (300ms fade)
- Loading indicator during view initialization

### Performance

- Updates throttled to max 30fps
- Only update when view is visible
- Memory management in destroy()

### Mobile Responsive

- Touch-friendly view selector
- Responsive layout for all views
- Breakpoints: Mobile (max 600px), Tablet (601-1024px), Desktop (1024px+)

### Accessibility

- ARIA labels on view selector
- Keyboard navigation
- Skip link to main content
- Focus management during view switch
- Sufficient color contrast (WCAG AA)

### Error Handling

- User-friendly error messages
- Fallback to Mood Cloud view on errors
- Graceful degradation

[![License](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](https://opensource.org/licenses/Apache-2.0)
