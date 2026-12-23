# 在浏览器中配置 AI 讲解

Stack408 不提供模型、密钥或公共额度。使用个人接口完全可选。真题和本地讲义的原有参考答案、批阅、自评均可独立使用。

## 连接服务商

1. 在 HTTPS 网站或本机回环地址打开「我的学习 → 个人 AI 配置」，也可以从题目下方的「AI 讲解」进入。
2. 输入服务名称和兼容 [OpenAI Chat Completions](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create) 的接口地址，如 `https://api.example.com/v1`。已有的 `/chat/completions` 后缀会自动处理。本机模型可使用 `http://127.0.0.1:端口/v1`。回环地址始终指向正在运行浏览器的设备。
3. 输入个人 API 密钥和模型标识。多个模型用逗号分隔。按供应商要求选择 `max_completion_tokens` 或 `max_tokens`。仅在这组模型均能接收 [WebP 图像输入](https://developers.openai.com/api/docs/guides/images-vision) 时勾选「支持识图」。同一接口可按能力分成不同配置。
4. 保存仅写入浏览器。点击「测试连接」并确认后，浏览器向选定模型发送一条简短的文字消息。测试和讲解均可能产生费用，测试不会发送题目或对话。
5. 在讲解窗口切换服务商和模型。可以请求提示、逐步讲解、错因分析、综合题得分要点或追问。模拟考试交卷后开放。模型输出仅供参考，不参与计分。

## 密钥和数据

- 默认只在当前页面的内存中保存密钥，刷新后可通过「填写密钥」重新输入。勾选保留后，密钥会写入该标签页的 [sessionStorage](https://developer.mozilla.org/zh-CN/docs/Web/API/Window/sessionStorage)。页面恢复时也可能恢复该会话。使用完可以点击「清除密钥」。更换接口地址必须重新输入密钥。
- 浏览器必须能够读取密钥才能直连，页面脚本与有相应权限的扩展可能接触到它。仅在可信设备、站点和接口上使用。阅读供应商的密钥规定，例如 [OpenAI 的密钥安全建议](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety) 明确建议避免在浏览器中使用其密钥。优先选择明确支持浏览器访问的服务和有独立限额的密钥。请勿将个人密钥写入源码、环境变量或部署产物。怀疑泄漏时请在服务商处撤销。
- 点击讲解后，本题文字或图片、关联材料和选择题作答发送给所选服务商。除提示模式外，还会附上可用的答案或讲解。综合题草稿仅在勾选后附带。使用王道本地包时，图文题同样会将相关图片发送给所选模型。
- 每题在本浏览器保留最近 20 轮讲解。仅追问会附带同一配置、同一接口的最近 3 轮对话。可在题目内清空对话。删除配置不影响已有讲解，也不会在服务商处撤销密钥。进度备份不包含 AI 配置、密钥或讲解。

## 连接失败时

浏览器直接向服务商发出带 `Authorization: Bearer …` 和 `Content-Type: application/json` 的 POST。无本站转发、共享凭据或自动重试。请求禁止跟随重定向，不附加浏览器 Cookie。

跨域时接口需要通过 [CORS 预检](https://developer.mozilla.org/zh-CN/docs/Web/HTTP/Guides/CORS)。服务商若允许设置来源，在 Pages 版填写 `https://albert-li-sz.github.io`，本机预览填写 `http://127.0.0.1:4173`。预检需允许 POST 及 Authorization、Content-Type 两个请求头，实际响应也需允许该来源。服务商禁止浏览器直连时请改用支持的服务，勿把密钥交给不可信的第三方代理。

401 或 403 通常需要核对密钥和模型权限。429 请检查额度和速率限制。测试成功但图文题失败时，请确认模型支持相应的图片格式和请求尺寸。
