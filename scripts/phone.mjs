import { randomBytes } from 'node:crypto'
import { createReadStream, readdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { join, relative, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import qr from 'qrcode-terminal'

const privateIp = /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/
const addresses = Object.entries(networkInterfaces())
  .filter(([name]) => !/^(utun|tun|tap|vpn|docker|veth|br-|vmnet|tailscale|wg)/i.test(name))
  .flatMap(([, ips]) =>
    ips.filter((ip) => ip.family === 'IPv4' && !ip.internal && privateIp.test(ip.address))
  )
  .map((ip) => ip.address)
const host = process.argv[2] || addresses[0]
if (host !== '127.0.0.1' && !addresses.includes(host)) {
  console.error('请先连接可信的局域网。可选地址为 ' + (addresses.join('、') || '127.0.0.1（仅本机）'))
  process.exit(1)
}

const base = '/' + randomBytes(16).toString('base64url') + '/'
const port = 4174
const root = fileURLToPath(new URL('../dist/', import.meta.url))
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf'
}
// A temporary, read-only view of the build under an unguessable URL.
const files = new Map()
for (const item of readdirSync(root, { recursive: true, withFileTypes: true })) {
  if (!item.isFile() || !Object.hasOwn(types, extname(item.name))) continue
  const file = join(item.parentPath, item.name)
  files.set(base + relative(root, file).replaceAll('\\', '/'), file)
}
files.set(base, files.get(base + 'index.html'))
const server = createServer((req, res) => {
  const file = files.get(req.url.split('?')[0])
  if (!file || !['GET', 'HEAD'].includes(req.method) || req.headers.host !== host + ':' + port) {
    res.writeHead(404).end()
    return
  }
  res.setHeader('Content-Type', types[extname(file)])
  res.setHeader('Referrer-Policy', 'no-referrer')
  if (req.method === 'HEAD') return res.end()
  createReadStream(file)
    .on('error', () => res.destroy())
    .pipe(res)
})
server.listen(port, host, () => {
  const url = 'http://' + host + ':' + port + base
  console.log('手机连接同一 Wi-Fi，用浏览器扫码打开\n' + url)
  qr.generate(url, { small: true })
  console.log('HTTP 仅供可信局域网临时练习。请勿转发二维码。按 Ctrl+C 停止本次预览。')
  for (const ip of addresses.filter((ip) => ip !== host)) console.log('其他网卡可运行 npm run phone -- ' + ip)
})
