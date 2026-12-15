/**
 * 公式确定性计算内核（服务端权威）
 *
 * 从前端 formulaEvaluate.js 移植的安全求值器：tokenizer + 递归下降 AST，不使用 eval/new Function。
 * 只接受数字、变量名、+ - * / ^ 和括号；变量必须全部有值（必填）或可回退默认值（可选）。
 *
 * 业务约束（核算公式库业务设计 §1.2、§4）：
 *  - 只有 published 版本可参与正式计算；
 *  - 计算留痕返回版本坐标 + digest + 表达式 + 实际代入的变量值；
 *  - 表达式引用了未提供的必填变量 → 返回 missing，不静默取 0。
 */

const NUM_RE = /^[0-9]+(\.[0-9]+)?$/

function normalizeExpression(raw) {
  let s = String(raw || '').trim()
  if (!s) return ''
  s = s.replace(/[（]/g, '(').replace(/[）]/g, ')').replace(/＋/g, '+')
  const eq = s.indexOf('=')
  if (eq > -1 && s.slice(0, eq).indexOf('(') === -1) s = s.slice(eq + 1)
  s = s.replace(/[₀-₉]/g, ch => String(ch.charCodeAt(0) - 0x2080))
  s = s.replace(/[×＊]/g, '*')
  s = s.replace(/(\d)\s*[xX]\s*(\d)/g, '$1 * $2')
  s = s.replace(/[÷／]/g, '/').replace(/[−–—]/g, '-')
  s = s.replace(/\s*[，,]\s*/g, ' ')
  s = s.replace(/100\s*%/g, '100').replace(/%/g, '')
  s = s.split(/[；;]/)[0]
  return s.replace(/\s+/g, ' ').trim()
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
    throw new Error('无法解析：' + (tk ? tk.v : 'EOF'))
  }

  const root = expr()
  if (pos !== tokens.length) throw new Error('表达式多余内容：' + tokens[pos].v)
  return root
}

function evalAst(node, vars) {
  if (node.t === 'num') return node.v
  if (node.t === 'var') {
    if (!(node.v in vars)) throw new Error('未知变量：' + node.v)
    const v = vars[node.v]
    if (typeof v !== 'number' || isNaN(v)) throw new Error('变量取值非数值：' + node.v)
    return v
  }
  if (node.t === 'unary') {
    const v = evalAst(node.v, vars)
    return node.op === '-' ? -v : v
  }
  const l = evalAst(node.l, vars)
  const r = evalAst(node.r, vars)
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

/** 表达式里引用的变量符号 */
function exprSymbols(expr) {
  return String(expr || '').match(/[A-Za-z_\u4e00-\u9fa5][A-Za-z0-9_\u4e00-\u9fa5]*/g) || []
}

function toNumber(v) {
  if (v === null || v === undefined) return NaN
  if (typeof v === 'number') return v
  const s = String(v).replace(/[,，\s]/g, '').replace(/[^\d.\-+eE]/g, '')
  if (!s) return NaN
  const n = parseFloat(s)
  return isNaN(n) ? NaN : n
}

/**
 * 按版本计算：published 校验 + 变量合并默认值 + 安全求值。
 * @param {Object} ver 版本行（versionFromRow 后的 payload）
 * @param {Object} rawVars 调用方提供的变量值 { AD: 100, EF: 2.3 }
 * @returns {{ok:boolean, value?:number, error?:string, missing?:string[], vars?:Object, expr?:string, versionCode?:string, digest?:string}}
 */
/** 按计算式求值次级参数（deps 为 { symbol, calcExpr } 数组，支持嵌套） */
function evalParamByExpr(param, deps, rawValues) {
  const values = Object.assign({}, rawValues)
  const map = new Map()
  ;(deps || []).forEach(d => map.set(d.symbol, d))
  map.set(param.symbol, param)
  const resolving = new Set()
  function resolve(sym) {
    if (values[sym] !== undefined) return values[sym]
    if (resolving.has(sym)) throw new Error('循环引用：' + sym)
    const p = map.get(sym)
    if (!p) throw new Error('未登记参数：' + sym)
    if (!p.calcExpr) throw new Error('参数 ' + sym + ' 无计算式且未提供取值')
    resolving.add(sym)
    const used = Array.from(new Set(exprSymbols(p.calcExpr)))
    used.forEach(dep => { if (values[dep] === undefined) resolve(dep) })
    resolving.delete(sym)
    const ast = parse(tokenize(p.calcExpr))
    const v = evalAst(ast, values)
    values[sym] = v
    return v
  }
  const v = resolve(param.symbol)
  if (typeof v !== 'number' || isNaN(v) || !isFinite(v)) return { ok: false, error: '计算结果非有限数' }
  return { ok: true, value: v }
}

function computeVersion(ver, rawVars) {
  if (!ver) return { ok: false, error: '版本不存在' }
  if (ver.status !== 'published') return { ok: false, error: '只有已发布版本可参与正式计算（当前：' + ver.status + '）' }
  const expr = normalizeExpression(ver.expr)
  if (!expr) return { ok: false, error: '版本表达式为空' }
  if (ver.execMode === 'engine') return { ok: false, error: '引擎算子版本需由计算引擎执行（当前不支持远程调用）：' + ver.engineOp }

  const used = Array.from(new Set(exprSymbols(expr)))
  const declared = ver.inputs || []
  const vars = {}
  const missing = []
  used.forEach(symbol => {
    const contract = declared.find(i => i.symbol === symbol)
    const provided = rawVars ? rawVars[symbol] : undefined
    let v = toNumber(provided)
    if (isNaN(v)) {
      const dv = toNumber(contract && contract.defaultValue)
      if (!isNaN(dv)) {
        v = dv
      } else if (contract && contract.required) {
        missing.push(symbol)
        return
      } else {
        // 可选变量无值：不阻塞，标记 NaN 由求值时报错（诚实失败，不静默取 0）
        missing.push(symbol)
        return
      }
    }
    vars[symbol] = v
  })
  // 次级参数（inputs 携带 calcExpr）：无直接取值时按计算式展开求值
  used.forEach(symbol => {
    if (vars[symbol] !== undefined) return
    const contract = declared.find(i => i.symbol === symbol)
    const calcExpr = contract && contract.calcExpr
    if (!calcExpr) return
    try {
      const r = evalParamByExpr({ symbol: symbol, calcExpr: calcExpr }, contract.calcDeps || [], rawVars || {})
      if (r.ok) vars[symbol] = r.value
    } catch (e) { /* 展开失败按缺值处理，走诚实失败 */ }
  })

  if (missing.length) return { ok: false, error: '缺少必填变量取值：' + missing.join('、'), missing, expr }

  try {
    const ast = parse(tokenize(expr))
    const value = evalAst(ast, vars)
    if (typeof value !== 'number' || isNaN(value) || !isFinite(value)) {
      return { ok: false, error: '计算结果非有限数', expr }
    }
    return {
      ok: true,
      value,
      expr,
      vars,
      versionCode: ver.versionCode,
      familyCode: ver.familyCode,
      digest: ver.digest || ''
    }
  } catch (e) {
    return { ok: false, error: e && e.message ? e.message : String(e), expr }
  }
}

/** 解析表达式为 AST（供参数计算式校验/求值复用） */
function parseExpression(expr) {
  return parse(tokenize(expr))
}

module.exports = { computeVersion, normalizeExpression, exprSymbols, toNumber, parseExpression }
