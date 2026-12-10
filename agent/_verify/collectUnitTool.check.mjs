// 采集项单位统一工具（collectUnitTool）单元测试
// 用法：node _verify/collectUnitTool.check.mjs
import { pathToFileURL, fileURLToPath } from 'node:url'
import path from 'node:path'
import fs from 'node:fs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA = pathToFileURL(path.join(ROOT, 'src', 'pages', 'zcip', 'agent-center', 'data')).href

let pass = 0
const fail = []
function check(name, cond, detail) {
  if (cond) { pass++; console.log('  ✅ ' + name) } else { fail.push(name); console.log('  ❌ ' + name + (detail !== undefined ? '  → ' + JSON.stringify(detail) : '')) }
}
const near = (a, b, tol = 1e-9) => { const x = Number(a); const y = Number(b); return isFinite(x) && isFinite(y) && Math.abs(x - y) <= Math.abs(y) * tol + 1e-9 }

// 从场景 mixin 源码里抽 collectModel 字面量
import { registerHooks } from 'node:module'
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec.replace(/\/$/, '') + '.js', ctx)
    return next(spec, ctx)
  }
})
// 注意：静态 import 在 registerHooks 之前解析，故此处用动态 import
const T = await import(DATA + '/collectUnitTool.js?t=' + Date.now())

function extractCollectModel(file, which) {
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8')
  const marker = 'collectModel: ['
  const hits = []
  let idx = src.indexOf(marker)
  while (idx > -1) { hits.push(idx); idx = src.indexOf(marker, idx + 1) }
  const start = hits[which]
  if (start === undefined) throw new Error('未找到第 ' + which + ' 个 collectModel：' + file)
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
}

console.log('\n===== 1. 单行统一（零碳工厂真实行）=====')
const rowA = { item: '其他电网电力', data: { value: '8000', unit: '万kWh', source: '智能电表' }, factor: { value: '0.5366', unit: 'tCO₂/MWh', source: '因子库' } }
const rA = T.unifyRow(rowA)
check('A 统一成功', rA.ok, rA)
check('A 保留原始值 8000 万kWh', rowA.data.rawValue === '8000' && rowA.data.rawUnit === '万kWh', rowA.data)
check('A 计算值 80000 MWh', rowA.data.baseValue === 80000 && rowA.data.baseUnit === 'MWh', rowA.data)
check('A 排放 = 42928', near(rowA.data.baseValue * rowA.factor.value, 42928, 1e-9), [rowA.data.baseValue, rowA.factor.value])
check('A 换算比 10', rowA.data.convertRatio === 10, rowA.data.convertRatio)

const rowB = { item: '外购电力折标', data: { value: '8000', unit: '万kWh', source: '智能电表' }, factor: { value: '0.2856', unit: 'kgce/kWh', source: '折标系数' } }
T.unifyRow(rowB)
// 折标行：计算单位取因子分母（kWh），数值按原值走，换算后的折标量 = 8000×0.2856 = 2,284.8 kgce（= tce 同理按 kgce 计）
check('B 折标计算值 8000 kWh（分母即计算单位）', rowB.data.baseValue === 8000 && rowB.data.baseUnit === 'kWh', rowB.data)
check('B 折标量 2,284.8 kgce', near(rowB.data.baseValue * Number(String(rowB.data.factorValue).replace(/,/g, '')), 2284.8, 1e-3), [rowB.data.baseValue, rowB.data.factorValue])
const rowC = { item: '备用柴油', data: { value: '100', unit: '吨', source: '加油记录' }, factor: { value: '3.096', unit: 'tCO₂/t', source: '因子库' } }
T.unifyRow(rowC)
check('C 吨→t 计算值 100 t', rowC.data.baseValue === 100 && rowC.data.baseUnit === 't', rowC.data)
check('C 排放 309.6', near(rowC.data.baseValue * Number(rowC.factor.value), 309.6), [rowC.data.baseValue, rowC.factor && rowC.factor.value])

console.log('\n===== 2. 异常与幂等 =====')
const bad = { item: '混用单位', data: { value: '100', unit: '万kWh', source: '' }, factor: { value: '1', unit: 'tCO₂/t', source: '' } }
const rBad = T.unifyRow(bad)
check('量纲不符 → ok=false 且有原因', rBad.ok === false && /量纲不一致/.test(rBad.error), rBad)
check('量纲不符 → baseValue 为 null（不出错值）', bad.data.baseValue === null)
check('无法识别的单位 → 报错', T.unifyRow({ data: { value: '1', unit: '堆', source: '' }, factor: null }).ok === false)
// 幂等：再跑一次，原始值不被覆盖
const rA2 = T.unifyRow(rowA)
check('二次统一幂等（raw 不变、base 不变）', rowA.data.rawValue === '8000' && rowA.data.baseValue === 80000, rowA.data)
// 用户改了原始值 → 只改 rawValue，再统一即更新
const rowE = { item: '改值', data: { value: '9000', unit: '万kWh', source: '' }, factor: { value: '0.5366', unit: 'tCO₂/MWh', source: '' } }
T.unifyRow(rowE)
check('E 9000 万kWh → 90000 MWh', rowE.data.baseValue === 90000, rowE.data)
check('E 排放 = 48,294', near(rowE.data.baseValue * Number(String(rowE.data.factorValue).replace(/,/g, '')), 48294, 1e-3), [rowE.data.baseValue, rowE.data.factorValue])

console.log('\n===== 3. 零碳工厂真实采集模型 =====')
const zcfModel = extractCollectModel('src/pages/zcip/zero-carbon-factory/accounting/agentCoreMixin.js', 0)
const zStat = T.unifyCollectModel(zcfModel)
console.log('  行数 ' + zStat.count + '，成功 ' + zStat.converted + '，失败 ' + zStat.errors.length)
if (zStat.errors.length) console.log('  失败清单：' + JSON.stringify(zStat.errors))
check('零碳工厂全部行可统一（无量纲冲突）', zStat.errors.length === 0, zStat.errors)
const findRow = (model, itemName) => {
  let hit = null
  model.forEach(m => (m.subs || []).forEach(s => (s.rows || []).forEach(r => { if (r.item === itemName) hit = r })))
  return hit
}
const ezRow = findRow(zcfModel, '非化石能源电力物理认定量 Ez')
check('Ez 4,000 万kWh → 40,000,000 kWh（千分位已解析）', ezRow && ezRow.data.baseValue === 4e7, ezRow && ezRow.data)
const qRow = findRow(zcfModel, '总用电量 Q')
check('Q 12,000 万kWh → 120,000,000 kWh', qRow && qRow.data.baseValue === 1.2e8, qRow && qRow.data)

console.log('\n===== 4. 绿色工厂真实采集模型 =====')
const gfModel = extractCollectModel('src/pages/zcip/green-factory/accounting/agentCoreMixin.js', 1)
const gStat = T.unifyCollectModel(gfModel)
console.log('  行数 ' + gStat.count + '，成功 ' + gStat.converted + '，失败 ' + gStat.errors.length)
if (gStat.errors.length) console.log('  失败清单：' + JSON.stringify(gStat.errors.slice(0, 10)))
check('绿色工厂有行被统一', gStat.count > 0 && gStat.converted > 0, gStat)

console.log('\n===== 5. 单位一致性自检：同基准单位不得有两种写法')
const baseByUnit = {}
const inconsistent = []
const dimOfUnit = {}
zcfModel.forEach(m => (m.subs || []).forEach(s => (s.rows || []).forEach(r => {
  if (!r.data || !r.data.baseUnit) return
  // 折标行展示的是折标量（kgce），其「计算单位」是因子分母，单独升格，不参与本项口径统计
  if (r.data.scaleFactor) return
  const def = T.findUnitDef(r.data.baseUnit)
  if (!def) { inconsistent.push('未登记的计算单位：' + r.data.baseUnit); return }
  dimOfUnit[r.data.unitDim] = r.data.unitDim
  if (!baseByUnit[def.dim]) baseByUnit[def.dim] = new Set()
  baseByUnit[def.dim].add(r.data.baseUnit)
})))
Object.keys(baseByUnit).forEach(k => { if (baseByUnit[k].size > 1) inconsistent.push(k + ':' + [...baseByUnit[k]].join('/')) })
console.log('  计算单位分布（量纲 → 实际写法）：' + Object.keys(baseByUnit).map(k => k + ' → ' + [...baseByUnit[k]].join('|')).join('  '))
check('同一量纲只有一种计算单位（电量族不得 MWh 与 kWh 并存）', inconsistent.length === 0, inconsistent)
check('电量类计算单位无「万」前缀残留', [...(baseByUnit['energy'] || [])].every(u => !/万/.test(u)), [...(baseByUnit['energy'] || [])])
check('质量类计算单位无「吨」写法残留', [...(baseByUnit['mass'] || [])].every(u => !/吨/.test(u)), [...(baseByUnit['mass'] || [])])
check('折标量按能量口径归并（不单列 tce 量纲）', Object.keys(baseByUnit).indexOf('tce') === -1, Object.keys(baseByUnit))

console.log('\n==== 结果：PASS ' + pass + ' / FAIL ' + fail.length + ' ====')
if (fail.length) console.log('失败：' + fail.join(' | '))
process.exit(fail.length ? 1 : 0)
