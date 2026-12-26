#include <Arduino.h>
#include <WiFi.h>
#include <esp_wifi.h>

// Configuration
#define SERIAL_BAUDRATE 115200
#define WIFI_CHANNEL    6

// Calculate XOR checksum over data string
uint8_t calculateChecksum(const char *data, size_t length) {
    uint8_t checksum = 0;
    for (size_t i = 0; i < length; i++) {
        checksum ^= data[i];
    }
    return checksum;
}

// WiFi management frame header structure
typedef struct {
    struct {
        uint8_t protocolVersion : 2;
        uint8_t type : 2;
        uint8_t subType : 4;
        uint8_t toDS : 1;
        uint8_t fromDS : 1;
        uint8_t moreFragments : 1;
        uint8_t retry : 1;
        uint8_t powerManagement : 1;
        uint8_t moreData : 1;
        uint8_t protectedFrame : 1;
        uint8_t HTCorder : 1;
    } frameControl;
    uint16_t duration;
    uint8_t destinationAddress[6];
    uint8_t sourceAddress[6];
    uint8_t bssid[6];
    uint16_t sequenceControl;
    uint8_t frameBody[];
} __attribute__((packed)) WifiManagementHeader;

// Packet handler callback for WiFi sniffer
void packetHandler(void *buf, wifi_promiscuous_pkt_type_t type) {
    if (type != WIFI_PKT_MGMT) {
        return;
    }

    const wifi_promiscuous_pkt_t *packet = (wifi_promiscuous_pkt_t *)buf;

    // Basic length check
    if (packet->rx_ctrl.sig_len < sizeof(WifiManagementHeader)) {
        return;
    }

    const WifiManagementHeader *wmh = (const WifiManagementHeader *)packet->payload;

    // Check if this is a probe request (subtype 4)
    if (wmh->frameControl.subType == 4) {
        // Parse SSID from probe request
        char ssid[33] = {0};
        bool ssidFound = false;

        int16_t length = packet->rx_ctrl.sig_len - sizeof(WifiManagementHeader);
        if (length > 0) {
            const uint8_t *elemPtr = wmh->frameBody;
            while (length > 1) {
                uint8_t id = elemPtr[0];
                uint8_t sz = elemPtr[1];
                if (id == 0 && sz > 0 && sz < 33) { // SSID element
                    memcpy(ssid, elemPtr + 2, sz);
                    ssid[sz] = '\0';
                    // A line break would split the frame
                    for (char *c = ssid; (c = strpbrk(c, "\r\n")) != nullptr;) {
                        *c = '?';
                    }
                    ssidFound = true;
                    break;
                }
                int16_t elemSize = sz + 2;
                if (elemSize > length) {
                    break;
                }
                length -= elemSize;
                elemPtr += elemSize;
            }
        }

        // Format MAC address
        char macStr[18];
        snprintf(macStr, sizeof(macStr), "%02X:%02X:%02X:%02X:%02X:%02X",
                 wmh->sourceAddress[0], wmh->sourceAddress[1], wmh->sourceAddress[2],
                 wmh->sourceAddress[3], wmh->sourceAddress[4], wmh->sourceAddress[5]);

        // Build data string: timestamp,channel,rssi,mac,ssid
        char dataStr[128];
        snprintf(dataStr, sizeof(dataStr), "%lu,%d,%d,%s,%s",
                 millis(),
                 packet->rx_ctrl.channel,
                 packet->rx_ctrl.rssi,
                 macStr,
                 ssidFound ? ssid : "");

        // Calculate checksum over data portion (after $PR, before *)
        uint8_t checksum = calculateChecksum(dataStr, strlen(dataStr));

        // Print probe request in protocol format: $PR,<data>*<checksum>
        Serial.printf("$PR,%s*%02X\n", dataStr, checksum);
    }
}

void setup() {
    // Initialize serial
    Serial.begin(SERIAL_BAUDRATE);
    while (!Serial) {
        delay(10);
    }

    // Initialize WiFi in promiscuous mode
    WiFi.mode(WIFI_STA);
    WiFi.disconnect();
    delay(100);

    // Set promiscuous mode
    esp_wifi_set_promiscuous(true);
    esp_wifi_set_promiscuous_rx_cb(&packetHandler);

    // Set channel to 6
    esp_wifi_set_channel(WIFI_CHANNEL, WIFI_SECOND_CHAN_NONE);

    // Print startup message
    Serial.println("# WiFi Probe Request Listener Started");
    Serial.println("# Format: $PR,timestamp_ms,channel,rssi,mac,ssid*checksum");
}

void loop() {
    // No channel hopping - stay on channel 6
    // No delay needed - packet handler runs asynchronously
}