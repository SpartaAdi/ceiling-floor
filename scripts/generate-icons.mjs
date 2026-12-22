// Generates PWA PNG icons + favicon.svg with zero image dependencies.
import { deflateSync } from 'node:zlib'
import { writeFileSync, mkdirSync } from 'node:fs'

const GREEN = [18, 56, 47], WHITE = [255, 255, 255], BLUE = [122, 165, 255], MINT = [127, 224, 200], YELLOW = [255, 209, 92]

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc32 = (buf) => {
  let c = 0xffffffff
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}
const png = (size, px) => {
  const raw = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0
    px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))])
}

const roundRect = (x, y, x0, y0, x1, y1, r) => {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false
  const cx = Math.min(Math.max(x, x0 + r), x1 - r), cy = Math.min(Math.max(y, y0 + r), y1 - r)
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r
}
// Shapes in a 0..1 unit space: three areas standing between a floor and a ceiling line.
const RECTS = [ // colour, x, y, width, height (before scaling)
  [BLUE, 0.24, 0.34, 0.14, 0.44],
  [MINT, 0.43, 0.27, 0.14, 0.51],
  [YELLOW, 0.62, 0.46, 0.14, 0.32],
  [WHITE, 0.18, 0.24, 0.64, 0.035],
  [WHITE, 0.18, 0.565, 0.64, 0.035],
]
const at = (v, s) => 0.5 + (v - 0.5) * s
const shapes = (s) => RECTS.map(([c, x, y, w, h]) => ({ c, t: (u, v) => u >= at(x, s) && u <= at(x + w, s) && v >= at(y, s) && v <= at(y + h, s) }))

const render = (size, { maskable = false, rounded = false } = {}) => {
  const px = Buffer.alloc(size * size * 4)
  const SS = 4, sh = shapes(maskable ? 0.78 : 1)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let r = 0, g = 0, b = 0, a = 0
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const u = (x + (sx + 0.5) / SS) / size, v = (y + (sy + 0.5) / SS) / size
      const inBg = rounded ? roundRect(u, v, 0, 0, 1, 1, 0.22) : true
      if (!inBg) continue
      let col = GREEN
      for (const s of sh) if (s.t(u, v)) col = s.c
      r += col[0]; g += col[1]; b += col[2]; a += 255
    }
    const n = SS * SS, i = (y * size + x) * 4
    const cov = a / 255 || 1
    px[i] = r / cov; px[i + 1] = g / cov; px[i + 2] = b / cov; px[i + 3] = a / n
  }
  return png(size, px)
}

mkdirSync('public', { recursive: true })
writeFileSync('public/pwa-192x192.png', render(192, { rounded: true }))
writeFileSync('public/pwa-512x512.png', render(512, { rounded: true }))
writeFileSync('public/maskable-512x512.png', render(512, { maskable: true }))
writeFileSync('public/apple-touch-icon.png', render(180)) // iOS applies its own mask
const hex = (c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('')
const n = (v) => +(v * 100).toFixed(1)
writeFileSync(
  'public/favicon.svg',
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
<rect width="100" height="100" rx="22" fill="${hex(GREEN)}"/>
${RECTS.map(([c, x, y, w, h]) => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${hex(c)}"/>`).join('\n')}
</svg>
`,
)
console.log('Icons written to public/')
