import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as crypto from 'crypto';
import { readZip, ZipEntry } from './zip.js';

const ROOT = path.resolve(import.meta.dirname, '../..');
const SRC = path.resolve(import.meta.dirname, '..'); // maybe this should be
// based on ROOT for slightly better performance but its very small gain so it
// doesnt really matter computers are fast
const PATCH_DIR = path.join(SRC, 'patch');
const OUT_DIR = path.join(ROOT, 'build', 'game');
const EXPECTED_VERSION = '1.0.1o'; // just in case someone builds with a newer
// version
// TODO: move EXPECTED_VERSION to some sort of root config file
