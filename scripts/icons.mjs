import { Resvg } from '@resvg/resvg-js'
import { readFileSync, writeFileSync } from 'node:fs'

const mark = readFileSync('public/logo.svg', 'utf8')
function render(file, width, padding, radius = 0) {
  const side = Math.round(width * (1 - padding * 2))
  const offset = (width - side) / 2
  const icon = mark.replace('width="48" height="48"',
    `width="${side}" height="${side}" x="${offset}" y="${offset}"`)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${width}">
    <rect width="100%" height="100%" rx="${radius * width}" fill="white"/>${icon}</svg>`
  writeFileSync(file, new Resvg(svg).render().asPng())
}
for (const size of [192, 512]) render(`public/icon-${size}.png`, size, .11, .21)
render('public/apple-touch-icon.png', 180, .12)
render('public/maskable.png', 512, .18)
