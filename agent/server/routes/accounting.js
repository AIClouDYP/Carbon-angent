/**
 * 核算任务与报告归档接口。
 */
const express = require('express')
const gfEligibility = require('../../shared/greenFactoryEligibility')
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
    if (req.body && req.body.id && db.prepare('SELECT id FROM accounting_task WHERE id = ?').get(req.body.id)) {
      return res.status(409).json(fail('核算任务已存在', 409))
    }
    const isGreenFactory = String(b.scenarioCode).toUpperCase() === 'GF'
    if (isGreenFactory && !gfEligibility.normalizeLevel(b.declarationLevel)) {
      return res.status(400).json(fail('绿色工厂新任务必须选择市级、省级或国家级申报层级', 400))
    }
    if (isGreenFactory && b.declarationLevel !== undefined && b.declarationLevel !== null && b.declarationLevel !== '' && !gfEligibility.normalizeLevel(b.declarationLevel)) {
      return res.status(400).json(fail('申报层级只能是市级、省级或国家级', 400))
    }
    const now = nowText()
    const payload = { ...b }
    if (isGreenFactory) payload.declarationLevel = gfEligibility.normalizeLevel(b.declarationLevel)
    const row = {
      id: b.id,
      scenario_code: b.scenarioCode,
      name: b.name || b.productName || '',
      product_name: b.productName || '',
      standard: b.standard || '',
      status: b.status || 'in-progress',
      current_step: Number(b.currentStepIndex || 0),
      payload: toJson(payload),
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
    const existingPayload = parseJson(existing.payload, {}) || {}
    if (existing.scenario_code === 'GF' && existingPayload.declarationLevel && b.declarationLevel !== undefined && gfEligibility.normalizeLevel(b.declarationLevel) !== existingPayload.declarationLevel) {
      return res.status(409).json(fail('申报层级创建后不可修改，请新建其他层级任务', 409))
    }
    const payload = { ...existingPayload, ...b, id: req.params.id }
    if (existing.scenario_code === 'GF' && existingPayload.eligibilityDecision) payload.eligibilityDecision = existingPayload.eligibilityDecision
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

  function findGreenFactoryTask(id) {
    const row = db.prepare('SELECT * FROM accounting_task WHERE id = ? AND scenario_code = ?').get(id, 'GF')
    return row ? { row, payload: parseJson(row.payload, {}) || {} } : null
  }

  function eligibilityForTask(task, override) {
    const payload = task.payload || {}
    const b = override || {}
    const targetLevel = gfEligibility.normalizeLevel(b.targetLevel || b.declarationLevel || payload.declarationLevel)
    if (!targetLevel) return { error: ['任务缺少申报层级，请新建任务后再进行资格判定', 400] }
    const factoryId = String(b.factoryId || payload.factoryId || payload.enterpriseId || '').trim()
    if (!factoryId) return { error: ['任务缺少企业主体标识，无法核验逐级申报资格', 400] }
    const enterprise = db.prepare('SELECT * FROM enterprise_info WHERE id = ? OR skey = ?').get(factoryId, factoryId)
    if (!enterprise) return { error: ['企业主体不存在，无法核验逐级申报资格', 404] }
    const decision = gfEligibility.evaluateEligibility({
      targetLevel,
      factoryId: enterprise.id,
      enterprise: { scenarioData: parseJson(enterprise.scenario_data, {}) || {} },
      evaluatedAt: nowText()
    })
    return { decision, factoryId: enterprise.id }
  }

  router.post('/green-factory/tasks/:id/eligibility', (req, res) => {
    const task = findGreenFactoryTask(req.params.id)
    if (!task) return res.status(404).json(fail('绿色工厂任务不存在', 404))
    const result = eligibilityForTask(task, req.body)
    if (result.error) return res.status(result.error[1]).json(fail(result.error[0], result.error[1]))
    res.json(ok(result.decision))
  })

  router.post('/green-factory/tasks/:id/confirm-phase-one', (req, res) => {
    const task = findGreenFactoryTask(req.params.id)
    if (!task) return res.status(404).json(fail('绿色工厂任务不存在', 404))
    const payload = task.payload
    const targetLevel = gfEligibility.normalizeLevel(payload.declarationLevel)
    if (!targetLevel) return res.status(400).json(fail('升级前任务未标记申报层级，不执行逐级资格闸门', 400))
    const result = eligibilityForTask(task, req.body)
    if (result.error) return res.status(result.error[1]).json(fail(result.error[0], result.error[1]))
    if (result.decision.result !== 'pass') {
      return res.status(409).json(Object.assign(fail('逐级申报资格未通过：' + result.decision.reasonCode, 409), { data: result.decision }))
    }
    payload.eligibilityDecision = result.decision
    payload.phaseOneConfirmedAt = result.decision.evaluatedAt
    payload.currentStepIndex = Math.max(1, Number(payload.currentStepIndex) || 0)
    db.prepare('UPDATE accounting_task SET current_step=?, payload=?, updated_at=? WHERE id=?').run(
      payload.currentStepIndex,
      toJson(payload),
      nowText(),
      task.row.id
    )
    res.json(ok(toTask(db.prepare('SELECT * FROM accounting_task WHERE id = ?').get(task.row.id))))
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
