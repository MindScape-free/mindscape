/**
 * Minimal, pure TypeScript QR Code SVG Generator.
 * Implements ISO/IEC 18004 QR Code byte mode and Reed-Solomon ECC.
 * Generates clean, resolution-independent SVG strings with zero dependencies.
 */

// Galois Field (GF(256)) tables with primitive polynomial 0x11d (285)
const EXP_TABLE = new Uint8Array(512);
const LOG_TABLE = new Uint8Array(256);

(function initGaloisField() {
  let val = 1;
  for (let i = 0; i < 255; i++) {
    EXP_TABLE[i] = val;
    EXP_TABLE[i + 255] = val;
    LOG_TABLE[val] = i;
    val = (val << 1) ^ (val >= 128 ? 0x11d : 0);
  }
  LOG_TABLE[0] = 0;
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return EXP_TABLE[LOG_TABLE[a] + LOG_TABLE[b]];
}

function rsGeneratorPoly(numEcBytes: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < numEcBytes; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = EXP_TABLE[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= gfMul(poly[j], factor);
      next[j + 1] ^= poly[j];
    }
    poly = next;
  }
  return poly;
}

function rsCompute(data: Uint8Array, numEcBytes: number): Uint8Array {
  const gen = rsGeneratorPoly(numEcBytes);
  const res = new Uint8Array(numEcBytes);
  for (let i = 0; i < data.length; i++) {
    const feedback = data[i] ^ res[0];
    res.copyWithin(0, 1);
    res[numEcBytes - 1] = 0;
    if (feedback !== 0) {
      for (let j = 0; j < numEcBytes; j++) {
        res[j] ^= gfMul(gen[j], feedback);
      }
    }
  }
  return res;
}

// Version capacities (byte mode, ECC Level M):
// Version 3: 29x29, 70 total codewords, 26 EC codewords (1 block of 44 data codewords) -> 42 byte chars
// Version 4: 33x33, 100 total codewords, 36 EC codewords (2 blocks of 32 data codewords) -> 62 byte chars
// Version 5: 37x37, 134 total codewords, 48 EC codewords (2 blocks of 43 data codewords) -> 84 byte chars
// Version 6: 41x41, 172 total codewords, 64 EC codewords (4 blocks of 27 data codewords) -> 106 byte chars
interface QrVersionSpec {
  version: number;
  size: number;
  dataCapacity: number;
  blocks: { dataCodewords: number; ecCodewords: number }[];
  alignmentPatterns: number[];
}

const QR_SPECS: QrVersionSpec[] = [
  {
    version: 4,
    size: 33,
    dataCapacity: 64,
    blocks: [
      { dataCodewords: 32, ecCodewords: 18 },
      { dataCodewords: 32, ecCodewords: 18 },
    ],
    alignmentPatterns: [6, 26],
  },
  {
    version: 5,
    size: 37,
    dataCapacity: 86,
    blocks: [
      { dataCodewords: 43, ecCodewords: 24 },
      { dataCodewords: 43, ecCodewords: 24 },
    ],
    alignmentPatterns: [6, 30],
  },
  {
    version: 6,
    size: 41,
    dataCapacity: 108,
    blocks: [
      { dataCodewords: 27, ecCodewords: 16 },
      { dataCodewords: 27, ecCodewords: 16 },
      { dataCodewords: 27, ecCodewords: 16 },
      { dataCodewords: 27, ecCodewords: 16 },
    ],
    alignmentPatterns: [6, 34],
  },
];

/**
 * Generates an SVG string representation of a QR Code for a given URL or text.
 */
export function generateQrSvg(text: string, options: { size?: number; margin?: number } = {}): string {
  const pixelSize = options.size || 256;
  const margin = options.margin !== undefined ? options.margin : 4;
  const textBytes = Buffer.from(text, 'utf8');

  // Select version
  const spec = QR_SPECS.find((s) => textBytes.length + 3 <= s.dataCapacity) || QR_SPECS[QR_SPECS.length - 1];
  const totalDataBytes = spec.dataCapacity;

  // Build bitstream: Mode (0100 for Byte mode = 4 bits) + Count (8 bits for Ver 1-9) + Data
  const bits: number[] = [];
  function pushBits(val: number, len: number) {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >> i) & 1);
    }
  }

  pushBits(0b0100, 4); // Byte mode
  pushBits(textBytes.length, 8); // Character count
  for (let i = 0; i < textBytes.length; i++) {
    pushBits(textBytes[i], 8);
  }

  // Terminator (up to 4 zeroes)
  const padLen = Math.min(4, totalDataBytes * 8 - bits.length);
  pushBits(0, padLen);

  // Round up to byte boundary
  while (bits.length % 8 !== 0) {
    bits.push(0);
  }

  // Pad with alternating bytes 0xEC (236) and 0x11 (17)
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (bits.length < totalDataBytes * 8) {
    pushBits(padBytes[padIdx % 2], 8);
    padIdx++;
  }

  // Convert bits to data codewords
  const dataCodewords = new Uint8Array(totalDataBytes);
  for (let i = 0; i < totalDataBytes; i++) {
    let byteVal = 0;
    for (let b = 0; b < 8; b++) {
      byteVal = (byteVal << 1) | bits[i * 8 + b];
    }
    dataCodewords[i] = byteVal;
  }

  // Divide into blocks and compute Reed-Solomon EC
  let dataOffset = 0;
  const blockData: Uint8Array[] = [];
  const blockEc: Uint8Array[] = [];

  for (const block of spec.blocks) {
    const subData = dataCodewords.slice(dataOffset, dataOffset + block.dataCodewords);
    const subEc = rsCompute(subData, block.ecCodewords);
    blockData.push(subData);
    blockEc.push(subEc);
    dataOffset += block.dataCodewords;
  }

  // Interleave data codewords, then EC codewords
  const finalCodewords: number[] = [];
  const maxDataLen = Math.max(...spec.blocks.map((b) => b.dataCodewords));
  for (let i = 0; i < maxDataLen; i++) {
    for (let b = 0; b < blockData.length; b++) {
      if (i < blockData[b].length) {
        finalCodewords.push(blockData[b][i]);
      }
    }
  }

  const maxEcLen = Math.max(...spec.blocks.map((b) => b.ecCodewords));
  for (let i = 0; i < maxEcLen; i++) {
    for (let b = 0; b < blockEc.length; b++) {
      if (i < blockEc[b].length) {
        finalCodewords.push(blockEc[b][i]);
      }
    }
  }

  // Initialize Matrix
  const N = spec.size;
  const matrix: (boolean | null)[][] = Array.from({ length: N }, () => Array(N).fill(null));

  // Function to place a finder pattern at (row, col)
  function placeFinder(r: number, c: number) {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr >= 0 && nr < N && nc >= 0 && nc < N) {
          if (dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6) {
            const isBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
            const isCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
            matrix[nr][nc] = isBorder || isCenter;
          } else {
            matrix[nr][nc] = false; // Separator
          }
        }
      }
    }
  }

  // Place Finder Patterns
  placeFinder(0, 0);
  placeFinder(0, N - 7);
  placeFinder(N - 7, 0);

  // Timing patterns
  for (let i = 8; i < N - 8; i++) {
    if (matrix[6][i] === null) matrix[6][i] = i % 2 === 0;
    if (matrix[i][6] === null) matrix[i][6] = i % 2 === 0;
  }

  // Alignment patterns
  function placeAlignment(r: number, c: number) {
    if (matrix[r][c] !== null) return;
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        const border = Math.abs(dr) === 2 || Math.abs(dc) === 2;
        const center = dr === 0 && dc === 0;
        matrix[r + dr][c + dc] = border || center;
      }
    }
  }

  const coords = spec.alignmentPatterns;
  for (const r of coords) {
    for (const c of coords) {
      // Don't place on top of finders
      if ((r <= 8 && c <= 8) || (r <= 8 && c >= N - 8) || (r >= N - 8 && c <= 8)) continue;
      placeAlignment(r, c);
    }
  }

  // Reserve format info area
  for (let i = 0; i <= 8; i++) {
    if (matrix[8][i] === null) matrix[8][i] = false;
    if (matrix[i][8] === null) matrix[i][8] = false;
    if (matrix[8][N - 1 - i] === null) matrix[8][N - 1 - i] = false;
    if (matrix[N - 1 - i][8] === null) matrix[N - 1 - i][8] = false;
  }
  matrix[N - 8][8] = true; // Dark module

  // Convert finalCodewords to bit array
  const allBits: number[] = [];
  for (const cw of finalCodewords) {
    for (let b = 7; b >= 0; b--) {
      allBits.push((cw >> b) & 1);
    }
  }

  // Place data bits with standard Mask Pattern 0 ((r + c) % 2 == 0)
  let bitIdx = 0;
  let upwards = true;
  for (let right = N - 1; right > 0; right -= 2) {
    if (right === 6) right--; // Skip vertical timing column
    const rows = upwards
      ? Array.from({ length: N }, (_, i) => N - 1 - i)
      : Array.from({ length: N }, (_, i) => i);

    for (const r of rows) {
      for (const col of [right, right - 1]) {
        if (matrix[r][col] === null) {
          const bit = bitIdx < allBits.length ? allBits[bitIdx++] : 0;
          const mask = (r + col) % 2 === 0;
          matrix[r][col] = (bit === 1) !== mask;
        }
      }
    }
    upwards = !upwards;
  }

  // Format bits for ECC Level M, Mask 0: 101010000010010
  const formatBits = [1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0];
  // Top-left
  matrix[8][0] = formatBits[0] === 1;
  matrix[8][1] = formatBits[1] === 1;
  matrix[8][2] = formatBits[2] === 1;
  matrix[8][3] = formatBits[3] === 1;
  matrix[8][4] = formatBits[4] === 1;
  matrix[8][5] = formatBits[5] === 1;
  matrix[8][7] = formatBits[6] === 1;
  matrix[8][8] = formatBits[7] === 1;
  matrix[7][8] = formatBits[8] === 1;
  matrix[5][8] = formatBits[9] === 1;
  matrix[4][8] = formatBits[10] === 1;
  matrix[3][8] = formatBits[11] === 1;
  matrix[2][8] = formatBits[12] === 1;
  matrix[1][8] = formatBits[13] === 1;
  matrix[0][8] = formatBits[14] === 1;

  // Split around top-right and bottom-left
  for (let i = 0; i < 7; i++) {
    matrix[8][N - 1 - i] = formatBits[14 - i] === 1;
  }
  for (let i = 0; i < 8; i++) {
    matrix[N - 1 - i][8] = formatBits[i] === 1;
  }

  // Render SVG Path
  const totalDim = N + margin * 2;
  const pathParts: string[] = [];

  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (matrix[r][c]) {
        pathParts.push(`M${c + margin},${r + margin}h1v1h-1z`);
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalDim} ${totalDim}" width="${pixelSize}" height="${pixelSize}" shape-rendering="crispEdges">
  <rect width="${totalDim}" height="${totalDim}" fill="#ffffff"/>
  <path d="${pathParts.join(' ')}" fill="#000000"/>
</svg>`;
}
