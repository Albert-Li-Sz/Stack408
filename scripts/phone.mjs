// Opt-in preview, with a fresh private path for both API and site on each run.
import { randomBytes } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import { createApp } from '../server/app.ts'
import { connect } from '../server/db.ts'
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
const db = await connect()
const server = await createApp(db, { base, host: host + ':' + port })
const url = (await server.listen({ port, host })) + base
console.log('手机连接同一 Wi-Fi，用浏览器扫码打开\n' + url)
qr.generate(url, { small: true })
console.log('HTTP 地址仅供可信局域网体验。请勿使用常用密码或转发二维码。按 Ctrl+C 停止本次预览。')
for (const ip of addresses.filter((ip) => ip !== host)) console.log('其他网卡可运行 npm run phone -- ' + ip)
for (const event of ['SIGTERM', 'SIGINT'])
  process.once(event, async () => {
    await server.close()
    await db.end()
  })
