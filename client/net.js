import { newest } from './files.js';

const OPEN = 1;

/** One WebSocket with automatic reconnect. Messages are JSON. */
export class Connection {
  constructor(url, onMessage, onStatus) {
    this.url = url;
    this.onMessage = onMessage;
    this.onStatus = onStatus;
    this.#open();
  }

  send(msg) {
    if (this.ws.readyState === OPEN) this.ws.send(JSON.stringify(msg));
  }

  #open() {
    this.ws = new WebSocket(this.url);
    this.ws.onopen = () => this.onStatus(true);
    this.ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.t === 'welcome') newest(m.version); // files changed since this page was loaded, or the page came from an old cache
      this.onMessage(m);
    };
    this.ws.onclose = () => {
      this.onStatus(false);
      setTimeout(() => this.#open(), 1500);
    };
  }
}
