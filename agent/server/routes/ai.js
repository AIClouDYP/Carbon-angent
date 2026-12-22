/**
 * 大模型服务端网关。
 *
 * 默认按 OpenAI 兼容协议请求；CodeBuddy 若提供不同的路径或响应字段，
 * 可通过 server/.env 配置，无需修改前端业务代码。
 * 密钥仅保存在服务端，不下发浏览器。
 */
const express = require('express')
const { ok, fail } = require('../db')
const llm = require('../llm')

const MODE_TEXT = { polish: '润色', expand: '扩写', condense: '精简', rewrite: '重写' }
const TONE_TEXT = {
  official: '正式公文口径',
  rigorous: '严谨技术口径',
  plain: '简洁直述口径',
  briefing: '面向管理层的汇报口径'
}

function buildPrompt(body) {
  const mode = MODE_TEXT[body.mode] || '润色'
  const tone = TONE_TEXT[body.tone] || TONE_TEXT.official
  const source = String(body.source || '').slice(0, 20000)
  const modeRule = body.mode === 'expand'
    ? '扩写要求：在不新增事实和数字的前提下，补充合理的分析衔接与书面表达，使篇幅明显增加。'
    : body.mode === 'condense'
      ? '精简要求：压缩重复和修饰性表达，使篇幅明显缩短，但必须保留全部数字、单位、口径术语和核心结论。'
      : body.mode === 'rewrite'
        ? '重写要求：调整句式和段落组织，使表达更清晰正式，不改变事实、数字和结论。'
        : '润色要求：优化措辞和语句通顺度，不改变事实、数字和结论。'
  return [
    '你是中国能源利用状况报告的专业编写助手。',
    '任务：对给定正文执行“' + mode + '”，采用“' + tone + '”。',
    modeRule,
    '硬性要求：',
    '1. 不得修改、删除或新增任何数字、单位、口径术语、法规名称和专有名词。',
    '2. 不得编造企业事实、数据来源、审批结论或政策依据。',
    '3. 只输出改写后的正文，不要解释过程，不要 Markdown 代码块，不要标题前缀。',
    '4. 保持原文语义与事实边界；信息不足时宁可不扩写。',
    '',
    '报告名称：' + String(body.reportName || '—'),
    '章节：' + String(body.chapterName || '—'),
    '原文：',
    source
  ].join('\n')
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

function buildChatMessages(body) {
  const agent = String(body.agentName || body.scenario || '碳核算智能体')
  const scenario = String(body.scenario || agent)
  const stage = String(body.stageName || '当前阶段')
  return [
    { role: 'system', content: '你是零碳园区业务智能体，负责解释、诊断、引导下一步操作。只基于已提供信息和通用碳核算知识回答；不得编造企业数据、排放数值、法规结论或审批结果。回答使用简洁中文，必要时分点，不输出 Markdown 代码块。' },
    { role: 'user', content: '智能体：' + agent + '\n场景：' + scenario + '\n阶段：' + stage + '\n用户问题：' + String(body.content || '') }
  ]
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
      if (!streamText.trim()) throw new Error('上游流式响应未包含文本');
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
    if (!content || !String(content).trim()) {
      throw new Error('上游模型响应中未找到文本，请检查 LLM_RESPONSE_PATH（当前：' + cfg.responsePath + '）')
    }
    return { text: String(content).trim(), model: cfg.model, usage: (payload && payload.usage) || null }
  } catch (e) {
    if (e && e.name === 'AbortError') throw new Error('模型请求超时（' + cfg.timeout + 'ms）')
    throw e
  } finally {
    clearTimeout(timer)
  }
}

async function callRewriteModel(body, cfg) {
  return requestModel([
    { role: 'system', content: '你只做忠实改写，禁止改变事实、数值和口径。' },
    { role: 'user', content: buildPrompt(body) }
  ], cfg, 0.2)
}

async function callChatModel(body, cfg) {
  return requestModel(buildChatMessages(body), cfg, 0.4)
}
module.exports = function createAiRouter() {
  const router = express.Router()

  router.get('/status', (req, res) => {
    const cfg = llm.config()
    const status = llm.configStatus(cfg)
    res.json(ok({
      enabled: status.enabled,
      missing: status.missing,
      model: cfg.model || '',
      baseUrl: cfg.baseUrl || '',
      chatPath: cfg.path,
      responsePath: cfg.responsePath,
      authHeader: cfg.authHeader,
      protocol: 'configurable-chat-completions'
    }))
  })

  router.post('/rewrite', async (req, res) => {
    const body = req.body || {}
    const source = String(body.source || '').trim()
    if (!source) return res.status(400).json(fail('source 必填', 400))
    const cfg = llm.config()
    const status = llm.configStatus(cfg)
    if (!status.enabled) {
      return res.status(503).json(fail('大模型未配置，缺少或待填写：' + status.missing.join('、'), 503))
    }
    try {
      const result = await callRewriteModel(body, cfg)
      res.json(ok(result))
    } catch (e) {
      res.status(502).json(fail('模型调用失败：' + (e.message || '未知错误'), 502))
    }
  })

  router.post('/chat', async (req, res) => {
    const body = req.body || {}
    const content = String(body.content || '').trim()
    if (!content) return res.status(400).json(fail('content 必填', 400))
    const cfg = llm.config()
    const status = llm.configStatus(cfg)
    if (!status.enabled) {
      return res.status(503).json(fail('大模型未配置，缺少或待填写：' + status.missing.join('、'), 503))
    }
    try {
      const result = await callChatModel(body, cfg)
      res.json(ok({ content: result.text, model: result.model }))
    } catch (e) {
      res.status(502).json(fail('模型调用失败：' + (e.message || '未知错误'), 502))
    }
  })

  router.post('/skill', async (req, res) => {
    const body = req.body || {}
    if (!body.prompt || !body.input) return res.status(400).json(fail('prompt 和 input 必填', 400))
    const cfg = llm.config()
    const status = llm.configStatus(cfg)
    if (!status.enabled) return res.status(503).json(fail('大模型未配置，缺少或待填写：' + status.missing.join('、'), 503))
    try {
      const result = await llm.skill(body, cfg)
      res.json(ok({ content: result.text, model: result.model }))
    } catch (e) {
      res.status(502).json(fail('模型调用失败：' + (e.message || '未知错误'), 502))
    }
  })

  // 启动自检必须真实拿到一次模型回复，不能只检查配置字段是否存在。
  router.post('/check', async (req, res) => {
    const cfg = llm.config()
    const status = llm.configStatus(cfg)
    if (!status.enabled) {
      return res.status(503).json(fail('大模型未配置，缺少或待填写：' + status.missing.join('、'), 503))
    }
    try {
      const result = await callChatModel({
        agentName: '系统自检',
        scenario: '启动连通性检查',
        stageName: '服务自检',
        content: '请只回复 OK，不要输出其他内容。'
      }, cfg)
      res.json(ok({ content: result.text, model: result.model }))
    } catch (e) {
      res.status(502).json(fail('模型调用失败：' + (e.message || '未知错误'), 502))
    }
  })

  return router
}
