/**
 * 告警 / 通知接口
 */
const express = require('express')
const { ok, fail, parseJson, nowText } = require('../db')

function toNotification(row) {
  return {
    id: row.id,
    agentId: row.agent_id,
    agentName: row.agent_name,
    title: row.title,
    description: row.description,
    severity: row.severity,
    status: row.status,
    time: row.time,
    suggestedAction: row.suggested_action,
    businessPage: row.business_page,
    taskId: row.task_id,
    interventionOptions: parseJson(row.intervention_options, []),
    resolvedTime: row.resolved_time
  }
}

module.exports = function createNotificationsRouter(db) {
  const router = express.Router()

  // 未读（待处理）数量
  router.get('/unread-count', (req, res) => {
    const c = db.prepare("SELECT COUNT(*) AS c FROM notification WHERE status = 'pending'").get().c
    res.json(ok({ count: c }))
  })

  // 列表：支持 status 过滤
  router.get('/', (req, res) => {
    const status = req.query.status
    const rows = status
      ? db.prepare('SELECT * FROM notification WHERE status = ? ORDER BY sort_no').all(status)
      : db.prepare('SELECT * FROM notification ORDER BY sort_no').all()
    res.json(ok(rows.map(toNotification), { total: rows.length }))
  })

  // 人工干预：把告警置为已处理
  router.post('/:id/intervene', (req, res) => {
    const row = db.prepare('SELECT * FROM notification WHERE id = ?').get(req.params.id)
    if (!row) return res.status(404).json(fail('告警不存在: ' + req.params.id, 404))

    const action = (req.body && req.body.action) || null
    db.prepare(
      "UPDATE notification SET status = 'resolved', resolved_time = ?, suggested_action = ? WHERE id = ?"
    ).run(nowText(), action || row.suggested_action, row.id)

    const updated = db.prepare('SELECT * FROM notification WHERE id = ?').get(row.id)
    res.json(ok(toNotification(updated)))
  })

  return router
}
