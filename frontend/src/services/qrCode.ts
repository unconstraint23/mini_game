/**
 * Zero-dependency ISO/IEC 18004 QR Code Matrix Generator (Version 3-L / 4-L Byte Mode).
 * Supports URLs up to 78 UTF-8 bytes cleanly offline without external libraries.
 */

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(function initGaloisField() {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) {
      x ^= 0x11d;
    }
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function buildGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function computeReedSolomonEcc(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = buildGeneratorPoly(ecCount);
  const rem = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j++) {
        rem[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return rem;
}

function computeFormatBits(eclBits: number, maskPattern: number): number {
  const data = ((eclBits & 0x3) << 3) | (maskPattern & 0x7);
  let rem = data << 10;
  for (let i = 14; i >= 10; i--) {
    if ((rem >>> i) & 1) {
      rem ^= 0x537 << (i - 10);
    }
  }
  return ((data << 10) | rem) ^ 0x5412;
}

export function encodeQrMatrix(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  // Version 3-L supports up to 53 bytes; Version 4-L supports up to 78 bytes (both single RS block!)
  const version = bytes.length <= 53 ? 3 : 4;
  const size = version * 4 + 17; // 29 or 33
  const dataCodewords = version === 3 ? 55 : 80;
  const ecCodewords = version === 3 ? 15 : 20;
  const alignCenter = version === 3 ? 22 : 26;

  // Build bit stream: 0100 (Byte mode) + 8-bit length + bytes + terminator + 0xEC/0x11 padding
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >>> i) & 1);
    }
  };

  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  for (const b of bytes) {
    pushBits(b, 8);
  }

  const maxDataBits = dataCodewords * 8;
  const termLen = Math.min(4, maxDataBits - bits.length);
  pushBits(0, termLen);
  while (bits.length % 8 !== 0) {
    bits.push(0);
  }

  const dataBytes = new Uint8Array(dataCodewords);
  for (let i = 0; i < bits.length / 8; i++) {
    let v = 0;
    for (let b = 0; b < 8; b++) {
      v = (v << 1) | bits[i * 8 + b];
    }
    dataBytes[i] = v;
  }

  let padToggle = true;
  for (let i = bits.length / 8; i < dataCodewords; i++) {
    dataBytes[i] = padToggle ? 0xec : 0x11;
    padToggle = !padToggle;
  }

  const eccBytes = computeReedSolomonEcc(dataBytes, ecCodewords);
  const fullCodewords = new Uint8Array(dataCodewords + ecCodewords);
  fullCodewords.set(dataBytes, 0);
  fullCodewords.set(eccBytes, dataCodewords);

  const matrix: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  const reserved: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const setFunctionModule = (r: number, c: number, dark: boolean) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    matrix[r][c] = dark;
    reserved[r][c] = true;
  };

  const placeFinder = (topR: number, leftC: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = topR + dr;
        const c = leftC + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inCore = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFunctionModule(r, c, inOuter && (onBorder || inCore));
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // Alignment pattern (5x5)
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      const dist = Math.max(Math.abs(dr), Math.abs(dc));
      setFunctionModule(alignCenter + dr, alignCenter + dc, dist !== 1);
    }
  }

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    if (!reserved[6][i]) setFunctionModule(6, i, i % 2 === 0);
    if (!reserved[i][6]) setFunctionModule(i, 6, i % 2 === 0);
  }

  // Dark module & reserve format areas
  setFunctionModule(4 * version + 9, 8, true);
  for (let i = 0; i < 9; i++) {
    if (!reserved[8][i]) setFunctionModule(8, i, false);
    if (!reserved[i][8]) setFunctionModule(i, 8, false);
  }
  for (let i = 0; i < 8; i++) {
    if (!reserved[8][size - 1 - i]) setFunctionModule(8, size - 1 - i, false);
    if (!reserved[size - 1 - i][8]) setFunctionModule(size - 1 - i, 8, false);
  }

  // Zig-zag codeword bit placement with Mask 0: (r + c) % 2 === 0
  let bitIdx = 0;
  const totalBits = fullCodewords.length * 8;
  let upward = true;

  for (let rightCol = size - 1; rightCol >= 1; rightCol -= 2) {
    if (rightCol === 6) rightCol = 5; // skip vertical timing line
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let dc = 0; dc < 2; dc++) {
        const c = rightCol - dc;
        if (reserved[r][c]) continue;
        let dark = false;
        if (bitIdx < totalBits) {
          const byte = fullCodewords[bitIdx >>> 3];
          dark = ((byte >>> (7 - (bitIdx & 7))) & 1) === 1;
          bitIdx += 1;
        }
        if ((r + c) % 2 === 0) {
          dark = !dark;
        }
        matrix[r][c] = dark;
      }
    }
    upward = !upward;
  }

  // Write Format Information bits (Level L = 0b01, Mask = 0)
  const fmt = computeFormatBits(0b01, 0);
  const fmtBit = (i: number) => ((fmt >>> i) & 1) === 1;

  // Around top-left
  for (let i = 0; i <= 5; i++) matrix[8][i] = fmtBit(14 - i);
  matrix[8][7] = fmtBit(8);
  matrix[8][8] = fmtBit(7);
  matrix[7][8] = fmtBit(6);
  for (let i = 0; i <= 5; i++) matrix[5 - i][8] = fmtBit(5 - i);

  // Split across bottom-left & top-right
  for (let i = 0; i <= 6; i++) matrix[size - 1 - i][8] = fmtBit(14 - i);
  for (let i = 0; i <= 7; i++) matrix[8][size - 8 + i] = fmtBit(7 - i);

  return matrix;
}
