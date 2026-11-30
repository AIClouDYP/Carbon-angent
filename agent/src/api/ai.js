/**
 * 大模型服务端网关。
 * 浏览器只调用本项目的 /api/ai，不持有供应商密钥。
 */
import http from './request'

export async function getAiStatus() {
  const body = await http.get('/ai/status')
  return body.data || {}
}

export async function rewriteWithAi(payload) {
  const body = await http.post('/ai/rewrite', payload)
  return body.data || {}
}
export async function chatWithAi(payload) {
  const body = await http.post('/ai/chat', payload)
  return body.data || {}
}
