// Zip без сторонних библиотек: чтение (stored и deflate) и запись (stored). Копия FinArs с Android — обычный zip.
const enc = new TextEncoder(), dec = new TextDecoder()
const MAX_FILE = 50 * 1024 * 1024, MAX_TOTAL = 1000 * 1024 * 1024, MAX_ENTRIES = 40000

const TABLE = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n })
export function crc32(b) { let c = -1; for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0 }

/** @param files [[name, Uint8Array|string]] */
export function writeZip(files, date = new Date()) {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1)
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()
  const parts = [], central = []
  let at = 0, size = 0
  for (const [name, body] of files) {
    const n = enc.encode(name), data = typeof body === 'string' ? enc.encode(body) : body, crc = crc32(data)
    const head = (sig, extra) => {
      const v = new DataView(new ArrayBuffer(sig === 0x04034b50 ? 30 : 46)); let p = 0
      const u16 = x => { v.setUint16(p, x, true); p += 2 }, u32 = x => { v.setUint32(p, x, true); p += 4 }
      u32(sig); if (extra) u16(20)
      u16(20); u16(0x0800); u16(0); u16(time); u16(day); u32(crc); u32(data.length); u32(data.length); u16(n.length); u16(0)
      if (extra) { u16(0); u16(0); u16(0); u32(0); u32(at) }
      return new Uint8Array(v.buffer)
    }
    const local = head(0x04034b50), dir = head(0x02014b50, true)
    parts.push(local, n, data); central.push(dir, n)
    at += local.length + n.length + data.length; size += dir.length + n.length
  }
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true)
  end.setUint32(12, size, true); end.setUint32(16, at, true)
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' })
}

/** Возвращает Map имя → () => Promise<Uint8Array>. Плохой файл — исключение. */
export function readZip(buffer) {
  const b = new Uint8Array(buffer), v = new DataView(buffer)
  let e = b.length - 22
  while (e >= 0 && e > b.length - 66000 && v.getUint32(e, true) !== 0x06054b50) e--
  if (e < 0 || v.getUint32(e, true) !== 0x06054b50) throw new Error('not a zip')
  const count = v.getUint16(e + 10, true)
  let p = v.getUint32(e + 16, true), total = 0
  if (count > MAX_ENTRIES) throw new Error('too many files')
  const out = new Map()
  for (let i = 0; i < count; i++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error('broken zip')
    const method = v.getUint16(p + 10, true), crc = v.getUint32(p + 16, true), packed = v.getUint32(p + 20, true), size = v.getUint32(p + 24, true)
    const nl = v.getUint16(p + 28, true), local = v.getUint32(p + 42, true)
    const name = dec.decode(b.subarray(p + 46, p + 46 + nl))
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true)
    if (name.endsWith('/') || name.includes('..') || name.startsWith('/')) continue
    if (size > MAX_FILE || (total += size) > MAX_TOTAL) throw new Error('too big')
    out.set(name, async () => {
      const from = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true)
      const raw = b.subarray(from, from + packed)
      const data = method === 0 ? raw.slice() : method === 8 ? await inflate(raw, size) : null
      if (!data || data.length !== size || crc32(data) !== crc) throw new Error('broken file ' + name)
      return data
    })
  }
  return out
}
/** Размер в заголовке может врать: останавливаемся, как только данных больше обещанного. */
async function inflate(raw, size) {
  const r = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
  const out = new Uint8Array(size)
  let n = 0
  for (;;) {
    const { done, value } = await r.read()
    if (done) break
    if (n + value.length > size) { r.cancel().catch(() => {}); throw new Error('too big') }
    out.set(value, n); n += value.length
  }
  return n === size ? out : null
}
export const text = b => dec.decode(b)
