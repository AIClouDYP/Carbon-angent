/**
 * 资源台账接口：企业产品 / 佐证材料（组织资源链路已删除，组织信息走 enterprise-entities）
 */
const express = require('express')
const { ok, fail, parseJson, toJson, uid, nowText } = require('../db')

function boolInt(value) {
  return value ? 1 : 0
}

function toProduct(row) {
  return {
    id: row.id,
    category: row.category,
    name: row.name,
    specs: row.specs,
    weight: row.weight,
    grossWeight: row.gross_weight,
    packagingInfo: row.packaging_info,
    serviceLife: row.service_life,
    usePhaseEnergy: row.use_phase_energy,
    productionLocation: row.production_location,
    discontinued: !!row.discontinued,
    payload: parseJson(row.payload, {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function toMaterial(row) {
  return {
    code: row.code,
    name: row.name,
    type: row.type,
    subject: row.subject,
    uploadTime: row.upload_time,
    expireDate: row.expire_date,
    status: row.status,
    source: row.source,
    fileHash: row.file_hash,
    references: parseJson(row.references_json, []),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

module.exports = function createResourcesRouter(db) {
  const router = express.Router()

  router.get('/enterprise-products', (req, res) => {
    const where = []
    const params = []
    if (req.query.category) { where.push('category = ?'); params.push(req.query.category) }
    if (req.query.keyword) { where.push('name LIKE ?'); params.push('%' + req.query.keyword + '%') }
    const rows = db.prepare('SELECT * FROM enterprise_product' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY created_at DESC').all(params)
    res.json(ok(rows.map(toProduct), { total: rows.length }))
  })

  router.post('/enterprise-products', (req, res) => {
    const b = req.body || {}
    if (!b.category || !b.name) return res.status(400).json(fail('category 和 name 必填', 400))
    const now = nowText()
    const row = {
      id: b.id || uid('EP'), category: b.category, name: b.name, specs: b.specs || '',
      weight: b.weight == null ? null : b.weight, gross_weight: b.grossWeight == null ? null : b.grossWeight,
      packaging_info: b.packagingInfo || '', service_life: b.serviceLife || '', use_phase_energy: b.usePhaseEnergy || '',
      production_location: b.productionLocation || '', discontinued: boolInt(b.discontinued),
      payload: toJson(b.payload || {}), created_at: now, updated_at: now
    }
    db.prepare('INSERT INTO enterprise_product (id,category,name,specs,weight,gross_weight,packaging_info,service_life,use_phase_energy,production_location,discontinued,payload,created_at,updated_at) VALUES (@id,@category,@name,@specs,@weight,@gross_weight,@packaging_info,@service_life,@use_phase_energy,@production_location,@discontinued,@payload,@created_at,@updated_at)').run(row)
    res.json(ok(toProduct(db.prepare('SELECT * FROM enterprise_product WHERE id = ?').get(row.id))))
  })

  router.put('/enterprise-products/:id', (req, res) => {
    const existing = db.prepare('SELECT * FROM enterprise_product WHERE id = ?').get(req.params.id)
    if (!existing) return res.status(404).json(fail('企业产品不存在', 404))
    const b = req.body || {}
    db.prepare('UPDATE enterprise_product SET category=@category,name=@name,specs=@specs,weight=@weight,gross_weight=@gross_weight,packaging_info=@packaging_info,service_life=@service_life,use_phase_energy=@use_phase_energy,production_location=@production_location,discontinued=@discontinued,payload=@payload,updated_at=@updated_at WHERE id=@id').run({
      id: req.params.id, category: b.category || existing.category, name: b.name || existing.name,
      specs: b.specs !== undefined ? b.specs : existing.specs,
      weight: b.weight !== undefined ? b.weight : existing.weight,
      gross_weight: b.grossWeight !== undefined ? b.grossWeight : existing.gross_weight,
      packaging_info: b.packagingInfo !== undefined ? b.packagingInfo : existing.packaging_info,
      service_life: b.serviceLife !== undefined ? b.serviceLife : existing.service_life,
      use_phase_energy: b.usePhaseEnergy !== undefined ? b.usePhaseEnergy : existing.use_phase_energy,
      production_location: b.productionLocation !== undefined ? b.productionLocation : existing.production_location,
      discontinued: b.discontinued !== undefined ? boolInt(b.discontinued) : existing.discontinued,
      payload: b.payload !== undefined ? toJson(b.payload) : existing.payload, updated_at: nowText()
    })
    res.json(ok(toProduct(db.prepare('SELECT * FROM enterprise_product WHERE id = ?').get(req.params.id))))
  })

  router.delete('/enterprise-products/:id', (req, res) => {
    const info = db.prepare('DELETE FROM enterprise_product WHERE id = ?').run(req.params.id)
    if (!info.changes) return res.status(404).json(fail('企业产品不存在', 404))
    res.json(ok({ id: req.params.id }))
  })

  router.get('/evidence-materials', (req, res) => {
    const where = []
    const params = []
    if (req.query.type) { where.push('type = ?'); params.push(req.query.type) }
    if (req.query.status) { where.push('status = ?'); params.push(req.query.status) }
    if (req.query.keyword) { where.push('(name LIKE ? OR code LIKE ?)'); params.push('%' + req.query.keyword + '%', '%' + req.query.keyword + '%') }
    const rows = db.prepare('SELECT * FROM evidence_material' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY created_at DESC').all(params)
    res.json(ok(rows.map(toMaterial), { total: rows.length }))
  })

  router.post('/evidence-materials', (req, res) => {
    const b = req.body || {}
    if (!b.name || !b.type || !b.subject) return res.status(400).json(fail('name/type/subject 必填', 400))
    const now = nowText()
    const code = b.code || 'PM-' + Date.now().toString().slice(-8)
    const row = {
      code, name: b.name, type: b.type, subject: b.subject, upload_time: b.uploadTime || now.slice(0, 10),
      expire_date: b.expireDate || '—', status: b.status || '有效', source: b.source || 'manual',
      file_hash: b.fileHash || '', references_json: toJson(b.references || []), created_at: now, updated_at: now
    }
    db.prepare('INSERT INTO evidence_material (code,name,type,subject,upload_time,expire_date,status,source,file_hash,references_json,created_at,updated_at) VALUES (@code,@name,@type,@subject,@upload_time,@expire_date,@status,@source,@file_hash,@references_json,@created_at,@updated_at)').run(row)
    res.json(ok(toMaterial(db.prepare('SELECT * FROM evidence_material WHERE code = ?').get(code))))
  })

  router.put('/evidence-materials/:code', (req, res) => {
    const existing = db.prepare('SELECT * FROM evidence_material WHERE code = ?').get(req.params.code)
    if (!existing) return res.status(404).json(fail('佐证材料不存在', 404))
    const b = req.body || {}
    db.prepare('UPDATE evidence_material SET name=@name,type=@type,subject=@subject,upload_time=@upload_time,expire_date=@expire_date,status=@status,source=@source,file_hash=@file_hash,references_json=@references_json,updated_at=@updated_at WHERE code=@code').run({
      code: req.params.code, name: b.name || existing.name, type: b.type || existing.type,
      subject: b.subject || existing.subject,
      upload_time: b.uploadTime !== undefined ? b.uploadTime : existing.upload_time,
      expire_date: b.expireDate !== undefined ? b.expireDate : existing.expire_date,
      status: b.status || existing.status, source: b.source || existing.source,
      file_hash: b.fileHash !== undefined ? b.fileHash : existing.file_hash,
      references_json: b.references !== undefined ? toJson(b.references) : existing.references_json,
      updated_at: nowText()
    })
    res.json(ok(toMaterial(db.prepare('SELECT * FROM evidence_material WHERE code = ?').get(req.params.code))))
  })

  router.delete('/evidence-materials/:code', (req, res) => {
    const info = db.prepare('DELETE FROM evidence_material WHERE code = ?').run(req.params.code)
    if (!info.changes) return res.status(404).json(fail('佐证材料不存在', 404))
    res.json(ok({ code: req.params.code }))
  })

  return router
}