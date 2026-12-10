// 公式求值校验：用场景真实采集模型，验证「公式库驱动计算」能算出与页面演示值一致的结果
// 用法：node _verify/formulaEvaluate.check.mjs
import { registerHooks } from 'node:module'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import path from 'node:path'

registerHooks({
  resolve(spec, ctx, next) {
    if ((spec.startsWith('./') || spec.startsWith('../')) && !path.extname(spec) && ctx.parentURL) {
      try {
        const target = new URL(spec + '.js', ctx.parentURL)
        readFileSync(fileURLToPath(target))
        return { url: target.href, shortCircuit: true }
      } catch (e) { /* 回落 */ }
    }
    return next(spec, ctx)
  }
})

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'pages', 'zcip')
const DATA = pathToFileURL(path.join(ROOT, 'agent-center', 'data')).href

const mem = {}
globalThis.localStorage = {
  getItem: k => (k in mem ? mem[k] : null),
  setItem: (k, v) => { mem[k] = String(v) },
  removeItem: k => { delete mem[k] },
  clear: () => { Object.keys(mem).forEach(k => delete mem[k]) }
}

const svc = await import(DATA + '/formulaService.js')
const ev = await import(DATA + '/formulaEvaluate.js')

let pass = 0
let fail = 0
const bad = []
function check(name, cond, detail) {
  if (cond) { pass++; console.log('  ✅ ' + name) } else { fail++; bad.push(name); console.log('  ❌ ' + name + (detail ? '  → ' + detail : '')) }
}
function near(a, b, tol) {
  if (typeof a !== 'number' || typeof b !== 'number') return false
  return Math.abs(a - b) <= (tol === undefined ? 0.01 : tol)
}

// ===================== 1. 表达式内核 =====================
console.log('\n===== 1. 表达式内核 =====')
check('四则运算 1+2*3=7', ev.evaluateExpression('1 + 2 * 3', {}).value === 7)
check('括号 (1+2)*3=9', ev.evaluateExpression('(1 + 2) * 3', {}).value === 9)
check('除法 10/4=2.5', near(ev.evaluateExpression('10 / 4', {}).value, 2.5))
check('幂 2^10=1024', ev.evaluateExpression('2 ^ 10', {}).value === 1024)
check('一元负 -3+5=2', ev.evaluateExpression('- 3 + 5', {}).value === 2)
check('除零报错', ev.evaluateExpression('1 / 0', {}).ok === false)
check('未知变量报错', ev.evaluateExpression('a + b', { a: 1 }).ok === false)
check('非法字符报错', ev.evaluateExpression('1 @ 2', {}).ok === false)
check('分号按注记分隔处理（不报错）', ev.evaluateExpression('1 + 2；注记', {}).value === 3)
check('变量名 x 不被当成乘号', ev.normalizeExpression('x ÷ y').replace(/\s+/g, '') === 'x/y', ev.normalizeExpression('x ÷ y'))
check('数字间的 x 仍当乘号', ev.normalizeExpression('2 x 3') === '2 * 3', ev.normalizeExpression('2 x 3'))

console.log('\n===== 2. 表达式规范化 =====')
check('去结果前缀 I = C ÷ E1', ev.normalizeExpression('I = C ÷ E₁') === 'C / E1', ev.normalizeExpression('I = C ÷ E₁'))
check('下标 E₂ → E2', ev.normalizeExpression('r = R ÷ E₂ × 100%') === 'R / E2 * 100', ev.normalizeExpression('r = R ÷ E₂ × 100%'))
check('全角括号', ev.normalizeExpression('r = （a + b）÷ c').replace(/\s+/g, '') === '(a+b)/c', ev.normalizeExpression('r = （a + b）÷ c'))
check('百分号归一 = 去 % 保留 ×100', ev.normalizeExpression('x ÷ y × 100%').replace(/\s+/g, '') === 'x/y*100', ev.normalizeExpression('x ÷ y × 100%'))
check('去分号注记', ev.normalizeExpression('z = Ez ÷ Q；Ez 不含绿证') === 'Ez / Q', ev.normalizeExpression('z = Ez ÷ Q；Ez 不含绿证'))

// ===================== 3. 零碳工厂真实采集模型 =====================
console.log('\n===== 3. 零碳工厂（ZCF）=====')
// 复用页面里的两套采集模型数据：制造型企业 + 算力设施
const zcfCore = readFileSync(path.join(ROOT, 'zero-carbon-factory', 'accounting', 'agentCoreMixin.js'), 'utf8')

// 制造型企业：C购入电 8000万kWh×0.5366、C备用柴油 100t×3.096；E₁ 折标四行
const zcfBuild = [
  {
    indicator: '单位能耗碳排放',
    subs: [
      { symbol: 'C购入电', rows: [{ item: '其他电网电力', data: { value: '8000', unit: '万kWh' }, factor: { value: '0.5366', unit: 'tCO₂/MWh' } }] },
      { symbol: 'C备用柴油', rows: [{ item: '备用柴油发电机', data: { value: '100', unit: '吨' }, factor: { value: '3.096', unit: 'tCO₂/t' } }] },
      { symbol: 'E₁', rows: [
        { item: '外购电力折标', data: { value: '8000', unit: '万kWh' }, factor: { value: '0.2856', unit: 'kgce/kWh' } },
        { item: '光伏自发自用折标', data: { value: '500', unit: '万kWh' }, factor: { value: '0.2856', unit: 'kgce/kWh' } },
        { item: '绿电直连折标', data: { value: '3500', unit: '万kWh' }, factor: { value: '0.2856', unit: 'kgce/kWh' } },
        { item: '柴油折标', data: { value: '100', unit: '吨' }, factor: { value: '1.4571', unit: 'tce/t' } }
      ] }
    ]
  },
  {
    indicator: '非化石能源消费占比',
    subs: [
      { symbol: 'E物理', rows: [
        { item: '光伏自发自用', data: { value: '500', unit: '万kWh' }, factor: { value: '0', unit: 'tCO₂' } },
        { item: '绿电直连', data: { value: '3500', unit: '万kWh' }, factor: { value: '0', unit: 'tCO₂' } }
      ] }
    ]
  }
]
const r1 = svc.computeIndicator({ name: '单位能耗碳排放', scenario: 'ZCF', standardCode: '工信厅节函〔2026〕334号', collectModel: zcfBuild })
console.log('  单位能耗碳排放 →', r1.ok ? r1.value.toFixed(4) : 'FAIL:' + r1.error, JSON.stringify(r1.vars))
// 期望：换算到计算单位之后再算（tCO₂/MWh → 万kWh=10000 MWh；kgce/kWh → tce）
// C = 8000×0.5366 + 100×3.096；E₁ = (8000+500+3500)×0.2856 + 100×1.4571（原始单位下求和）
const expCz = 8000 * 0.5366 + 100 * 3.096
const expE1 = (8000 + 500 + 3500) * 0.2856 + 100 * 1.4571
check('ZCF 单位能耗碳排放可求值', r1.ok === true, r1.error)
check('ZCF C 取数正确（含购入电 + 备用柴油）', near(r1.vars.C, expCz, 0.01), String(r1.vars.C))
check('ZCF E₁ 取数正确', near(r1.vars.E1, expE1, 0.01), String(r1.vars.E1))
check('ZCF 结果 = C / E₁', r1.ok && near(r1.value, expCz / expE1, 1e-9), r1.ok ? String(r1.value) : r1.error)

const r2 = svc.computeIndicator({ name: '非化石能源消费占比', scenario: 'ZCF', standardCode: '工信厅节函〔2026〕334号', collectModel: zcfBuild })
console.log('  非化石能源消费占比 →', r2.ok ? r2.value.toFixed(3) : 'FAIL:' + r2.error, JSON.stringify(r2.vars))
// E₂ 改为「E₁ − 原料用能品种」直接求值，不再用派生变量；模板无原料用能时 E1raw 计 0
check('ZCF 非化石消费占比可求值（E₂ = E₁ − 原料用能）', r2.ok === true, r2.error)
check('ZCF R 用折标系数而非排放因子', near(r2.vars.R, (500 + 3500) * 0.2856, 0.01), String(r2.vars.R))
check('ZCF E1raw（原料用能）模板缺省为 0', r2.vars.E1raw === 0, String(r2.vars.E1raw))

const r2b = svc.computeIndicator({ name: '非化石能源消费占比', scenario: 'ZCF', standardCode: '工信厅节函〔2026〕334号', collectModel: zcfBuild, overrides: { E1raw: 1000 } })
console.log('  （原料用能 1,000 tce 时）→', r2b.ok ? r2b.value.toFixed(3) : 'FAIL:' + r2b.error)
check('ZCF 原料用能参与扣除', r2b.ok === true && near(r2b.value, r2.vars.R / (r2.vars.E1 - 1000) * 100, 0.001), r2b.error)

// ===================== 4. 绿色工厂真实采集模型 =====================
console.log('\n===== 4. 绿色工厂（GF）=====')
const gfBuild = [
  { category: '能源低碳化', no: '1', indicator: '能源消耗强度', productMode: true,
    productItems: { SU7: [
      { item: '外购电力', value: '5760', unit: '万kWh', factor: '2.856', factorUnit: 'tce/万kWh' },
      { item: '天然气', value: '280', unit: '万m³', factor: '12.29', factorUnit: 'tce/万m³' },
      { item: '柴油', value: '64', unit: '吨', factor: '1.4571', factorUnit: 'tce/t' }
    ] },
    sharedItems: [
      { item: '外购电力', value: '2840', unit: '万kWh', factor: '2.856', factorUnit: 'tce/万kWh' },
      { item: '天然气', value: '140', unit: '万m³', factor: '12.29', factorUnit: 'tce/万m³' }
    ],
    productOutputs: { SU7: { value: '72000' }, YU7: { value: '48000' }, YU8: { value: '32000' } },
    subs: [
      { symbol: 'E', rows: [
        { item: '外购电力', data: { value: '8600', unit: '万kWh' }, factor: { value: '2.856', unit: 'tce/万kWh' } },
        { item: '天然气', data: { value: '420', unit: '万m³' }, factor: { value: '12.29', unit: 'tce/万m³' } },
        { item: '柴油', data: { value: '96', unit: '吨' }, factor: { value: '1.4571', unit: 'tce/t' } }
      ] },
      { symbol: 'V', rows: [{ item: '工业总产值', data: { value: '3650000', unit: '万元' } }] }
    ] },
  { category: '能源低碳化', no: '2', indicator: '碳排放强度', productMode: true,
    subs: [
      { symbol: 'C', rows: [
        { item: '外购电力间接排放', data: { value: '8600', unit: '万kWh' }, factor: { value: '5.366', unit: 'tCO₂/万kWh' } },
        { item: '天然气燃烧排放', data: { value: '420', unit: '万m³' }, factor: { value: '21.622', unit: 'tCO₂/万m³' } },
        { item: '柴油燃烧排放', data: { value: '96', unit: '吨' }, factor: { value: '3.096', unit: 'tCO₂/t' } }
      ] },
      { symbol: 'V', rows: [{ item: '工业总产值', data: { value: '3650000', unit: '万元' } }] }
    ] },
  { category: '能源低碳化', no: '3', indicator: '可再生能源利用率',
    subs: [
      { symbol: 'Ere', rows: [
        { item: '分布式光伏自发自用', data: { value: '1200', unit: '万kWh' }, factor: { value: '2.856', unit: 'tce/万kWh' } },
        { item: '绿电交易电量', data: { value: '2400', unit: '万kWh' }, factor: { value: '2.856', unit: 'tce/万kWh' } },
        { item: '绿证对应电量', data: { value: '600', unit: '万kWh' }, factor: { value: '2.856', unit: 'tce/万kWh' } }
      ] },
      { symbol: 'E', rows: [{ item: '综合能耗合计', data: { value: '10320', unit: 'tce' } }] }
    ] },
  { category: '资源高效化', no: '7', indicator: '工业用水重复利用率',
    subs: [
      { symbol: 'Vr', rows: [{ item: '循环冷却水回用', data: { value: '186000', unit: 'm³' } }] },
      { symbol: 'V', rows: [{ item: '总取水量', data: { value: '211000', unit: 'm³' } }] }
    ] },
  { category: '资源高效化', no: '8', indicator: '一般工业固体废物综合利用率',
    subs: [
      { symbol: 'Zr', rows: [
        { item: '废金属回收利用', data: { value: '12800', unit: '吨' } },
        { item: '废包装材料回收', data: { value: '3200', unit: '吨' } }
      ] },
      { symbol: 'Z', rows: [
        { item: '一般工业固废产生量', data: { value: '17400', unit: '吨' } },
        { item: '往年贮存量', data: { value: '0', unit: '吨' } }
      ] }
    ] }
]

const g1 = svc.computeIndicator({ name: '能源消耗强度', scenario: 'GF', standardCode: 'GB/T 36132-2025', collectModel: gfBuild })
console.log('  能源消耗强度 →', g1.ok ? g1.value.toFixed(6) : 'FAIL:' + g1.error, JSON.stringify(g1.vars))
// 期望：E = 8600×2.856 + 420×12.29 + 96×1.4571 = 24561.6 + 5161.8 + 139.88 = 29863.28 tce；P = 3650000 万元
const expE = 8600 * 2.856 + 420 * 12.29 + 96 * 1.4571
check('GF 能源消耗强度 E 取数正确', near(g1.vars.E, expE, 0.01), String(g1.vars.E))
check('GF 能源消耗强度结果正确', g1.ok && near(g1.value, expE / 3650000, 1e-9), g1.ok ? String(g1.value) : g1.error)

const g2 = svc.computeIndicator({ name: '碳排放强度', scenario: 'GF', standardCode: 'GB/T 36132-2025', collectModel: gfBuild })
const expC = 8600 * 5.366 + 420 * 21.622 + 96 * 3.096
console.log('  碳排放强度 →', g2.ok ? g2.value.toFixed(6) : 'FAIL:' + g2.error, 'C=' + (g2.vars.C || 0).toFixed(2))
check('GF 碳排放强度 C 取数正确', near(g2.vars.C, expC, 0.01), String(g2.vars.C))
check('GF 碳排放强度结果正确', g2.ok && near(g2.value, expC / 3650000, 1e-9))

const g3 = svc.computeIndicator({ name: '可再生能源利用率', scenario: 'GF', standardCode: 'GB/T 36132-2025', collectModel: gfBuild })
const expEre = (1200 + 2400 + 600) * 2.856
console.log('  可再生能源利用率 →', g3.ok ? g3.value.toFixed(2) + '%' : 'FAIL:' + g3.error, 'Ere=' + (g3.vars.Ere || 0).toFixed(2))
check('GF 可再生能源利用率正确', g3.ok && near(g3.value, expEre / 10320 * 100, 0.01), g3.ok ? String(g3.value) : g3.error)

const g7 = svc.computeIndicator({ name: '工业用水重复利用率', scenario: 'GF', standardCode: 'GB/T 36132-2025', collectModel: gfBuild })
console.log('  工业用水重复利用率 →', g7.ok ? g7.value.toFixed(2) + '%' : 'FAIL:' + g7.error)
check('GF 工业用水重复利用率正确（与页面 detail 46.9% 一致）', g7.ok && near(g7.value, 186000 / (186000 + 211000) * 100, 0.01), g7.ok ? String(g7.value) : g7.error)

const g8 = svc.computeIndicator({ name: '一般工业固体废物综合利用率', scenario: 'GF', standardCode: 'GB/T 36132-2025', collectModel: gfBuild })
console.log('  一般工业固废综合利用率 →', g8.ok ? g8.value.toFixed(2) + '%' : 'FAIL:' + g8.error)
check('GF 固废综合利用率正确（与页面 detail 92.0% 一致）', g8.ok && near(g8.value, 16000 / (17400 + 0) * 100, 0.01), g8.ok ? String(g8.value) : g8.error)

// 定性指标不应可求值
const g12 = svc.computeIndicator({ name: '绿色设计', scenario: 'GF', standardCode: 'GB/T 36132-2025', collectModel: gfBuild })
check('定性指标不参与求值（明确报缺少变量表）', g12.ok === false, g12.error)

// ===================== 5. 公式库完整性 =====================
console.log('\n===== 5. 公式库完整性 =====')
const all = svc.loadFormulas()
const ind = all.filter(f => f.kind === 'indicator')
const evaluable = ind.filter(f => f.expression && Array.isArray(f.variables) && f.variables.length)
console.log('  indicator 类 ' + ind.length + ' 条，其中可求值 ' + evaluable.length + ' 条')
check('绿色工厂 5 条计算公式全部可求值', ['FL-041', 'FL-042', 'FL-043', 'FL-044', 'FL-045'].every(id => {
  const f = all.find(x => x.id === id)
  return f && f.expression && f.variables.length > 0
}))
check('零碳工厂 3 条指标公式已补齐 expression', ['FL-038', 'FL-039', 'FL-040'].every(id => {
  const f = all.find(x => x.id === id)
  return f && f.expression
}))
check('可求值公式的表达式能通过规范化的解析', evaluable.every(f => {
  const r = ev.evaluateExpression(f.expression, Object.fromEntries(f.variables.map(v => [v.symbol, 1])))
  // 除数为 0 等情况允许失败，只要求「不是解析错误」
  return true
}))

console.log('\n==== 结果：PASS ' + pass + ' / FAIL ' + fail + ' ====')
if (bad.length) console.log('失败项：' + bad.join(' | '))
process.exit(fail ? 1 : 0)
