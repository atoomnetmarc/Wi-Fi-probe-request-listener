# Wi-Fi Probe Request Serial Protocol

## Overview

This document describes the serial output format used by the ESP32 Wi-Fi sniffer for live probe request streaming over USB Serial / WebUSB.

## Connection Details

- **Baud rate:** 115200
- **Data bits:** 8
- **Parity:** None
- **Stop bits:** 1
- **Flow control:** None

## Frame Format

Each probe request is sent as a single line with the following format:

```
$PR,<timestamp_ms>,<channel>,<rssi>,<mac>,<ssid>*<checksum>\n
```

### Field Description

| Index | Field     | Type   | Description                                | Example             |
| ----- | --------- | ------ | ------------------------------------------ | ------------------- |
| 0     | Magic     | String | Frame identifier (always `$PR`)            | `$PR`               |
| 1     | Timestamp | UInt32 | Milliseconds since ESP32 startup           | `1234567`           |
| 2     | Channel   | UInt8  | Wi-Fi channel                              | `1`                 |
| 3     | RSSI      | Int8   | Signal strength in dBm                     | `-45`               |
| 4     | MAC       | String | Sender MAC address (AA:BB:CC:DD:EE:FF)     | `AA:BB:CC:DD:EE:FF` |
| 5     | SSID      | String | Requested SSID (empty for hidden networks) | `MyNetwork`         |
| 6     | Checksum  | Hex    | XOR checksum (2 hex digits)                | `7F`                |

### Checksum Calculation

The checksum is calculated as the XOR of all bytes from the first `,` after `$PR` up to and including the last character of the SSID (before the `*`).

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
  // XOR all characters from position 4 (after $PR,) to checksumIdx
  let calculatedChecksum = 0;
  for (let i = 4; i < checksumIdx; i++) {
    calculatedChecksum ^= line.charCodeAt(i);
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
    ssid: parts[4] || "", // Empty string for hidden networks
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
$PR,1234567,1,-45,AA:BB:CC:DD:EE:FF,MyNetwork*7F
$PR,1234568,6,-52,11:22:33:44:55:66,*3A
$PR,1234569,11,-38,FF:EE:DD:CC:BB:AA,HomeWiFi*1B
$PR,1234700,1,-61,12:34:56:78:9A:BC,*2F
```

## Special Messages

### Startup Message

When the device starts, it sends:

```
$PR,0,0,-127,00:00:00:00:00:00,SnifferStarted*00
```

This indicates the sniffer is ready and listening.

### Error Handling

- **Invalid magic bytes:** Line is ignored
- **Checksum mismatch:** Line is ignored (possible serial noise)
- **Malformed line:** Line is ignored

## Channel Information

The sniffer scans on 2.4GHz channel 6:

| Channel | Frequency |
| ------- | --------- |
| 6       | 2437 MHz  |

## Performance Notes

- Each probe request triggers an immediate serial write (no buffering)
- The ESP32 UART FIFO is 128 bytes, so small frames like these won't block
- For high-traffic environments, consider filtering by MAC or SSID in the browser

[![License](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](https://opensource.org/licenses/Apache-2.0)
