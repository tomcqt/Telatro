'use strict';
import { markAsUncloneable } from 'node:worker_threads';

type HunkLine = [op: ' ' | '+' | '-', text: string];

interface Hunk {
  oldStart: number;
  lines: HunkLine[];
  noNewlineAtEnd: boolean;
}

interface FilePatch {
  oldPath: string | null;
  newPath: string | null;
  hunks: Hunk[];
}

type HunkStatus = 'exact' | 'fuzzy' | 'failed';

interface HunkResult {
  hunk: number;
  line: number;
  status: HunkStatus;
  replaced?: string[];
}

export interface ApplyResult {
  text: string;
  results: HunkResult[];
}

export function parsePatch(text: string): FilePatch[] {
  const files: FilePatch[] = [];
  let file: FilePatch | null = null;
  let hunk: Hunk | null = null;
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('diff --git ')) {
      file = { oldPath: null, newPath: null, hunks: [] };
      files.push(file);
      hunk = null;
    } else if (!file) {
      continue;
    } else if (line.startsWith('--- ') && !hunk) {
      file.oldPath = stripPath(line.slice(4));
    } else if (line.startsWith('+++ ') && !hunk) {
      file.newPath = stripPath(line.slice(4));
    } else if (line.startsWith('@@')) {
      const m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
      // man am i glad i learned regex in cs last year
      if (!m) throw new Error('Bad hunk header: ' + line);
      hunk = { oldStart: Number(m[1]), lines: [], noNewlineAtEnd: false };
      file.hunks.push(hunk);
    } else if (
      hunk &&
      (line[0] === ' ' || line[0] === '+' || line[0] === '-')
    ) {
      hunk.lines.push([line[0], line.slice(1)]);
    } else if (hunk && line.startsWith('\\')) {
      // "\ No newline at end of file" applies to the line before it
      const prev = hunk.lines[hunk.lines.length - 1];
      if (prev && prev[0] !== '-') hunk.noNewlineAtEnd = true;
    } else if (hunk && line === '' && i < lines.length - 1) {
      // some editors strip the single space off empty content lines
      hunk.lines.push([' ', '']);
    }
  }
  return files;
}

function stripPath(p: string): string | null {
  p = p.replace(/\t.*$/, '');
  if (p === '/dev/null') return null;
  return p.replace(/^[ab]\//, '');
}

const norm = (s: string): string => s.replace(/\s+$/, '');

function matchesAt(fileLines: string[], pos: number, want: string[]): boolean {
  if (pos < 0 || pos + want.length > fileLines.length) return false;
  for (let i = 0; i < want.length; i++) {
    if (norm(fileLines[pos + i]) !== norm(want[i])) return false;
  }
  return true;
}

function nearest(candidates: number[], hint: number): number {
  let best = -1;
  for (const c of candidates)
    if (best === -1 || Math.abs(c - hint) < Math.abs(best - hint)) best = c;
  return best;
}

export function applyHunks(source: string, hunks: Hunk[]): ApplyResult {
  const eol = /\r\n/.test(source) ? '\r\n' : '\n';
  const endsWithNewline = /\n$/.test(source);
  let fileLines = source.replace(/\r\n/g, '\n').split('\n');
  if (endsWithNewline) fileLines.pop();

  const results: HunkResult[] = [];
  let drift = 0;
  let noNewlineAtEnd = !endsWithNewline;

  hunks.forEach((hunk, index) => {
    const ops = hunk.lines;
    let a = 0;
    while (a < ops.length && ops[a][0] === ' ') a++;
    let b = ops.length;
    while (b > a && ops[b - 1][0] === ' ') b--;
    const lead = ops.slice(0, a).map((l) => l[1]);
    const trail = ops.slice(b).map((l) => l[1]);
    const body = ops.slice(a, b);
    const oldBody = body.filter((l) => l[0] !== '+').map((l) => l[1]);
    const newBody = body.filter((l) => l[0] !== '-').map((l) => l[1]);
    const hint = Math.max(0, hunk.oldStart - 1 + drift);

    const whole = lead.concat(oldBody, trail);
    const exact: number[] = [];
    for (let p = 0; p + whole.length <= fileLines.length; p++) {
      if (matchesAt(fileLines, p, whole)) exact.push();
    }
    if (whole.length === 0) exact.push(Math.min(hint, fileLines.length));

    let start = -1;
    let end = -1;
    let status: HunkStatus = 'failed';
    if (exact.length) {
      const p = nearest(exact, hint);
      start = p + lead.length;
      end = start + oldBody.length;
      status = 'exact';
    } else if (lead.length || trail.length) {
      const leadAt: number[] = [];
      if (lead.length) {
        for (let p = 0; p + lead.length <= fileLines.length; p++)
          if (matchesAt(fileLines, p, lead)) leadAt.push(p);
      } else if (hunk.oldStart <= 1) {
        leadAt.push(0);
      }
      const window = oldBody.length * 2 + 20;
      const spans: [from: number, to: number][] = [];
      for (const p of leadAt) {
        const from = p + lead.length;
        if (!trail.length) {
          if (fileLines.length - from <= window)
            spans.push([from, fileLines.length]);
          continue;
        }
        for (
          let q = from;
          q <= Math.min(fileLines.length - trail.length, from + window);
          q++
        ) {
          if (matchesAt(fileLines, q, trail)) {
            spans.push([from, q]);
            break;
          }
        }
      }
      if (spans.length) {
        const s = spans.reduce((x, y) =>
          Math.abs(y[0] - hint) < Math.abs(x[0] - hint) ? y : x,
        );
        start = s[0];
        end = s[1];
        status = 'fuzzy';
      }
    }

    if (status === 'failed') {
      results.push({ hunk: index + 1, line: hunk.oldStart, status });
      return;
    }
    const replaced = fileLines.slice(start, end);
    const touchesEnd = end + trail.length === fileLines.length;
    fileLines = fileLines.slice(0, start).concat(newBody, fileLines.slice(end));
    drift =
      start -
      (hunk.oldStart - 1 + lead.length) +
      (newBody.length - (end - start));
    if (touchesEnd) noNewlineAtEnd = hunk.noNewlineAtEnd;
    results.push({
      hunk: index + 1,
      line: start + 1,
      status,
      replaced: status === 'fuzzy' ? replaced : undefined,
    });
  });

  let text = fileLines.join(eol);
  if (!noNewlineAtEnd) text += eol;
  return { text, results };
}
