import { createServer } from 'node:http'
import { once } from 'node:events'

export async function provider() {
  const calls = []
  const server = createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    const data = JSON.parse(body)
    calls.push({ url: req.url, auth: req.headers.authorization, data })
    if (data.model === 'broken') {
      res.writeHead(401).end('never-disclose-provider-details')
      return
    }
    const followup = data.messages.length > 2
    const text = followup
      ? '**接口测试 · 追问**\n\n已收到上一轮对话和本轮追问。'
      : '### 接口测试 · 已收到题目\n\n这是本地模拟服务返回的结果，用于验证对话、公式和多设备同步。\n\n- 数学排版测试 $n-1 \\geq 2$\n- **Markdown** 显示正常'
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: text } }] }))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port + '/v1'
  // Test transport always terminates at the local fixture. It cannot contact a configured provider.
  const send = async (_url, key, body) => {
    const res = await fetch(base + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body
    })
    return { status: res.status, body: await res.text() }
  }
  return { base, send, calls, close: () => server.close() }
}
