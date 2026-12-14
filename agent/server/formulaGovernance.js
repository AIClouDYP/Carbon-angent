/**
 * 公式库治理内核（服务端权威版）
 *
 * 与前端 formulaLibraryV2.js 的设计种子保持同口径，但有两点本质区别：
 * 1. 本模块是生产链路的权威校验——前端 lint 只是设计演示，发布/停用/恢复必须过这里；
 * 2. 指纹算法与前端完全一致（D-<hash>），由服务端在发布时计算并写入数据库。
 */

const EXPR_TOKEN = /^\s*(?:[0-9]+(?:\.[0-9]+)?|[A-Za-z_\u4e00-\u9fa5][A-Za-z0-9_\u4e00-\u9fa5]*|[-+*/^()]|\s)*$/
const DIM_TABLE = {
  t: { mass: 1 },
  kg: { mass: 1 },
  人: { count: 'person' },
  万元: { currency: 1 },
  GJ: { energy: 1 },
  MWh: { energy: 1 },
  tce: { energy: 'coal' },
  '%': { ratio: 1 },
  无量纲: { ratio: 1 },
  'tCO₂': { emission: 1 },
  'tCO₂e': { emission: 1 },
  'kgCO₂e': { emission: 1 }
}
const ENGINE_OPS = [
  'OP-SUM-SCOPE',
  'OP-ALLOC-COPRODUCT',
  'OP-GWP-CONVERT',
  'OP-TIMESPACE-ELEC',
  'OP-CONVERT-UNIT',
  'OP-BENCHMARK-CAP'
]

function lightDigest(s) {
  let h = 5381
  for (let i = 0; i < s.length; i += 1) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0
  return h.toString(16).padStart(8, '0')
}

/** 内容指纹：与前端 buildDigest 覆盖字段完全一致 */
function buildDigest(ver) {
  if (!ver) return ''
  const raw = [
    ver.familyCode,
    ver.expr,
    ver.unitOut,
    JSON.stringify(ver.unitIn || {}),
    JSON.stringify((ver.inputs || []).map(i => [i.symbol, i.unit, i.required, i.source])),
    JSON.stringify((ver.inputMetrics || []).map(m => [m.ref || m, m.missing || false])),
    JSON.stringify((ver.factors || []).map(f => [f.factorCode, f.pinnedVersion || ''])),
    ver.round ? [ver.round.decimals, ver.round.mode, ver.round.stage].join('|') : '',
    ver.metricType,
    ver.execMode,
    ver.engineOp || ''
  ].join('§')
  return 'D-' + lightDigest(raw)
}

function balancedParens(s) {
  let depth = 0
  for (const ch of String(s)) {
    if (ch === '(') depth += 1
    if (ch === ')') depth -= 1
    if (depth < 0) return false
  }
  return depth === 0
}

function exprSymbols(expr) {
  return String(expr || '').match(/[A-Za-z_\u4e00-\u9fa5][A-Za-z0-9_\u4e00-\u9fa5]*/g) || []
}

function validateExpr(expr) {
  const out = []
  const s = String(expr || '')
  if (!s.trim()) {
    out.push({ level: 'error', msg: '表达式不能为空' })
    return out
  }
  if (!balancedParens(s)) out.push({ level: 'error', msg: '括号不配平' })
  if (!EXPR_TOKEN.test(s)) out.push({ level: 'error', msg: '表达式含不支持字符（只允许数字、变量名、+ - * / ^ 和括号）' })
  return out
}

function checkSymbols(ver) {
  const issues = []
  if (!ver) return [{ level: 'error', msg: '缺少版本数据' }]
  const declared = (ver.inputs || []).map(i => i.symbol)
  const used = exprSymbols(ver.expr)
  used.forEach(s => {
    if (declared.indexOf(s) < 0) issues.push({ level: 'error', msg: '表达式用了 ' + s + '，但变量契约里没有声明' })
  })
  declared.forEach(s => {
    if (used.indexOf(s) < 0) issues.push({ level: 'warn', msg: '契约声明了 ' + s + '，但表达式没有用到' })
  })
  return issues
}

function dimOf(unit) {
  if (!unit) return null
  if (DIM_TABLE[unit]) return DIM_TABLE[unit]
  const parts = String(unit).split('/')
  if (parts.length === 2) {
    const num = dimOf(parts[0].trim())
    const den = dimOf(parts[1].trim())
    return { composite: true, num, den, raw: unit }
  }
  return { raw: unit }
}

function isPureRatioUnit(u) {
  return u === '%' || u === '无量纲'
}

function validateUnits(ver) {
  const issues = []
  if (!ver || !ver.unitOut) {
    issues.push({ level: 'error', msg: '缺少输出单位 unitOut' })
    return issues
  }
  const outDim = dimOf(ver.unitOut)
  const inUnits = Object.values(ver.unitIn || {})

  ;(ver.inputs || []).forEach(inp => {
    if (!inp.unit) issues.push({ level: 'error', msg: '输入 ' + inp.symbol + ' 未声明单位' })
  })

  if (ver.metricType === 'ratio') {
    const isPureRatio = ver.unitOut === '%' || ver.unitOut === '无量纲'
    if (!outDim.composite && !isPureRatio) {
      issues.push({ level: 'error', msg: 'ratio 类型输出应为复合单位或 %/无量纲，当前为 ' + ver.unitOut })
    }
    if (isPureRatio) {
      const nums = inUnits.filter(u => u && !isPureRatioUnit(u))
      const allSame = inUnits.every(u => JSON.stringify(dimOf(u)) === JSON.stringify(dimOf(inUnits[0])))
      if (inUnits.length >= 2 && !allSame) {
        issues.push({ level: 'error', msg: '输出为比率，但输入量纲不一致（' + inUnits.join(' / ') + '）' })
      }
      if (nums.length && inUnits.length < 2) {
        issues.push({ level: 'warn', msg: '比率指标至少需要分子与分母两个输入' })
      }
    }
  }

  if (ver.metricType === 'derived' && (!ver.inputMetrics || !ver.inputMetrics.length)) {
    issues.push({ level: 'error', msg: 'derived 类型必须显式声明 inputMetrics' })
  }

  ;(ver.inputMetrics || []).forEach(m => {
    if (m.missing) issues.push({ level: 'warn', msg: '引用的指标 ' + (m.ref || m) + ' 尚未在库中登记' })
  })

  if (ver.execMode === 'engine' && !ver.engineOp) {
    issues.push({ level: 'error', msg: 'execMode=engine 必须声明 engineOp' })
  }
  if (ver.execMode === 'engine' && ver.engineOp && ENGINE_OPS.indexOf(ver.engineOp) < 0) {
    issues.push({ level: 'error', msg: '引擎算子 ' + ver.engineOp + ' 未在算子登记表中' })
  }

  return issues
}

function validateReuse(family, families, versions) {
  const issues = []
  if (!family || !family.reuseOf) return issues
  const target = (families || []).find(f => f.familyCode === family.reuseOf)
  if (!target) {
    issues.push({ level: 'error', msg: '通用口径引用 ' + family.reuseOf + ' 未登记' })
    return issues
  }
  if (target.scenario !== 'UTIL') {
    issues.push({ level: 'error', msg: '通用口径引用 ' + family.reuseOf + ' 不属于通用口径' })
  }
  if (family.familyCode === target.familyCode) {
    issues.push({ level: 'error', msg: '公式族不能引用自身作为通用口径' })
  }
  const targetPublished = (versions || []).filter(v => v.familyCode === target.familyCode && v.status === 'published')
  if (!targetPublished.length) {
    issues.push({ level: 'error', msg: '通用口径 ' + target.familyCode + ' 尚无发布版本' })
  }
  return issues
}

/** 发布闸门：blockers 非空禁止发布；warns 允许发布但须写进变更记录 */
function runGate(ver, families, versions) {
  const blockers = []
  const warns = []

  if (!ver) return { blockers: ['缺少版本数据'], warns, pass: false }
  if (ver.status === 'published') blockers.push('已发布的版本不可再发布（发布后不可变，要改请创建新草稿）')
  if (ver.status !== 'draft') blockers.push('只有草稿可以发布')

  if (ver.execMode !== 'engine') {
    validateExpr(ver.expr).forEach(i => { if (i.level === 'error') blockers.push(i.msg) })
    checkSymbols(ver).forEach(i => { if (i.level === 'error') blockers.push(i.msg) })
  }
  validateUnits(ver).forEach(i => { if (i.level === 'error') blockers.push(i.msg) })

  ;(ver.inputs || []).forEach(inp => {
    if (inp.required && !inp.source) blockers.push('必填变量 ' + inp.symbol + ' 未声明数据来源')
  })

  if (ver.metricType === 'derived') {
    const im = ver.inputMetrics || []
    if (!im.length) blockers.push('派生类必须登记下钻指标')
    else if (im.some(m => m.missing)) blockers.push('派生类登记的下钻指标尚未全部在库中登记')
  }

  ;(ver.factors || []).forEach(f => {
    if (!f.factorCode) blockers.push('因子依赖缺少 factorCode')
  })

  const family = (families || []).find(f => f.familyCode === ver.familyCode)
  if (family) {
    validateReuse(family, families, versions).forEach(i => { if (i.level === 'error') blockers.push(i.msg) })
  }

  // G-DIGEST：指纹必须由服务端 buildDigest 生成，种子占位（sha256:）不能发布
  if (!ver.digest || String(ver.digest).indexOf('sha256:') === 0) {
    blockers.push('缺少服务端内容指纹，请保存草稿后重试')
  } else if (buildDigest(ver) !== ver.digest) {
    blockers.push('内容指纹与计算域不一致，请重新保存草稿')
  }

  // G-STD-REF
  const refs = ver.standardRefs || []
  if (!refs.length) blockers.push('缺少标准引用')
  else if (!refs.some(r => r.verified)) blockers.push('全部标准条款均未逐字核对，不能发布')
  refs.filter(r => !r.verified).forEach(r => {
    blockers.push('条款 ' + (r.code || r.standardCode || '') + ' ' + (r.clause || '') + ' 尚未逐字核对')
  })

  // G-FACTOR-PIN（warn）
  ;(ver.factors || []).forEach(f => {
    if (f.factorCode && !f.pinnedVersion) warns.push('因子 ' + f.factorCode + ' 未声明版本锁定策略，运行时可能取到新因子')
  })

  if (!ver.effectiveFrom) blockers.push('缺少生效起始日 effectiveFrom')

  return { blockers, warns, pass: blockers.length === 0 }
}

module.exports = {
  buildDigest,
  validateExpr,
  checkSymbols,
  validateUnits,
  validateReuse,
  runGate,
  ENGINE_OPS
}
