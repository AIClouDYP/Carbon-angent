/**
 * 聊天接口
 *   GET  /api/chat/quick-questions
 *   POST /api/chat/send       body: { agentId, content, model }
 *   GET  /api/chat/messages?agentId=
 */
import http, { USE_MOCK } from './request'

export async function getQuickQuestions() {
  if (USE_MOCK) {
    const mock = require('../mock/chat')
    const res = await mock.getQuickQuestions()
    return { data: res.data }
  }
  const body = await http.get('/chat/quick-questions')
  return { data: body.data }
}

export async function sendMessage(payload) {
  if (USE_MOCK) {
    const mock = require('../mock/chat')
    return mock.sendMessage(payload)
  }
  const body = await http.post('/chat/send', payload)
  return { data: body.data }
}

export async function getMessages(agentId) {
  if (USE_MOCK) return { data: [] }
  const body = await http.get('/chat/messages', { params: { agentId: agentId } })
  return { data: body.data }
}
