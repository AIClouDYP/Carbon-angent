// 公式求值内核（不依赖 eval / new Function）
// 负责两件事：
//   1. 安全表达式求值（四则运算 + 括号 + 幂运算），只接受变量名与数字
//   2. 按公式条目的 variables[].resolve 配置，从场景采集模型取数
// 契约见 docs/业务设计/平台/标准与三库.md §3「指标类公式必须可求值」

import { convertFactorToBase } from './units.js'

const NUM_RE = /^[0-9]+(\.[0-9]+)?$/

/** 去掉千分位、中文逗号、单位尾巴，只留数值 */
export function toNumber(v) {
  if (v === null || v === undefined) return NaN
  if (typeof v === 'number') return v
  const s = String(v).replace(/[,，\s]/g, '').replace(/[^\d.\-+eE]/g, '')
  if (!s) return NaN
  const n = parseFloat(s)
  return isNaN(n) ? NaN : n
}

function tokenize(expr) {
  const src = String(expr || '')
  const out = []
  let i = 0
  while (i < src.length) {
    const ch = src[i]
    if (/\s/.test(ch)) { i++; continue }
    if (/[0-9.]/.test(ch)) {
      let j = i
      while (j < src.length && /[0-9.]/.test(src[j])) j++
      const num = src.slice(i, j)
      if (!NUM_RE.test(num)) throw new Error('数字格式错误：' + num)
      out.push({ t: 'num', v: parseFloat(num) })
      i = j
      continue
    }
    if (/[A-Za-z_\u4e00-\u9fa5]/.test(ch)) {
      let j = i
      while (j < src.length && /[A-Za-z0-9_\u4e00-\u9fa5]/.test(src[j])) j++
      out.push({ t: 'var', v: src.slice(i, j) })
      i = j
      continue
    }
    if ('+-*/()^'.indexOf(ch) > -1) {
      out.push({ t: 'op', v: ch })
      i++
      continue
    }
    throw new Error('表达式含非法字符：' + ch)
  }
  return out
}

// 递归下降解析，优先级：+ - < * / < ^ < 一元 < 括号/变量
function parse(tokens) {
  let pos = 0
  const peek = () => tokens[pos]
  const eat = (v) => {
    const tk = tokens[pos]
    if (!tk || (tk.t !== 'op' && tk.t !== 'var') || tk.v !== v) throw new Error('期望 ' + v)
    pos++
    return tk
  }

  function expr() {
    let node = term()
    while (peek() && peek().t === 'op' && (peek().v === '+' || peek().v === '-')) {
      const op = tokens[pos++].v
      node = { t: 'bin', op, l: node, r: term() }
    }
    return node
  }

  function term() {
    let node = power()
    while (peek() && peek().t === 'op' && (peek().v === '*' || peek().v === '/')) {
      const op = tokens[pos++].v
      node = { t: 'bin', op, l: node, r: power() }
    }
    return node
  }

  function power() {
    let node = unary()
    while (peek() && peek().t === 'op' && peek().v === '^') {
      pos++
      node = { t: 'bin', op: '^', l: node, r: unary() }
    }
    return node
  }

  function unary() {
    if (peek() && peek().t === 'op' && (peek().v === '+' || peek().v === '-')) {
      const op = tokens[pos++].v
      return { t: 'unary', op, v: unary() }
    }
    return atom()
  }

  function atom() {
    const tk = peek()
    if (!tk) throw new Error('表达式不完整')
    if (tk.t === 'num') { pos++; return { t: 'num', v: tk.v } }
    if (tk.t === 'var') { pos++; return { t: 'var', v: tk.v } }
    if (tk.v === '(') {
      pos++
      const node = expr()
      eat(')')
      return node
    }
    throw new Error('无法解析：' + tk.v)
  }

  const root = expr()
  if (pos !== tokens.length) throw new Error('表达式多余内容：' + tokens[pos].v)
  return root
}

function evaluate(node, vars) {
  if (node.t === 'num') return node.v
  if (node.t === 'var') {
    if (!(node.v in vars)) throw new Error('未知变量：' + node.v)
    const v = vars[node.v]
    if (typeof v !== 'number' || isNaN(v)) throw new Error('变量取值非数值：' + node.v)
    return v
  }
  if (node.t === 'unary') {
    const v = evaluate(node.v, vars)
    return node.op === '-' ? -v : v
  }
  const l = evaluate(node.l, vars)
  const r = evaluate(node.r, vars)
  switch (node.op) {
    case '+': return l + r
    case '-': return l - r
    case '*': return l * r
    case '/':
      if (r === 0) throw new Error('除数为 0')
      return l / r
    case '^': return Math.pow(l, r)
    default: throw new Error('未知运算符：' + node.op)
  }
}

/**
 * 计算表达式
 * @param {string} expression 如 'C / E1'、'r = R ÷ E2 × 100%' 会被规范化后再算
 * @param {Object} vars 变量表 { E1: 100, C: 20 }
 * @returns {{ok:boolean, value:number|null, error:string}}
 */
export function evaluateExpression(expression, vars) {
  try {
    const expr = normalizeExpression(expression)
    if (!expr) return { ok: false, value: null, error: '空表达式' }
    const ast = parse(tokenize(expr))
    const v = evaluate(ast, vars || {})
    if (typeof v !== 'number' || isNaN(v) || !isFinite(v)) return { ok: false, value: null, error: '结果非有限数' }
    return { ok: true, value: v, error: '' }
  } catch (e) {
    return { ok: false, value: null, error: e && e.message ? e.message : String(e) }
  }
}

/**
 * 把面向人读的算式规范化成可求值形式
 *   'I = C ÷ E₁'        → 'C / E1'
 *   'r = (C碳汇 + C_CCUS) ÷ C总 × 100%' → '(C碳汇 + C_CCUS) / C总 * 100'
 * 只做无害替换：全角运算符、下标数字、等号左侧的结果符号、百分号。
 */
export function normalizeExpression(raw) {
  let s = String(raw || '').trim()
  if (!s) return ''
  // 先把全角符号统一，等号前缀判断才不会被全角括号绕过
  s = s.replace(/[（]/g, '(').replace(/[）]/g, ')').replace(/＋/g, '+')
  // 去掉 "结果 = " 前缀（等号左侧的结果符号不参与求值）
  const eq = s.indexOf('=')
  if (eq > -1 && s.slice(0, eq).indexOf('(') === -1) s = s.slice(eq + 1)
  // 下标数字 → 普通数字：E₁ → E1、E₂ → E2
  s = s.replace(/[₀-₉]/g, ch => String(ch.charCodeAt(0) - 0x2080))
  // 乘除号：× ＊ 恒为乘号；拉丁字母 x/X 仅在「数字 x 数字」这类明显是乘法时才是乘号
  // （公式里真正的变量很少叫 x，若两侧是标识符则保留变量语义，避免把变量名改坏）
  s = s.replace(/[×＊]/g, '*')
  s = s.replace(/(\d)\s*[xX]\s*(\d)/g, '$1 * $2')
  s = s.replace(/[÷／]/g, '/').replace(/[−–—]/g, '-')
  s = s.replace(/\s*[，,]\s*/g, ' ')
  // 百分号：'× 100%' 已含 ×100 时去掉 %；单独的 '%' 视为 /100 的记号，直接删
  s = s.replace(/100\s*%/g, '100').replace(/%/g, '')
  // 去掉「；后续说明」这类注释段
  s = s.split(/[；;]/)[0]
  return s.replace(/\s+/g, ' ').trim()
}

/** 变量名规范化：与表达式里出现的写法保持一致（下标数字、全角、空白） */
export function normalizeSymbol(sym) {
  return String(sym || '')
    .replace(/[（]/g, '(').replace(/[）]/g, ')')
    .replace(/[₀-₉]/g, ch => String(ch.charCodeAt(0) - 0x2080))
    .replace(/\s+/g, '')
    .trim()
}

/**
 * 按 factorFrom 配置，为某一行从其他分组里找「同品种」的系数。
 * 用途：非化石能源电力在采集模型里 factor 存的是排放因子（0），
 *      而算非化石能源消费量要用折标系数，需到 E₁ 分组按品种名取。
 * factorFrom.matchItem：按行 item 名匹配（如「光伏自发自用」→「光伏自发自用折标」用包含匹配）；
 *                       未配置时按行序号匹配。
 */
function findFactorFrom(collectModel, factorFrom, row, rowIndex) {
  const p = factorParamsFrom(collectModel, factorFrom, row, rowIndex)
  return p ? p.value : NaN
}

/**
 * 同 findFactorFrom，但同时带出系数的单位与来源标记（是否来自折标系数）。
 * @returns {{value:number, unit:string, fromSource:boolean, scaleFactor:boolean}|null}
 */
function factorParamsFrom(collectModel, factorFrom, row, rowIndex) {
  if (!factorFrom) return null
  const groups = collectModel.filter(g => {
    if (!g) return false
    if (factorFrom.indicator) return g.indicator === factorFrom.indicator
    return String(g.no) === String(factorFrom.groupNo)
  })
  if (!groups.length) return null
  let fallback = null
  for (const g of groups) {
    for (const sub of (g.subs || [])) {
      if (!sub) continue
      if (factorFrom.sub && sub.symbol !== factorFrom.sub) continue
      const rows = sub.rows || []
      if (factorFrom.matchItem && row && row.item) {
        // 品种名互相包含即视为同一品种（「光伏自发自用」与「光伏自发自用折标」）
        const cand = rows.find(r => r && r.item && (String(r.item).indexOf(row.item) > -1 || String(row.item).indexOf(r.item) > -1))
        if (cand) {
          const fv = factorParamsOf(cand)
          if (fv) return Object.assign({ fromSource: true }, fv)
        }
      }
      const byIdx = rows[rowIndex]
      if (byIdx) {
        const fv = factorParamsOf(byIdx)
        if (fv && !fallback) fallback = Object.assign({ fromSource: true }, fv)
      }
    }
  }
  return fallback
}

/** 取一行的系数值与单位；factor.type==='scale' 表示折标系数（factor 是「每单位活动量的量」，不含二级乘子） */
function factorParamsOf(row) {
  if (!row) return null
  const f = row.factor !== undefined ? row.factor : row.factorValue
  if (f === null || f === undefined) return null
  let value, unit
  if (typeof f === 'object') {
    value = toNumber(f.value)
    unit = f.unit || ''
  } else {
    const s = String(f)
    const m = s.match(/^\s*([\d,.\-+eE]+)\s*(.*)$/)
    if (!m) return null
    value = toNumber(m[1])
    unit = m[2] || ''
  }
  if (isNaN(value)) return null
  return { value, unit, scaleFactor: !!(f && typeof f === 'object' && f.type === 'scale') }
}

/** 取一行的因子数值，兼容三种写法（对象 / '0.2856 kgce/kWh' / 数字） */
function rowFactorValue(row) {
  const p = factorParamsOf(row)
  return p ? p.value : NaN
}

/** 取一行的因子单位字符串 */
function factorUnitOf(row) {
  const p = factorParamsOf(row)
  return p ? p.unit : ''
}

/**
 * 按 resolve 配置从采集模型取数。
 * resolve.kind：
 *   'aggregate'     —— 在 collectModel 中按 indicator 名找分组，对 subs 列表里各子模块的行求和
 *   'groupSub'      —— 在 collectModel 中按 no 找分组，取 subs[sub] 的行求和
 *   'groupProduct'  —— 取分组的 productOutputs 求和（仅产品口径）
 * resolve.rowValue：'value' | 'value × factor'（后者按 factor 换算到因子单位）
 * resolve.rowInclude：行名包含该关键字才计入（用于同一 sub 下的分子/分母拆分）
 * resolve.sign：{ 子模块符号: -1 } 该子模块取负（抵减项）
 *
 * @param {Array}  collectModel 场景阶段2 采集模型
 * @param {Object} resolve      公式变量的取数配置
 * @returns {{ok:boolean, value:number|null, rows:Array, error:string}}
 */
export function resolveVariable(collectModel, resolve) {
  const out = { ok: false, value: null, rows: [], error: '' }
  if (!Array.isArray(collectModel) || !resolve) {
    out.error = '无采集模型或取数配置'
    return out
  }
  const kind = resolve.kind
  const sign = resolve.sign || {}
  const rowValue = resolve.rowValue || 'value'
  let groups = []

  if (kind === 'aggregate') {
    const name = resolve.indicator
    groups = collectModel.filter(g => g && (g.indicator === name || (resolve.indicators || []).indexOf(g.indicator) > -1))
    if (!groups.length) {
      out.error = '未找到采集分组：' + name
      return out
    }
  } else if (kind === 'groupSub' || kind === 'groupProduct') {
    const no = String(resolve.groupNo)
    groups = collectModel.filter(g => g && String(g.no) === no)
    if (!groups.length) {
      out.error = '未找到采集分组：no=' + no
      return out
    }
  } else if (kind === 'derivedFrom') {
    // 派生变量：直接取同条目中已算出的另一个变量（如 E₂ = E₁）
    out.error = '派生变量的来源尚未取到：' + (resolve.source || '(未指定)')
    out.derivedFrom = resolve.source
    return out
  } else {
    out.error = '未知取数类型：' + kind
    return out
  }

  if (kind === 'groupProduct') {
    let total = 0
    groups.forEach(g => {
      const po = g.productOutputs || {}
      Object.keys(po).forEach(k => {
        const ov = po[k]
        const n = toNumber(ov && typeof ov === 'object' ? ov.value : ov)
        if (!isNaN(n)) total += n
      })
    })
    out.ok = true
    out.value = total
    return out
  }

  let total = 0
  let matched = 0
  const rows = []
  groups.forEach(g => {
    const subs = Array.isArray(g.subs) ? g.subs : []
    subs.forEach(sub => {
      if (!sub) return
      if (kind === 'aggregate') {
        const allow = resolve.subs
        if (Array.isArray(allow) && allow.indexOf(sub.symbol) === -1) return
      } else if (resolve.sub && sub.symbol !== resolve.sub) {
        return
      }
      const sgn = sign[sub.symbol] !== undefined ? sign[sub.symbol] : 1
      ;(sub.rows || []).forEach((row, rowIndex) => {
        if (!row) return
        if (resolve.rowInclude && String(row.item || '').indexOf(resolve.rowInclude) === -1) return
        // 行结构兼容两种：阶段2 采集模型 { data:{value,unit}, factor:{value,unit} } 与展示层扁平 { value, unit, factor:'0.28 kgce/kWh' }
        const data = row.data || row
        // 单位统一工具跑过之后，活动量按 baseValue（已折算到计算单位）取；未统一时退回原始值
        const hasBase = data && data.baseValue !== undefined && data.baseValue !== null && data.baseValue !== '' && !isNaN(Number(data.baseValue))
        const baseRaw = hasBase ? data.baseValue : (data && data.value !== undefined ? data.value : data)
        const base = toNumber(baseRaw)
        if (isNaN(base)) return
        let v = base
        if (rowValue === 'value × factor') {
          // 优先用 factorFrom 指定的系数（跨分组取折标系数），没有再退回本行 factor
          // 已知源行（factorFrom）与 factor.type==='scale'（折标系数）都表示「系数与活动量同口径」，
          // 单位无需再换算（如 万kWh × kgce/kWh 直接得 kgce，再除以 1000 得 tce）
          const params = factorParamsFrom(collectModel, resolve.factorFrom, row, rowIndex)
          const fromScale = !!params && (params.fromSource || params.scaleFactor)
          let f = params ? params.value : rowFactorValue(row)
          const fUnit = params ? params.unit : factorUnitOf(row)
          if (isNaN(f)) return
          if (hasBase && !fromScale) {
            const fr = convertFactorToBase({ value: f, unit: fUnit }, data.baseUnit)
            if (fr !== null && !isNaN(fr)) f = fr
          }
          v = base * f
          rows.push({ sub: sub.symbol, item: row.item, value: v, sign: sgn })
          total += sgn * v
          matched++
          return
        }
        total += sgn * v
        matched++
        rows.push({ sub: sub.symbol, item: row.item, value: v, sign: sgn })
      })
    })
  })
  // 一行都没匹配上时不返回 0：否则「没有原料用能品种」和「品种名写错」会被当成同一个结果
  if (!matched && !resolve.emptyAsZero) {
    out.error = '没有可计入的数据行' + (resolve.rowInclude ? '（行名含「' + resolve.rowInclude + '」）' : '')
    out.rows = rows
    return out
  }
  out.ok = true
  out.value = total
  out.rows = rows
  return out
}

/**
 * 计算某条公式：先按 variables 取数，再求值。
 * 变量取数失败的会列在 missing 里，整体不返回结果（不做部分计算，避免给出错误结论）。
 *
 * @param {Object} entry      公式库条目（需含 expression + variables）
 * @param {Array}  collectModel 场景采集模型
 * @param {Object} [overrides] 外部直接给定的变量值（优先于取数配置）
 * @returns {{ok:boolean, value:number|null, vars:Object, missing:Array, error:string, trace:Array}}
 */
export function evaluateFormula(entry, collectModel, overrides) {
  const res = { ok: false, value: null, vars: {}, missing: [], error: '', trace: [] }
  if (!entry) { res.error = '无公式条目'; return res }
  const expr = entry.expression || normalizeExpression(entry.formula)
  if (!expr) { res.error = '公式条目缺少可求值表达式'; return res }
  const vars = entry.variables || []
  if (!vars.length) { res.error = '公式条目缺少可求值变量表'; return res }
  const ov = overrides || {}
  // 覆盖值同时按原始符号和规范化符号登记（调用方可能传 'E₂' 或 'E2'）
  const ovNorm = {}
  Object.keys(ov).forEach(k => { ovNorm[normalizeSymbol(k)] = ov[k] })
  const values = {}
  vars.forEach(v => {
    if (!v || !v.symbol) return
    // 变量表里的符号与表达式里的写法要按同一规则规范化后再匹配（表达式中 E₁ 已变成 E1）
    const key = normalizeSymbol(v.symbol)
    const override = ov[v.symbol] !== undefined ? ov[v.symbol] : ovNorm[key]
    if (override !== undefined && override !== null && override !== '') {
      const n = toNumber(override)
      if (!isNaN(n)) { values[key] = n; res.trace.push({ symbol: v.symbol, value: n, from: 'override' }); return }
    }
    const rv = v.resolve || {}
    // 派生变量：取同条目已算出的另一变量
    if (rv.kind === 'derivedFrom') {
      const srcKey = normalizeSymbol(rv.source)
      if (values[srcKey] !== undefined) {
        values[key] = values[srcKey]
        res.trace.push({ symbol: v.symbol, value: values[srcKey], from: 'derivedFrom ' + rv.source })
      } else {
        res.missing.push({ symbol: v.symbol, name: v.name, reason: '派生来源 ' + rv.source + ' 未取到（请将其排在前面）' })
      }
      return
    }
    const r = resolveVariable(collectModel, v.resolve)
    if (r.ok && !isNaN(r.value)) {
      values[key] = r.value
      res.trace.push({ symbol: v.symbol, value: r.value, from: (v.resolve && v.resolve.kind) || '', rows: r.rows.length })
    } else {
      res.missing.push({ symbol: v.symbol, name: v.name, reason: r.error })
    }
  })
  if (res.missing.length) {
    res.error = '变量取数失败：' + res.missing.map(m => m.symbol).join('、')
    return res
  }
  const ev = evaluateExpression(expr, values)
  res.vars = values
  if (!ev.ok) { res.error = ev.error; return res }
  res.ok = true
  res.value = ev.value
  return res
}

export default { toNumber, normalizeExpression, evaluateExpression, resolveVariable, evaluateFormula }
