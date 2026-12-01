interface ZipEntry {
    path: string;
    data: Buffer;
}
export declare function readZip(buf: Buffer): ZipEntry[];
export {};
