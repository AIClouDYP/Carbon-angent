/**
 * 资源台账成果资产：产品 SOP / 组织模板 / 企业因子。
 */
const express = require('express')
const { ok, fail, parseJson, toJson, nowText } = require('../db')

function toSop(row) {
  const payload = parseJson(row.payload, {}) || {}
  return { ...payload, id: row.id, name: row.name, standard: row.standard, version: row.version, sourceTaskId: row.source_task_id, verified: !!row.verified, createdAt: row.created_at, updatedAt: row.updated_at }
}
function toTemplate(row) {
  const payload = parseJson(row.payload, {}) || {}
  return { ...payload, id: row.id, name: row.name, standard: row.standard, originType: row.origin_type, platformTemplateId: row.platform_template_id, platformTemplateVersion: row.platform_template_version, sourceTaskId: row.source_task_id, createdAt: row.created_at, updatedAt: row.updated_at }
}
function toPlatformTemplate(row) {
  const payload = parseJson(row.payload, {}) || {}
  return { ...payload, id: row.id, name: row.name, type: row.type, scope: row.scope, status: row.status, version: row.version, createdAt: row.created_at, updatedAt: row.updated_at }
}
function toFactor(row) {
  const payload = parseJson(row.payload, {}) || {}
  return { ...payload, id: row.id, name: row.name, category: row.category, value: row.value, unit: row.unit, sourceType: row.source_type, validFrom: row.valid_from, validTo: row.valid_to, evidenceCode: row.evidence_code, createdAt: row.created_at, updatedAt: row.updated_at }
}

module.exports = function createAssetsRouter(db) {
  const router = express.Router()

  router.get('/sops', (req, res) => {
    const rows = db.prepare('SELECT * FROM product_sop ORDER BY updated_at DESC').all()
    res.json(ok(rows.map(toSop), { total: rows.length }))
  })
  router.post('/sops', (req, res) => {
    const b = req.body || {}
    if (!b.id || !b.name) return res.status(400).json(fail('id 和 name 必填', 400))
    const now = nowText()
    db.prepare('INSERT INTO product_sop (id,name,standard,version,source_task_id,verified,payload,created_at,updated_at) VALUES (@id,@name,@standard,@version,@source_task_id,@verified,@payload,@created_at,@updated_at)').run({ id: b.id, name: b.name, standard: b.standard || '', version: b.version || '', source_task_id: b.sourceTaskId || '', verified: b.verified ? 1 : 0, payload: toJson(b), created_at: b.createdAt || now, updated_at: now })
    res.json(ok(toSop(db.prepare('SELECT * FROM product_sop WHERE id = ?').get(b.id))))
  })
  router.put('/sops/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM product_sop WHERE id = ?').get(req.params.id)
    if (!row) return res.status(404).json(fail('SOP不存在', 404))
    const b = { ...(parseJson(row.payload, {}) || {}), ...(req.body || {}), id: req.params.id }
    db.prepare('UPDATE product_sop SET name=@name,standard=@standard,version=@version,source_task_id=@source_task_id,verified=@verified,payload=@payload,updated_at=@updated_at WHERE id=@id').run({ id: req.params.id, name: b.name || row.name, standard: b.standard !== undefined ? b.standard : row.standard, version: b.version !== undefined ? b.version : row.version, source_task_id: b.sourceTaskId !== undefined ? b.sourceTaskId : row.source_task_id, verified: b.verified !== undefined ? (b.verified ? 1 : 0) : row.verified, payload: toJson(b), updated_at: nowText() })
    res.json(ok(toSop(db.prepare('SELECT * FROM product_sop WHERE id = ?').get(req.params.id))))
  })
  router.delete('/sops/:id', (req, res) => {
    const info = db.prepare('DELETE FROM product_sop WHERE id = ?').run(req.params.id)
    if (!info.changes) return res.status(404).json(fail('SOP不存在', 404))
    res.json(ok({ id: req.params.id }))
  })

  router.get('/platform-templates', (req, res) => {
    const rows = db.prepare('SELECT * FROM platform_template ORDER BY updated_at DESC').all()
    res.json(ok(rows.map(toPlatformTemplate), { total: rows.length }))
  })
  router.post('/platform-templates', (req, res) => {
    const b = req.body || {}
    if (!b.id || !b.name) return res.status(400).json(fail('id 和 name 必填', 400))
    const now = nowText()
    db.prepare('INSERT INTO platform_template (id,name,type,scope,status,version,payload,created_at,updated_at) VALUES (@id,@name,@type,@scope,@status,@version,@payload,@created_at,@updated_at)').run({ id: b.id, name: b.name, type: b.type || '', scope: b.scope || '', status: b.status || '', version: b.version || '', payload: toJson(b), created_at: b.createdAt || now, updated_at: now })
    res.json(ok(toPlatformTemplate(db.prepare('SELECT * FROM platform_template WHERE id = ?').get(b.id))))
  })
  router.put('/platform-templates/:id', (req, res) => {
    const existing = db.prepare('SELECT * FROM platform_template WHERE id = ?').get(req.params.id)
    if (!existing) return res.status(404).json(fail('模板不存在', 404))
    const b = { ...(parseJson(existing.payload, {}) || {}), ...(req.body || {}), id: req.params.id }
    db.prepare('UPDATE platform_template SET name=@name,type=@type,scope=@scope,status=@status,version=@version,payload=@payload,updated_at=@updated_at WHERE id=@id').run({ id: req.params.id, name: b.name || existing.name, type: b.type !== undefined ? b.type : existing.type, scope: b.scope !== undefined ? b.scope : existing.scope, status: b.status !== undefined ? b.status : existing.status, version: b.version !== undefined ? b.version : existing.version, payload: toJson(b), updated_at: nowText() })
    res.json(ok(toPlatformTemplate(db.prepare('SELECT * FROM platform_template WHERE id = ?').get(req.params.id))))
  })
  router.delete('/platform-templates/:id', (req, res) => {
    const info = db.prepare('DELETE FROM platform_template WHERE id = ?').run(req.params.id)
    if (!info.changes) return res.status(404).json(fail('模板不存在', 404))
    res.json(ok({ id: req.params.id }))
  })
  router.get('/templates', (req, res) => {
    const rows = db.prepare('SELECT * FROM org_accounting_template ORDER BY updated_at DESC').all()
    res.json(ok(rows.map(toTemplate), { total: rows.length }))
  })
  router.post('/templates', (req, res) => {
    const b = req.body || {}
    if (!b.id || !b.name) return res.status(400).json(fail('id 和 name 必填', 400))
    const now = nowText()
    db.prepare('INSERT INTO org_accounting_template (id,name,standard,origin_type,platform_template_id,platform_template_version,source_task_id,payload,created_at,updated_at) VALUES (@id,@name,@standard,@origin_type,@platform_template_id,@platform_template_version,@source_task_id,@payload,@created_at,@updated_at)').run({ id: b.id, name: b.name, standard: b.standard || '', origin_type: b.originType || 'task', platform_template_id: b.platformTemplateId || '', platform_template_version: b.platformTemplateVersion || '', source_task_id: b.sourceTaskId || '', payload: toJson(b), created_at: b.createdAt || now, updated_at: now })
    res.json(ok(toTemplate(db.prepare('SELECT * FROM org_accounting_template WHERE id = ?').get(b.id))))
  })
  router.delete('/templates/:id', (req, res) => {
    const info = db.prepare('DELETE FROM org_accounting_template WHERE id = ?').run(req.params.id)
    if (!info.changes) return res.status(404).json(fail('模板不存在', 404))
    res.json(ok({ id: req.params.id }))
  })

  router.get('/factors', (req, res) => {
    const rows = db.prepare('SELECT * FROM enterprise_factor ORDER BY updated_at DESC').all()
    res.json(ok(rows.map(toFactor), { total: rows.length }))
  })
  router.post('/factors', (req, res) => {
    const b = req.body || {}
    if (!b.id || !b.name) return res.status(400).json(fail('id 和 name 必填', 400))
    const now = nowText()
    db.prepare('INSERT INTO enterprise_factor (id,name,category,value,unit,source_type,valid_from,valid_to,evidence_code,payload,created_at,updated_at) VALUES (@id,@name,@category,@value,@unit,@source_type,@valid_from,@valid_to,@evidence_code,@payload,@created_at,@updated_at)').run({ id: b.id, name: b.name, category: b.category || '', value: b.value == null ? null : b.value, unit: b.unit || '', source_type: b.sourceType || '', valid_from: b.validFrom || '', valid_to: b.validTo || '', evidence_code: b.evidenceCode || '', payload: toJson(b), created_at: b.createdAt || now, updated_at: now })
    res.json(ok(toFactor(db.prepare('SELECT * FROM enterprise_factor WHERE id = ?').get(b.id))))
  })
  router.delete('/factors/:id', (req, res) => {
    const info = db.prepare('DELETE FROM enterprise_factor WHERE id = ?').run(req.params.id)
    if (!info.changes) return res.status(404).json(fail('因子不存在', 404))
    res.json(ok({ id: req.params.id }))
  })

  return router
}