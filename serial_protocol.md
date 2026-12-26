# Wi-Fi Probe Request Serial Protocol

## Overview

This document describes the format in which the ESP32 Wi-Fi sniffer streams live probe requests over USB serial.

## Connection Details

- **Baud rate:** 115200
- **Data bits:** 8
- **Parity:** None
- **Stop bits:** 1
- **Flow control:** None

## Frame Format

The sniffer sends each probe request as a single line:

```
$PR,<timestamp_ms>,<channel>,<rssi>,<mac>,<ssid>*<checksum>\n
```

### Field Description

| Index | Field     | Type   | Description                                | Example             |
| ----- | --------- | ------ | ------------------------------------------ | ------------------- |
| 0     | Magic     | String | Frame identifier (always `$PR`)            | `$PR`               |
| 1     | Timestamp | UInt32 | Milliseconds since ESP32 startup           | `1234567`           |
| 2     | Channel   | UInt8  | Wi-Fi channel                              | `6`                 |
| 3     | RSSI      | Int8   | Signal strength in dBm                     | `-45`               |
| 4     | MAC       | String | Sender MAC address (AA:BB:CC:DD:EE:FF)     | `AA:BB:CC:DD:EE:FF` |
| 5     | SSID      | String | Requested SSID (empty for hidden networks) | `MyNetwork`         |
| 6     | Checksum  | Hex    | XOR checksum (2 hex digits)                | `7A`                |

The SSID is the last field. The firmware does not escape it, so it can contain `,` and `*`. Everything between the fourth comma after `$PR,` and the last `*` in the line is the SSID. The firmware replaces a carriage return or a newline in the SSID with `?`, because a line break ends the frame.

### Checksum Calculation

The checksum is the XOR of all UTF-8 bytes from the first digit of the timestamp (directly after `$PR,`) up to and including the last character of the SSID (before the `*`).

**JavaScript parsing example:**

```javascript
function parseProbeRequestLine(line) {
  // Validate magic bytes
  if (!line.startsWith("$PR,")) {
    return null;
  }

  // Find checksum delimiter
  const checksumIdx = line.lastIndexOf("*");
  if (checksumIdx === -1) {
    return null;
  }

  // Extract received checksum
  const receivedChecksumStr = line.substring(checksumIdx + 1).trim();
  const receivedChecksum = parseInt(receivedChecksumStr, 16);

  // Calculate checksum over data portion (after $PR, before *)
  // XOR all UTF-8 bytes from position 4 (after $PR,) to checksumIdx
  let calculatedChecksum = 0;
  for (const byte of new TextEncoder().encode(line.substring(4, checksumIdx))) {
    calculatedChecksum ^= byte;
  }

  // Verify checksum
  if (calculatedChecksum !== receivedChecksum) {
    console.error(
      `Checksum mismatch: expected ${receivedChecksum.toString(16)}, got ${calculatedChecksum.toString(16)}`,
    );
    return null;
  }

  // Parse fields (everything between $PR, and *)
  const data = line.substring(4, checksumIdx);
  const parts = data.split(",");

  if (parts.length < 5) {
    return null;
  }

  return {
    timestamp: parseInt(parts[0], 10),
    channel: parseInt(parts[1], 10),
    rssi: parseInt(parts[2], 10),
    mac: parts[3],
    ssid: parts.slice(4).join(","), // Can contain commas. Empty string for hidden networks
  };
}

// Usage with serial port
serial.on("data", (data) => {
  const lines = data.split("\n");
  for (const line of lines) {
    const parsed = parseProbeRequestLine(line.trim());
    if (parsed) {
      console.log("Probe Request:", parsed);
      // Process the probe request...
    }
  }
});
```

### Example Output

```
$PR,1234567,6,-45,AA:BB:CC:DD:EE:FF,MyNetwork*7A
$PR,1234568,6,-52,11:22:33:44:55:66,*19
$PR,1234569,6,-38,FF:EE:DD:CC:BB:AA,HomeWiFi*2A
$PR,1234700,6,-61,12:34:56:78:9A:BC,*64
```

## Special Messages

### Startup Message

When the device starts, it sends two lines that begin with `#`:

```
# WiFi Probe Request Listener Started
# Format: $PR,timestamp_ms,channel,rssi,mac,ssid*checksum
```

This means that the sniffer is ready and listening. The website shows a notification when it receives the first line. The lines do not start with `$PR,`, so they are not probe requests.

### Error Handling

The receiver ignores a line in these cases:

- **Invalid magic bytes**
- **Checksum mismatch** (possible serial noise)
- **Malformed line**

## Channel Information

The sniffer listens only on 2.4GHz channel 6. It does not hop between channels:

| Channel | Frequency |
| ------- | --------- |
| 6       | 2437 MHz  |

## Performance Notes

- Each probe request triggers an immediate serial write
- On the default board (ESP32-C3 SuperMini), the serial data goes through the built-in USB serial of the chip, not through a UART
- If there is a lot of traffic, consider filtering by MAC or SSID in the browser

[![License](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](https://opensource.org/licenses/Apache-2.0)
