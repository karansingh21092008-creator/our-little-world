// Voice chat. Your microphone is squeezed into tiny frames (16 kHz, 8 bit mu-law) and sent over the
// same connection as the game. The server hands them to the other players. This works on mobile data
// and Wi-Fi alike because it needs no direct phone-to-phone connection.
// Nothing here touches the browser at import time, so the codec can be tested in Node.

export const RATE = 16000;
const BIAS = 0x84;
const CLIP = 32635;

export function encodeSample(f) {
  let s = Math.round(Math.max(-1, Math.min(1, f)) * 32767);
  const sign = s < 0 ? 0x80 : 0;
  if (sign) s = -s;
  if (s > CLIP) s = CLIP;
  s += BIAS;
  let exp = 7;
  for (let mask = 0x4000; (s & mask) === 0 && exp > 0; exp--, mask >>= 1) { /* find the exponent */ }
  const mant = (s >> (exp + 3)) & 0x0f;
  return ~(sign | (exp << 4) | mant) & 0xff;
}

export function decodeSample(u) {
  u = ~u & 0xff;
  let t = ((u & 0x0f) << 3) + BIAS;
  t <<= (u & 0x70) >> 4;
  const s = u & 0x80 ? BIAS - t : t - BIAS;
  return s / 32768;
}

export function encodeFrame(floats) {
  const out = new Uint8Array(floats.length);
  for (let i = 0; i < floats.length; i++) out[i] = encodeSample(floats[i]);
  return out;
}
export function decodeFrame(bytes) {
  const out = new Float32Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) out[i] = decodeSample(bytes[i]);
  return out;
}

// Averages groups of samples down to 16 kHz (also acts as a simple low-pass filter).
export function downsample(input, fromRate) {
  const ratio = fromRate / RATE;
  const n = Math.floor(input.length / ratio);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * ratio), b = Math.max(a + 1, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = a; j < b && j < input.length; j++) sum += input[j];
    out[i] = sum / (b - a);
  }
  return out;
}

export class Voice {
  // sendBin(Uint8Array) sends one frame. The first byte of a frame we receive is the speaker's number.
  constructor(sendBin) {
    this.sendBin = sendBin;
    this.ctx = null;
    this.out = null;
    this.stream = null;
    this.proc = null;
    this.micOn = false;
    this.muted = false; // my microphone is muted
    this.deaf = false;  // I do not hear the others
    this.hang = 0;
    this.lastSent = 0;
    this.heard = {};
    this.next = {};
    this.stats = { sent: 0, received: 0, played: 0, dropped: 0 };
    this.error = null;
  }

  // Must be called from a tap, because phones only allow sound after the person touches the screen.
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.out = this.ctx.createGain();
      this.out.gain.value = this.deaf ? 0 : 1;
      this.out.connect(this.ctx.destination);
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    return true;
  }

  async startMic() {
    if (this.micOn) return true;
    if (!this.unlock()) { this.error = 'no-audio'; return false; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { this.error = 'no-mic-api'; return false; }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      });
    } catch (e) {
      this.error = e && e.name ? e.name : 'denied';
      return false;
    }
    await this.ctx.resume().catch(() => {});
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.proc = this.ctx.createScriptProcessor(2048, 1, 1);
    const silent = this.ctx.createGain();
    silent.gain.value = 0;
    src.connect(this.proc);
    this.proc.connect(silent);
    silent.connect(this.ctx.destination);
    this.proc.onaudioprocess = (e) => this._capture(e.inputBuffer.getChannelData(0));
    this.micOn = true;
    this.error = null;
    return true;
  }

  stopMic() {
    this.micOn = false;
    if (this.proc) { try { this.proc.disconnect(); } catch { /* ignore */ } this.proc.onaudioprocess = null; this.proc = null; }
    if (this.stream) { for (const t of this.stream.getTracks()) t.stop(); this.stream = null; }
  }

  setMuted(m) { this.muted = !!m; }
  setDeaf(d) { this.deaf = !!d; if (this.out) this.out.gain.value = this.deaf ? 0 : 1; }

  _capture(input) {
    if (this.muted || !this.micOn) return;
    let sum = 0;
    for (let i = 0; i < input.length; i++) sum += input[i] * input[i];
    const rms = Math.sqrt(sum / input.length);
    if (rms > 0.012) this.hang = 6; else if (this.hang > 0) this.hang--;
    if (this.hang === 0) return; // silence is not sent, which saves mobile data
    const frame = encodeFrame(downsample(input, this.ctx.sampleRate));
    if (frame.length < 8) return;
    this.sendBin(frame);
    this.stats.sent++;
    this.lastSent = performance.now();
  }

  // A frame from the server: [speaker number, ...audio]
  handle(buf) {
    const u8 = new Uint8Array(buf);
    if (u8.length < 9) return;
    this.stats.received++;
    const speaker = u8[0];
    this.heard[speaker] = performance.now();
    if (this.deaf || !this.ctx || this.ctx.state !== 'running') return;
    const pcm = decodeFrame(u8.subarray(1));
    const ab = this.ctx.createBuffer(1, pcm.length, RATE);
    ab.copyToChannel(pcm, 0);
    const now = this.ctx.currentTime;
    const next = this.next[speaker] || 0;
    if (next - now > 0.8) { this.stats.dropped++; return; } // far behind: skip to stay live
    const at = Math.max(next, now + 0.08);
    const node = this.ctx.createBufferSource();
    node.buffer = ab;
    node.connect(this.out);
    node.start(at);
    this.next[speaker] = at + ab.duration;
    this.stats.played++;
  }

  isHearing(speaker) { return performance.now() - (this.heard[speaker] || -1e9) < 450; }
  isTalking() { return this.micOn && !this.muted && performance.now() - this.lastSent < 450; }
}
