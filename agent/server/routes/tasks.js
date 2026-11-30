/**
 * 任务接口（列表 / 详情 / 步骤）
 */
const express = require('express')
const { ok, fail } = require('../db')

function toStep(row) {
  return {
    id: row.step_id,
    name: row.name,
    detail: row.detail,
    status: row.status,
    startTime: row.start_time,
    duration: row.duration,
    result: row.result
  }
}

function toTask(row, steps) {
  return {
    id: row.id,
    agentId: row.agent_id,
    agentName: row.agent_name,
    type: row.type,
    status: row.status,
    startTime: row.start_time,
    duration: row.duration,
    summary: row.summary,
    steps: steps || []
  }
}

module.exports = function createTasksRouter(db) {
  const router = express.Router()

  // 列表：支持 status / agentId 过滤，返回 { code, data, total }
  router.get('/', (req, res) => {
    const where = []
    const params = []
    if (req.query.status) {
      where.push('status = ?')
      params.push(req.query.status)
    }
    if (req.query.agentId) {
      where.push('agent_id = ?')
      params.push(req.query.agentId)
    }
    const sql =
      'SELECT * FROM task' +
      (where.length ? ' WHERE ' + where.join(' AND ') : '') +
      ' ORDER BY sort_no'
    const rows = db.prepare(sql).all(params)
    res.json(ok(rows.map((r) => toTask(r, [])), { total: rows.length }))
  })

  // 详情（含步骤）
  router.get('/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM task WHERE id = ?').get(req.params.id)
    if (!row) return res.status(404).json(fail('任务不存在: ' + req.params.id, 404))
    const steps = db
      .prepare('SELECT * FROM task_step WHERE task_id = ? ORDER BY step_no')
      .all(row.id)
      .map(toStep)
    res.json(ok(toTask(row, steps)))
  })

  return router
}
