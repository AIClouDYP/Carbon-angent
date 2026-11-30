/**
 * 告警 / 通知接口
 *   GET  /api/notifications?status=   列表
 *   GET  /api/notifications/unread-count
 *   POST /api/notifications/:id/intervene
 */
import http, { USE_MOCK } from './request'

export async function getNotifications(status) {
  if (USE_MOCK) {
    const mock = require('../mock/notifications')
    const res = await mock.getNotifications()
    const list = status
      ? (res.data || []).filter(function(n) { return n.status === status })
      : res.data || []
    return { data: list, total: list.length }
  }
  const params = status ? { status: status } : {}
  const body = await http.get('/notifications', { params: params })
  return { data: body.data, total: body.total || body.data.length }
}

export async function getUnreadCount() {
  if (USE_MOCK) {
    const mock = require('../mock/notifications')
    const res = await mock.getUnreadCount()
    return { data: res.data }
  }
  const body = await http.get('/notifications/unread-count')
  // 后端返回 { count }，store 里用的是数字，这里统一成数字
  return { data: body.data && typeof body.data === 'object' ? body.data.count : body.data }
}

export async function interveneNotification(id, action) {
  if (USE_MOCK) {
    const mock = require('../mock/notifications')
    if (mock.interveneNotification) return mock.interveneNotification({ id: id, action: action })
    return { data: null }
  }
  const body = await http.post('/notifications/' + id + '/intervene', { action: action || '' })
  return { data: body.data }
}
