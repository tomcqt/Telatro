'use strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { readZip } from './zip.js';
import { getLogger } from '../logger.js';
import { parsePatch, applyHunks, type ApplyResult } from './patch.js';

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

const ROOT = path.resolve(import.meta.dirname, '../..');
const SRC = path.resolve(import.meta.dirname, '..'); // maybe this should be
// based on ROOT for slightly better performance but its very small gain so it
// doesnt really matter computers are fast
export const PATCH_DIR = path.join(SRC, 'patch');
export const OUT_DIR = path.join(ROOT, 'build', 'game');
const EXPECTED_VERSION = '1.0.1o'; // just in case someone builds with a newer
// version
// TODO: move EXPECTED_VERSION to some sort of root config file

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

function findSource(explicit?: string): string {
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

const listGameFiles = (dir: string): string[] =>
  walk(dir).filter(isGameFile).sort();

function loadBalatro(source: string): GameFiles {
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

const listPatches = (
  dir: string = PATCH_DIR,
  exclude: string[] = [],
): string[] =>
  walk(dir)
    .filter((f) => f.endsWith('.patch') && !exclude.includes(f))
    .sort();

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
  // FIXME: incomplete
}
