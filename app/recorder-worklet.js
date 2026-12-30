// Collects the program sound (exactly what viewers hear) as 48 kHz stereo float PCM,
// in 20 ms pieces, numbered by sample so the picture can be lined up with it.
class FMRecorder extends AudioWorkletProcessor {
  constructor() {
    super();
    this.on = false;
    this.port.onmessage = (e) => {
      if (e.data === 'start') {
        this.on = true; this.pending = true; this.n = 0; this.idx = 0;
        this.buf = new Float32Array(1920);
      } else if (e.data === 'stop') {
        this.on = false;
      }
    };
  }
  process(inputs) {
    if (!this.on) return true;
    if (this.pending) { this.pending = false; this.port.postMessage({ type: 'started', t0: currentTime }); }
    const ch = inputs[0] || [];
    const L = ch[0];
    const R = ch[1] || ch[0];
    const len = L ? L.length : 128;
    for (let i = 0; i < len; i++) {
      this.buf[this.n * 2] = L ? L[i] : 0;
      this.buf[this.n * 2 + 1] = R ? R[i] : 0;
      if (++this.n === 960) {
        this.port.postMessage({ type: 'pcm', idx: this.idx, data: this.buf }, [this.buf.buffer]);
        this.idx += 960;
        this.n = 0;
        this.buf = new Float32Array(1920);
      }
    }
    return true;
  }
}
registerProcessor('fm-recorder', FMRecorder);
