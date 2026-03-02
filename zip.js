// Minimal ZIP file builder using STORE method (no compression).
// Perfect for already-compressed formats like JPEG, PNG, WebP.

class ZipBuilder {
  constructor() {
    this.files = [];
  }

  addFile(name, data) {
    // data should be a Uint8Array
    this.files.push({ name: new TextEncoder().encode(name), data });
  }

  _dosDateTime(date) {
    const time =
      ((date.getHours() & 0x1f) << 11) |
      ((date.getMinutes() & 0x3f) << 5) |
      ((date.getSeconds() >> 1) & 0x1f);
    const dateVal =
      (((date.getFullYear() - 1980) & 0x7f) << 9) |
      (((date.getMonth() + 1) & 0x0f) << 5) |
      (date.getDate() & 0x1f);
    return { time, date: dateVal };
  }

  _crc32(data) {
    let crc = 0xffffffff;
    for (let i = 0; i < data.length; i++) {
      crc ^= data[i];
      for (let j = 0; j < 8; j++) {
        crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
      }
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  build() {
    const now = new Date();
    const { time, date } = this._dosDateTime(now);
    const parts = [];
    const centralEntries = [];
    let offset = 0;

    for (const file of this.files) {
      const crc = this._crc32(file.data);
      const nameLen = file.name.length;
      const dataLen = file.data.length;

      // Local file header (30 bytes + name + data)
      const local = new ArrayBuffer(30 + nameLen);
      const lv = new DataView(local);
      lv.setUint32(0, 0x04034b50, true);   // signature
      lv.setUint16(4, 20, true);            // version needed
      lv.setUint16(6, 0, true);             // flags
      lv.setUint16(8, 0, true);             // compression: STORE
      lv.setUint16(10, time, true);         // mod time
      lv.setUint16(12, date, true);         // mod date
      lv.setUint32(14, crc, true);          // crc32
      lv.setUint32(18, dataLen, true);      // compressed size
      lv.setUint32(22, dataLen, true);      // uncompressed size
      lv.setUint16(26, nameLen, true);      // name length
      lv.setUint16(28, 0, true);            // extra length
      new Uint8Array(local, 30).set(file.name);

      // Central directory entry (46 bytes + name)
      const central = new ArrayBuffer(46 + nameLen);
      const cv = new DataView(central);
      cv.setUint32(0, 0x02014b50, true);    // signature
      cv.setUint16(4, 20, true);            // version made by
      cv.setUint16(6, 20, true);            // version needed
      cv.setUint16(8, 0, true);             // flags
      cv.setUint16(10, 0, true);            // compression: STORE
      cv.setUint16(12, time, true);         // mod time
      cv.setUint16(14, date, true);         // mod date
      cv.setUint32(16, crc, true);          // crc32
      cv.setUint32(20, dataLen, true);      // compressed size
      cv.setUint32(24, dataLen, true);      // uncompressed size
      cv.setUint16(28, nameLen, true);      // name length
      cv.setUint16(30, 0, true);            // extra length
      cv.setUint16(32, 0, true);            // comment length
      cv.setUint16(34, 0, true);            // disk number
      cv.setUint16(36, 0, true);            // internal attr
      cv.setUint32(38, 0, true);            // external attr
      cv.setUint32(42, offset, true);       // local header offset
      new Uint8Array(central, 46).set(file.name);

      parts.push(new Uint8Array(local));
      parts.push(file.data);
      centralEntries.push(new Uint8Array(central));

      offset += 30 + nameLen + dataLen;
    }

    const centralOffset = offset;
    let centralSize = 0;
    for (const entry of centralEntries) {
      parts.push(entry);
      centralSize += entry.length;
    }

    // End of central directory (22 bytes)
    const eocd = new ArrayBuffer(22);
    const ev = new DataView(eocd);
    ev.setUint32(0, 0x06054b50, true);              // signature
    ev.setUint16(4, 0, true);                        // disk number
    ev.setUint16(6, 0, true);                        // central dir disk
    ev.setUint16(8, this.files.length, true);         // entries on disk
    ev.setUint16(10, this.files.length, true);        // total entries
    ev.setUint32(12, centralSize, true);              // central dir size
    ev.setUint32(16, centralOffset, true);            // central dir offset
    ev.setUint16(20, 0, true);                        // comment length
    parts.push(new Uint8Array(eocd));

    // Concatenate all parts
    let totalLen = 0;
    for (const p of parts) totalLen += p.length;
    const result = new Uint8Array(totalLen);
    let pos = 0;
    for (const p of parts) {
      result.set(p, pos);
      pos += p.length;
    }
    return result;
  }
}
