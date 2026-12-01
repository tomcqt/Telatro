import * as zlib from 'zlib';
const ZipSig = {
    EOCD: 0x06054b50,
    CEN: 0x02014b50,
    LOC: 0x04034b50,
};
function findEocd(buf) {
    const stop = Math.max(0, buf.length - 22 - 0xffff);
    for (let i = buf.length - 22; i >= stop; i--) {
        if (buf.readUInt32LE(i) === ZipSig.EOCD)
            return i;
    }
    throw new Error('Not a zip archive (no EOCD found)');
}
export function readZip(buf) {
    const eocd = findEocd(buf);
    const count = buf.readUInt16LE(eocd + 10);
    const cdSize = buf.readUInt16LE(eocd + 12);
    const cdOffset = buf.readUInt32LE(eocd + 16);
    if (count === 0xffff || cdOffset === 0xffffffff)
        throw new Error('Zip64 is not supported');
    const shift = eocd - (cdOffset + cdSize); // .exe part
    const files = [];
    let p = cdOffset + shift;
    for (let n = 0; n < count; n++) {
        if (buf.readUInt32LE(p) !== ZipSig.CEN)
            throw new Error('Corrupt zip');
        const flags = buf.readUInt16LE(p + 8);
        const method = buf.readUInt16LE(p + 10);
        const compSize = buf.readUInt32LE(p + 20);
        const nameLen = buf.readUInt16LE(p + 28);
        const extraLen = buf.readUInt16LE(p + 30);
        const commentLen = buf.readUInt16LE(p + 32);
        const localOffset = buf.readUInt32LE(p + 42) + shift;
        const name = buf.toString(flags & 0x800 ? 'utf8' : 'latin1', p + 46, p + 46 + nameLen);
        p += 46 + nameLen + extraLen + commentLen;
        if (name.endsWith('/'))
            continue;
        if (flags & 1)
            throw new Error('Encrypted zip entries not supported ' + name);
        if (buf.readUInt32LE(localOffset) !== ZipSig.LOC)
            throw new Error('Corrupt zip entry ' + name);
        const start = localOffset +
            30 +
            buf.readUInt16LE(localOffset + 26) +
            buf.readUInt16LE(localOffset + 28);
        const raw = buf.subarray(start, start + compSize);
        let data;
        if (method === 0)
            data = Buffer.from(raw);
        else if (method === 8)
            data = zlib.inflateRawSync(raw);
        else
            throw new Error('Unsupported zip method ' + method + ' for ' + name);
        files.push({ path: name.replace(/\\/g, '/'), data });
    }
    return files;
}
//# sourceMappingURL=zip.js.map