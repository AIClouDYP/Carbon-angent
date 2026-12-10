const express = require('express')
const { ok, fail, parseJson, toJson, nowText } = require('../db')

function fromPayload(row, extra) {
  return Object.assign({}, parseJson(row.payload, {}) || {}, extra || {})
}
function familyFromRow(row) {
  return fromPayload(row, { familyCode: row.family_code, familyStatus: (parseJson(row.payload, {}) || {}).familyStatus || row.status, indicatorCode: (parseJson(row.payload, {}) || {}).indicatorCode || row.indicator_code })
}
function versionFromRow(row) {
  return fromPayload(row, { versionCode: row.version_code, familyCode: row.family_code, version: row.version, status: row.status })
}
function objectTypeFromRow(row) {
  return fromPayload(row, { objectTypeCode: row.object_type_code, scenario: row.scenario, name: row.name, objectCode: (parseJson(row.payload, {}) || {}).objectCode || row.object_code, status: row.status })
}
function sourceFromRow(row) {
  return fromPayload(row, { sourceObjectCode: row.source_object_code, objectTypeCode: row.object_type_code, name: row.name, status: row.status })
}
function groupFromRow(row) {
  return fromPayload(row, { paramGroupCode: row.param_group_code, version: row.version, name: row.name, status: row.status })
}
function bindingFromRow(row) {
  return fromPayload(row, { bindingCode: row.binding_code, objectTypeCode: row.object_type_code, sourceObjectCode: row.source_object_code || '', familyCode: row.family_code })
}
function sourceTypeOf(input) {
  const raw = String(input && input.source || '')
  if (raw.indexOf('collectModel') === 0 || raw.indexOf('meterSeries') === 0) return 'collectModel'
  if (raw.indexOf('factorLibrary') === 0 || raw.indexOf('factorService') === 0) return 'factorLibrary'
  if (raw.indexOf('metric:') === 0) return 'metric'
  if (raw === 'standardDefault' || raw.indexOf('policyRule') === 0) return 'standardDefault'
  if (raw.indexOf('engine:') === 0) return 'engine'
  return 'manual'
}
function sourceRoleOf(input) {
  if (input && input.sourceRole) return input.sourceRole
  const name = String(input && input.name || '')
  if (name.indexOf('因子') >= 0) return 'factor'
  if (name.indexOf('折标') >= 0 || name.indexOf('折算') >= 0) return 'conversion-factor'
  if (/活动|消耗|购入|投入|产出|人数|产值/.test(name)) return 'activity-data'
  return 'calculation-parameter'
}
function normalizeStandardRef(ref) {
  const code = ref.standardCode || ref.code || ''
  const match = code.match(/:([0-9]{4})$/)
  return { standardCode: code, standardVersion: ref.standardVersion || ref.version || (match ? match[1] : ''), clause: ref.clause || '', standardFormulaCode: ref.standardFormulaCode || ref.formulaCode || '', verified: !!ref.verified }
}
function modelContract(family, version) {
  if (!family || !version) return { status: 'not_found', reason: '公式族或版本不存在' }
  const aggregation = family.kind === 'aggregation' || family.metricType === 'derived' || version.metricType === 'derived'
  return {
    status: version.status === 'published' ? 'resolved' : 'candidate', familyCode: family.familyCode, versionCode: version.versionCode,
    digest: version.digest || '', indicator: { code: family.indicatorCode || '', name: family.indicator || '', unit: version.unitOut || family.unit || '' },
    kind: family.kind || '', metricType: version.metricType || family.metricType || '', execMode: version.execMode || '', engineOp: version.engineOp || '',
    parameters: (version.inputs || []).map(function(input) {
      const type = sourceTypeOf(input)
      return { symbol: input.symbol, name: input.name, meaning: input.meaning || input.name, unit: input.unit || '', dimension: input.dimension || '', required: !!input.required, defaultValue: input.defaultValue, sourceType: type, sourceRole: sourceRoleOf(input), selectionHint: type === 'factorLibrary' ? '由因子匹配 Skill 结合场景和活动数据选择实际因子' : '' }
    }),
    inputMetrics: (version.inputMetrics || []).map(function(m) { return { ref: m.ref || m, note: m.note || '', missing: !!m.missing } }),
    aggregation: aggregation ? { operator: version.agg || 'sum', inputs: (version.inputMetrics || []).map(function(m) { return m.ref || m }), groupBy: version.grain || '', scopeSource: 'scenarioModel' } : null,
    standardRefs: (version.standardRefs || []).map(normalizeStandardRef)
  }
}

module.exports = function createFormulaRouter(db) {
  const router = express.Router()
  router.get('/catalog', function(req, res) {
    const families = db.prepare('SELECT * FROM formula_lib_family ORDER BY scenario, family_code').all().map(familyFromRow)
    const versions = db.prepare('SELECT * FROM formula_lib_version ORDER BY family_code, effective_from').all().map(versionFromRow)
    const objectTypes = db.prepare('SELECT * FROM formula_lib_object_type ORDER BY scenario, object_type_code').all().map(objectTypeFromRow)
    const sourceObjects = db.prepare('SELECT * FROM formula_lib_source_object ORDER BY source_object_code').all().map(sourceFromRow)
    const paramGroups = db.prepare('SELECT * FROM formula_lib_param_group ORDER BY param_group_code, version').all().map(groupFromRow)
    const bindings = db.prepare('SELECT * FROM formula_lib_binding ORDER BY binding_code').all().map(bindingFromRow)
    res.json(ok({ families: families, versions: versions, objectTypes: objectTypes, sourceObjects: sourceObjects, paramGroups: paramGroups, bindings: bindings }))
  })
  router.get('/families/:code', function(req, res) {
    const row = db.prepare('SELECT * FROM formula_lib_family WHERE family_code = ?').get(req.params.code)
    if (!row) return res.status(404).json(fail('公式族不存在', 404))
    const versions = db.prepare('SELECT * FROM formula_lib_version WHERE family_code = ? ORDER BY effective_from DESC').all(req.params.code).map(versionFromRow)
    res.json(ok({ family: familyFromRow(row), versions: versions }))
  })
  router.get('/model-contract', function(req, res) {
    const familyRow = req.query.familyCode ? db.prepare('SELECT * FROM formula_lib_family WHERE family_code = ?').get(req.query.familyCode) : null
    const versionRow = req.query.versionCode ? db.prepare('SELECT * FROM formula_lib_version WHERE version_code = ?').get(req.query.versionCode) : null
    if (!familyRow || !versionRow) return res.status(404).json(fail('公式族或版本不存在', 404))
    res.json(ok(modelContract(familyFromRow(familyRow), versionFromRow(versionRow))))
  })
  router.get('/object-types', function(req, res) {
    const rows = req.query.scenario ? db.prepare('SELECT * FROM formula_lib_object_type WHERE scenario = ? ORDER BY object_type_code').all(req.query.scenario) : db.prepare('SELECT * FROM formula_lib_object_type ORDER BY scenario, object_type_code').all()
    res.json(ok(rows.map(objectTypeFromRow)))
  })
  router.post('/object-types', function(req, res) {
    const b = req.body || {}
    if (!b.objectTypeCode || !b.name || !b.scenario) return res.status(400).json(fail('objectTypeCode、name、scenario 必填', 400))
    if (db.prepare('SELECT 1 FROM formula_lib_object_type WHERE object_type_code = ?').get(b.objectTypeCode)) return res.status(409).json(fail('对象类型编码已存在', 409))
    const now = nowText()
    const item = { objectTypeCode: b.objectTypeCode, scenario: b.scenario, name: b.name, objectCode: b.objectCode || '', status: 'active', owner: b.owner || '' }
    db.prepare('INSERT INTO formula_lib_object_type (object_type_code,scenario,name,object_code,status,owner,payload,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)').run(item.objectTypeCode, item.scenario, item.name, item.objectCode, item.status, item.owner, toJson(item), now, now)
    res.json(ok(item))
  })
  router.put('/object-types/:code', function(req, res) {
    const row = db.prepare('SELECT * FROM formula_lib_object_type WHERE object_type_code = ?').get(req.params.code)
    if (!row) return res.status(404).json(fail('对象类型不存在', 404))
    const current = objectTypeFromRow(row)
    const next = Object.assign({}, current, req.body || {}, { objectTypeCode: current.objectTypeCode, objectCode: current.objectCode, scenario: current.scenario })
    db.prepare('UPDATE formula_lib_object_type SET name=?,status=?,owner=?,payload=?,updated_at=? WHERE object_type_code=?').run(next.name, next.status || current.status, next.owner || current.owner, toJson(next), nowText(), current.objectTypeCode)
    res.json(ok(next))
  })
  router.delete('/object-types/:code', function(req, res) {
    const code = req.params.code
    const bindings = db.prepare('SELECT COUNT(*) AS c FROM formula_lib_binding WHERE object_type_code = ?').get(code).c
    const sources = db.prepare('SELECT COUNT(*) AS c FROM formula_lib_source_object WHERE object_type_code = ?').get(code).c
    if (bindings || sources) return res.status(409).json(fail('对象类型仍有绑定或具体排放源，不能删除', 409))
    const info = db.prepare('DELETE FROM formula_lib_object_type WHERE object_type_code = ?').run(code)
    if (!info.changes) return res.status(404).json(fail('对象类型不存在', 404))
    res.json(ok({ objectTypeCode: code }))
  })
  router.get('/source-objects', function(req, res) {
    const rows = req.query.objectTypeCode ? db.prepare('SELECT * FROM formula_lib_source_object WHERE object_type_code = ? ORDER BY source_object_code').all(req.query.objectTypeCode) : db.prepare('SELECT * FROM formula_lib_source_object ORDER BY source_object_code').all()
    res.json(ok(rows.map(sourceFromRow)))
  })
  router.post('/source-objects', function(req, res) {
    const b = req.body || {}
    if (!b.sourceObjectCode || !b.objectTypeCode || !b.name) return res.status(400).json(fail('sourceObjectCode、objectTypeCode、name 必填', 400))
    if (db.prepare('SELECT 1 FROM formula_lib_source_object WHERE source_object_code = ?').get(b.sourceObjectCode)) return res.status(409).json(fail('具体排放源编码已存在', 409))
    const inheritedRow = db.prepare("SELECT * FROM formula_lib_binding WHERE object_type_code = ? AND source_object_code = '' LIMIT 1").get(b.objectTypeCode)
    const inherited = inheritedRow ? bindingFromRow(inheritedRow) : null
    const source = Object.assign({}, b, { status: 'active' })
    const binding = inherited ? Object.assign({}, inherited, { bindingCode: 'BIND-' + b.sourceObjectCode, sourceObjectCode: b.sourceObjectCode }) : null
    const now = nowText()
    db.transaction(function() {
      db.prepare('INSERT INTO formula_lib_source_object (source_object_code,object_type_code,name,status,payload,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run(source.sourceObjectCode, source.objectTypeCode, source.name, 'active', toJson(source), now, now)
      if (binding) db.prepare('INSERT INTO formula_lib_binding (binding_code,object_type_code,source_object_code,family_code,payload,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run(binding.bindingCode, binding.objectTypeCode, binding.sourceObjectCode, binding.familyCode, toJson(binding), now, now)
    })()
    res.json(ok({ sourceObject: source, binding: binding }))
  })
  router.get('/param-groups', function(req, res) {
    res.json(ok(db.prepare('SELECT * FROM formula_lib_param_group ORDER BY param_group_code, version').all().map(groupFromRow)))
  })
  router.get('/bindings', function(req, res) {
    res.json(ok(db.prepare('SELECT * FROM formula_lib_binding ORDER BY binding_code').all().map(bindingFromRow)))
  })
  return router
}

module.exports.modelContract = modelContract
