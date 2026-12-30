'use strict';
// Minimal live Matroska (MKV) writer.
// Track 1: video (H.264 in AVCC form, or VP8). Track 2: 48 kHz float32 stereo PCM.
// Every block carries its own millisecond timestamp, so ffmpeg keeps sound and
// picture in sync no matter how the data arrives.

const UNKNOWN_SIZE = Buffer.from([0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]);

function idBuf(id) {
  const bytes = [];
  while (id > 0) { bytes.unshift(id & 0xff); id = Math.floor(id / 256); }
  return Buffer.from(bytes);
}

function sizeBuf(n) {
  for (let len = 1; len <= 8; len++) {
    if (n <= Math.pow(2, 7 * len) - 2) {
      const buf = Buffer.alloc(len);
      let v = n;
      for (let i = len - 1; i >= 0; i--) { buf[i] = v % 256; v = Math.floor(v / 256); }
      buf[0] |= (0x80 >> (len - 1));
      return buf;
    }
  }
  throw new Error('EBML element too large');
}

function el(id, data) { return Buffer.concat([idBuf(id), sizeBuf(data.length), data]); }
function uint(id, v) {
  const bytes = [];
  do { bytes.unshift(v % 256); v = Math.floor(v / 256); } while (v > 0);
  return el(id, Buffer.from(bytes));
}
function str(id, s) { return el(id, Buffer.from(s, 'utf8')); }
function float(id, v) { const b = Buffer.alloc(8); b.writeDoubleBE(v); return el(id, b); }

class MkvWriter {
  constructor({ videoCodec, width, height, codecPrivate, sampleRate = 48000, channels = 2 }) {
    this.videoCodec = videoCodec; // 'avc' | 'vp8'
    this.width = width;
    this.height = height;
    this.codecPrivate = codecPrivate ? Buffer.from(codecPrivate) : null;
    this.sampleRate = sampleRate;
    this.channels = channels;
    this.clusterTs = null;
  }

  header() {
    const ebml = el(0x1a45dfa3, Buffer.concat([
      uint(0x4286, 1), uint(0x42f7, 1), uint(0x42f2, 4), uint(0x42f3, 8),
      str(0x4282, 'matroska'), uint(0x4287, 4), uint(0x4285, 2),
    ]));
    const segmentStart = Buffer.concat([idBuf(0x18538067), UNKNOWN_SIZE]);
    const info = el(0x1549a966, Buffer.concat([
      uint(0x2ad7b1, 1000000), str(0x4d80, 'FaithMountainLive'), str(0x5741, 'FaithMountainLive'),
    ]));
    const videoParts = [
      uint(0xd7, 1), uint(0x73c5, 1), uint(0x83, 1), uint(0x9c, 0),
      str(0x86, this.videoCodec === 'avc' ? 'V_MPEG4/ISO/AVC' : 'V_VP8'),
    ];
    if (this.codecPrivate) videoParts.push(el(0x63a2, this.codecPrivate));
    videoParts.push(el(0xe0, Buffer.concat([uint(0xb0, this.width), uint(0xba, this.height)])));
    const videoTrack = el(0xae, Buffer.concat(videoParts));
    const audioTrack = el(0xae, Buffer.concat([
      uint(0xd7, 2), uint(0x73c5, 2), uint(0x83, 2), uint(0x9c, 0),
      str(0x86, 'A_PCM/FLOAT/IEEE'),
      el(0xe1, Buffer.concat([float(0xb5, this.sampleRate), uint(0x9f, this.channels), uint(0x6264, 32)])),
    ]));
    const tracks = el(0x1654ae6b, Buffer.concat([videoTrack, audioTrack]));
    return Buffer.concat([ebml, segmentStart, info, tracks]);
  }

  _cluster(ts) {
    this.clusterTs = ts;
    return Buffer.concat([idBuf(0x1f43b675), UNKNOWN_SIZE, uint(0xe7, ts)]);
  }

  // Returns the bytes to append for one block. ts in ms from stream start (>= 0).
  block(track, ts, key, data) {
    const parts = [];
    let rel = this.clusterTs === null ? null : ts - this.clusterTs;
    if (this.clusterTs === null || (track === 1 && key) || rel > 30000 || rel < -30000) {
      parts.push(this._cluster(Math.max(0, ts)));
      rel = ts - this.clusterTs;
    }
    const hdr = Buffer.alloc(4);
    hdr[0] = 0x80 | track;
    hdr.writeInt16BE(rel, 1);
    hdr[3] = key ? 0x80 : 0x00;
    parts.push(idBuf(0xa3), sizeBuf(4 + data.length), hdr, data);
    return Buffer.concat(parts);
  }
}

// ---- H.264 helpers -------------------------------------------------------

// Parse SPS/PPS out of an avcC (AVCDecoderConfigurationRecord).
function parseAvcC(avcc) {
  const b = Buffer.from(avcc);
  const out = { sps: [], pps: [], lengthSize: (b[4] & 0x03) + 1 };
  let p = 5;
  const nsps = b[p++] & 0x1f;
  for (let i = 0; i < nsps; i++) { const l = b.readUInt16BE(p); p += 2; out.sps.push(b.subarray(p, p + l)); p += l; }
  const npps = b[p++];
  for (let i = 0; i < npps; i++) { const l = b.readUInt16BE(p); p += 2; out.pps.push(b.subarray(p, p + l)); p += l; }
  return out;
}

// True if an AVCC-formatted access unit already contains an SPS NAL unit.
function hasSps(data, lengthSize = 4) {
  let p = 0;
  while (p + lengthSize <= data.length) {
    let len = 0;
    for (let i = 0; i < lengthSize; i++) len = len * 256 + data[p + i];
    const type = data[p + lengthSize] & 0x1f;
    if (type === 7) return true;
    p += lengthSize + len;
  }
  return false;
}

// Put SPS + PPS in front of a keyframe so YouTube's decoder can always (re)join.
function withParameterSets(data, avcInfo) {
  if (!avcInfo || avcInfo.lengthSize !== 4 || hasSps(data, 4)) return data;
  const parts = [];
  for (const nal of [...avcInfo.sps, ...avcInfo.pps]) {
    const len = Buffer.alloc(4); len.writeUInt32BE(nal.length);
    parts.push(len, nal);
  }
  parts.push(data);
  return Buffer.concat(parts);
}

module.exports = { MkvWriter, parseAvcC, withParameterSets };
