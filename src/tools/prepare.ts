import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as crypto from 'crypto';
import { readZip } from './zip.js';

const ROOT = path.resolve(import.meta.dirname, '../..');
const PATCH_DIR = path.join(ROOT, 'patches');
