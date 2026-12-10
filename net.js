// Tiny WebSocket client with automatic reconnect. After the first successful join it
// re-authenticates with the private token, so a dropped connection resumes the same character.
// Text messages are JSON (game), binary messages are voice frames.

export class Net {
  constructor(handlers) {
    this.h = handlers; // { status(s), message(m), binary(buf) }
    this.ws = null;
    this.auth = null;
    this.timer = null;
    this.attempt = 0;
    this.closing = false;
    this.joined = false;
  }

  start(auth) {
    this.stop();
    this.auth = auth;
    this.closing = false;
    this.joined = false;
    this.attempt = 0;
    this._open();
  }

  _open() {
    clearTimeout(this.timer);
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    let ws;
    try { ws = new WebSocket(`${proto}://${location.host}/ws`); } catch { this._retry(); return; }
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    this.h.status(this.joined ? 'reconnecting' : 'connecting');
    ws.onopen = () => { this.attempt = 0; ws.send(JSON.stringify(this.auth)); };
    ws.onmessage = (ev) => {
      if (typeof ev.data !== 'string') { if (this.h.binary) this.h.binary(ev.data); return; }
      let m;
      try { m = JSON.parse(ev.data); } catch { return; }
      if (m.t === 'joined') {
        this.joined = true;
        this.auth = { t: 'resume', code: m.code, token: m.token };
        this.h.status('online');
      }
      if (m.t === 'error' && m.fatal) this.stop();
      this.h.message(m);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.closing) return;
      this.h.status(this.joined ? 'reconnecting' : 'connecting');
      this._retry();
    };
    ws.onerror = () => {};
  }

  _retry() {
    this.attempt++;
    this.timer = setTimeout(() => this._open(), Math.min(5000, 700 * this.attempt));
  }

  send(obj) {
    if (this.ws && this.ws.readyState === 1) { this.ws.send(JSON.stringify(obj)); return true; }
    return false;
  }

  // Voice frames: dropped quietly when the connection is busy or down (old audio is worthless).
  sendBin(bytes) {
    if (this.ws && this.ws.readyState === 1 && this.ws.bufferedAmount < 32768) { this.ws.send(bytes); return true; }
    return false;
  }

  // Phones freeze background tabs; reconnect right away when the player comes back.
  nudge() {
    if (this.closing || !this.auth) return;
    if (!this.ws || this.ws.readyState > 1) { this.attempt = 0; this._open(); }
  }

  stop() {
    this.closing = true;
    clearTimeout(this.timer);
    const ws = this.ws;
    this.ws = null;
    if (ws) { try { ws.close(); } catch { /* ignore */ } }
  }
}
