/**
 * 共享大模型调用层：AI 改写/对话与全局聊天共用。
 */
const MODE_TEXT = { polish: '润色', expand: '扩写', condense: '精简', rewrite: '重写' }
const TONE_TEXT = {
  official: '正式公文口径',
  rigorous: '严谨技术口径',
  plain: '简洁直述口径',
  briefing: '面向管理层的汇报口径'
}

function config() {
  return {
    baseUrl: String(process.env.LLM_BASE_URL || '').replace(/\/+$/, ''),
    path: String(process.env.LLM_CHAT_PATH || '/chat/completions'),
    apiKey: String(process.env.LLM_API_KEY || ''),
    model: String(process.env.LLM_MODEL || ''),
    authHeader: String(process.env.LLM_AUTH_HEADER || 'Authorization'),
    authPrefix: String(process.env.LLM_AUTH_PREFIX === undefined ? 'Bearer ' : process.env.LLM_AUTH_PREFIX),
    responsePath: String(process.env.LLM_RESPONSE_PATH || 'choices.0.message.content'),
    timeout: Math.max(5000, Number(process.env.LLM_TIMEOUT_MS || 60000))
  }
}

function enabled(cfg) {
  return configStatus(cfg).enabled
}

/**
 * 返回不含密钥值的配置检查结果，供启动提示和 /api/ai/status 使用。
 */
function configStatus(cfg) {
  const c = cfg || config()
  const missing = []
  if (!c.baseUrl || c.baseUrl.indexOf('your-') > -1 || c.baseUrl.indexOf('example.com') > -1 || c.baseUrl.indexOf('/profile/keys') > -1) {
    missing.push('LLM_BASE_URL')
  }
  if (!c.apiKey || c.apiKey.indexOf('replace-with') > -1) {
    missing.push('LLM_API_KEY')
  }
  if (!c.model || c.model.indexOf('replace-with') > -1) {
    missing.push('LLM_MODEL')
  }
  return { enabled: missing.length === 0, missing: missing }
}

function buildRewritePrompt(body) {
  const mode = MODE_TEXT[body.mode] || '润色'
  const tone = TONE_TEXT[body.tone] || TONE_TEXT.official
  const source = String(body.source || '').slice(0, 20000)
  return [
    '你是中国能源利用状况报告的专业编写助手。',
    '任务：对给定正文执行“' + mode + '”，采用“' + tone + '”。',
    '硬性要求：不得修改、删除或新增任何数字、单位、口径术语、法规名称和专有名词。',
    '不得编造企业事实、数据来源、审批结论或政策依据。',
    '只输出改写后的正文，不要解释过程，不要 Markdown 代码块，不要标题前缀。',
    '报告名称：' + String(body.reportName || '—'),
    '章节：' + String(body.chapterName || '—'),
    '原文：',
    source
  ].join('\n')
}

function buildSkillMessages(body) {
  const system = String(body.prompt || body.systemPrompt || '你是零碳园区碳核算智能体，请严格按用户给定 Skill 和输出契约执行。')
  const input = body.input === undefined ? body.content : body.input
  const text = typeof input === 'string' ? input : JSON.stringify(input || {})
  return [
    { role: 'system', content: system },
    { role: 'user', content: String(body.userPrompt || '【Skill 输入】\n' + text) }
  ]
}

function buildChatMessages(body) {
  const agent = String(body.agentName || body.scenario || '碳核算智能体')
  const scenario = String(body.scenario || agent)
  const stage = String(body.stageName || '当前阶段')
  return [
    { role: 'system', content: '你是零碳园区业务智能体，负责解释、诊断、引导下一步操作。只基于已提供信息和通用碳核算知识回答；不得编造企业数据、排放数值、法规结论或审批结果。回答使用简洁中文，必要时分点，不输出 Markdown 代码块。' },
    { role: 'user', content: '智能体：' + agent + '\n场景：' + scenario + '\n阶段：' + stage + '\n用户问题：' + String(body.content || '') }
  ]
}

function pick(value, path) {
  return String(path || '').split('.').filter(Boolean).reduce((cur, key) => {
    if (cur === null || cur === undefined) return undefined
    return cur[key]
  }, value)
}

function collectSseText(raw) {
  const chunks = []
  String(raw || '').split(/\r?\n/).forEach(line => {
    const text = line.trim()
    if (text.indexOf('data:') !== 0) return
    const data = text.slice(5).trim()
    if (!data || data === '[DONE]') return
    try {
      const item = JSON.parse(data)
      const delta = item && item.choices && item.choices[0] && item.choices[0].delta
      if (delta && typeof delta.content === 'string') chunks.push(delta.content)
    } catch (e) { /* skip malformed event */ }
  })
  return chunks.join('')
}

async function requestModel(messages, cfg, temperature) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), cfg.timeout)
  const headers = { 'Content-Type': 'application/json' }
  headers[cfg.authHeader] = cfg.authPrefix + cfg.apiKey
  const path = cfg.path.charAt(0) === '/' ? cfg.path : '/' + cfg.path
  try {
    const res = await fetch(cfg.baseUrl + path, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify({
        model: cfg.model,
        temperature: temperature === undefined ? 0.2 : temperature,
        stream: true,
        messages: messages
      }),
      signal: controller.signal
    })
    const text = await res.text()
    if (res.headers.get('content-type') && res.headers.get('content-type').indexOf('text/event-stream') > -1) {
      const streamText = collectSseText(text)
      if (!streamText.trim()) throw new Error('上游流式响应未包含文本')
      return { text: streamText.trim(), model: cfg.model, usage: null }
    }
    let payload = null
    try { payload = JSON.parse(text) } catch (e) { /* upstream non-json */ }
    if (!res.ok) {
      const msg = (payload && payload.error && (payload.error.message || payload.error)) ||
        ('上游模型返回 HTTP ' + res.status)
      throw new Error(String(msg).slice(0, 500))
    }
    const content = pick(payload, cfg.responsePath)
    if (!content || !String(content).trim()) throw new Error('上游模型响应中未找到文本')
    return { text: String(content).trim(), model: cfg.model, usage: (payload && payload.usage) || null }
  } catch (e) {
    if (e && e.name === 'AbortError') throw new Error('模型请求超时（' + cfg.timeout + 'ms）')
    throw e
  } finally {
    clearTimeout(timer)
  }
}

async function rewrite(body, cfg) {
  return requestModel([
    { role: 'system', content: '你只做忠实改写，禁止改变事实、数值和口径。' },
    { role: 'user', content: buildRewritePrompt(body) }
  ], cfg || config(), 0.2)
}

async function chat(body, cfg) {
  return requestModel(buildChatMessages(body), cfg || config(), 0.4)
}

async function skill(body, cfg) {
  return requestModel(buildSkillMessages(body), cfg || config(), 0.1)
}

module.exports = { config, enabled, configStatus, rewrite, chat, skill }
