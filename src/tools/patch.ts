'use strict';

export type HunkLine = [op: ' ' | '+' | '-', text: string];

export interface Hunk {
  oldStart: number;
  lines: HunkLine[];
  noNewlineAtEnd: boolean;
}

export interface FilePatch {
  oldPath: string | null;
  newPath: string | null;
  hunks: Hunk[];
}

export type HunkStatus = 'exact' | 'fuzzy' | 'failed';

export interface HunkResult {
  hunk: number;
  line: number;
  status: HunkStatus;
  replaced?: string[];
}

export interface ApplyResult {
  text: string;
  results: HunkResult[];
}
