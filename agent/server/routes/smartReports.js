/**
 * 智慧报告任务与工作区快照。
 */
const express = require('express')
const { ok, fail, parseJson, toJson, nowText } = require('../db')

function toReport(row) {
  const payload = parseJson(row.payload, {}) || {}
  return { ...payload, id: row.id, name: row.name, type: row.report_type, status: row.status, stage: row.stage, period: row.period, dept: row.dept, createdAt: row.created_at, updatedAt: row.updated_at }
}

module.exports = function createSmartReportsRouter(db) {
  const router = express.Router()

  router.get('/', (req, res) => {
    const rows = db.prepare('SELECT * FROM smart_report ORDER BY updated_at DESC').all()
    res.json(ok(rows.map(toReport), { total: rows.length }))
  })

  router.get('/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM smart_report WHERE id = ?').get(req.params.id)
    if (!row) return res.status(404).json(fail('智慧报告任务不存在', 404))
    res.json(ok(toReport(row)))
  })

  router.post('/', (req, res) => {
    const b = req.body || {}
    if (!b.id || !b.name) return res.status(400).json(fail('id 和 name 必填', 400))
    const now = nowText()
    db.prepare('INSERT INTO smart_report (id,name,report_type,status,stage,period,dept,payload,created_at,updated_at) VALUES (@id,@name,@report_type,@status,@stage,@period,@dept,@payload,@created_at,@updated_at)').run({ id: String(b.id), name: b.name, report_type: b.type || '', status: b.status || '编制中', stage: Number(b.stage || 1), period: b.period || '', dept: b.dept || '', payload: toJson(b), created_at: b.createdAt || now, updated_at: now })
    res.json(ok(toReport(db.prepare('SELECT * FROM smart_report WHERE id = ?').get(String(b.id)))))
  })

  router.put('/:id', (req, res) => {
    const existing = db.prepare('SELECT * FROM smart_report WHERE id = ?').get(req.params.id)
    if (!existing) return res.status(404).json(fail('智慧报告任务不存在', 404))
    const b = { ...(parseJson(existing.payload, {}) || {}), ...(req.body || {}), id: req.params.id }
    db.prepare('UPDATE smart_report SET name=@name,report_type=@report_type,status=@status,stage=@stage,period=@period,dept=@dept,payload=@payload,updated_at=@updated_at WHERE id=@id').run({ id: req.params.id, name: b.name || existing.name, report_type: b.type !== undefined ? b.type : existing.report_type, status: b.status !== undefined ? b.status : existing.status, stage: b.stage !== undefined ? Number(b.stage) : existing.stage, period: b.period !== undefined ? b.period : existing.period, dept: b.dept !== undefined ? b.dept : existing.dept, payload: toJson(b), updated_at: nowText() })
    res.json(ok(toReport(db.prepare('SELECT * FROM smart_report WHERE id = ?').get(req.params.id))))
  })

  router.delete('/:id', (req, res) => {
    const info = db.prepare('DELETE FROM smart_report WHERE id = ?').run(req.params.id)
    if (!info.changes) return res.status(404).json(fail('智慧报告任务不存在', 404))
    res.json(ok({ id: req.params.id }))
  })

  return router
}