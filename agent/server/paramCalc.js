/**
 * 公共参数计算式（次级参数）校验与求值支持
 *
 * 模型：一个公共参数若携带 calcExpr（计算式）即为「次级参数」——
 * 其值由 calcExpr 按引用参数求值得到；无 calcExpr 即「初级参数」（值来自采集/因子/缺省）。
 *
 * 校验四层（保存时）：
 *   1. 语法可解析（复用 formulaCompute 的 tokenize/parse）
 *   2. 引用符号已登记（同对象类型参数集合内）
 *   3. 无循环引用 / 不自引用（引用图 DFS 环检测）
 *   4. 结果量纲一致性（warn，不阻断）
 */
const fc = require('./formulaCompute')
const exprSymbols = fc.exprSymbols

/** 从 fields 数组提取全部符号（一个参数一条 fields 记录，symbol 在 fields[0]） */
function symbolsOfParams(params) {
  const map = new Map()
  ;(params || []).forEach(p => {
    const sym = p.fields && p.fields[0] && p.fields[0].symbol
    if (sym) map.set(sym, p)
  })
  return map
}

/**
 * 校验一个次级参数的计算式
 * @param {Object} param 待保存参数（fields[0].symbol 为自身符号，calcExpr 为计算式）
 * @param {Array} scopeParams 同对象类型下的其他参数（不含待保存参数自身的新值）
 * @returns {{ blockers: string[], warns: string[] }}
 */
function validateParamCalc(param, scopeParams) {
  const blockers = []
  const warns = []
  const expr = String(param.calcExpr || '').trim()
  const selfSym = param.fields && param.fields[0] && String(param.fields[0].symbol || '').trim()
  if (!expr) return { blockers, warns } // 初级参数，无计算式

  // 1. 语法可解析
  try {
    fc.parseExpression(expr)
  } catch (e) {
    blockers.push('计算式语法错误：' + (e.message || expr))
    return { blockers, warns }
  }

  // 2. 引用存在性
  const scope = symbolsOfParams(scopeParams)
  const used = Array.from(new Set(exprSymbols(expr)))
  const missing = used.filter(sym => !scope.has(sym))
  if (missing.length) {
    blockers.push('计算式引用了未登记参数：' + missing.join('、') + '（请先在同对象类型下创建这些参数）')
  }

  // 3. 循环引用检测（引用图 DFS；scope 中的次级参数以其 calcExpr 建边）
  if (!missing.length) {
    const graph = new Map()
    scope.forEach((p, sym) => {
      if (p.calcExpr) graph.set(sym, Array.from(new Set(exprSymbols(p.calcExpr))).filter(x => scope.has(x)))
    })
    // 把待保存参数自身加入图
    if (selfSym) graph.set(selfSym, used.filter(x => scope.has(x) || x === selfSym))
    const visiting = new Set()
    const visited = new Set()
    const path = []
    let cyclePath = null
    function dfs(node) {
      if (cyclePath) return
      if (visiting.has(node)) { cyclePath = path.concat(node).slice(path.indexOf(node)); return }
      if (visited.has(node)) return
      visiting.add(node); path.push(node)
      ;(graph.get(node) || []).forEach(next => dfs(next))
      visiting.delete(node); path.pop()
      visited.add(node)
    }
    if (selfSym) dfs(selfSym)
    if (cyclePath) blockers.push('循环引用：' + cyclePath.join(' → '))
  }

  // 4. 结果量纲一致性（仅当所有引用参数有量纲信息时做推导；不完善则 warn）
  // 初期保守：只对「声明单位为空」给 warn 提醒补充
  const unit = param.fields && param.fields[0] && param.fields[0].unit
  if (!unit) warns.push('次级参数建议填写结果单位（如 tCO₂/GJ），便于量纲校验')

  return { blockers, warns }
}

/**
 * 求值次级参数（拓扑序展开）
 * @param {Object} param 目标参数
 * @param {Array} scopeParams 同类型全部参数
 * @param {Object} rawValues 初级参数取值 { symbol: number }
 * @returns {{ ok:boolean, value?:number, error?:string, missing?:string[] }}
 */
function evalParamCalc(param, scopeParams, rawValues) {
  const scope = symbolsOfParams(scopeParams)
  const expr = String(param.calcExpr || '').trim()
  if (!expr) return { ok: false, error: '参数无计算式，不能按次级求值' }
  // 目标参数自身也进作用域（调用方 scopeParams 可能不含它）
  const selfSym0 = param.fields && param.fields[0] && param.fields[0].symbol
  if (selfSym0) scope.set(selfSym0, param)
  // 拓扑序：迭代展开（简单场景深度小，直接递归 + 访问栈防环）
  const values = Object.assign({}, rawValues)
  const resolving = new Set()
  const resolved = new Set()
  function resolve(sym) {
    if (values[sym] !== undefined) return values[sym]
    if (resolving.has(sym)) throw new Error('循环引用：' + sym)
    if (resolved.has(sym)) return values[sym]
    const p = scope.get(sym)
    if (!p) throw new Error('未登记参数：' + sym)
    if (!p.calcExpr) throw new Error('参数 ' + sym + ' 无计算式且未提供取值')
    resolving.add(sym)
    const used = Array.from(new Set(exprSymbols(p.calcExpr)))
    used.forEach(dep => { if (values[dep] === undefined) resolve(dep) })
    resolving.delete(sym)
    resolved.add(sym)
    try {
      const ast = fc.parseExpression(p.calcExpr)
      const v = evalLocal(ast, values)
      values[sym] = v
    } catch (e) {
      throw new Error('参数 ' + sym + ' 求值失败：' + e.message)
    }
    return values[sym]
  }
  function evalLocal(node, vals) {
    // 与 formulaCompute.evalAst 同语义（节点结构 {t,op,l,r} / {t,v}）
    if (node.t === 'num') return node.v
    if (node.t === 'var') {
      const v = vals[node.v]
      if (v === undefined || isNaN(v)) throw new Error('缺少取值：' + node.v)
      return v
    }
    if (node.t === 'bin') {
      const a = evalLocal(node.l, vals), b = evalLocal(node.r, vals)
      switch (node.op) {
        case '+': return a + b
        case '-': return a - b
        case '*': return a * b
        case '/': return b === 0 ? NaN : a / b
        case '^': return Math.pow(a, b)
        default: throw new Error('不支持的运算符：' + node.op)
      }
    }
    if (node.t === 'unary') {
      const v = evalLocal(node.v, vals)
      return node.op === '-' ? -v : v
    }
    throw new Error('不支持的表达式节点：' + node.t)
  }
  try {
    const selfSym = param.fields && param.fields[0] && param.fields[0].symbol
    const v = resolve(selfSym)
    if (typeof v !== 'number' || isNaN(v) || !isFinite(v)) return { ok: false, error: '计算结果非有限数' }
    return { ok: true, value: v }
  } catch (e) {
    return { ok: false, error: e.message }
  }
}

module.exports = { validateParamCalc, evalParamCalc, symbolsOfParams }
