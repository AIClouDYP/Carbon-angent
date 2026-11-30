/**
 * 任务接口
 *   GET /api/tasks?status=&agentId=   任务列表
 *   GET /api/tasks/:id                任务详情（含步骤）
 */
import http, { USE_MOCK } from './request'

export async function getTasks(filters) {
  const f = filters || {}
  if (USE_MOCK) {
    const mock = require('../mock/tasks')
    return mock.getTasks({ agentId: f.agentId, status: f.status })
  }
  const params = {}
  if (f.status) params.status = f.status
  if (f.agentId) params.agentId = f.agentId
  const body = await http.get('/tasks', { params: params })
  return { data: body.data, total: body.total || body.data.length }
}

export async function getTaskById(id) {
  if (USE_MOCK) {
    const mock = require('../mock/tasks')
    const res = await mock.getTasks({})
    const hit = (res.data || []).find(function(t) { return t.id === id })
    return { data: hit || null }
  }
  const body = await http.get('/tasks/' + id)
  return { data: body.data }
}
