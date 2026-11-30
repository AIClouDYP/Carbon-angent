/**
 * 资源台账接口：组织资源 / 企业产品 / 佐证材料
 */
const express = require('express')
const { ok, fail, parseJson, toJson, uid, nowText } = require('../db')

function boolInt(value) {
  return value ? 1 : 0
}

function toOrgResource(row) {
  return {
    id: row.id,
    org: row.org,
    category: row.category,
    subCategory: row.sub_category,
    name: row.name,
    building: row.building,
    sourceCategory: row.source_category,
    sourceType: row.source_type,
    desc: row.desc,
    combustionType: row.combustion_type,
    transportMode: row.transport_mode,
    disposalType: row.disposal_type,
    dataMethod: row.data_method,
    isPublicFacility: !!row.is_public_facility,
    isEmissionSource: !!row.is_emission_source,
    hasMeteringPoint: !!row.has_metering_point,
    isScope3: !!row.is_scope3,
    enabled: !!row.enabled,
    payload: parseJson(row.payload, {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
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

  router.get('/org-resources', (req, res) => {
    const where = []
    const params = []
    if (req.query.category) { where.push('category = ?'); params.push(req.query.category) }
    if (req.query.keyword) { where.push('name LIKE ?'); params.push('%' + req.query.keyword + '%') }
    const rows = db.prepare('SELECT * FROM org_resource' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY created_at DESC').all(params)
    res.json(ok(rows.map(toOrgResource), { total: rows.length }))
  })

  router.post('/org-resources', (req, res) => {
    const b = req.body || {}
    if (!b.category || !b.name) return res.status(400).json(fail('category 和 name 必填', 400))
    const now = nowText()
    const row = {
      id: b.id || uid('org'), org: b.org || '', category: b.category, sub_category: b.subCategory || '',
      name: b.name, building: b.building || '', source_category: b.sourceCategory || '', source_type: b.sourceType || '',
      desc: b.desc || '', combustion_type: b.combustionType || '', transport_mode: b.transportMode || '',
      disposal_type: b.disposalType || '', data_method: b.dataMethod || '',
      is_public_facility: boolInt(b.isPublicFacility), is_emission_source: boolInt(b.isEmissionSource),
      has_metering_point: boolInt(b.hasMeteringPoint), is_scope3: boolInt(b.isScope3),
      enabled: b.enabled === false ? 0 : 1, payload: toJson(b.payload || {}), created_at: now, updated_at: now
    }
    db.prepare('INSERT INTO org_resource (id,org,category,sub_category,name,building,source_category,source_type,desc,combustion_type,transport_mode,disposal_type,data_method,is_public_facility,is_emission_source,has_metering_point,is_scope3,enabled,payload,created_at,updated_at) VALUES (@id,@org,@category,@sub_category,@name,@building,@source_category,@source_type,@desc,@combustion_type,@transport_mode,@disposal_type,@data_method,@is_public_facility,@is_emission_source,@has_metering_point,@is_scope3,@enabled,@payload,@created_at,@updated_at)').run(row)
    res.json(ok(toOrgResource(db.prepare('SELECT * FROM org_resource WHERE id = ?').get(row.id))))
  })

  router.put('/org-resources/:id', (req, res) => {
    const existing = db.prepare('SELECT * FROM org_resource WHERE id = ?').get(req.params.id)
    if (!existing) return res.status(404).json(fail('组织资源不存在', 404))
    const b = req.body || {}
    db.prepare('UPDATE org_resource SET org=@org, category=@category, sub_category=@sub_category, name=@name, building=@building, source_category=@source_category, source_type=@source_type, desc=@desc, combustion_type=@combustion_type, transport_mode=@transport_mode, disposal_type=@disposal_type, data_method=@data_method, is_public_facility=@is_public_facility, is_emission_source=@is_emission_source, has_metering_point=@has_metering_point, is_scope3=@is_scope3, enabled=@enabled, payload=@payload, updated_at=@updated_at WHERE id=@id').run({
      id: req.params.id, org: b.org !== undefined ? b.org : existing.org,
      category: b.category || existing.category, sub_category: b.subCategory !== undefined ? b.subCategory : existing.sub_category,
      name: b.name || existing.name, building: b.building !== undefined ? b.building : existing.building,
      source_category: b.sourceCategory !== undefined ? b.sourceCategory : existing.source_category,
      source_type: b.sourceType !== undefined ? b.sourceType : existing.source_type,
      desc: b.desc !== undefined ? b.desc : existing.desc,
      combustion_type: b.combustionType !== undefined ? b.combustionType : existing.combustion_type,
      transport_mode: b.transportMode !== undefined ? b.transportMode : existing.transport_mode,
      disposal_type: b.disposalType !== undefined ? b.disposalType : existing.disposal_type,
      data_method: b.dataMethod !== undefined ? b.dataMethod : existing.data_method,
      is_public_facility: b.isPublicFacility !== undefined ? boolInt(b.isPublicFacility) : existing.is_public_facility,
      is_emission_source: b.isEmissionSource !== undefined ? boolInt(b.isEmissionSource) : existing.is_emission_source,
      has_metering_point: b.hasMeteringPoint !== undefined ? boolInt(b.hasMeteringPoint) : existing.has_metering_point,
      is_scope3: b.isScope3 !== undefined ? boolInt(b.isScope3) : existing.is_scope3,
      enabled: b.enabled !== undefined ? boolInt(b.enabled) : existing.enabled,
      payload: b.payload !== undefined ? toJson(b.payload) : existing.payload, updated_at: nowText()
    })
    res.json(ok(toOrgResource(db.prepare('SELECT * FROM org_resource WHERE id = ?').get(req.params.id))))
  })

  router.delete('/org-resources/:id', (req, res) => {
    const info = db.prepare('DELETE FROM org_resource WHERE id = ?').run(req.params.id)
    if (!info.changes) return res.status(404).json(fail('组织资源不存在', 404))
    res.json(ok({ id: req.params.id }))
  })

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