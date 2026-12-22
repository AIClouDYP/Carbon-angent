/**
 * 大模型服务端网关。
 * 浏览器只调用本项目的 /api/ai，不持有供应商密钥。
 */
import http from './request'

const AI_REQUEST_TIMEOUT = 90000

export async function getAiStatus() {
  const body = await http.get('/ai/status')
  return body.data || {}
}

export async function rewriteWithAi(payload) {
  const body = await http.post('/ai/rewrite', payload, { timeout: AI_REQUEST_TIMEOUT })
  return body.data || {}
}

export async function chatWithAi(payload) {
  const body = await http.post('/ai/chat', payload, { timeout: AI_REQUEST_TIMEOUT })
  return body.data || {}
}

/** 按 Skill Prompt 执行结构化任务；返回模型文本，由调用方解析 JSON。 */
export async function runAiSkill(payload) {
  const body = await http.post('/ai/skill', payload, { timeout: AI_REQUEST_TIMEOUT })
  return body.data || {}
}
