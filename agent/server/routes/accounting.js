/**
 * 核算任务与报告归档接口。
 */
const express = require('express')
const { ok, fail, parseJson, toJson, nowText } = require('../db')

function toTask(row) {
  const payload = parseJson(row.payload, {}) || {}
  return {
    ...payload,
    id: row.id,
    scenarioCode: row.scenario_code,
    name: row.name || payload.name || '',
    productName: row.product_name || payload.productName || '',
    standard: row.standard || payload.standard || '',
    status: row.status,
    currentStepIndex: row.current_step,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function toReport(row) {
  const payload = parseJson(row.payload, {}) || {}
  return {
    ...payload,
    id: row.id,
    reportNo: row.report_no,
    name: row.name,
    type: row.type,
    typeLabel: row.type_label,
    subject: row.subject,
    standard: row.standard,
    period: row.period,
    totalEmission: row.total_emission,
    emissionUnit: row.emission_unit,
    status: row.status,
    sourceAgent: row.source_agent,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

module.exports = function createAccountingRouter(db) {
  const router = express.Router()

  router.get('/tasks', (req, res) => {
    const where = []
    const params = []
    if (req.query.scenarioCode) { where.push('scenario_code = ?'); params.push(req.query.scenarioCode) }
    if (req.query.status) { where.push('status = ?'); params.push(req.query.status) }
    const rows = db.prepare('SELECT * FROM accounting_task' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY updated_at DESC').all(params)
    res.json(ok(rows.map(toTask), { total: rows.length }))
  })

  router.get('/tasks/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM accounting_task WHERE id = ?').get(req.params.id)
    if (!row) return res.status(404).json(fail('核算任务不存在', 404))
    res.json(ok(toTask(row)))
  })

  router.post('/tasks', (req, res) => {
    const b = req.body || {}
    if (!b.id || !b.scenarioCode) return res.status(400).json(fail('id 和 scenarioCode 必填', 400))
    const now = nowText()
    const row = {
      id: b.id,
      scenario_code: b.scenarioCode,
      name: b.name || b.productName || '',
      product_name: b.productName || '',
      standard: b.standard || '',
      status: b.status || 'in-progress',
      current_step: Number(b.currentStepIndex || 0),
      payload: toJson(b),
      created_at: b.createdAt || now,
      updated_at: b.updatedAt || now
    }
    db.prepare(`INSERT INTO accounting_task
      (id,scenario_code,name,product_name,standard,status,current_step,payload,created_at,updated_at)
      VALUES (@id,@scenario_code,@name,@product_name,@standard,@status,@current_step,@payload,@created_at,@updated_at)
      ON CONFLICT(id) DO UPDATE SET
        scenario_code=excluded.scenario_code,
        name=excluded.name,
        product_name=excluded.product_name,
        standard=excluded.standard,
        status=excluded.status,
        current_step=excluded.current_step,
        payload=excluded.payload,
        updated_at=excluded.updated_at`).run(row)
    res.json(ok(toTask(db.prepare('SELECT * FROM accounting_task WHERE id = ?').get(row.id))))
  })

  router.put('/tasks/:id', (req, res) => {
    const existing = db.prepare('SELECT * FROM accounting_task WHERE id = ?').get(req.params.id)
    if (!existing) return res.status(404).json(fail('核算任务不存在', 404))
    const b = req.body || {}
    const payload = { ...(parseJson(existing.payload, {}) || {}), ...b, id: req.params.id }
    db.prepare('UPDATE accounting_task SET scenario_code=@scenario_code,name=@name,product_name=@product_name,standard=@standard,status=@status,current_step=@current_step,payload=@payload,updated_at=@updated_at WHERE id=@id').run({
      id: req.params.id,
      scenario_code: b.scenarioCode || existing.scenario_code,
      name: b.name !== undefined ? b.name : (b.productName !== undefined ? b.productName : existing.name),
      product_name: b.productName !== undefined ? b.productName : existing.product_name,
      standard: b.standard !== undefined ? b.standard : existing.standard,
      status: b.status || existing.status,
      current_step: b.currentStepIndex !== undefined ? Number(b.currentStepIndex) : existing.current_step,
      payload: toJson(payload),
      updated_at: nowText()
    })
    res.json(ok(toTask(db.prepare('SELECT * FROM accounting_task WHERE id = ?').get(req.params.id))))
  })

  router.delete('/tasks/:id', (req, res) => {
    const info = db.prepare('DELETE FROM accounting_task WHERE id = ?').run(req.params.id)
    if (!info.changes) return res.status(404).json(fail('核算任务不存在', 404))
    res.json(ok({ id: req.params.id }))
  })

  router.get('/reports', (req, res) => {
    const where = []
    const params = []
    if (req.query.type) { where.push('type = ?'); params.push(req.query.type) }
    if (req.query.status) { where.push('status = ?'); params.push(req.query.status) }
    if (req.query.keyword) { where.push('(name LIKE ? OR subject LIKE ? OR report_no LIKE ?)'); const kw = '%' + req.query.keyword + '%'; params.push(kw, kw, kw) }
    const rows = db.prepare('SELECT * FROM report_archive' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY updated_at DESC').all(params)
    res.json(ok(rows.map(toReport), { total: rows.length }))
  })

  router.post('/reports', (req, res) => {
    const b = req.body || {}
    if (!b.name) return res.status(400).json(fail('name 必填', 400))
    const now = nowText()
    const row = {
      id: b.id || ('report-' + Date.now()), report_no: b.reportNo || '', name: b.name,
      type: b.type || '', type_label: b.typeLabel || '', subject: b.subject || '',
      standard: b.standard || '', period: b.period || '',
      total_emission: b.totalEmission == null ? '' : String(b.totalEmission),
      emission_unit: b.emissionUnit || '', status: b.status || '已完成',
      source_agent: b.sourceAgent || '', payload: toJson(b),
      created_at: b.createdAt || now, updated_at: now
    }
    db.prepare(`INSERT INTO report_archive
      (id,report_no,name,type,type_label,subject,standard,period,total_emission,emission_unit,status,source_agent,payload,created_at,updated_at)
      VALUES (@id,@report_no,@name,@type,@type_label,@subject,@standard,@period,@total_emission,@emission_unit,@status,@source_agent,@payload,@created_at,@updated_at)
      ON CONFLICT(id) DO UPDATE SET
        report_no=excluded.report_no,
        name=excluded.name,
        type=excluded.type,
        type_label=excluded.type_label,
        subject=excluded.subject,
        standard=excluded.standard,
        period=excluded.period,
        total_emission=excluded.total_emission,
        emission_unit=excluded.emission_unit,
        status=excluded.status,
        source_agent=excluded.source_agent,
        payload=excluded.payload,
        updated_at=excluded.updated_at`).run(row)
    res.json(ok(toReport(db.prepare('SELECT * FROM report_archive WHERE id = ?').get(row.id))))
  })

  router.delete('/reports/:id', (req, res) => {
    const info = db.prepare('DELETE FROM report_archive WHERE id = ?').run(req.params.id)
    if (!info.changes) return res.status(404).json(fail('报告归档不存在', 404))
    res.json(ok({ id: req.params.id }))
  })

  return router
}
