// 组织碳：阶段4（采集收尾）与阶段6（校验补充后）的单位统一 + 重算 回归
// 用法：node _verify/orgStage46.check.mjs
import { registerHooks } from 'node:module'
import path from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA = pathToFileURL(path.join(ROOT, 'src', 'pages', 'zcip', 'agent-center', 'data')).href
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.js', ctx)
    if (spec.startsWith('@/pages/zcip/agent-center/data/')) return next(DATA + spec.slice('@/pages/zcip/agent-center/data'.length) + '.js', ctx)
    return next(spec, ctx)
  }
})
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} }

const { unifyOrgModel, calcOrgEmissions } = await import(pathToFileURL(path.join(ROOT, 'src/pages/zcip/org-accounting/accounting/orgUnitBasis.js')).href)

let pass = 0
const fail = []
const ok = (name, cond, extra) => { if (cond) pass++; else fail.push(name + (extra ? ' → ' + extra : '')) }

const mkUnit = (name, ad, adUnit, ef, efUnit) => ({
  name, params: [{ key: 'AD', label: '活动数据', value: ad, unit: adUnit, source: '能源台账' }, { key: 'EF', label: '排放因子', value: ef, unit: efUnit }]
})
const model = [
  { key: 'scope1', title: '范围1 · 直接排放', processes: [
    { name: '天然气燃烧', code: 'S1-GAS', formula: 'AD × EF', units: [mkUnit('天然气', '1200', '万Nm3', '21.62', 'tCO2/万Nm3')] },
    { name: '备用柴油', code: 'S1-DIE', units: [mkUnit('备用柴油', '30', '吨', '3.16', 'tCO₂/t')] }
  ] },
  { key: 'scope2', title: '范围2 · 外购能源', processes: [
    { name: '外购电力', code: 'S2-ELEC', units: [mkUnit('主厂区用电', '800', '万kWh', '0.5366', 'tCO₂/MWh')] }
  ] },
  { key: 'scope3', title: '范围3 · 价值链', processes: [
    { name: '员工通勤', code: 'S3-COM', units: [mkUnit('班车', '', '', '', '')] }
  ] }
]
const adOf = (si, pi, ui) => model[si].processes[pi].units[ui].params[0]
const efOf = (si, pi, ui) => model[si].processes[pi].units[ui].params[1]
const busUnit = model[2].processes[0].units[0]

// ---------- 阶段4 ----------
const s4 = unifyOrgModel(model, { basis: 'factor', phase: 4 })
ok('阶段4 有效行全部登记（3 条有效 + 1 条空白）', s4.rows === 4 && s4.converted === 1 && s4.skipped === 2 && s4.blank === 1 && s4.failed === 0, JSON.stringify(s4))
ok('1200万Nm3 与因子同分母 → 原样保留', adOf(0, 0, 0).baseValue === 1200 && /^万Nm/.test(adOf(0, 0, 0).baseUnit), JSON.stringify(adOf(0, 0, 0)))
ok('800万kWh → 8000 MWh', adOf(1, 0, 0).baseValue === 8000 && adOf(1, 0, 0).baseUnit === 'MWh', JSON.stringify(adOf(1, 0, 0)))
ok('30吨 → 30 t（按因子分母 t，不做无谓折算）', adOf(0, 1, 0).baseValue === 30 && adOf(0, 1, 0).baseUnit === 't', JSON.stringify(adOf(0, 1, 0)))
ok('原始值留痕（审计溯源）', adOf(0, 1, 0).rawValue === '30' && adOf(0, 1, 0).rawUnit === '吨')
ok('空数据行不报错', s4.failed === 0 && s4.blank >= 1 && s4.issues.length === 0, JSON.stringify(s4.issues))
const s4b = unifyOrgModel(model, { basis: 'factor', phase: 4 })
ok('阶段4 重复执行幂等', s4b.converted === s4.converted && adOf(1, 0, 0).baseValue === 8000, JSON.stringify(s4b))

const c4 = calcOrgEmissions(model, { scenario: 'ORG', standardCode: 'GB/T 32150-2015', field: 'previewEmission', phase: 4 })
const e4 = 1200 * 21.62 + 30 * 3.16 + 8000 * 0.5366
ok('阶段4 试算合计', Math.abs(c4.total - e4) < 1e-6, c4.total + ' vs ' + e4)
ok('试算写 previewEmission', Math.abs(model[1].processes[0].units[0].previewEmission.value - 4292.8) < 1e-6)
ok('试算不写正式 emission', model[1].processes[0].units[0].emission === undefined)
ok('空数据行计为未齐，不污染合计', c4.notAvailable === 1 && c4.issues.length === 0 && c4.computed === 3, JSON.stringify(c4))
// ---------- 阶段6 补充数据回填（复刻 agentChatMixin.applyValidationToCollect 的匹配器）----------
const norm = v => String(v || '').replace(/\s+/g, '').toLowerCase()
const sameStage = (stage, item) => !item.stageKey || item.stageKey === stage.key ||
  norm(item.stageName) === norm(stage.title) || norm(item.stageKey) === norm(stage.title)
const sameProc = (proc, item) => {
  if (!item.process && !item.processName) return true
  const targets = [norm(item.process), norm(item.processName)].filter(Boolean)
  const current = [norm(proc.name), norm(proc.code), norm(proc.skillCandidateId)].filter(Boolean)
  return targets.some(t => current.some(c => c === t || c.indexOf(t) >= 0 || t.indexOf(c) >= 0))
}
// 计量单元名与排放源名不一致是常态：单元名匹配不上时退回到「排放源下唯一的计量单元」
const sameUnit = (unit, proc, item) => {
  if (!item.unitName) return (proc.units || []).length <= 1
  const t = norm(item.unitName); const c = norm(unit.name)
  return c === t || c.indexOf(t) >= 0 || t.indexOf(c) >= 0 || (proc.units || []).length === 1
}
function applyValidationToCollect(ms, items) {
  let filled = 0
  ms.forEach(stage => stage.processes.forEach(proc => proc.units.forEach(unit => items.forEach(item => {
    if (!item || !sameStage(stage, item) || !sameProc(proc, item) || !sameUnit(unit, proc, item)) return
    if (item.status === 'skipped') return
    const v = item.value !== undefined && item.value !== '' ? item.value
      : (item.currentValue !== undefined && item.currentValue !== '' ? item.currentValue : item.recommended)
    if (v === undefined || v === '') return
    const p = (unit.params || []).find(x => x.key === item.paramKey)
    if (!p || String(p.value) === String(v)) return
    p.value = v
    delete p.rawValue; delete p.rawUnit; delete p.baseValue; delete p.baseUnit
    filled++
  }))))
  return filled
}
const items = [
  { id: 'val-1', stageKey: 'scope1', stageName: '范围1 · 直接排放', process: '备用柴油', unitName: '备用柴油', paramKey: 'AD', value: '40', status: 'missing' },
  { id: 'val-2', stageKey: 'scope2', stageName: '范围2 · 外购能源', process: '外购电力', unitName: '外购电力', paramKey: 'AD', value: '900', status: 'missing' },
  { id: 'val-3', stageKey: 'scope3', stageName: '范围3 · 价值链', process: '员工通勤', unitName: '员工通勤', paramKey: 'AD', value: '1200', status: 'missing' }
]
const filled = applyValidationToCollect(model, items)
ok('补充值落到外购电力（录入单位 MWh，旧原始单位 万kWh 随之失效）', adOf(1, 0, 0).value === '900' && adOf(1, 0, 0).unit === 'MWh' && adOf(1, 0, 0).rawValue === undefined, JSON.stringify(adOf(1, 0, 0)))
// 与 agentChatMixin 一致：只改 value，随后由阶段6 统一把 rawValue 重新登记为 40
const s6 = unifyOrgModel(model, { basis: 'factor', phase: 6 })
ok('三条补充值都能回到采集行（单元名不一致时退回排放源唯一单元）', filled === 3, String(filled))
ok('补充值未串行改写天然气', adOf(0, 0, 0).value === 1200)
ok('补充值落到备用柴油', adOf(0, 1, 0).value === 40)
// 复核一：阶段4 预览里没报过错的空行，确实是「数据未齐」而不是「单位/因子错」
// （复核二：validateOrgData 阶段的空数据行由校验项处理，不在这里重复报错）
ok('阶段6 重新登记原始值', adOf(0, 1, 0).rawValue === '40' && adOf(0, 1, 0).baseValue === 40, JSON.stringify(adOf(0, 1, 0)))

// 班车补上单位与因子（= 校验项把缺失单位/因子补齐）
busUnit.params[0].unit = '万km'
busUnit.params[0].value = 12000
busUnit.params[1].value = '0.075'
busUnit.params[1].unit = 'tCO₂/km'

// ---------- 阶段6 重算 ----------
const s6b = unifyOrgModel(model, { basis: 'factor', phase: 6 })
ok('阶段6 重新统一成功', s6b.failed === 0, JSON.stringify(s6b))
ok('阶段6 补充值重新登记（900 按阶段6 录入单位 MWh 登记）', adOf(1, 0, 0).baseValue === 900 && adOf(1, 0, 0).rawValue === '900' && adOf(1, 0, 0).rawUnit === 'MWh', JSON.stringify(adOf(1, 0, 0)))
ok('万km 可识别并统一（12000 万km = 1.2 亿 km，按因子分母 km 折算）', adOf(2, 0, 0).baseValue === 120000000 && adOf(2, 0, 0).baseUnit === 'km', JSON.stringify(adOf(2, 0, 0)))
ok('电力补充值按阶段6 录入口径登记（900 MWh）', adOf(1, 0, 0).baseValue === 900 && adOf(1, 0, 0).baseUnit === 'MWh', JSON.stringify(adOf(1, 0, 0)))
const c6 = calcOrgEmissions(model, { scenario: 'ORG', standardCode: 'GB/T 32150-2015', field: 'emission', phase: 6 })
const e6 = Math.round((1200 * 21.62 + 40 * 3.16 + 900 * 0.5366 + 120000000 * 0.075) * 1e6) / 1e6
ok('阶段6 合计随补充值变化', Math.abs(c6.total - e6) < 1e-2, c6.total + ' vs ' + e6)
ok('阶段6 写入正式 emission', Math.abs(model[0].processes[1].units[0].emission.value - 126.4) < 1e-6, JSON.stringify(model[0].processes[1].units[0].emission))
ok('阶段6 全部可算、无报错', c6.notAvailable === 0 && c6.issues.length === 0 && c6.computed === 4, JSON.stringify(c6))

// 写回字段后，emissionTreeData / procEmission 读 parseFloat(u.emission) 能拿到数字
const treeTotal = model.reduce((sum, st) => sum + st.processes.reduce((s, p) => s + p.units.reduce((a, u) => a + (parseFloat(u.emission && u.emission.value !== undefined ? u.emission.value : u.emission) || 0), 0), 0), 0)
ok('阶段七汇总与重算合计一致', Math.abs(treeTotal - c6.total) < 1e-6, treeTotal + ' vs ' + c6.total)

// ---------- 异常口径 ----------
const bad = [{ key: 'x', title: 'X', processes: [{ name: '比', units: [mkUnit('比', '10', 'MJ', '2', 'tCO₂/t')] }] }]
const cb = calcOrgEmissions(bad, { scenario: 'ORG', field: 'emission', phase: 6 })
ok('量纲错配被拦截并给出原因', cb.issues.length === 1 && /量纲|无法/.test(cb.issues[0].error), JSON.stringify(cb.issues))

console.log('\n==== 结果：PASS ' + pass + ' / FAIL ' + fail.length + ' ====')
fail.forEach(f => console.log('❌ ' + f))
process.exit(fail.length ? 1 : 0)
