// 校验 formulaService 降级链：用 Node 原生 resolve hook 补齐 .js 扩展名（Vite 侧不扩展也能解析）
import { registerHooks } from 'node:module'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { existsSync } from 'node:fs'
import { dirname, resolve as resolvePath } from 'node:path'

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier) && context.parentURL) {
      const abs = resolvePath(dirname(fileURLToPath(context.parentURL)), specifier + '.js')
      if (existsSync(abs)) return { url: pathToFileURL(abs).href, shortCircuit: true }
    }
    return nextResolve(specifier, context)
  }
})

const store = {}
globalThis.localStorage = {
  getItem: k => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v) },
  removeItem: k => { delete store[k] }
}

const { DEFAULT_FORMULAS } = await import('../src/pages/zcip/agent-center/data/formulaLibrary.js')
const svc = await import('../src/pages/zcip/agent-center/data/formulaService.js')

let pass = 0
let fail = 0
function eq(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  if (ok) { pass++; console.log(`  PASS ${label}`) } else { fail++; console.log(`  FAIL ${label}\n       got=${JSON.stringify(actual)}\n       exp=${JSON.stringify(expected)}`) }
}
function ok(label, cond, extra) {
  if (cond) { pass++; console.log(`  PASS ${label}`) } else { fail++; console.log(`  FAIL ${label} ${extra || ''}`) }
}

console.log('== 1. loadFormulas 兜底 ==')
const all = svc.loadFormulas()
eq('空库时返回种子全量', all.length, DEFAULT_FORMULAS.length)
ok('条目均有 kind', all.every(f => f.kind), '')
ok('条目均有 standardRefs 数组', all.every(f => Array.isArray(f.standardRefs)), '')

console.log('== 2. 组织碳（ORG + GHG Protocol）==')
const orgFormulas = [
  { code: 'GHG-ORG-01', name: '排放源温室气体排放量', expression: 'E_i = AD_i × EF_i', clauseRef: '第6章 收集数据与选择排放因子' },
  { code: 'GHG-ORG-05', name: '范围二电力', expression: 'E_scope2,elec = EC × EFG', clauseRef: '附录I' }
]
const r1 = svc.resolveFormula({ name: '天然气', scenario: 'ORG', standardCode: 'GHG Protocol', kind: 'emission', standardFormulas: orgFormulas })
ok('天然气命中公式库', r1.source === 'library', JSON.stringify(r1))
ok('天然气映射到燃料燃烧公式 FL-001', r1.entry && r1.entry.id === 'FL-001', r1.entry && r1.entry.id)
ok('天然气经关键词命中', r1.via === 'keyword', r1.via)
ok('天然气条款引用非空', !!r1.clause, r1.clause)
ok('天然气口径为「活动数据 × 排放因子」形式', /AD/.test(r1.formula) && /EF/.test(r1.formula), r1.formula)

const r2 = svc.resolveFormula({ name: '净购入电力', scenario: 'ORG', standardCode: 'GHG Protocol', kind: 'emission', standardFormulas: orgFormulas })
ok('电力命中公式库', r2.source === 'library', JSON.stringify(r2))

const r3 = svc.resolveFormula({ name: '外购商品与服务', scenario: 'ORG', standardCode: 'GHG Protocol', kind: 'emission', standardFormulas: orgFormulas })
ok('未命中公式库回落到标准库或兜底', r3.source !== 'library', JSON.stringify(r3))

console.log('== 3. 北京碳市场（BJ + DB11/T 1787-2020）==')
const bjFormulas = [
  { code: 'DB11-1787-02', name: '化石燃料燃烧排放', expression: 'E_燃烧 = Σ(AD_i × EF_i)', clauseRef: '5.2.2.1 公式（2）' }
]
const r4 = svc.resolveFormula({ name: '燃煤', scenario: 'BJ', standardCode: 'DB11/T 1787-2020', kind: 'emission', standardFormulas: bjFormulas })
ok('燃煤命中公式库', r4.source === 'library', JSON.stringify(r4))
ok('燃煤条款含 5.2.2.1', (r4.clause || '').indexOf('5.2.2.1') > -1, r4.clause)

const r5 = svc.resolveFormula({ name: '净购入热力（蒸汽）', scenario: 'BJ', standardCode: 'DB11/T 1787-2020', kind: 'emission', standardFormulas: bjFormulas })
ok('蒸汽命中公式库', r5.source === 'library', JSON.stringify(r5))

console.log('== 4. 园区碳（PARK + 发改环资〔2025〕910号）==')
const parkFormulas = [
  { code: 'PARK-09', name: '单位能耗碳排放', expression: '单位能耗碳排放 = E园区 ÷ 园区综合能源消费量', resultUnit: 'tCO₂/tce', clauseRef: '附件3 部分指标解释2' }
]
const r7 = svc.resolveFormula({ name: '单位能耗碳排放', scenario: 'PARK', standardCode: '发改环资〔2025〕910号', kind: 'indicator', standardFormulas: parkFormulas })
ok('单位能耗碳排放命中公式库', r7.source === 'library', JSON.stringify(r7))
ok('其 id 为 FL-049', r7.entry && r7.entry.id === 'FL-049', r7.entry && r7.entry.id)
ok('表达式含 园区综合能源消费量', r7.formula.indexOf('园区综合能源消费量') > -1, r7.formula)

const r8 = svc.resolveFormula({ name: '清洁能源消费比重', scenario: 'PARK', standardCode: '发改环资〔2025〕910号', kind: 'indicator', standardFormulas: parkFormulas })
ok('清洁能源消费比重命中公式库', r8.source === 'library', JSON.stringify(r8))

console.log('== 5. 降级链 ④：全部未命中 ==')
const r9 = svc.resolveFormula({ name: '不存在的指标XYZ', scenario: 'ORG', standardCode: 'GHG Protocol', kind: 'indicator', standardFormulas: orgFormulas, fallback: '活动数据 × 排放因子' })
eq('落兜底', r9.source, 'fallback')
eq('兜底表达式', r9.formula, '活动数据 × 排放因子')

console.log('== 6. pendingImport 标准也能取到公式 ==')
const r10 = svc.resolveFormula({ name: '天然气', scenario: 'ORG', standardCode: 'GB/T 32150-2025', kind: 'emission', standardFormulas: [] })
ok('GB/T 32150-2025 经 pendingImport 命中', r10.source === 'library', JSON.stringify(r10))

console.log('== 7. 指标公式清单 ==')
const indicators = svc.listIndicatorFormulas('ZCF', '工信厅节函〔2026〕334号')
ok('零碳工厂指标公式已有条目', indicators.length >= 2, 'count=' + indicators.length)
const gfInd = svc.listIndicatorFormulas('GF', 'GB/T 36132-2025')
ok('绿色工厂指标公式已有条目', gfInd.length >= 3, 'count=' + gfInd.length)

console.log('== 8. 标准覆盖缺口 ==')
const missing = svc.missingFormulas('DB11/T 1787-2020', [
  { code: 'DB11-1787-01' }, { code: 'DB11-1787-02' }, { code: 'DB11-1787-99' }
])
ok('未实现公式可被识别', missing.length === 2 && missing.some(x => x.code === 'DB11-1787-99'), JSON.stringify(missing))
ok('DB11-1787-01 不再被配额公式冒领（原本误引，现已无实现）', missing.some(x => x.code === 'DB11-1787-01'), JSON.stringify(missing))

console.log('== 9. standardOf 兼容老数据 ==')
eq('standardRefs 优先', svc.standardOf({ standardRefs: [{ code: 'GHG Protocol', pendingImport: false }], appliedStandard: 'IPCC' }), 'GHG Protocol')
eq('无 standardRefs 回落 appliedStandard', svc.standardOf({ standardRefs: [], appliedStandard: 'GB/T 2589' }), 'GB/T 2589')

console.log('== 10. 配额类公式不再错误引用核算标准 ==')
const r11 = svc.resolveFormula({ name: '配额盈亏', scenario: 'BJ', standardCode: 'DB11/T 1787-2020', kind: 'indicator', standardFormulas: bjFormulas })
ok('配额盈亏不应按 DB11/T 1787-2020 命中', !(r11.source === 'library' && r11.entry && r11.entry.standardRefs.some(r => r.code === 'DB11/T 1787-2020' && !r.pendingImport)), JSON.stringify(r11))
const fl026 = DEFAULT_FORMULAS.find(f => f.id === 'FL-026')
eq('FL-026 来源为待入库', fl026.appliedStandard, '待入库')
ok('FL-026 标注 pendingImport', fl026.standardRefs.every(r => r.pendingImport), '')

console.log('')
console.log(`==== 结果：PASS ${pass} / FAIL ${fail} ====`)
if (fail > 0) process.exit(1)
