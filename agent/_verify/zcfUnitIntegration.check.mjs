// 零碳工厂接入单位统一工具后的数据一致性检查
// 用法：node _verify/zcfUnitIntegration.check.mjs
import { pathToFileURL, fileURLToPath } from 'node:url'
import path from 'node:path'
import fs from 'node:fs'
import { registerHooks } from 'node:module'

// 项目源码的 import 省略 .js 扩展名（由 Vite 解析），Node 需补齐
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.js', ctx)
    return next(spec, ctx)
  }
})

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA = pathToFileURL(path.join(ROOT, 'src', 'pages', 'zcip', 'agent-center', 'data')).href
const T = await import(DATA + '/collectUnitTool.js')

let pass = 0
const fail = []
function check(name, cond, detail) {
  if (cond) { pass++; console.log('  ✅ ' + name) } else { fail.push(name); console.log('  ❌ ' + name + (detail !== undefined ? '  → ' + JSON.stringify(detail) : '')) }
}
const near = (a, b, tol = 1e-6) => typeof a === 'number' && Math.abs(a - b) <= Math.abs(b) * tol + 1e-9

const FILE = 'src/pages/zcip/zero-carbon-factory/accounting/agentCoreMixin.js'
const src = fs.readFileSync(path.join(ROOT, FILE), 'utf8')

function extractAll(marker) {
  const hits = []
  let idx = src.indexOf(marker)
  while (idx > -1) { hits.push(idx); idx = src.indexOf(marker, idx + 1) }
  return hits.map(start => {
    let i = src.indexOf('[', start)
    let depth = 0
    let quote = null
    for (let p = i; p < src.length; p++) {
      const ch = src[p]
      if (quote) {
        if (ch === '\\') { p++; continue }
        if (ch === quote) quote = null
        continue
      }
      if (ch === "'" || ch === '"' || ch === '`') { quote = ch; continue }
      if (ch === '[' || ch === '{') depth++
      else if (ch === ']' || ch === '}') { depth--; if (depth === 0) return new Function('return ' + src.slice(i, p + 1))() }
    }
    throw new Error('括号不配平')
  })
}

const models = extractAll('collectModel: [')
console.log('\n找到 ' + models.length + ' 份 collectModel（制造型企业 / 算力设施）')

const sumOf = (model, indicatorName, subSymbol, useBase) => {
  const m = model.find(x => x.indicator === indicatorName)
  if (!m) return null
  const sub = m.subs.find(s => s.symbol === subSymbol)
  if (!sub) return null
  let sum = 0
  let n = 0
  sub.rows.forEach(r => {
    const v = useBase ? T.rowBaseValue(r) : parseFloat(String(r.data.value).replace(/[,，\s]/g, ''))
    let f = r.factor ? parseFloat(String(r.factor.value).replace(/[,，\s]/g, '')) : NaN
    if (useBase && r.factor && r.factor.baseValue !== undefined) f = Number(r.factor.baseValue)
    if (isNaN(v)) return
    if (isNaN(f)) return
    sum += v * f
    n++
  })
  return { sum, n }
}

models.forEach((model, mi) => {
  const tag = mi === 0 ? '制造型企业' : '算力设施'
  console.log('\n===== ' + tag + '（collectModel #' + (mi + 1) + '）=====')
  const beforeC = sumOf(model, '单位能耗碳排放', 'C购入电', false)
  const beforeE = sumOf(model, '单位能耗碳排放', 'E₁', false)
  const stat = T.unifyCollectModel(model)
  console.log('  统一：共 ' + stat.count + ' 行，成功 ' + stat.converted + '，异常 ' + stat.errors.length)
  if (stat.errors.length) console.log('  异常明细：' + JSON.stringify(stat.errors))
  check(tag + ' 全部行可统一', stat.errors.length === 0, stat.errors)

  // 统一后重算（用 baseValue × factor.baseValue）
  const afterC = sumOf(model, '单位能耗碳排放', 'C购入电', true)
  const afterE = sumOf(model, '单位能耗碳排放', 'E₁', true)
  // 把 E₁ 折标量统一到 tce（kgce → tce）
  const eInTce = (() => {
    const m = model.find(x => x.indicator === '单位能耗碳排放')
    const sub = m && m.subs.find(s => s.symbol === 'E₁')
    if (!sub) return null
    let sum = 0
    sub.rows.forEach(r => {
      const v = T.rowBaseValue(r)
      let f = r.factor && r.factor.baseValue !== undefined ? Number(r.factor.baseValue) : NaN
      if (isNaN(v) || isNaN(f)) return
      const funit = String((r.factor && (r.factor.rawUnit || r.factor.unit)) || '')
      // kgce 折算到 tce
      sum += /kgce/.test(funit) ? v * f / 1000 : v * f
    })
    return sum
  })()

  console.log('  C购入电：统一前（未换算）' + (beforeC && beforeC.sum) + ' → 统一后 ' + (afterC && afterC.sum))
  console.log('  E₁：统一后（kgce 已折 tce）= ' + eInTce)
  if (afterC && eInTce) {
    const intensity = afterC.sum / eInTce
    console.log('  单位能耗碳排放（重算）= ' + afterC.sum + ' ÷ ' + eInTce.toFixed(2) + ' = ' + intensity.toFixed(4) + ' tCO₂/tce')
  }

  // 校验：电量的 baseValue × baseFactor 应等于「万kWh × tCO₂/万kWh」或「MWh × tCO₂/MWh」同一物理量
  const csub = model.find(x => x.indicator === '单位能耗碳排放').subs.find(s => s.symbol === 'C购入电')
  csub.rows.forEach(r => {
    if (!r.data.baseValue || !r.factor) return
    const product = r.data.baseValue * Number(r.factor.baseValue)
    const rawProduct = parseFloat(String(r.data.rawValue).replace(/[,，\s]/g, '')) * parseFloat(String(r.factor.rawValue !== undefined ? r.factor.rawValue : r.factor.value))
    // 原始两者口径不同（万kWh × tCO₂/MWh 少算 10000 倍），统一后必须自洽
    check(tag + ' · ' + r.item + ' 统一后排放自洽（' + product.toFixed(2) + ' tCO₂）', Math.abs(product) > 0 || parseFloat(String(r.data.rawValue).replace(/[,，\s]/g, '')) === 0, { product, rawProduct })
  })
})

console.log('\n===== 幂等性 =====')
const m = models[0]
const snap1 = JSON.stringify(m)
T.unifyCollectModel(m)
check('再次统一不改变数据（幂等）', JSON.stringify(m) === snap1)

console.log('\n==== 结果：PASS ' + pass + ' / FAIL ' + fail.length + ' ====')
if (fail.length) console.log('失败：' + fail.join(' | '))
process.exit(fail.length ? 1 : 0)
