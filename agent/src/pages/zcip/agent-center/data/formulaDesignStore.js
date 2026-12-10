/**
 * 核算公式库 · 前端设计版数据服务
 *
 * 仅用于设计评审与页面交互演示：数据保存在 localStorage，不调用后端。
 * 正式上线时应由 /api/formulas 替换本模块，页面组件无需改变调用形状。
 */
const STORAGE_KEY = 'cfp_formula_design_library_v3'

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

function nowText() {
  const d = new Date()
  const p = n => String(n).padStart(2, '0')
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes())
}

function hashOf(value) {
  const text = JSON.stringify(value)
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return 'sha256:design-' + (h >>> 0).toString(16).padStart(8, '0')
}

function std(code, version, clause, formulaCode, verified) {
  return { standardCode: code, standardVersion: version, clause, formulaCode, isPrimary: true, verified: !!verified, verifiedBy: verified ? '规则组' : '', verifiedAt: verified ? '2026-12-01' : '', note: '' }
}

function variable(symbol, name, unit, dimension) {
  return { symbol, name, required: true, sourceType: 'user_input', sourceRef: { kind: 'user_input' }, unit, dimension, acceptedDimensions: [], valueType: 'number', description: name, sortNo: 0 }
}

function version(familyCode, versionNo, status, expression, unit, refs, variables, extra) {
  const e = extra || {}
  return Object.assign({
    versionId: 'FV-' + familyCode + '@' + versionNo,
    familyCode,
    version: versionNo,
    methodCode: e.methodCode || 'M-FRACTION',
    methodName: e.methodName || '占比法',
    status,
    executionMode: e.executionMode || 'expression',
    expression,
    engineOperator: e.engineOperator || '',
    output: { unit, dimension: e.dimension || unit, precision: e.precision || 4, rounding: 'half_up' },
    changeNote: e.changeNote || '设计版初始化',
    effectiveFrom: e.effectiveFrom || '2026-01-01',
    effectiveTo: e.effectiveTo || '',
    supersedes: e.supersedes || '',
    supersededBy: e.supersededBy || '',
    contentHash: status === 'published' ? hashOf({ familyCode, versionNo, expression, unit }) : '',
    createdBy: '规则组',
    createdAt: '2026-01-01 09:00',
    reviewedBy: status === 'published' ? '审核组' : '',
    reviewedAt: status === 'published' ? '2026-01-02 10:00' : '',
    publishedBy: status === 'published' ? '发布组' : '',
    publishedAt: status === 'published' ? '2026-01-03 10:00' : '',
    standardRefs: refs,
    variables,
    factorDependencies: []
  }, e)
}

function seedFamilies() {
  return [
    {
      familyCode: 'CALC-PARK-ENERGY-INTENSITY',
      name: '单位能耗碳排放',
      scenarioCodes: ['PARK'],
      boundaryTypes: ['B-PARK-ADMIN'],
      objectCode: 'O-PARK',
      objectName: '园区整体',
      indicatorCode: 'I-INT-TCE',
      indicatorName: '单位能耗碳排放',
      formulaKind: 'indicator',
      layer: null,
      description: '园区排放总量 ÷ 综合能源消费量，用于园区碳评价指标。',
      ownerDept: '园区碳规则组',
      status: 'active',
      versions: [
        version('CALC-PARK-ENERGY-INTENSITY', 'v1.0', 'superseded', 'Ec / Et', 'tCO2/tce', [std('发改环资〔2025〕910号', 'V1', '附件3 部分指标解释2', 'PARK-09', true)], [variable('Ec', '园区排放总量', 'tCO2', 'co2'), variable('Et', '综合能源消费量', 'tce', 'energy')], { supersededBy: 'FV-CALC-PARK-ENERGY-INTENSITY@v1.1' }),
        version('CALC-PARK-ENERGY-INTENSITY', 'v1.1', 'published', 'Ec / Et', 'tCO2/tce', [std('发改环资〔2025〕910号', 'V1', '附件3 部分指标解释2', 'PARK-09', true)], [variable('Ec', '园区排放总量', 'tCO2', 'co2'), variable('Et', '综合能源消费量', 'tce', 'energy')], { supersedes: 'FV-CALC-PARK-ENERGY-INTENSITY@v1.0' })
      ]
    },
    {
      familyCode: 'CALC-PCF-FLOW-E',
      name: '产品流排放量',
      scenarioCodes: ['PCF', 'PEF'],
      boundaryTypes: ['B-PCF-CRADLE'],
      objectCode: 'O-FLOW',
      objectName: '产品流',
      indicatorCode: 'I-E-FLOW',
      indicatorName: '产品流排放量',
      formulaKind: 'emission',
      layer: 'flow',
      description: '产品流活动量 × 对应排放因子；产品流不贡献排放时由引擎显式置零。',
      ownerDept: '产品碳足迹组',
      status: 'active',
      versions: [
        version('CALC-PCF-FLOW-E', 'v1.0', 'published', 'AD * EF', 'tCO2e', [std('乘用车生命周期碳排放核算技术规范', 'V1', '第5.2.2.3条', 'CAR-UNIT-001', true)], [variable('AD', '活动数据', 'kg', 'mass'), variable('EF', '排放因子', 'tCO2e/kg', 'co2/mass')], { methodCode: 'M-EF', methodName: '排放因子法' })
      ]
    },
    {
      familyCode: 'CALC-GF-WATER-REUSE',
      name: '工业用水重复利用率',
      scenarioCodes: ['GF'],
      boundaryTypes: ['B-FAC-ALL'],
      objectCode: 'O-FAC',
      objectName: '工厂整体',
      indicatorCode: 'I-WATER-REUSE',
      indicatorName: '工业用水重复利用率',
      formulaKind: 'indicator',
      layer: null,
      description: '重复利用水量 ÷（重复利用水量 + 新水取用量）× 100%。',
      ownerDept: '绿色工厂组',
      status: 'active',
      versions: [
        version('CALC-GF-WATER-REUSE', 'v1.0', 'published', 'W_reuse / (W_reuse + W_fresh) * 100', '%', [std('GB/T 36132-2025', '2025', '附录B.10', 'GB-36132-B10', true)], [variable('W_reuse', '重复利用水量', 'm3', 'volume'), variable('W_fresh', '新水取用量', 'm3', 'volume')])
      ]
    },
    {
      familyCode: 'CALC-ZCF-NONFOSSIL-SHARE',
      name: '非化石能源消费占比',
      scenarioCodes: ['ZCF'],
      boundaryTypes: ['B-FAC-ALL'],
      objectCode: 'O-FAC',
      objectName: '工厂整体',
      indicatorCode: 'I-SHARE-NONFOSSIL',
      indicatorName: '非化石能源消费占比',
      formulaKind: 'indicator',
      layer: null,
      description: '非化石能源折标量 ÷ 综合能耗 × 100%，指标值与评分规则分离。',
      ownerDept: '零碳工厂组',
      status: 'active',
      versions: [
        version('CALC-ZCF-NONFOSSIL-SHARE', 'v1.0', 'published', 'Et_nonfossil / Et * 100', '%', [std('工信厅节函〔2026〕334号', 'V1', '指标解释 非化石能源消费占比', 'ZCF-03', true)], [variable('Et_nonfossil', '非化石能源折标量', 'tce', 'energy'), variable('Et', '综合能源消费量', 'tce', 'energy')])
      ]
    },
    {
      familyCode: 'CALC-ORG-FUEL-E',
      name: '燃料燃烧排放量',
      scenarioCodes: ['ORG'],
      boundaryTypes: ['B-ORG-OPER'],
      objectCode: 'O-SRC-FUEL',
      objectName: '燃料燃烧源',
      indicatorCode: 'I-E',
      indicatorName: '排放量',
      formulaKind: 'emission',
      layer: null,
      description: '活动数据 × 排放因子 ×（1 − 氧化率），标准条款待逐字核对。',
      ownerDept: '组织碳规则组',
      status: 'active',
      versions: [
        version('CALC-ORG-FUEL-E', 'v1.0', 'published', 'AD * EF * (1 - Ox)', 'tCO2', [std('GHG Protocol', 'V1', '第6章 收集数据与选择排放因子', 'GHG-ORG-01', false)], [variable('AD', '活动数据', 't', 'mass'), variable('EF', '排放因子', 'tCO2/t', 'co2/mass'), variable('Ox', '氧化率', '无量纲', 'ratio')], { methodCode: 'M-EF', methodName: '排放因子法' })
      ]
    },
    {
      familyCode: 'CALC-BJ-QUOTA',
      name: '基准线法配额量',
      scenarioCodes: ['BJ'],
      boundaryTypes: ['B-BJ-FAC'],
      objectCode: 'O-FAC',
      objectName: '北京管控企业',
      indicatorCode: 'I-QUOTA',
      indicatorName: '配额量',
      formulaKind: 'indicator',
      layer: null,
      description: '产出量 × 行业基准值 × 调控系数；配额规则与核算公式分离。',
      ownerDept: '北京碳市场组',
      status: 'active',
      versions: [
        version('CALC-BJ-QUOTA', 'v0.9', 'draft', 'P * B * f', 'tCO2', [std('DB11/T 1787-2020', '2020', '待核对配额分配条款', 'DB11-QUOTA', false)], [variable('P', '产出量', 't', 'mass'), variable('B', '行业基准值', 'tCO2/t', 'co2/mass'), variable('f', '调控系数', '无量纲', 'ratio')], { methodCode: 'M-BENCHMARK', methodName: '基准线法' })
      ]
    }
  ]
}

function loadFamilies() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed) && parsed.length) return parsed
    }
  } catch (e) { /* ignore */ }
  const seed = seedFamilies()
  persist(seed)
  return seed
}

function persist(families) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(families)) } catch (e) { /* ignore */ }
}

function withCurrent(f) {
  const versions = (f.versions || []).slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
  const currentVersion = versions.find(v => v.status === 'published') || versions.find(v => v.status === 'pending_review') || versions[0] || null
  return Object.assign({}, f, { versions, currentVersion })
}

function allFamilies() {
  return loadFamilies().map(withCurrent)
}

function listFamilies(filters) {
  const f = filters || {}
  return allFamilies().filter(x => {
    if (f.keyword) {
      const kw = String(f.keyword).toLowerCase()
      const hay = [x.name, x.familyCode, x.objectName, x.indicatorName].join('|').toLowerCase()
      if (!hay.includes(kw)) return false
    }
    if (f.status && !(x.versions || []).some(v => v.status === f.status)) return false
    return true
  })
}

function getFamily(familyCode) {
  return allFamilies().find(f => f.familyCode === familyCode) || null
}

function createFamily(payload) {
  const b = payload || {}
  if (!b.familyCode || !b.name || !b.objectCode || !b.indicatorCode) {
    throw new Error('familyCode、name、objectCode、indicatorCode 必填')
  }
  const families = loadFamilies()
  if (families.some(f => f.familyCode === b.familyCode)) throw new Error('公式族编码已存在')
  const family = {
    familyCode: b.familyCode,
    name: b.name,
    scenarioCodes: b.scenarioCodes || [],
    boundaryTypes: b.boundaryTypes || [],
    objectCode: b.objectCode,
    objectName: b.objectName || b.objectCode,
    indicatorCode: b.indicatorCode,
    indicatorName: b.indicatorName || b.indicatorCode,
    formulaKind: b.formulaKind || 'indicator',
    layer: b.layer || null,
    description: b.description || '',
    ownerDept: b.ownerDept || '碳核算规则组',
    status: 'active',
    versions: []
  }
  families.unshift(family)
  persist(families)
  return withCurrent(family)
}

function createVersion(payload) {
  const b = payload || {}
  const families = loadFamilies()
  const family = families.find(f => f.familyCode === b.familyCode)
  if (!family) throw new Error('公式族不存在')
  const versionNo = b.version || 'v1.0'
  if ((family.versions || []).some(v => v.version === versionNo)) throw new Error('公式版本已存在')
  const v = version(
    b.familyCode,
    versionNo,
    b.status || 'draft',
    b.expression || '',
    b.output && b.output.unit || '',
    b.standardRefs || [],
    b.variables || [],
    {
      methodCode: b.methodCode,
      methodName: b.methodName,
      executionMode: b.executionMode,
      engineOperator: b.engineOperator,
      changeNote: b.changeNote,
      effectiveFrom: b.effectiveFrom
    }
  )
  family.versions = family.versions || []
  family.versions.unshift(v)
  persist(families)
  return v
}

function updateVersion(versionId, patch) {
  const families = loadFamilies()
  let found = null
  families.forEach(f => {
    const idx = (f.versions || []).findIndex(v => v.versionId === versionId)
    if (idx > -1) {
      if (f.versions[idx].status !== 'draft') throw new Error('仅草稿版本可以编辑')
      f.versions[idx] = Object.assign({}, f.versions[idx], patch, { versionId })
      found = f.versions[idx]
    }
  })
  if (!found) throw new Error('公式版本不存在')
  persist(families)
  return found
}

function validateVersion(versionId) {
  const families = loadFamilies()
  let target = null
  families.forEach(f => { (f.versions || []).forEach(v => { if (v.versionId === versionId) target = v }) })
  if (!target) return { ok: false, items: [{ code: 'VERSION_NOT_FOUND', level: 'block', message: '公式版本不存在' }] }
  const items = []
  if (target.executionMode === 'expression') {
    if (!target.expression) items.push({ code: 'P-04', level: 'block', message: '表达式为空', field: 'expression' })
    else {
      const declared = new Set((target.variables || []).map(v => v.symbol))
      const refs = target.expression.match(/[A-Za-z_\u4e00-\u9fa5][A-Za-z0-9_\u4e00-\u9fa5]*/g) || []
      refs.forEach(sym => { if (!declared.has(sym)) items.push({ code: 'P-06', level: 'block', message: '表达式引用未声明变量：' + sym, field: 'variables' }) })
    }
  } else if (target.executionMode === 'engine' && !target.engineOperator) {
    items.push({ code: 'P-03', level: 'block', message: '引擎模式未指定算子', field: 'engineOperator' })
  }
  if (!(target.standardRefs || []).length) items.push({ code: 'P-08', level: 'block', message: '缺少标准引用', field: 'standardRefs' })
  ;(target.standardRefs || []).forEach(r => {
    if (!r.verified) items.push({ code: 'P-09', level: 'block', message: '标准条款尚未核对：' + r.standardCode + ' ' + r.clause, field: 'standardRefs' })
  })
  if (!target.output || !target.output.unit) items.push({ code: 'P-11', level: 'block', message: '输出单位缺失', field: 'output' })
  return { ok: items.filter(i => i.level === 'block').length === 0, items }
}

function transition(versionId, toStatus, comment) {
  const families = loadFamilies()
  let target = null
  families.forEach(f => {
    const idx = (f.versions || []).findIndex(v => v.versionId === versionId)
    if (idx > -1) {
      const v = f.versions[idx]
      if (toStatus === 'pending_review' && v.status !== 'draft') throw new Error('仅草稿可提交审核')
      if (toStatus === 'published' && v.status !== 'pending_review') throw new Error('仅待审核版本可发布')
      const next = Object.assign({}, v, { status: toStatus })
      if (toStatus === 'published') {
        const check = validateVersion(versionId)
        if (!check.ok) {
          const e = new Error('发布校验未通过')
          e.items = check.items
          throw e
        }
        next.contentHash = hashOf({ versionId, expression: v.expression, output: v.output })
        next.publishedAt = nowText()
      }
      if (toStatus === 'deprecated') next.effectiveTo = nowText()
      next.changeNote = comment || next.changeNote
      f.versions[idx] = next
      target = next
    }
  })
  if (!target) throw new Error('公式版本不存在')
  persist(families)
  return target
}

function coverage() {
  return allFamilies().map(f => {
    const published = (f.versions || []).filter(v => v.status === 'published')
    const refs = published.flatMap(v => v.standardRefs || [])
    const verified = refs.length > 0 && refs.every(r => r.verified)
    return {
      familyCode: f.familyCode,
      name: f.name,
      scenarios: f.scenarioCodes,
      objectName: f.objectName,
      indicatorName: f.indicatorName,
      familyStatus: f.status,
      versionCount: (f.versions || []).length,
      publishedCount: published.length,
      verified,
      status: published.length ? (verified ? 'covered' : 'unverified') : 'unpublished'
    }
  })
}

function resetDesignData() {
  try { localStorage.removeItem(STORAGE_KEY) } catch (e) { /* ignore */ }
  return allFamilies()
}

export const formulaDesignStore = {
  listFamilies,
  getFamily,
  createFamily,
  createVersion,
  updateVersion,
  validateVersion,
  transition,
  coverage,
  resetDesignData
}
