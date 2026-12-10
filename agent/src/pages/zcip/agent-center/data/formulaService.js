// 核算公式库服务层（场景共用取数入口）
// 契约见 docs/业务设计/平台/标准与三库.md §6「场景消费链路（强制降级顺序）」：
//   ① 场景专属公式库  → ② 通用工具公式 → ③ 标准库 structured.formulas → ④ 页面兜底表
// 场景页面不得直读 localStorage，也不得写死公式字符串。
import { DEFAULT_FORMULAS } from './formulaLibrary'
import { evaluateFormula, evaluateExpression, normalizeExpression, resolveVariable, toNumber } from './formulaEvaluate'
import { unifyRow } from './collectUnitTool'

const STORAGE_KEY = 'cfp_formula_library'

/**
 * 深拷贝采集模型并把每行单位折算到计算单位（不改动宿主数据）
 * 求值只认 baseValue，所以这里保证进求值器的模型一定是按计算单位表达过的
 */
function normalizeModelUnits(model) {
  let copy
  try {
    copy = JSON.parse(JSON.stringify(model))
  } catch (e) {
    return model
  }
  if (!Array.isArray(copy)) return model
  copy.forEach(g => {
    if (!g || !Array.isArray(g.subs)) return
    g.subs.forEach(sub => {
      ;((sub && sub.rows) || []).forEach(row => {
        if (row && row.data) unifyRow(row)
      })
    })
  })
  return copy
}

/** 读取公式库全量（localStorage 优先，缺失时用种子兜底并按 id 补回） */
export function loadFormulas() {
  let list = []
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    list = saved ? JSON.parse(saved) : []
    if (!Array.isArray(list)) list = []
  } catch (e) {
    list = []
  }
  const byId = new Map(list.map(f => [f && f.id, f]))
  const missing = DEFAULT_FORMULAS.filter(f => !byId.has(f.id))
  return list.concat(missing.map(f => JSON.parse(JSON.stringify(f))))
}

/** 取某公式的展示用来源标准（优先 standardRefs 首个可读 code，兼容老数据 appliedStandard） */
export function standardOf(f) {
  if (!f) return ''
  if (Array.isArray(f.standardRefs) && f.standardRefs.length) {
    const hit = f.standardRefs.find(r => r && r.code && !r.pendingImport)
    if (hit) return hit.code
    return f.standardRefs[0].code || ''
  }
  return f.appliedStandard || ''
}

/**
 * 按名称在公式库中命中条目。
 * 两轮匹配：
 *   第一轮——精确命中：calcObject / indicator / description 包含查询名
 *     （用于「天然气」「单位能耗碳排放」这类与条目一一对应的名称）
 *   第二轮——关键词命中：仅当精确轮无结果时启用，依次比对 actionKeywords / scopeKeywords / keyword，
 *     首个命中条目胜出（用于「天然气」「燃煤」→「燃料燃烧源」这类类别级公式）
 */
function nameHit(f, name) {
  if (!name) return false
  const n = String(name).trim()
  if (!n) return false
  const hay = [f.calcObject, f.indicator, f.description].filter(Boolean).join('|')
  return hay.indexOf(n) > -1
}

function keywordHit(f, name) {
  if (!name) return false
  const n = String(name).trim()
  if (!n) return false
  const groups = [f.actionKeywords, f.scopeKeywords, f.keyword]
  for (const g of groups) {
    if (!Array.isArray(g)) continue
    if (g.some(k => k && (n.indexOf(String(k)) > -1 || String(k).indexOf(n) > -1))) return true
  }
  return false
}

/** 在候选集中先精确匹配、再关键词匹配 */
function pick(pool, name) {
  const exact = pool.find(f => nameHit(f, name))
  if (exact) return { entry: exact, via: 'exact' }
  const kw = pool.find(f => keywordHit(f, name))
  if (kw) return { entry: kw, via: 'keyword' }
  return null
}

/**
 * 场景取公式的统一入口。
 * @param {Object} opt
 * @param {string} opt.name       排放源 / 指标名称
 * @param {string} [opt.scenario] 场景编码 PCF/PEF/ORG/BJ/PARK/ZCF/GF
 * @param {string} [opt.standardCode] 当前标准 code（标准库 code，须逐字一致）
 * @param {string} [opt.kind]     emission | indicator | aggregation | conversion
 * @param {Array}  [opt.standardFormulas] 标准库 structured.formulas（降级链 ③ 使用）
 * @param {string} [opt.fallback] 页面兜底表达式（降级链 ④ 使用）
 * @returns {{ formula:string, entry:Object|null, source:'library'|'standard'|'fallback', clause:string, via:string }}
 */
export function resolveFormula(opt) {
  const o = opt || {}
  const name = o.name
  const scenario = o.scenario || ''
  const standardCode = o.standardCode || ''
  const kind = o.kind || ''
  const list = loadFormulas().filter(f => f && f.status !== '停用')

  // ① 场景专属公式库：scope 含本场景；若有 standardCode，standardRefs 必须命中（或有 pendingImport 待入库）
  let pool = list.filter(f => Array.isArray(f.scope) && f.scope.indexOf(scenario) > -1)
  if (standardCode) {
    pool = pool.filter(f => Array.isArray(f.standardRefs) && (
      f.standardRefs.some(r => r && r.code === standardCode) ||
      f.standardRefs.some(r => r && r.pendingImport)
    ))
  }
  if (kind) pool = pool.filter(f => f.kind === kind)
  let picked = pick(pool, name)
  let hit = picked ? picked.entry : null
  let via = picked ? picked.via : ''

  if (hit) {
    const ref = (hit.standardRefs || []).find(r => r && r.code === standardCode) ||
      (hit.standardRefs || [])[0] || null
    return {
      formula: hit.formula,
      entry: hit,
      source: 'library',
      clause: ref ? (ref.clause || '') : '',
      via
    }
  }

  // ② 通用工具公式（仅限 conversion，不绑定场景）
  if (!kind || kind === 'conversion') {
    const generic = list.filter(f => Array.isArray(f.scope) && f.scope.indexOf('通用工具') > -1)
    picked = pick(generic, name)
    if (picked) {
      return { formula: picked.entry.formula, entry: picked.entry, source: 'library', clause: '', via: picked.via }
    }
  }

  // ③ 标准库 structured.formulas：按 name / resultIndicator / code 名称包含匹配
  const sfs = Array.isArray(o.standardFormulas) ? o.standardFormulas : []
  if (name && sfs.length) {
    const sf = sfs.find(x => x && (
      (x.name && x.name.indexOf(name) > -1) ||
      (x.resultIndicator && x.resultIndicator.indexOf(name) > -1) ||
      (x.expression && x.expression.indexOf(name) > -1)
    ))
    if (sf) {
      return { formula: sf.expression || '', entry: sf, source: 'standard', clause: sf.clauseRef || '', via: 'standard' }
    }
  }

  // ④ 页面兜底表
  return {
    formula: o.fallback || '活动数据 × 排放因子',
    entry: null,
    source: 'fallback',
    clause: '',
    via: 'fallback'
  }
}

/** 按 kind 列出某场景可用的指标公式（辅助申报类阶段评价使用） */
export function listIndicatorFormulas(scenario, standardCode) {
  const list = loadFormulas().filter(f => f && f.status !== '停用' && f.kind === 'indicator')
  return list.filter(f => {
    const inScope = Array.isArray(f.scope) && (f.scope.indexOf(scenario) > -1 || f.scope.indexOf('通用工具') > -1)
    if (!inScope) return false
    if (!standardCode) return true
    const refs = Array.isArray(f.standardRefs) ? f.standardRefs : []
    return !refs.length || refs.some(r => r && (r.code === standardCode || r.pendingImport))
  })
}

/** 标准覆盖缺口：某标准在标准库有公式，但公式库里尚无实现 */
export function missingFormulas(standardCode, standardFormulas) {
  if (!standardCode || !Array.isArray(standardFormulas)) return []
  const list = loadFormulas()
  const implemented = new Set()
  list.forEach(f => {
    (f.standardRefs || []).forEach(r => {
      if (r && r.code === standardCode && r.formulaCode) implemented.add(r.formulaCode)
    })
  })
  return standardFormulas.filter(sf => sf && sf.code && !implemented.has(sf.code))
}

/**
 * 按指标名取回公式并直接计算（辅助申报类场景的阶段评价使用）。
 * 与 resolveFormula 的区别：这里要求命中可求值的指标类公式（有 expression + variables），
 * 命中不到返回 ok=false，由页面决定是否显示「待补充」，不做静默兜底。
 *
 * @param {Object} opt
 * @param {string} opt.name         指标名（须与公式库 indicator 一致）
 * @param {string} opt.scenario     场景编码 ZCF / GF / PARK
 * @param {string} [opt.standardCode] 当前标准 code
 * @param {Array}  opt.collectModel 阶段2 采集模型（已由 collectUnitTool 统一过单位）
 * @param {boolean} [opt.autoUnify] 采集模型还没跑过单位统一时传 true，服务层先深拷贝再统一
 * @param {Object} [opt.overrides]  外部给定变量值
 * @returns {{ok:boolean, value:number|null, entry:Object|null, clause:string, vars:Object, missing:Array, error:string}}
 */
export function computeIndicator(opt) {
  const o = opt || {}
  // 单位统一在阶段2 收尾（collectUnitTool）完成；这里只在自己没统一过时才兜底深拷贝一遍
  let model = o.collectModel
  if (o.autoUnify && Array.isArray(model)) model = normalizeModelUnits(model)
  const list = loadFormulas().filter(f => f && f.status !== '停用' && f.kind === 'indicator')
  const pool = list.filter(f => Array.isArray(f.scope) && f.scope.indexOf(o.scenario) > -1)
  let entry = pool.find(f => f.indicator === o.name) || null
  if (!entry && o.name) {
    // 指标名允许前后缀差异：「能碳管理系统平台功能符合数量」/「…符合项数」
    entry = pool.find(f => f.indicator && (f.indicator.indexOf(o.name) > -1 || o.name.indexOf(f.indicator) > -1)) || null
  }
  if (!entry) {
    return { ok: false, value: null, entry: null, clause: '', vars: {}, missing: [], error: '公式库无该指标：' + o.name }
  }
  const ref = (entry.standardRefs || []).find(r => r && r.code === o.standardCode) || (entry.standardRefs || [])[0] || null
  const ev = evaluateFormula(entry, model, o.overrides)
  return {
    ok: ev.ok,
    value: ev.value,
    entry,
    clause: ref ? (ref.clause || '') : '',
    vars: ev.vars,
    missing: ev.missing,
    error: ev.error,
    trace: ev.trace
  }
}

export default {
  loadFormulas,
  resolveFormula,
  listIndicatorFormulas,
  missingFormulas,
  standardOf,
  computeIndicator,
  evaluateFormula,
  evaluateExpression,
  normalizeExpression,
  resolveVariable,
  toNumber
}
