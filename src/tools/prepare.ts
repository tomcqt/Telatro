'use strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as zlib from 'zlib';
import { readZip } from './zip.js';
import { getLogger } from '../logger.js';
import { parsePatch, applyHunks, type ApplyResult } from './patch.js';
import { buffer } from 'stream/consumers';

const log = getLogger('prepare');

interface PrepareOptions {
  source?: string;
  force?: boolean;
  patchDir?: string;
  exclude?: string[];
  out?: string;
}

interface PrepareResult {
  out: string;
  source: string;
  failed: string[];
  fuzzy: string[];
  padded: string[];
}

type GameFiles = Map<string, Buffer>;

interface PngChunk {
  type: string;
  data: Buffer;
}

interface Png {
  width: number;
  height: number;
  depth: 8 | 16;
  rgba: Buffer;
  kept: PngChunk[];
}

interface PngSize {
  width: number;
  height: number;
}

const ROOT = path.resolve(import.meta.dirname, '../..');
const SRC = path.resolve(import.meta.dirname, '..'); // maybe this should be
// based on ROOT for slightly better performance but its very small gain so it
// doesnt really matter computers are fast
export const PATCH_DIR = path.join(SRC, 'patch');
export const OUT_DIR = path.join(ROOT, 'build', 'game');
const EXPECTED_VERSION = '1.0.1o'; // just in case someone builds with a newer
// version
// TODO: move EXPECTED_VERSION to some sort of root config file

const KEPT_CHUNKS = new Set(['gAMA', 'cHRM', 'sRGB', 'iCCP', 'pHYs']);

const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);
const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const ADAM7 = [
  [0, 0, 8, 8],
  [4, 0, 8, 8],
  [0, 4, 4, 8],
  [2, 0, 4, 4],
  [0, 2, 2, 4],
  [1, 0, 2, 2],
  [0, 1, 1, 2],
];
// ('0044304403342033022310220112');

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function defaultSources(): string[] {
  const home = os.homedir();
  const steam = [
    'C:/Program Files (x86)/Steam/steamapps/common/Balatro',
    'C:/Program Files/Steam/steamapps/common/Balatro',
    path.join(
      home,
      'Library/Application Support/Steam/steamapps/common/Balatro',
    ),
    path.join(home, '.steam/steam/steamapps/common/Balatro'),
    path.join(home, '.local/share/Steam/steamapps/common/Balatro'),
    path.join(
      home,
      '.var/app/com.valvesoftware.Steam/.local/share/Steam/steamapps/common/Balatro',
    ),
  ];
  return [path.join(ROOT, 'balatro'), ...steam].filter((s): s is string =>
    Boolean(s),
  );
}

function resolveFolder(dir: string): string | null {
  if (fs.existsSync(path.join(dir, 'main.lua'))) return dir;
  const candidates = [
    'Balatro.exe',
    'Balatro.love',
    'Balatro.app/Contents/Resources/Balatro.love',
    ...fs.readdirSync(dir).filter((f) => /\.(love|zip|exe)$/i.test(f)),
  ];
  for (const c of candidates) {
    const p = path.join(dir, c);
    if (fs.existsSync(p) && fs.statSync(p).isFile()) return p;
  }
  return null;
}

export function findSource(explicit?: string): string {
  const tries = explicit ? [explicit] : defaultSources();
  for (const t of tries) {
    if (!fs.existsSync(t)) continue;
    if (fs.statSync(t).isFile()) return t;
    const found = resolveFolder(t);
    if (found) return found;
    if (explicit) throw new Error(`${t} does not contain Balatro.`);
  }
  throw new Error(
    (explicit
      ? `Could not find Balatro at ${explicit}`
      : 'Could not find a copy of Balatro') +
      '\nPut your Balatro game file in the balatro/ folder of this repo, or pass its path using `pnpm build <path>`',
  );
}

function walk(dir: string, base: string = dir, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, base, out);
    else out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out;
}

const isGameFile = (rel: string): boolean =>
  /^(engine|functions|localization|resources)(?!.*\/(\.DS_Store|Thumbs\.db)$)\/|^([^/]*\.lua|version\.jkr)$/s.test(
    rel,
  );

export const listGameFiles = (dir: string): string[] =>
  walk(dir).filter(isGameFile).sort();

export function loadBalatro(source: string): GameFiles {
  const files: GameFiles = new Map();
  if (fs.statSync(source).isDirectory()) {
    const dir = resolveFolder(source);
    if (!dir) throw new Error(`${source} does not contain Balatro`);
    if (dir !== source) return loadBalatro(dir);
    for (const rel of listGameFiles(dir))
      files.set(rel, fs.readFileSync(path.join(dir, rel)));
  } else {
    for (const entry of readZip(fs.readFileSync(source))) {
      if (isGameFile(entry.path)) files.set(entry.path, entry.data);
    }
  }
  if (!files.has('main.lua'))
    throw new Error(`${source} does not look like Balatro`);
  return files;
}

export const listPatches = (
  dir: string = PATCH_DIR,
  exclude: string[] = [],
): string[] =>
  walk(dir)
    .filter((f) => f.endsWith('.patch') && !exclude.includes(f))
    .sort();

const isTexture = (rel: string): boolean => /(^|\/)textures\//.test(rel);

function pngSize(file: Buffer): PngSize | null {
  if (file.length < 24 || !file.subarray(0, 8).equals(PNG_SIGNATURE))
    return null;
  if (file.toString('latin1', 12, 16) !== 'IHDR') return null;
  return { width: file.readUInt32BE(16), height: file.readUInt16BE(20) };
}

const isPowerOfTwo = (n: number): boolean => n > 0 && (n & (n - 1)) === 0;

function nextPowerOfTwo(n: number): number {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

function crc32(Buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < Buf.length; i++) c = CRC_TABLE[(c ^ Buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}

export function encodePng(png: Png): Buffer {
  const bpp = png.depth === 16 ? 8 : 4;
  const stride = png.width * bpp;
  const raw = Buffer.alloc((stride + 1) * png.height);
  let prev: Buffer = Buffer.alloc(stride);
  const cand = [0, 1, 2, 3, 4].map(() => Buffer.alloc(stride));
  for (let y = 0; y < png.height; y++) {
    const line = png.rgba.subarray(y * stride, (y + 1) * stride);
    let best = 0;
    let bestScore = Infinity;
    for (let f = 0; f < 5; f++) {
      const out = cand[f];
      let score = 0;
      for (let i = 0; i < stride; i++) {
        const a = i >= bpp ? line[i - bpp] : 0;
        const b = prev[i];
        const c = i >= bpp ? prev[i - bpp] : 0;
        const pred =
          f === 0
            ? 0
            : f === 1
              ? a
              : f === 2
                ? b
                : f === 3
                  ? (a + b) >> 1
                  : paeth(a, b, c);
        const v = (line[i] - pred) & 0xff;
        out[i] = v;
        score += v < 128 ? v : 256 - v;
      }
      if (score < bestScore) {
        bestScore = score;
        best = f;
      }
    }
    raw[y * (stride + 1)] = best;
    cand[best].copy(raw, y * (stride + 1) + 1);
    prev = line;
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(png.width, 0);
  ihdr.writeUInt32BE(png.height, 4);
  ihdr[8] = png.depth;
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    PNG_SIGNATURE,
    chunk('IHDR', ihdr),
    ...png.kept.map((k) => chunk(k.type, k.data)),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export function decodePng(file: Buffer, name: string): Png {
  if (file.length < 8 || !file.subarray(0, 8).equals(PNG_SIGNATURE))
    throw new Error(`${name} is not a PNG`);

  let width = 0,
    height = 0,
    bitDepth = 0,
    colorType = 0,
    interlace = 0;
  let palette: Buffer | null = null;
  let trns: Buffer | null = null;
  const idat: Buffer[] = [];
  const kept: Png['kept'] = [];

  for (let pos = 8; pos + 8 <= file.length; ) {
    const len = file.readUInt32BE(pos);
    const type = file.toString('latin1', pos + 4, pos + 8);
    const data = file.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'PLTE') palette = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    else if (KEPT_CHUNKS.has(type))
      kept.push({ type, data: Buffer.from(data) });
  }

  const channels = CHANNELS[colorType];
  if (!width || !height || !channels)
    throw new Error(`${name} is unsupported or has corrupted header`);
  if (colorType === 3 && !palette)
    throw new Error(`${name} is missing required palette`);

  const raw = zlib.inflateSync(Buffer.concat(idat));
  const depth: 8 | 16 = bitDepth === 16 ? 16 : 8;
  const outBpp = depth === 16 ? 8 : 4;
  const rgba = Buffer.alloc(width * height * outBpp);
  const bitsPerPixel = channels * bitDepth;
  const filterBpp = Math.max(1, bitsPerPixel >> 3);
  const maxSample = (1 << bitDepth) - 1;

  // transparent key
  const trnsKey =
    trns && colorType === 0
      ? [trns.readUInt16BE(0)]
      : trns && colorType === 2
        ? [trns.readUInt16BE(0), trns.readUInt16BE(2), trns.readUInt16BE(4)]
        : null;

  /** magic pixel writer */
  const writePixel = (x: number, y: number, s: number[]): void => {
    const o = (y * width + x) * outBpp;
    let r: number, g: number, b: number, a: number;
    const full = depth === 16 ? 2 ** 16 : 2 ** 8;

    const up = (v: number): number =>
      bitDepth < 8 ? Math.round((v * 255) / maxSample) : v;

    switch (colorType) {
      case 0:
        r = g = b = up(s[0]);
        a = trnsKey && s[0] === trnsKey[0] ? 0 : full;
        break;
      case 2:
        [r, g, b] = s;
        a =
          trnsKey &&
          s[0] === trnsKey[0] &&
          s[1] === trnsKey[1] &&
          s[2] === trnsKey[2]
            ? 0
            : full;
        break;
      case 3: {
        const i = s[0];
        r = palette![i * 3];
        g = palette![i * 3 + 1];
        b = palette![i * 3 + 2];
        a = trns && i < trns.length ? trns[i] : 255;
        break;
      }
      case 4:
        r = g = b = s[0];
        a = s[1];
        break;
      default:
        [r, g, b, a] = s;
    }
    if (depth === 16) {
      rgba.writeUInt16BE(r, o);
      rgba.writeUInt16BE(g, o + 2);
      rgba.writeUInt16BE(b, o + 4);
      rgba.writeUInt16BE(a, o + 6);
    } else {
      rgba[o] = r;
      rgba[o + 1] = g;
      rgba[o + 2] = b;
      rgba[o + 3] = a;
    }
  };

  let offset = 0;
  const passes = interlace ? ADAM7 : [[0, 0, 1, 1]];
  for (const [x0, y0, dx, dy] of passes) {
    const pw = Math.ceil((width - x0) / dx);
    const ph = Math.ceil((height - y0) / dy);
    if (pw <= 0 || ph <= 0) continue;
    const stride = Math.ceil((pw * bitsPerPixel) / 8);
    let prev: Buffer = Buffer.alloc(stride);
    for (let row = 0; row < ph; row++) {
      const filter = raw[offset];
      const line = Buffer.from(raw.subarray(offset + 1, offset + 1 + stride));
      offset += 1 + stride;
      for (let i = 0; i < stride; i++) {
        const a = i >= filterBpp ? line[i - filterBpp] : 0;
        const b = prev[i];
        const c = i >= filterBpp ? prev[i - filterBpp] : 0;
        if (filter === 1) line[i] = (line[i] + a) & 0xff;
        else if (filter === 2) line[i] = (line[i] + b) & 0xff;
        else if (filter === 3) line[i] = (line[i] + ((a + b) >> 1)) & 0xff;
        else if (filter === 4) line[i] = (line[i] + paeth(a, b, c)) & 0xff;
        else if (filter !== 0)
          throw new Error(`${name} has unknown filter ${filter}`);
      }
      for (let col = 0; col < pw; col++) {
        const s: number[] = [];
        for (let ch = 0; ch < channels; ch++) {
          const idx = col * channels + ch;
          if (bitDepth === 16) s.push(line.readUInt16BE(idx * 2));
          else if (bitDepth === 8) s.push(line[idx]);
          else {
            const bit = idx * bitDepth;
            s.push((line[bit >> 3] >> (8 - bitDepth - (bit & 7))) & maxSample);
          }
        }
        writePixel(x0 + col * dx, y0 + row * dy, s);
      }
      prev = line;
    }
  }
  return { width, height, depth, rgba, kept };
}

function padToSquare(png: Png, side: number): Png {
  const bpp = png.depth === 16 ? 8 : 4;
  const rgba = Buffer.alloc(side * side * bpp);
  const rowBytes = png.width * bpp;
  for (let y = 0; y < png.height; y++) {
    png.rgba.copy(rgba, y * side * bpp, y * rowBytes, (y + 1) * rowBytes);
  }
  return { ...png, width: side, height: side, rgba };
}

/**
 * fix webgl textures because they have to be power of two squares for some
 * reason
 */
export function padTextures(files: GameFiles): string[] {
  const padded: string[] = [];
  let checked = 0;
  for (const [rel, data] of files) {
    if (!isTexture(rel)) continue;
    if (!/\.png$/i.test(rel)) {
      log.warn(
        `${rel} is not a PNG! not checked for webgl size, may cause crashes`,
      );
      continue;
    }
    checked++;
    const size = pngSize(data);
    if (!size) throw new Error(`${rel} is not a valid PNG!`);
    const { width, height } = size;
    if (width === height && isPowerOfTwo(width)) continue;
    const side = nextPowerOfTwo(Math.max(width, height));
    files.set(rel, encodePng(padToSquare(decodePng(data, rel), size)));
    padded.push(`${rel}: ${width}x${height} -> ${side}x${side}`);
  }
  log.info(`checked ${checked} texture(s): ` + (padded.length ? `padded ${padded.length} to ^2` : 'all are ^2'));
  padded.forEach((p) => log.info('padded: ' + p));
  return padded;
}

export function prepare(options: PrepareOptions = {}): PrepareResult {
  const patchDir = options.patchDir || PATCH_DIR;
  const source = findSource(options.source);
  log.info(`Balatro source: ${source}`);
  const files = loadBalatro(source);

  const version = (files.get('version.jkr') || '')
    .toString()
    .split(/\r?\n/)[0]
    .trim();
  if (!version.startsWith(EXPECTED_VERSION)) {
    log.warn(
      `this version may not work! Balatro v${version || '(unknown)'}, patch target v${EXPECTED_VERSION}`,
    );
  }

  // apply patches
  const patchNames = listPatches(options.patchDir, options.exclude);
  const failed: string[] = [];
  const fuzzy: string[] = [];
  let touched = 0;
  for (const name of patchNames) {
    const patches = parsePatch(
      fs.readFileSync(path.join(patchDir, name), 'utf8'),
    );
    touched += patches.length;
    for (const fp of patches) {
      const label = name + ': ' + (fp.newPath || fp.oldPath);
      if (!fp.newPath) {
        if (fp.oldPath) files.delete(fp.oldPath);
        continue;
      }
      const base = fp.oldPath ? files.get(fp.oldPath) : Buffer.alloc(0);
      if (!base) {
        failed.push(`${label} is not in your copy of Balatro`);
        continue;
      }
      const { text, results }: ApplyResult = applyHunks(
        base.toString('utf8'),
        fp.hunks,
      );
      for (const r of results) {
        if (r.status === 'failed')
          failed.push(`${label}: hunk ${r.hunk} near line ${r.line}`);
        if (r.status === 'fuzzy')
          fuzzy.push(`${label}: hunk ${r.hunk} at line ${r.line}`);
      }
      files.set(fp.newPath, Buffer.from(text, 'utf8'));
    }
  }
  const versionOverlay = path.join(patchDir, 'version.jkr');
  if (fs.existsSync(versionOverlay))
    files.set('version.jkr', fs.readFileSync(versionOverlay));

  log.info(
    `applied ${patchNames.length} patch(es) to ${touched} file(s)` +
      (fuzzy.length ? `, ${fuzzy.length} placed by context` : ''),
  );
  fuzzy.forEach((f) => log.warn('fuzzy: ' + f));
  if (failed.length) {
    failed.forEach((f) => log.error('FAILED: ' + f));
    if (!options.force) {
      throw new Error(
        `${failed.length} part(s) of the patch did not apply. try --force to force it or create an issue in the repo.`,
      );
    }
  }

  const padded = padTextures(files);

  const out = options.out || OUT_DIR;
  fs.rmSync(out, { recursive: true, force: true });
  for (const [rel, data] of files) {
    const dest = path.join(out, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, data);
  }
  log(`[prepare] wrote ${files.size} files to ${path.relative(ROOT, out) || out}`);
  return { out, source, failed, fuzzy, padded };
}
