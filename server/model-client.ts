import { lookup } from 'node:dns/promises'
import { request } from 'node:https'
import { isIP } from 'node:net'
import ipaddr from 'ipaddr.js'
import { fail } from './db.ts'

// Users choose their endpoint. Validate the canonical URL before storing and again at use.
export function endpoint(input: string) {
  let url: URL
  try {
    url = new URL(input)
  } catch {
    fail(400, '请填写完整的 HTTPS 接口地址。')
  }
  const host = url.hostname
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !host.includes('.') ||
    host.endsWith('.') ||
    isIP(host) ||
    host.startsWith('[') ||
    /(?:^|\.)(?:local|localhost|internal|lan|home|localdomain)$/.test(host) ||
    !/^[a-z0-9.-]+$/.test(host) ||
    input.includes('?') ||
    input.includes('#')
  ) {
    fail(400, '请填写公网 HTTPS 域名地址，不要包含密钥、参数或片段。')
  }
  const path = url.pathname.replace(/\/+$/, '').replace(/\/chat\/completions$/i, '')
  return url.origin + path
}

export function isPublic(address: string) {
  const ip = ipaddr.parse(address)
  if (ip.range() !== 'unicast') return false
  return ip.kind() === 'ipv4' || (ip.toByteArray()[0] & 224) === 32
}

export type Transport = (
  baseUrl: string,
  key: string,
  payload: string
) => Promise<{ status: number; body: string }>

// Resolve once, reject mixed public/private results, and connect to the checked IP.
// Keep the original DNS name for Host, TLS SNI and certificate verification.
export const sendToProvider: Transport = async (baseUrl, key, payload) => {
  const url = new URL(endpoint(baseUrl) + '/chat/completions')
  const addresses = await lookup(url.hostname, { all: true })
  if (!addresses.length || addresses.some((ip) => !isPublic(ip.address)))
    fail(400, '模型地址必须指向公网服务。')
  const address = addresses.find((ip) => ip.family === 4) ?? addresses[0]
  return new Promise((resolve, reject) => {
    const req = request(
      {
        method: 'POST',
        hostname: address.address,
        servername: url.hostname,
        port: url.port || 443,
        path: url.pathname,
        agent: false,
        signal: AbortSignal.timeout(60000),
        rejectUnauthorized: true,
        headers: {
          Host: url.host,
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + key,
          'Content-Length': Buffer.byteLength(payload)
        }
      },
      (res) => {
        const status = res.statusCode ?? 502
        res.on('error', reject)
        if (status < 200 || status >= 300) {
          resolve({ status, body: '' })
          res.destroy()
          return
        }
        const chunks: Buffer[] = []
        let size = 0
        res.on('data', (chunk: Buffer) => {
          size += chunk.length
          if (size > 2 * 1024 * 1024) {
            res.destroy(new Error('Response too large'))
            return
          }
          chunks.push(chunk)
        })
        res.on('end', () => resolve({ status, body: Buffer.concat(chunks).toString('utf8') }))
      }
    )
    req.on('error', reject)
    req.end(payload)
  })
}

export async function completion(send: Transport, baseUrl: string, key: string, requestBody: unknown) {
  let response
  try {
    response = await send(baseUrl, key, JSON.stringify(requestBody))
  } catch (error) {
    if (error instanceof Error && 'public' in error) throw error
    fail(
      502,
      error instanceof Error && error.name === 'AbortError'
        ? '讲解超时，请稍后重试。'
        : '无法连接你的模型服务，请检查接口地址。'
    )
  }
  if (response.status < 200 || response.status >= 300)
    fail(
      502,
      response.status === 429
        ? '你的模型服务繁忙或可用额度不足，请查看服务商账户。'
        : [401, 403].includes(response.status)
          ? '鉴权失败，请检查个人 API 密钥。'
          : '模型调用失败，请检查接口地址、模型名称和参数。'
    )
  let content
  try {
    content = JSON.parse(response.body)?.choices?.[0]?.message?.content
  } catch {
    /* invalid response */
  }
  if (typeof content !== 'string' || !content.trim() || content.length > 30000 || content.includes(key))
    fail(502, '未收到有效回复，请检查模型配置。')
  return content.trim()
}
