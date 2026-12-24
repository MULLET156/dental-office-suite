'use strict';
// A small ZIP writer (Node.js built-ins only), for one person's whole file.
const zlib = require('node:zlib');
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = TABLE[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

/** files: [{ name: 'Folder/File.pdf', data: Buffer }]. when: a Date, shown as local time in the zip. */
function makeZip(files, when = new Date()) {
  const time = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1); const date = ((when.getFullYear() - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();
  const out = []; const dir = []; let off = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, 'utf8'); const small = zlib.deflateRawSync(f.data); const store = small.length >= f.data.length; const data = store ? f.data : small;
    const h = Buffer.alloc(26); h.writeUInt16LE(20, 0); h.writeUInt16LE(0x800, 2); h.writeUInt16LE(store ? 0 : 8, 4); h.writeUInt16LE(time, 6); h.writeUInt16LE(date, 8); h.writeUInt32LE(crc32(f.data), 10); h.writeUInt32LE(data.length, 14); h.writeUInt32LE(f.data.length, 18); h.writeUInt16LE(name.length, 22);
    const tail = Buffer.alloc(14); tail.writeUInt32LE(off, 10);
    dir.push(Buffer.from('504b01021400', 'hex'), h, tail, name); out.push(Buffer.from('504b0304', 'hex'), h, name, data); off += 30 + name.length + data.length;
  }
  const d = Buffer.concat(dir); const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(d.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...out, d, end]);
}
module.exports = { makeZip };
