// A plain zip file, stored and not compressed, so that many notes can leave as one download without a library.

export interface TextFile {
  /** With / between folders. */
  path: string;
  text: string;
}

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of bytes) c = TABLE[(c ^ byte) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** The older 16-bit fields hold at most this many files. */
export const ZIP_LIMIT = 65_535;

export function zip(files: TextFile[], at: Date): Uint8Array<ArrayBuffer> {
  if (files.length > ZIP_LIMIT) throw new Error('Too many files for one zip.');
  const encoder = new TextEncoder();
  const time = (at.getHours() << 11) | (at.getMinutes() << 5) | (at.getSeconds() >> 1);
  const date = (Math.max(0, at.getFullYear() - 1980) << 9) | ((at.getMonth() + 1) << 5) | at.getDate();
  const local: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.path);
    const body = encoder.encode(file.text);
    // What both headers share: version 2.0, names in UTF-8, stored, when, checksum, sizes, name length, no extra field.
    const shared = new DataView(new ArrayBuffer(26));
    [20, 0x0800, 0, time, date].forEach((v, i) => shared.setUint16(i * 2, v, true));
    [crc32(body), body.length, body.length].forEach((v, i) => shared.setUint32(10 + i * 4, v, true));
    shared.setUint16(22, name.length, true);
    const common = new Uint8Array(shared.buffer);
    local.push(Uint8Array.of(0x50, 0x4b, 3, 4), common, name, body);
    // Comment length, disk, and two kinds of attributes: all none. Then where the file starts.
    const end = new DataView(new ArrayBuffer(14));
    end.setUint32(10, offset, true);
    central.push(Uint8Array.of(0x50, 0x4b, 1, 2, 20, 0), common, new Uint8Array(end.buffer), name);
    offset += 30 + name.length + body.length;
  }
  const size = central.reduce((sum, part) => sum + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  const out = new Uint8Array(offset + size + 22);
  let position = 0;
  for (const part of [...local, ...central, new Uint8Array(end.buffer)]) {
    out.set(part, position);
    position += part.length;
  }
  return out;
}
