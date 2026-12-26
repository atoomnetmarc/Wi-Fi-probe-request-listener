/**
 * SSE Client for receiving probe data from server
 * Lets several browsers receive the data at the same time
 */

export class SSEClient {
  constructor() {
    this.eventSource = null;
    this.connected = false;
    this.onDataCallback = null;
    this.onConnectCallback = null;
    this.onDisconnectCallback = null;
  }

  /**
   * Connect to SSE endpoint
   * @returns {Promise<boolean>}
   */
  async connect() {
    return new Promise((resolve, reject) => {
      try {
        this.eventSource = new EventSource("/events");

        this.eventSource.addEventListener("connected", () => {
          console.log("[SSE] Connected to server");
          this.connected = true;
          if (this.onConnectCallback) {
            this.onConnectCallback("Server");
          }
          resolve(true);
        });

        this.eventSource.addEventListener("data", (event) => {
          const { line } = JSON.parse(event.data);
          if (this.onDataCallback) {
            this.onDataCallback(line);
          }
        });

        this.eventSource.addEventListener("status", (event) => {
          const status = JSON.parse(event.data);
          console.log("[SSE] Status:", status);
          if (!status.connected && this.connected) {
            this.connected = false;
            if (this.onDisconnectCallback) {
              this.onDisconnectCallback();
            }
          }
        });

        this.eventSource.onerror = () => {
          console.log("[SSE] Connection error, will auto-reconnect...");
          if (this.connected) {
            this.connected = false;
            if (this.onDisconnectCallback) {
              this.onDisconnectCallback();
            }
          }
        };
      } catch (error) {
        reject(error);
      }
    });
  }

  /**
   * Disconnect from SSE
   */
  async disconnect() {
    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }
    this.connected = false;
    if (this.onDisconnectCallback) {
      this.onDisconnectCallback();
    }
  }

  /**
   * Set callback for incoming data
   * @param {Function} callback
   */
  onData(callback) {
    this.onDataCallback = callback;
  }

  /**
   * Set callback for connection established
   * @param {Function} callback
   */
  onConnect(callback) {
    this.onConnectCallback = callback;
  }

  /**
   * Set callback for disconnection
   * @param {Function} callback
   */
  onDisconnect(callback) {
    this.onDisconnectCallback = callback;
  }
}
