import { createServer } from 'node:http'
import { once } from 'node:events'

const paths = ['/v1/chat/completions', '/v1/responses', '/v1/messages']
export async function provider() {
  const calls = []
  const server = createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Authorization, Content-Type, x-api-key, anthropic-version, anthropic-dangerous-direct-browser-access'
    )
    if (req.method === 'OPTIONS') return res.writeHead(204).end()
    if (req.method !== 'POST' || !paths.includes(req.url)) return res.writeHead(404).end()
    let body = ''
    for await (const chunk of req) body += chunk
    const data = JSON.parse(body)
    const { authorization: auth, origin, referer: referrer } = req.headers
    const apiKey = req.headers['x-api-key']
    const version = req.headers['anthropic-version']
    const direct = req.headers['anthropic-dangerous-direct-browser-access']
    calls.push({ url: req.url, auth, apiKey, version, direct, data, origin, referrer })
    const responses = req.url === '/v1/responses'
    const anthropic = req.url === '/v1/messages'
    if (data.model === 'broken' || (anthropic ? !apiKey || !version || !direct || auth : !auth || apiKey)) {
      return res.writeHead(401).end('never-disclose-provider-details')
    }
    const input = responses ? data.input : data.messages
    if (!Array.isArray(input) || data.model === 'bad-effort') return res.writeHead(400).end('rejected')
    const followup = input.length > (responses || anthropic ? 1 : 2)
    const text =
      data.model === 'echo'
        ? auth || apiKey
        : followup
          ? '**接口测试 · 追问**\n\n已收到上一轮对话和本轮追问。'
          : '### 接口测试 · 已收到题目\n\n这是本地模拟服务返回的结果，用于验证对话、公式和前端直连。\n\n- 数学排版测试 $n-1 \\geq 2$\n- **Markdown** 显示正常'
    const hidden = 'fixture-internal-only'
    res.setHeader('Content-Type', 'application/json')
    if (responses) {
      res.end(
        JSON.stringify({
          status: 'completed',
          output: [
            { type: 'reasoning', content: [{ type: 'output_text', text: hidden }] },
            { type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] }
          ]
        })
      )
    } else if (anthropic) {
      res.end(
        JSON.stringify({
          content: [
            { type: 'thinking', thinking: hidden },
            { type: 'text', text }
          ]
        })
      )
    } else {
      res.end(
        JSON.stringify({
          choices: [{ message: { role: 'assistant', content: text, reasoning_content: hidden } }]
        })
      )
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port + '/v1'
  return { base, calls, close: () => server.close() }
}
