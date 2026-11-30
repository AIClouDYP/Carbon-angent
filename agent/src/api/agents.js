/**
 * 智能体接口
 *   GET /api/agents          全部智能体
 *   GET /api/agents/:id      单个智能体
 */
import http, { USE_MOCK } from './request'

export async function getAgents() {
  if (USE_MOCK) {
    const mock = require('../mock/agents')
    return mock.getAgents()
  }
  const body = await http.get('/agents')
  return { data: body.data, total: body.data.length }
}

export async function getAgentById(id) {
  if (USE_MOCK) {
    const mock = require('../mock/agents')
    return mock.getAgents().then(function(res) {
      const hit = (res.data || []).find(function(a) { return a.id === id })
      return { data: hit || null }
    })
  }
  const body = await http.get('/agents/' + id)
  return { data: body.data }
}
