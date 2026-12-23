import { createServer } from 'node:http'
import { once } from 'node:events'

export async function provider() {
  const calls = []
  const server = createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type')
    if (req.method === 'OPTIONS') return res.writeHead(204).end()
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') return res.writeHead(404).end()
    let body = ''
    for await (const chunk of req) body += chunk
    const data = JSON.parse(body)
    calls.push({
      url: req.url,
      auth: req.headers.authorization,
      data,
      origin: req.headers.origin,
      referrer: req.headers.referer
    })
    if (data.model === 'broken') {
      res.writeHead(401).end('never-disclose-provider-details')
      return
    }
    if (data.model === 'echo') {
      res.end(JSON.stringify({ choices: [{ message: { content: req.headers.authorization } }] }))
      return
    }
    const followup = data.messages.length > 2
    const text = followup
      ? '**接口测试 · 追问**\n\n已收到上一轮对话和本轮追问。'
      : '### 接口测试 · 已收到题目\n\n这是本地模拟服务返回的结果，用于验证对话、公式和前端直连。\n\n- 数学排版测试 $n-1 \\geq 2$\n- **Markdown** 显示正常'
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: text } }] }))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port + '/v1'
  return { base, calls, close: () => server.close() }
}
