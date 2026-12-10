/**
 * 公式库数据库种子：复用前端设计种子，避免双份口径。
 * 由 db-init 在事务内调用；已有数据时不重复插入。
 */
const fs = require('fs')
const path = require('path')
const vm = require('vm')
const { toJson, nowText } = require('./db')

const DATA_FILE = path.join(__dirname, '..', 'src', 'pages', 'zcip', 'agent-center', 'data', 'formulaLibraryV2.js')

function loadFormulaModule() {
  let source = fs.readFileSync(DATA_FILE, 'utf8')
  source = source
    .replace(/^export\s+(const|let|var)\s+/gm, '$1 ')
    .replace(/^export\s+function\s+/gm, 'function ')
    .replace(/^export\s+default\s+/gm, 'const __default = ')
  const names = ['V2_OBJECT_TYPES', 'V2_SOURCE_OBJECTS', 'V2_PARAM_GROUPS', 'V2_OBJECT_BINDINGS', 'V2_FAMILIES', 'V2_VERSIONS', 'V2_SNAPSHOTS']
  source += '\n;this.__out = {' + names.map(n => n + ': typeof ' + n + ' === "undefined" ? [] : ' + n).join(',') + '};'
  const sandbox = { console: { log() {}, warn() {}, error() {} }, JSON, Math, Date, Array, Object, String, Number, RegExp, Map, Set }
  vm.createContext(sandbox)
  vm.runInContext(source, sandbox, { filename: 'formula-library-v2-seed.js' })
  return sandbox.__out || {}
}

function seedFormulaLibrary(db) {
  const data = loadFormulaModule()
  const now = nowText()
  const familyStmt = db.prepare('INSERT OR IGNORE INTO formula_lib_family (family_code,indicator_code,name,scenario,boundary_code,object_code,indicator,unit,kind,metric_type,method_code,layer,reuse_of,status,owner,meaning,payload,created_at,updated_at) VALUES (@family_code,@indicator_code,@name,@scenario,@boundary_code,@object_code,@indicator,@unit,@kind,@metric_type,@method_code,@layer,@reuse_of,@status,@owner,@meaning,@payload,@created_at,@updated_at)')
  ;(data.V2_FAMILIES || []).forEach(f => familyStmt.run({
    family_code: f.familyCode,
    indicator_code: f.indicatorCode || '',
    name: f.name,
    scenario: f.scenario,
    boundary_code: f.boundary || '',
    object_code: f.object || '',
    indicator: f.indicator || '',
    unit: f.unit || '',
    kind: f.kind || '',
    metric_type: f.metricType || '',
    method_code: f.method || '',
    layer: f.layer || '',
    reuse_of: f.reuseOf || '',
    status: f.familyStatus || '',
    owner: f.owner || '',
    meaning: f.meaning || '',
    payload: toJson(f),
    created_at: now,
    updated_at: now
  }))

  const versionStmt = db.prepare('INSERT OR IGNORE INTO formula_lib_version (version_code,family_code,version,status,digest,effective_from,effective_to,published_at,retired_at,payload,created_at,updated_at) VALUES (@version_code,@family_code,@version,@status,@digest,@effective_from,@effective_to,@published_at,@retired_at,@payload,@created_at,@updated_at)')
  ;(data.V2_VERSIONS || []).forEach(v => versionStmt.run({
    version_code: v.versionCode,
    family_code: v.familyCode,
    version: v.version,
    status: v.status,
    digest: v.digest || '',
    effective_from: v.effectiveFrom || '',
    effective_to: v.effectiveTo || '',
    published_at: v.publishedAt || '',
    retired_at: v.retiredAt || '',
    payload: toJson(v),
    created_at: now,
    updated_at: now
  }))

  const typeStmt = db.prepare('INSERT OR IGNORE INTO formula_lib_object_type (object_type_code,scenario,name,object_code,status,owner,payload,created_at,updated_at) VALUES (@object_type_code,@scenario,@name,@object_code,@status,@owner,@payload,@created_at,@updated_at)')
  ;(data.V2_OBJECT_TYPES || []).forEach(t => typeStmt.run({
    object_type_code: t.objectTypeCode,
    scenario: t.scenario || '',
    name: t.name,
    object_code: t.objectCode || '',
    status: t.status || 'active',
    owner: t.owner || '',
    payload: toJson(t),
    created_at: now,
    updated_at: now
  }))

  const sourceStmt = db.prepare('INSERT OR IGNORE INTO formula_lib_source_object (source_object_code,object_type_code,name,status,payload,created_at,updated_at) VALUES (@source_object_code,@object_type_code,@name,@status,@payload,@created_at,@updated_at)')
  ;(data.V2_SOURCE_OBJECTS || []).forEach(o => sourceStmt.run({
    source_object_code: o.sourceObjectCode,
    object_type_code: o.objectTypeCode,
    name: o.name,
    status: o.status || 'active',
    payload: toJson(o),
    created_at: now,
    updated_at: now
  }))

  const groupStmt = db.prepare('INSERT OR IGNORE INTO formula_lib_param_group (param_group_code,version,name,status,payload,created_at,updated_at) VALUES (@param_group_code,@version,@name,@status,@payload,@created_at,@updated_at)')
  ;(data.V2_PARAM_GROUPS || []).forEach(g => groupStmt.run({
    param_group_code: g.paramGroupCode,
    version: g.version,
    name: g.name,
    status: g.status || '',
    payload: toJson(g),
    created_at: now,
    updated_at: now
  }))

  const bindingStmt = db.prepare('INSERT OR IGNORE INTO formula_lib_binding (binding_code,object_type_code,source_object_code,family_code,payload,created_at,updated_at) VALUES (@binding_code,@object_type_code,@source_object_code,@family_code,@payload,@created_at,@updated_at)')
  ;(data.V2_OBJECT_BINDINGS || []).forEach(b => bindingStmt.run({
    binding_code: b.bindingCode,
    object_type_code: b.objectTypeCode,
    source_object_code: b.sourceObjectCode || '',
    family_code: b.familyCode,
    payload: toJson(b),
    created_at: now,
    updated_at: now
  }))

  const snapshotStmt = db.prepare('INSERT OR IGNORE INTO formula_lib_snapshot (id,payload,created_at) VALUES (?,?,?)')
  ;(data.V2_SNAPSHOTS || []).forEach((s, i) => snapshotStmt.run(s.id || ('formula-snapshot-' + i), toJson(s), now))

  return {
    families: (data.V2_FAMILIES || []).length,
    versions: (data.V2_VERSIONS || []).length,
    objectTypes: (data.V2_OBJECT_TYPES || []).length,
    sourceObjects: (data.V2_SOURCE_OBJECTS || []).length,
    paramGroups: (data.V2_PARAM_GROUPS || []).length,
    bindings: (data.V2_OBJECT_BINDINGS || []).length
  }
}

module.exports = { seedFormulaLibrary, loadFormulaModule }
