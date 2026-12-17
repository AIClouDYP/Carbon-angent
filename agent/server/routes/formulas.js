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
  const ot = fromPayload(row, { objectTypeCode: row.object_type_code, scenario: row.scenario, name: row.name, objectCode: (parseJson(row.payload, {}) || {}).objectCode || row.object_code, status: row.status })
  const otp = parseJson(row.payload, {}) || {}
  if (otp.aggregate) ot.aggregate = true
  return ot
}
function sourceFromRow(row) {
  return fromPayload(row, { sourceObjectCode: row.source_object_code, objectTypeCode: row.object_type_code, name: row.name, status: row.status })
}
function variantFromRow(row) {
  return fromPayload(row, { variantCode: row.variant_code, objectCode: row.object_code, name: row.name, status: row.status })
}
function groupFromRow(row) {
  return fromPayload(row, { paramGroupCode: row.param_group_code, version: row.version, name: row.name, status: row.status })
}
function bindingFromRow(row) {
  const b = fromPayload(row, { bindingCode: row.binding_code, objectTypeCode: row.object_type_code, sourceObjectCode: row.source_object_code || '', familyCode: row.family_code })
  const payload = parseJson(row.payload, {}) || {}
  if (payload.unitOverrides) b.unitOverrides = payload.unitOverrides
  return b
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
function modelContract(family, version, unitOverrides) {
  if (!family || !version) return { status: 'not_found', reason: '公式族或版本不存在' }
  const aggregation = family.kind === 'aggregation' || family.metricType === 'derived' || version.metricType === 'derived'
  return {
    status: version.status === 'published' ? 'resolved' : 'candidate', familyCode: family.familyCode, versionCode: version.versionCode,
    digest: version.digest || '', indicator: { code: family.indicatorCode || '', name: family.indicator || '', unit: version.unitOut || family.unit || '' },
    kind: family.kind || '', metricType: version.metricType || family.metricType || '', execMode: version.execMode || '', engineOp: version.engineOp || '',
    parameters: (version.inputs || []).map(function(input) {
      const type = sourceTypeOf(input)
      const override = unitOverrides && unitOverrides[input.symbol]
      return { symbol: input.symbol, name: input.name, meaning: input.meaning || input.name, unit: override || input.unit || '', declaredUnit: input.unit || '', unitOverridden: !!(override && override !== input.unit), dimension: input.dimension || '', required: !!input.required, defaultValue: input.defaultValue, sourceType: type, sourceRole: sourceRoleOf(input), selectionHint: type === 'factorLibrary' ? '由因子匹配 Skill 结合场景和活动数据选择实际因子' : '' }
    }),
    inputMetrics: (version.inputMetrics || []).map(function(m) { return { ref: m.ref || m, note: m.note || '', missing: !!m.missing } }),
    aggregation: aggregation ? { operator: version.agg || 'sum', inputs: (version.inputMetrics || []).map(function(m) { return m.ref || m }), groupBy: version.grain || '', scopeSource: 'scenarioModel' } : null,
    standardRefs: (version.standardRefs || []).map(normalizeStandardRef)
  }
}

const { validateParamCalc } = require('../paramCalc')

module.exports = function createFormulaRouter(db) {
  /** 契约自动生成（含次级参数闭包展开）：
   * 直接引用的符号 + 次级参数的传递依赖全部入契约；
   * 次级参数带 calcExpr（由 computeVersion 展开求值），初级参数由场景任务提供取值。 */
  function autoContract(expr, currentInputs) {
    const pgRows = db.prepare('SELECT payload FROM formula_lib_param_group').all()
    const lib = new Map()
    pgRows.forEach(r => {
      try {
        const p = JSON.parse(r.payload)
        const sym = p.fields && p.fields[0] && p.fields[0].symbol
        if (sym) lib.set(sym, p)
      } catch (e) {}
    })
    const prev = new Map()
    ;(currentInputs || []).forEach(i => { if (i.symbol) prev.set(i.symbol, i) })
    const used = Array.from(new Set(String(expr || '').match(/[A-Za-z_\u4e00-\u9fa5][A-Za-z0-9_\u4e00-\u9fa5]*/g) || []))
    // 闭包展开：次级参数（有 calcExpr）的依赖递归入集
    const all = new Set(used)
    const queue = used.filter(sym => { const p = lib.get(sym); return p && p.calcExpr })
    const guard = new Set()
    while (queue.length) {
      const sym = queue.shift()
      if (guard.has(sym)) continue
      guard.add(sym)
      const p = lib.get(sym)
      if (!p || !p.calcExpr) continue
      const deps = Array.from(new Set(String(p.calcExpr).match(/[A-Za-z_\u4e00-\u9fa5][A-Za-z0-9_\u4e00-\u9fa5]*/g) || []))
      deps.forEach(d => {
        if (!all.has(d)) { all.add(d); const dp = lib.get(d); if (dp && dp.calcExpr) queue.push(d) }
      })
    }
    return Array.from(all).map(sym => {
      const p = lib.get(sym)
      const direct = used.includes(sym)
      if (p) {
        const f0 = p.fields[0]
        return {
          symbol: sym, name: f0.name || p.name || '', unit: f0.unit || '',
          required: f0.required !== false, defaultValue: f0.defaultValue || '',
          paramGroupCode: p.paramGroupCode, calcExpr: p.calcExpr || '', source: '',
          derived: !!p.calcExpr, indirect: !direct
        }
      }
      const old = prev.get(sym)
      return old || { symbol: sym, name: '', unit: '', required: true, defaultValue: '', source: '' }
    })
  }
  const router = express.Router()
  router.get('/catalog', function(req, res) {
    const families = db.prepare('SELECT * FROM formula_lib_family ORDER BY scenario, family_code').all().map(familyFromRow)
    const versions = db.prepare('SELECT * FROM formula_lib_version ORDER BY family_code, effective_from').all().map(versionFromRow)
    const objectTypes = db.prepare('SELECT * FROM formula_lib_object_type ORDER BY scenario, object_type_code').all().map(objectTypeFromRow)
    const sourceObjects = db.prepare('SELECT * FROM formula_lib_source_object ORDER BY source_object_code').all().map(sourceFromRow)
    const variants = db.prepare('SELECT * FROM formula_lib_calc_variant ORDER BY variant_code').all().map(variantFromRow)
    const sourceGroups = db.prepare('SELECT * FROM formula_lib_source_group ORDER BY group_code').all().map(function(r){ return fromPayload(r,{groupCode:r.group_code,name:r.name,status:r.status}) })
    const paramGroups = db.prepare('SELECT * FROM formula_lib_param_group ORDER BY param_group_code, version').all().map(groupFromRow)
    const bindings = db.prepare('SELECT * FROM formula_lib_binding ORDER BY binding_code').all().map(bindingFromRow)
    res.json(ok({ families: families, versions: versions, objectTypes: objectTypes, sourceObjects: sourceObjects, sourceGroups: sourceGroups, variants: variants, paramGroups: paramGroups, bindings: bindings }))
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
    const item = { objectTypeCode: b.objectTypeCode, scenario: b.scenario, name: b.name, objectCode: b.objectCode || '', groupCode: b.groupCode || '', aggregate: !!b.aggregate, status: 'active', owner: b.owner || '' }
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
    const source = Object.assign({}, b, { status: 'active', groupCode: b.groupCode || '', groupName: b.groupName || '' })
    const binding = inherited ? Object.assign({}, inherited, { bindingCode: 'BIND-' + b.sourceObjectCode, sourceObjectCode: b.sourceObjectCode }) : null
    const now = nowText()
    db.transaction(function() {
      db.prepare('INSERT INTO formula_lib_source_object (source_object_code,object_type_code,name,group_code,group_name,status,payload,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)').run(source.sourceObjectCode, source.objectTypeCode, source.name, source.groupCode, source.groupName, 'active', toJson(source), now, now)
      if (binding) db.prepare('INSERT INTO formula_lib_binding (binding_code,object_type_code,source_object_code,family_code,payload,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run(binding.bindingCode, binding.objectTypeCode, binding.variantCode || binding.sourceObjectCode, binding.familyCode, toJson(binding), now, now)
    })()
    res.json(ok({ sourceObject: source, binding: binding }))
  })
  router.put('/source-objects/:code', function(req, res) {
    const row = db.prepare('SELECT * FROM formula_lib_source_object WHERE source_object_code = ?').get(req.params.code)
    if (!row) return res.status(404).json(fail('具体排放源不存在', 404))
    const current = sourceFromRow(row)
    const b = req.body || {}
    const next = Object.assign({}, current, {
      name: b.name !== undefined ? b.name : current.name,
      activityBasis: b.activityBasis !== undefined ? b.activityBasis : current.activityBasis,
      factorMatch: b.factorMatch !== undefined ? b.factorMatch : current.factorMatch,
      standardCodes: b.standardCodes !== undefined ? b.standardCodes : current.standardCodes,
      groupCode: b.groupCode !== undefined ? b.groupCode : current.groupCode,
      groupName: b.groupName !== undefined ? b.groupName : current.groupName,
      status: b.status !== undefined ? b.status : current.status
    })
    next.sourceObjectCode = current.sourceObjectCode
    next.objectTypeCode = current.objectTypeCode
    db.prepare('UPDATE formula_lib_source_object SET name=?,group_code=?,group_name=?,status=?,payload=?,updated_at=? WHERE source_object_code=?')
      .run(next.name, next.groupCode || '', next.groupName || '', next.status, toJson(next), nowText(), current.sourceObjectCode)
    appendAudit(db, { eventType: 'source.update', targetType: 'source', targetCode: current.sourceObjectCode, actor: b.actor || '', action: '修改具体排放源' })
    res.json(ok(next))
  })

  router.delete('/source-objects/:code', function(req, res) {
    const code = req.params.code
    const row = db.prepare('SELECT * FROM formula_lib_source_object WHERE source_object_code = ?').get(code)
    if (!row) return res.status(404).json(fail('具体排放源不存在', 404))
    const bindingCount = db.prepare('SELECT COUNT(*) AS c FROM formula_lib_binding WHERE source_object_code = ?').get(code).c
    if (bindingCount > 1) return res.status(409).json(fail('该排放源存在多条绑定，请先确认绑定用途', 409))
    const del = db.transaction(function() {
      db.prepare('DELETE FROM formula_lib_binding WHERE source_object_code = ?').run(code)
      db.prepare('DELETE FROM formula_lib_source_object WHERE source_object_code = ?').run(code)
    })()
    appendAudit(db, { eventType: 'source.delete', targetType: 'source', targetCode: code, action: '删除具体排放源' })
    res.json(ok({ sourceObjectCode: code }))
  })

  router.post('/param-groups', function(req, res) {
    const b = req.body || {}
    if (!b.paramGroupCode || !b.version || !b.name) return res.status(400).json(fail('paramGroupCode、version、name 必填', 400))
    if (db.prepare('SELECT 1 FROM formula_lib_param_group WHERE param_group_code = ? AND version = ?').get(b.paramGroupCode, b.version)) {
      return res.status(409).json(fail('参数组版本已存在', 409))
    }
    // 次级参数计算式校验（同场景+对象类型下参数集合内引用）
    const _selfSym = (b.fields && b.fields[0] && b.fields[0].symbol) || ''
    const _scope = db.prepare('SELECT payload FROM formula_lib_param_group').all()
      .map(r => { const p = JSON.parse(r.payload); return p && p.paramGroupCode !== b.paramGroupCode ? p : null })
      .filter(p => p && (p.fields && p.fields[0] && p.fields[0].symbol) && p.calcExpr !== undefined ? true : true)
    const _check = validateParamCalc(b, _scope)
    if (_check.blockers.length) return res.status(400).json(fail('计算式校验未通过：' + _check.blockers.join('；'), 400))
    const now = nowText()
    const item = {
      paramGroupCode: b.paramGroupCode, version: b.version, name: b.name, calcExpr: b.calcExpr || '',
      dimension: b.dimension || '', status: b.status || 'draft',
      effectiveFrom: b.effectiveFrom || '', fields: b.fields || []
    }
    db.prepare('INSERT INTO formula_lib_param_group (param_group_code,version,name,status,payload,created_at,updated_at) VALUES (?,?,?,?,?,?,?)')
      .run(item.paramGroupCode, item.version, item.name, item.status, toJson(item), now, now)
    appendAudit(db, { eventType: 'param_group.create', targetType: 'param_group', targetCode: item.paramGroupCode + '@' + item.version, actor: b.actor || '', action: '创建参数组版本' })
    res.json(ok(item))
  })

  router.put('/param-groups/:code/:version', function(req, res) {
    const row = db.prepare('SELECT * FROM formula_lib_param_group WHERE param_group_code = ? AND version = ?').get(req.params.code, req.params.version)
    if (!row) return res.status(404).json(fail('参数组版本不存在', 404))
    const current = groupFromRow(row)
    if (current.status === 'published') return res.status(409).json(fail('已发布参数组不可原地修改，请创建新版本', 409))
    const b = req.body || {}
    const next = Object.assign({}, current, {
      name: b.name !== undefined ? b.name : current.name,
      dimension: b.dimension !== undefined ? b.dimension : current.dimension,
      status: b.status !== undefined ? b.status : current.status,
      effectiveFrom: b.effectiveFrom !== undefined ? b.effectiveFrom : current.effectiveFrom,
      fields: b.fields !== undefined ? b.fields : current.fields,
      calcExpr: b.calcExpr !== undefined ? b.calcExpr : current.calcExpr
    })
    next.paramGroupCode = current.paramGroupCode
    next.version = current.version
    // 次级参数计算式校验
    const _scopePUT = db.prepare('SELECT payload FROM formula_lib_param_group').all()
      .map(r => JSON.parse(r.payload))
      .filter(p => p && p.paramGroupCode !== current.paramGroupCode)
    const _checkPUT = validateParamCalc(next, _scopePUT)
    if (_checkPUT.blockers.length) return res.status(400).json(fail('计算式校验未通过：' + _checkPUT.blockers.join('；'), 400))
    db.prepare('UPDATE formula_lib_param_group SET name=?,status=?,payload=?,updated_at=? WHERE param_group_code=? AND version=?')
      .run(next.name, next.status, toJson(next), nowText(), current.paramGroupCode, current.version)
    appendAudit(db, { eventType: 'param_group.update', targetType: 'param_group', targetCode: current.paramGroupCode + '@' + current.version, actor: b.actor || '', action: '修改参数组草稿' })
    res.json(ok(next))
  })

  router.delete('/param-groups/:code/:version', function(req, res) {
    const row = db.prepare('SELECT * FROM formula_lib_param_group WHERE param_group_code = ? AND version = ?').get(req.params.code, req.params.version)
    if (!row) return res.status(404).json(fail('公共参数不存在', 404))
    const current = groupFromRow(row)
    if (current.status === 'published') return res.status(409).json(fail('已发布的公共参数不可删除（版本不可变）；如需停用请新建反向版本或联系管理员下架', 409))
    const allBindings = db.prepare('SELECT payload FROM formula_lib_binding').all()
    const refCount = allBindings.filter(b => {
      const bp = parseJson(b.payload, {}) || {}
      return bp.paramGroupCode === req.params.code && bp.paramGroupVersion === req.params.version
    }).length
    if (refCount > 0) return res.status(409).json(fail('该公共参数已被 ' + refCount + ' 条排放源绑定引用，请先解除绑定再删除', 409))
    db.prepare('DELETE FROM formula_lib_param_group WHERE param_group_code = ? AND version = ?').run(req.params.code, req.params.version)
    appendAudit(db, { eventType: 'param_group.delete', targetType: 'param_group', targetCode: req.params.code + '@' + req.params.version, actor: (req.body || {}).actor || '', action: '删除公共参数草稿' })
    res.json(ok({ paramGroupCode: req.params.code, version: req.params.version }))
  })
  router.post('/param-groups/:code/:version/retire', function(req, res) {
    const row = db.prepare('SELECT * FROM formula_lib_param_group WHERE param_group_code = ? AND version = ?').get(req.params.code, req.params.version)
    if (!row) return res.status(404).json(fail('公共参数不存在', 404))
    const current = groupFromRow(row)
    if (current.status !== 'published') return res.status(409).json(fail('只有已发布公共参数可以停用', 409))
    const next = Object.assign({}, current, { status: 'retired', retiredAt: new Date().toISOString().slice(0, 10) })
    db.prepare('UPDATE formula_lib_param_group SET status=?, payload=?, updated_at=? WHERE param_group_code=? AND version=?')
      .run(next.status, toJson(next), nowText(), current.paramGroupCode, current.version)
    appendAudit(db, { eventType: 'param_group.retire', targetType: 'param_group', targetCode: current.paramGroupCode + '@' + current.version, actor: (req.body || {}).actor || '', action: '停用公共参数' })
    res.json(ok(next))
  })

  router.post('/param-groups/:code/:version/restore', function(req, res) {
    const row = db.prepare('SELECT * FROM formula_lib_param_group WHERE param_group_code = ? AND version = ?').get(req.params.code, req.params.version)
    if (!row) return res.status(404).json(fail('公共参数不存在', 404))
    const current = groupFromRow(row)
    if (current.status !== 'retired') return res.status(409).json(fail('只有已停用公共参数可以恢复发布', 409))
    const next = Object.assign({}, current, { status: 'published', retiredAt: '' })
    db.prepare('UPDATE formula_lib_param_group SET status=?, payload=?, updated_at=? WHERE param_group_code=? AND version=?')
      .run(next.status, toJson(next), nowText(), current.paramGroupCode, current.version)
    appendAudit(db, { eventType: 'param_group.restore', targetType: 'param_group', targetCode: current.paramGroupCode + '@' + current.version, actor: (req.body || {}).actor || '', action: '恢复发布公共参数' })
    res.json(ok(next))
  })
  router.get('/param-groups', function(req, res) {
    res.json(ok(db.prepare('SELECT * FROM formula_lib_param_group ORDER BY param_group_code, version').all().map(groupFromRow)))
  })
  router.post('/bindings', function(req, res) {
    const b = req.body || {}
    const targetCode = b.variantCode || b.sourceObjectCode
    if (!b.objectTypeCode || !targetCode || !b.familyCode || !b.paramGroupCode || !b.paramGroupVersion) return res.status(400).json(fail('objectTypeCode、sourceObjectCode/variantCode、familyCode、paramGroupCode、paramGroupVersion 必填', 400))
    if (b.variantCode && !db.prepare('SELECT 1 FROM formula_lib_calc_variant WHERE variant_code = ?').get(b.variantCode)) return res.status(400).json(fail('计算变体不存在', 400))
    if (db.prepare('SELECT 1 FROM formula_lib_binding WHERE source_object_code = ?').get(targetCode)) return res.status(409).json(fail('该排放源或计算变体已存在绑定，请用编辑更新', 409))
    const now = nowText()
    const binding = {
      bindingCode: 'BIND-' + targetCode,
      objectTypeCode: b.objectTypeCode, sourceObjectCode: b.variantCode ? '' : b.sourceObjectCode, variantCode: b.variantCode || '', targetType: b.variantCode ? 'variant' : 'source', familyCode: b.familyCode,
      versionPolicy: b.versionPolicy || 'published', paramGroupCode: b.paramGroupCode, paramGroupVersion: b.paramGroupVersion,
      factorPolicy: b.factorPolicy || 'pin', unitOverrides: b.unitOverrides || null
    }
    db.prepare('INSERT INTO formula_lib_binding (binding_code,object_type_code,source_object_code,family_code,payload,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run(binding.bindingCode, binding.objectTypeCode, targetCode, binding.familyCode, toJson(binding), now, now)
    appendAudit(db, { eventType: 'binding.create', targetType: 'binding', targetCode: binding.bindingCode, actor: b.actor || '', action: '排放源绑定计算指标', detail: { familyCode: binding.familyCode } })
    res.json(ok(binding))
  })

  router.put('/bindings/:code', function(req, res) {
    const row = db.prepare('SELECT * FROM formula_lib_binding WHERE binding_code = ?').get(req.params.code)
    if (!row) return res.status(404).json(fail('绑定不存在：' + req.params.code, 404))
    const current = bindingFromRow(row)
    const b = req.body || {}
    let unitOverrides = current.unitOverrides
    if (b.unitOverrides !== undefined) unitOverrides = b.unitOverrides || undefined
    const next = Object.assign({}, current, {
      familyCode: b.familyCode !== undefined ? b.familyCode : current.familyCode,
      paramGroupCode: b.paramGroupCode !== undefined ? b.paramGroupCode : current.paramGroupCode,
      paramGroupVersion: b.paramGroupVersion !== undefined ? b.paramGroupVersion : current.paramGroupVersion,
      factorPolicy: b.factorPolicy !== undefined ? b.factorPolicy : current.factorPolicy,
      unitOverrides: unitOverrides
    })
    if (!next.unitOverrides) delete next.unitOverrides
    db.prepare('UPDATE formula_lib_binding SET family_code=?, payload=?, updated_at=? WHERE binding_code=?')
      .run(next.familyCode, toJson(next), nowText(), current.bindingCode)
    appendAudit(db, { eventType: 'binding.update', targetType: 'binding', targetCode: current.bindingCode, actor: b.actor || '', action: '更新绑定（单位覆盖）' })
    res.json(ok(bindingFromRow(db.prepare('SELECT * FROM formula_lib_binding WHERE binding_code = ?').get(current.bindingCode))))
  })
  router.get('/bindings', function(req, res) {
    res.json(ok(db.prepare('SELECT * FROM formula_lib_binding ORDER BY binding_code').all().map(bindingFromRow)))
  })
  router.get('/source-groups', function(req, res) {
    const rows = db.prepare('SELECT * FROM formula_lib_source_group ORDER BY group_code').all().map(function(r){ return fromPayload(r,{groupCode:r.group_code,name:r.name,status:r.status}) })
    res.json(ok(rows))
  })
  router.post('/source-groups', function(req, res) {
    const b = req.body || {}
    if (!b.groupCode || !b.name) return res.status(400).json(fail('groupCode、name 必填', 400))
    if (db.prepare('SELECT 1 FROM formula_lib_source_group WHERE group_code = ?').get(b.groupCode)) return res.status(409).json(fail('分组编码已存在', 409))
    const item = { groupCode: b.groupCode, name: b.name, description: b.description || '', status: 'active' }; const now = nowText()
    db.prepare('INSERT INTO formula_lib_source_group (group_code,name,description,status,payload,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run(item.groupCode,item.name,item.description,item.status,toJson(item),now,now)
    res.json(ok(item))
  })
  router.get('/variants', function(req, res) {
    const rows = req.query.objectCode ? db.prepare('SELECT * FROM formula_lib_calc_variant WHERE object_code = ? ORDER BY variant_code').all(req.query.objectCode) : db.prepare('SELECT * FROM formula_lib_calc_variant ORDER BY object_code, variant_code').all()
    res.json(ok(rows.map(variantFromRow)))
  })
  router.post('/variants', function(req, res) {
    const b = req.body || {}
    if (!b.variantCode || !b.objectCode || !b.name) return res.status(400).json(fail('variantCode、objectCode、name 必填', 400))
    if (!db.prepare('SELECT 1 FROM formula_lib_source_object WHERE source_object_code = ?').get(b.objectCode)) return res.status(400).json(fail('所属排放源或过程不存在', 400))
    if (db.prepare('SELECT 1 FROM formula_lib_calc_variant WHERE variant_code = ?').get(b.variantCode)) return res.status(409).json(fail('计算变体编码已存在', 409))
    const item = Object.assign({}, b, { status: b.status || 'active' }); const now = nowText()
    db.prepare('INSERT INTO formula_lib_calc_variant (variant_code,object_code,name,status,payload,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run(item.variantCode, item.objectCode, item.name, item.status, toJson(item), now, now)
    appendAudit(db, { eventType: 'variant.create', targetType: 'variant', targetCode: item.variantCode, actor: b.actor || '', action: '创建计算变体' }); res.json(ok(item))
  })
  router.put('/variants/:code', function(req, res) {
    const row = db.prepare('SELECT * FROM formula_lib_calc_variant WHERE variant_code = ?').get(req.params.code)
    if (!row) return res.status(404).json(fail('计算变体不存在', 404))
    const current = variantFromRow(row); const next = Object.assign({}, current, req.body || {}, { variantCode: current.variantCode, objectCode: current.objectCode })
    db.prepare('UPDATE formula_lib_calc_variant SET name=?,status=?,payload=?,updated_at=? WHERE variant_code=?').run(next.name, next.status || current.status, toJson(next), nowText(), current.variantCode); res.json(ok(next))
  })
  router.delete('/variants/:code', function(req, res) {
    const code = req.params.code; if (!db.prepare('SELECT 1 FROM formula_lib_calc_variant WHERE variant_code = ?').get(code)) return res.status(404).json(fail('计算变体不存在', 404))
    const refs = db.prepare("SELECT COUNT(*) AS c FROM formula_lib_binding WHERE source_object_code = ? OR json_extract(payload, '$.variantCode') = ?").get(code, code).c; if (refs) return res.status(409).json(fail('计算变体已被绑定引用，请先解除绑定', 409))
    db.prepare('DELETE FROM formula_lib_calc_variant WHERE variant_code = ?').run(code); res.json(ok({ variantCode: code }))
  })
  // ── 公式族 CRUD ──────────────────────────────────────────────
  router.post('/families', function(req, res) {
    const b = req.body || {}
    if (!b.familyCode || !b.name || !b.scenario || !b.object || !b.indicator) return res.status(400).json(fail('familyCode、name、scenario、object、indicator 必填', 400))
    if (db.prepare('SELECT 1 FROM formula_lib_family WHERE family_code = ?').get(b.familyCode)) return res.status(409).json(fail('公式族编码已存在', 409))
    const now = nowText()
    const item = {
      familyCode: b.familyCode, indicatorCode: b.indicatorCode || '', name: b.name, scenario: b.scenario,
      boundary: b.boundary || '', object: b.object, indicator: b.indicator, unit: b.unit || '',
      metricType: b.metricType || 'simple', kind: b.kind || '', layer: b.layer || '', method: b.method || '',
      meaning: b.meaning || '', owner: b.owner || '', reuseOf: b.reuseOf || '',
      familyStatus: '草稿', versionCodes: []
    }
    db.prepare('INSERT INTO formula_lib_family (family_code,indicator_code,name,scenario,boundary_code,object_code,indicator,unit,kind,metric_type,method_code,layer,reuse_of,status,owner,meaning,payload,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(item.familyCode, item.indicatorCode, item.name, item.scenario, item.boundary, item.object, item.indicator, item.unit, item.kind, item.metricType, item.method, item.layer, item.reuseOf, '草稿', item.owner, item.meaning, toJson(item), now, now)
    appendAudit(db, { eventType: 'family.create', targetType: 'family', targetCode: item.familyCode, actor: b.actor || '', action: '创建公式族', detail: { scenario: item.scenario, indicator: item.indicator } })
    res.json(ok(item))
  })

  router.put('/families/:code', function(req, res) {
    const row = db.prepare('SELECT * FROM formula_lib_family WHERE family_code = ?').get(req.params.code)
    if (!row) return res.status(404).json(fail('公式族不存在', 404))
    const current = familyFromRow(row)
    const b = req.body || {}
    const next = Object.assign({}, current, {
      name: b.name !== undefined ? b.name : current.name,
      indicator: b.indicator !== undefined ? b.indicator : current.indicator,
      unit: b.unit !== undefined ? b.unit : current.unit,
      meaning: b.meaning !== undefined ? b.meaning : current.meaning,
      owner: b.owner !== undefined ? b.owner : current.owner,
      reuseOf: b.reuseOf !== undefined ? b.reuseOf : current.reuseOf
    })
    next.familyCode = current.familyCode
    next.scenario = current.scenario
    next.object = current.object
    next.indicatorCode = current.indicatorCode
    db.prepare('UPDATE formula_lib_family SET name=?,indicator=?,unit=?,owner=?,meaning=?,reuse_of=?,payload=?,updated_at=? WHERE family_code=?')
      .run(next.name, next.indicator, next.unit, next.owner, next.meaning, next.reuseOf, toJson(next), nowText(), current.familyCode)
    appendAudit(db, { eventType: 'family.update', targetType: 'family', targetCode: current.familyCode, actor: b.actor || '', action: '修改公式族元数据', detail: { fields: Object.keys(b) } })
    res.json(ok(next))
  })

  router.delete('/families/:code', function(req, res) {
    const code = req.params.code
    const versionCount = db.prepare('SELECT COUNT(*) AS c FROM formula_lib_version WHERE family_code = ?').get(code).c
    const bindingCount = db.prepare('SELECT COUNT(*) AS c FROM formula_lib_binding WHERE family_code = ?').get(code).c
    if (versionCount || bindingCount) return res.status(409).json(fail('公式族仍有版本或绑定依赖，不能删除', 409))
    const info = db.prepare('DELETE FROM formula_lib_family WHERE family_code = ?').run(code)
    if (!info.changes) return res.status(404).json(fail('公式族不存在', 404))
    appendAudit(db, { eventType: 'family.delete', targetType: 'family', targetCode: code, action: '删除空公式族' })
    res.json(ok({ familyCode: code }))
  })

  // ── 公式版本 CRUD 与状态流转 ────────────────────────────────
  router.post('/families/:code/versions', function(req, res) {
    const famRow = db.prepare('SELECT * FROM formula_lib_family WHERE family_code = ?').get(req.params.code)
    if (!famRow) return res.status(404).json(fail('公式族不存在', 404))
    const fam = familyFromRow(famRow)
    const existing = loadVersionRows(db).filter(v => v.familyCode === fam.familyCode)
    const b = req.body || {}
    const label = b.version || nextVersionLabel(existing, fam.familyCode)
    if (!/^v\d+\.\d+\.\d+$/.test(label)) return res.status(400).json(fail('版本号须为 v1.0.0 形式', 400))
    const versionCode = fam.familyCode + '@' + label
    if (existing.some(v => v.versionCode === versionCode)) return res.status(409).json(fail('版本号 ' + label + ' 已存在', 409))
    const today = new Date().toISOString().slice(0, 10)
    b.inputs = autoContract(b.expr, b.inputs)
    const ver = tidyVersion(Object.assign({}, b, {
      versionCode: versionCode, familyCode: fam.familyCode, version: label, status: 'draft',
      publishedAt: null, retiredAt: '', effectiveFrom: b.effectiveFrom || today,
      digest: ''
    }))
    ver.digest = buildDigest(ver)
    if (b.baselineVersionCode) {
      ver.changelog = (ver.changelog || []).concat([{ version: label, date: today, note: '基于 ' + b.baselineVersionCode + ' 创建草稿' }])
    } else {
      ver.changelog = (ver.changelog || []).concat([{ version: label, date: today, note: '新建草稿' }])
    }
    upsertVersionRow(db, ver)
    const versionCodes = Array.from(new Set((fam.versionCodes || []).concat([versionCode])))
    db.prepare('UPDATE formula_lib_family SET payload=?, updated_at=? WHERE family_code=?').run(toJson(Object.assign({}, fam, { versionCodes: versionCodes })), nowText(), fam.familyCode)
    refreshFamilyStatus(db, fam.familyCode)
    appendAudit(db, { eventType: 'version.create_draft', targetType: 'version', targetCode: versionCode, actor: b.actor || '', action: '创建版本草稿', detail: { version: label } })
    res.json(ok(ver))
  })

  router.put('/versions/:code', function(req, res) {
    const row = db.prepare('SELECT * FROM formula_lib_version WHERE version_code = ?').get(req.params.code)
    if (!row) return res.status(404).json(fail('版本不存在', 404))
    const current = versionFromRow(row)
    if (current.status !== 'draft') return res.status(409).json(fail('只有草稿可以修改计算域；已发布版本请创建新草稿', 409))
    const b = req.body || {}
    b.inputs = autoContract(b.expr !== undefined ? b.expr : current.expr, b.inputs !== undefined ? b.inputs : current.inputs)
    const next = tidyVersion(Object.assign({}, current, b, {
      versionCode: current.versionCode, familyCode: current.familyCode, version: current.version, status: 'draft'
    }))
    next.digest = buildDigest(next)
    upsertVersionRow(db, next)
    appendAudit(db, { eventType: 'version.update_draft', targetType: 'version', targetCode: current.versionCode, actor: b.actor || '', action: '修改草稿计算域' })
    res.json(ok(next))
  })

  router.post('/versions/:code/publish', function(req, res) {
    const row = db.prepare('SELECT * FROM formula_lib_version WHERE version_code = ?').get(req.params.code)
    if (!row) return res.status(404).json(fail('版本不存在', 404))
    const current = versionFromRow(row)
    const families = loadFamilyRows(db)
    const versions = loadVersionRows(db)
    const gate = runGate(current, families, versions)
    if (gate.blockers.length) return res.status(409).json(fail('发布被阻断：' + gate.blockers.join('；'), 409, { blockers: gate.blockers, warns: gate.warns }))
    const today = new Date().toISOString().slice(0, 10)
    const next = Object.assign({}, current, {
      status: 'published', publishedAt: today, effectiveFrom: current.effectiveFrom || today,
      changelog: (current.changelog || []).concat(gate.warns.length
        ? [{ version: current.version, date: today, note: '发布时确认提示项：' + gate.warns.join('；') }]
        : [])
    })
    upsertVersionRow(db, next)
    refreshFamilyStatus(db, next.familyCode)
    appendAudit(db, { eventType: 'version.publish', targetType: 'version', targetCode: next.versionCode, actor: (req.body || {}).actor || '', action: '发布版本', detail: { digest: next.digest, warns: gate.warns } })
    res.json(ok(next))
  })

  router.post('/versions/:code/retire', function(req, res) {
    const row = db.prepare('SELECT * FROM formula_lib_version WHERE version_code = ?').get(req.params.code)
    if (!row) return res.status(404).json(fail('版本不存在', 404))
    const current = versionFromRow(row)
    if (current.status !== 'published') return res.status(409).json(fail('只有已发布版本可以停用', 409))
    const today = new Date().toISOString().slice(0, 10)
    const next = Object.assign({}, current, { status: 'retired', retiredAt: today })
    upsertVersionRow(db, next)
    refreshFamilyStatus(db, next.familyCode)
    appendAudit(db, { eventType: 'version.retire', targetType: 'version', targetCode: next.versionCode, actor: (req.body || {}).actor || '', action: '停用版本', reason: (req.body || {}).reason || '' })
    res.json(ok(next))
  })

  router.post('/versions/:code/restore', function(req, res) {
    const row = db.prepare('SELECT * FROM formula_lib_version WHERE version_code = ?').get(req.params.code)
    if (!row) return res.status(404).json(fail('版本不存在', 404))
    const current = versionFromRow(row)
    if (current.status !== 'retired') return res.status(409).json(fail('只有已停用版本可以恢复发布', 409))
    const next = Object.assign({}, current, { status: 'published', retiredAt: '' })
    upsertVersionRow(db, next)
    refreshFamilyStatus(db, next.familyCode)
    appendAudit(db, { eventType: 'version.restore', targetType: 'version', targetCode: next.versionCode, actor: (req.body || {}).actor || '', action: '恢复发布' })
    res.json(ok(next))
  })

  // ── P0-2：解析服务（稳定解析键唯一命中）─────────────────────
  router.get('/resolve', function(req, res) {
    const q = req.query || {}
    if (q.variantCode) {
      const variant = db.prepare('SELECT * FROM formula_lib_calc_variant WHERE variant_code = ?').get(q.variantCode)
      if (!variant) return res.json(ok({ status: 'not_found', reason: '计算变体不存在', variantCode: q.variantCode }))
      const variantBinding = db.prepare("SELECT * FROM formula_lib_binding WHERE json_extract(payload, '$.variantCode') = ?").get(q.variantCode)
      if (variantBinding) {
        const b = bindingFromRow(variantBinding)
        const famRow = db.prepare('SELECT * FROM formula_lib_family WHERE family_code = ?').get(b.familyCode)
        const verRows = famRow ? loadVersionRows(db).filter(v => v.familyCode === b.familyCode && v.status === 'published') : []
        if (!famRow || verRows.length !== 1) return res.json(ok({ status: 'conflict', reason: '变体绑定的公式族没有唯一已发布版本', bindingCode: b.bindingCode }))
        const ver = verRows[0]
        return res.json(ok(Object.assign(modelContract(familyFromRow(famRow), ver, b.unitOverrides), { expr: ver.expr || '', display: ver.display || '', bindingCode: b.bindingCode, resolvedObjectCode: variant.object_code, resolvedVariantCode: q.variantCode })))
      }
      return res.json(ok({ status: 'not_found', reason: '计算变体未绑定公式', variantCode: q.variantCode }))
    }
    const required = ['scenario', 'object', 'indicatorCode', 'method']
    const missing = required.filter(k => !q[k])
    if (missing.length) return res.status(400).json(fail('解析键缺少字段：' + missing.join('、'), 400))
    const families = loadFamilyRows(db)
    const versions = loadVersionRows(db)
    const hits = families.filter(f =>
      f.scenario === q.scenario &&
      f.object === q.object &&
      (f.indicatorCode || '') === (q.indicatorCode || '') &&
      (f.method || '') === (q.method || '') &&
      (!q.layer || (f.layer || '') === q.layer) &&
      (!q.boundary || (f.boundary || '') === q.boundary)
    )
    if (!hits.length) return res.json(ok({ status: 'not_found', reason: '解析键无命中公式族', key: { scenario: q.scenario, object: q.object, indicatorCode: q.indicatorCode, method: q.method, boundary: q.boundary || '', layer: q.layer || '' } }))
    if (hits.length > 1) return res.json(ok({ status: 'conflict', reason: '解析键命中 ' + hits.length + ' 个公式族：' + hits.map(h => h.familyCode).join('、'), families: hits.map(h => h.familyCode) }))
    const fam = hits[0]
    const famVersions = versions.filter(v => v.familyCode === fam.familyCode)
    const published = famVersions.filter(v => v.status === 'published')
    if (!published.length) {
      const hasDraft = famVersions.some(v => v.status === 'draft')
      return res.json(ok({ status: 'candidate', reason: hasDraft ? '公式族存在但无已发布版本（有草稿）' : '公式族存在但无已发布版本', familyCode: fam.familyCode }))
    }
    if (published.length > 1) return res.json(ok({ status: 'conflict', reason: '同一公式族存在 ' + published.length + ' 个已发布版本', versions: published.map(p => p.versionCode) }))
    const ver = published[0]
    // 源级单位覆盖：请求带 sourceObjectCode 时按绑定合并（如燃气 AD=Nm³）
    let _overrides = undefined
    if (q.sourceObjectCode) {
      // 绑定可能挂在复用根族（如 UTIL）上，本族（ORG）经 reuseOf 引用——两者都查
      const bindRow = db.prepare('SELECT * FROM formula_lib_binding WHERE source_object_code = ? AND (family_code = ? OR family_code = ?)').get(q.sourceObjectCode, fam.familyCode, fam.reuseOf || '')
      if (bindRow) _overrides = (parseJson(bindRow.payload, {}) || {}).unitOverrides
      else if (q.variantCode) { const vr = db.prepare("SELECT * FROM formula_lib_binding WHERE json_extract(payload, '$.variantCode') = ?").get(q.variantCode); if (vr) _overrides = (parseJson(vr.payload, {}) || {}).unitOverrides }
    }
    res.json(ok(Object.assign(modelContract(fam, ver, _overrides), {
      expr: ver.expr || '',
      display: ver.display || '',
      paramGroupVersion: ver.paramGroupVersion || (ver.inputs && ver.inputs.paramGroupVersion) || '',
      resolutionKey: { scenario: q.scenario, boundary: q.boundary || '', object: q.object, indicatorCode: q.indicatorCode, method: q.method, layer: q.layer || '' }
    })))
  })

  // ── 审计事件查询 ────────────────────────────────────────────
  // ── P1：标准库公式缺口对比（structured.formulas ↔ 公式库 standardRefs.formulaCode）──
  router.get('/coverage-gap', function(req, res) {
    const stdRows = db.prepare('SELECT code, version, name, parse_status, payload FROM policy_standard').all()
    const standardFormulas = []
    for (const r of stdRows) {
      const p = parseJson(r.payload, {}) || {}
      const formulas = (p.structured && p.structured.formulas) ? p.structured.formulas : (p.formulas || [])
      formulas.forEach(f => {
        if (f && f.code) {
          standardFormulas.push({
            formulaCode: f.code, name: f.name || '', expression: f.expression || '',
            standardCode: r.code, standardVersion: r.version, standardName: r.name,
            parseStatus: r.parse_status, clause: f.clause || f.clauseRef || '',
            resultIndicator: f.resultIndicator || '', resultUnit: f.resultUnit || ''
          })
        }
      })
    }
    const coveredCodes = new Set()
    const verRows = db.prepare('SELECT payload FROM formula_lib_version').all()
    for (const v of verRows) {
      const p = parseJson(v.payload, {}) || {}
      ;(p.standardRefs || []).forEach(r => { if (r && r.formulaCode) coveredCodes.add(r.formulaCode) })
    }
    const gaps = []
    const covered = []
    standardFormulas.forEach(sf => {
      if (coveredCodes.has(sf.formulaCode)) covered.push(sf)
      else gaps.push(Object.assign(sf, { gapReason: '公式库无引用该标准公式编号的版本' }))
    })
    const byStandard = {}
    gaps.forEach(g => {
      if (!byStandard[g.standardCode]) byStandard[g.standardCode] = { standardCode: g.standardCode, standardVersion: g.standardVersion, standardName: g.standardName, parseStatus: g.parseStatus, total: 0, gaps: [] }
      byStandard[g.standardCode].total++
      byStandard[g.standardCode].gaps.push({ formulaCode: g.formulaCode, name: g.name, expression: g.expression, clause: g.clause, resultIndicator: g.resultIndicator, resultUnit: g.resultUnit })
    })
    res.json(ok({
      summary: { totalStandardFormulas: standardFormulas.length, covered: covered.length, gap: gaps.length },
      gaps: gaps,
      byStandard: Object.values(byStandard)
    }))
  })

  // ── P3：阶段7 确定性计算 ──
  router.post('/compute', function(req, res) {
    const b = req.body || {}
    if (!b.versionCode) return res.status(400).json(fail('versionCode 必填', 400))
    const row = db.prepare('SELECT * FROM formula_lib_version WHERE version_code = ?').get(b.versionCode)
    if (!row) return res.status(404).json(fail('版本不存在：' + b.versionCode, 404))
    const ver = versionFromRow(row)
    const result = computeVersion(ver, b.variables || {})
    if (!result.ok) {
      return res.status(422).json(fail(result.error, 422, { missing: result.missing || [], expr: result.expr || '' }))
    }
    res.json(ok(Object.assign(result, {
      computedAt: nowText(),
      unit: (ver.inputs && ver.inputs.__unitOut) || '',
      status: 'computed'
    })))
  })

  router.get('/audit', function(req, res) {
    const limit = Math.min(Number(req.query.limit) || 100, 500)
    const rows = db.prepare('SELECT * FROM formula_lib_audit ORDER BY created_at DESC, id DESC LIMIT ?').all(limit)
    res.json(ok(rows.map(r => ({
      id: r.id, eventType: r.event_type, targetType: r.target_type, targetCode: r.target_code,
      actor: r.actor, action: r.action, reason: r.reason, detail: parseJson(r.payload, {}) || {}, createdAt: r.created_at
    }))))
  })

  return router
}

module.exports.modelContract = modelContract

// ─────────────────────────────────────────────────────────────────────
// P0-1：公式族 / 版本 CRUD 与状态流转（服务端权威）
// ─────────────────────────────────────────────────────────────────────

const { buildDigest, runGate } = require('../formulaGovernance')
const { computeVersion } = require('../formulaCompute')

function tidyVersion(ver) {
  const out = Object.assign({}, ver)
  out.standardRefs = (ver.standardRefs || []).filter(r => r && r.code)
  out.factors = (ver.factors || []).filter(f => f && f.factorCode)
  out.inputs = (ver.inputs || []).filter(i => i && i.symbol)
  out.inputMetrics = (ver.inputMetrics || []).filter(m => m && m.ref)
  return out
}

function nextVersionLabel(versions, familyCode) {
  const nums = versions
    .filter(v => v.familyCode === familyCode)
    .map(v => /v(\d+)\.(\d+)\.(\d+)/.exec(v.name || v.version || v.versionCode || ''))
    .filter(Boolean)
    .map(m => [Number(m[1]), Number(m[2]), Number(m[3])])
  if (!nums.length) return 'v1.0.0'
  const max = nums.reduce((a, b) => {
    if (a[0] !== b[0]) return a[0] > b[0] ? a : b
    if (a[1] !== b[1]) return a[1] > b[1] ? a : b
    return a[2] >= b[2] ? a : b
  })
  return 'v' + max[0] + '.' + max[1] + '.' + (max[2] + 1)
}

function familyPayload(f) {
  return {
    familyCode: f.familyCode,
    indicatorCode: f.indicatorCode || '',
    name: f.name,
    scenario: f.scenario,
    boundary: f.boundary || '',
    object: f.object || '',
    indicator: f.indicator || '',
    unit: f.unit || '',
    metricType: f.metricType || 'simple',
    kind: f.kind || '',
    layer: f.layer || '',
    method: f.method || '',
    meaning: f.meaning || '',
    owner: f.owner || '',
    reuseOf: f.reuseOf || '',
    familyStatus: f.familyStatus || '草稿',
    versionCodes: f.versionCodes || []
  }
}

function loadFamilyRows(db) {
  return db.prepare('SELECT * FROM formula_lib_family ORDER BY family_code').all().map(familyFromRow)
}

function loadVersionRows(db) {
  return db.prepare('SELECT * FROM formula_lib_version ORDER BY family_code, effective_from').all().map(versionFromRow)
}

function upsertVersionRow(db, ver) {
  const existing = db.prepare('SELECT version_code FROM formula_lib_version WHERE version_code = ?').get(ver.versionCode)
  const now = nowText()
  const payload = toJson(ver)
  if (existing) {
    db.prepare('UPDATE formula_lib_version SET version=?,status=?,digest=?,effective_from=?,effective_to=?,published_at=?,retired_at=?,payload=?,updated_at=? WHERE version_code=?')
      .run(ver.version, ver.status, ver.digest || '', ver.effectiveFrom || '', ver.effectiveTo || '', ver.publishedAt || '', ver.retiredAt || '', payload, now, ver.versionCode)
  } else {
    db.prepare('INSERT INTO formula_lib_version (version_code,family_code,version,status,digest,effective_from,effective_to,published_at,retired_at,payload,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(ver.versionCode, ver.familyCode, ver.version, ver.status, ver.digest || '', ver.effectiveFrom || '', ver.effectiveTo || '', ver.publishedAt || '', ver.retiredAt || '', payload, now, now)
  }
}

function refreshFamilyStatus(db, familyCode) {
  const versions = db.prepare('SELECT status FROM formula_lib_version WHERE family_code = ?').all(familyCode)
  let status = '已停用'
  if (versions.some(v => v.status === 'published')) status = '已发布'
  else if (versions.some(v => v.status === 'draft')) status = '草稿'
  const row = db.prepare('SELECT * FROM formula_lib_family WHERE family_code = ?').get(familyCode)
  if (!row) return
  const current = familyFromRow(row)
  const payload = Object.assign({}, parseJson(row.payload, {}) || {}, current, { familyStatus: status })
  db.prepare('UPDATE formula_lib_family SET status=?, payload=?, updated_at=? WHERE family_code=?').run(status, toJson(payload), nowText(), familyCode)
}

function appendAudit(db, event) {
  const now = nowText()
  db.prepare('INSERT INTO formula_lib_audit (id,event_type,target_type,target_code,actor,action,reason,payload,created_at) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(event.id || ('AUD-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)), event.eventType, event.targetType || '', event.targetCode || '', event.actor || 'system', event.action || '', event.reason || '', toJson(event.detail || {}), now)
}

