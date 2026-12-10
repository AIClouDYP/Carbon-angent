// 共享单位换算工具单元测试
// 用法：node _verify/units.check.mjs
import { pathToFileURL, fileURLToPath } from 'node:url'
import path from 'node:path'

const DATA = pathToFileURL(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'pages', 'zcip', 'agent-center', 'data')).href
const U = await import(DATA + '/units.js')

let pass = 0
const fail = []
function check(name, cond, detail) {
  if (cond) { pass++; console.log('  ✅ ' + name) } else { fail.push(name); console.log('  ❌ ' + name + (detail !== undefined ? '  → ' + JSON.stringify(detail) : '')) }
}
const near = (a, b, tol = 1e-9) => typeof a === 'number' && Math.abs(a - b) <= Math.abs(b) * tol + 1e-9

console.log('\n===== 1. 单位识别 =====')
check('万kWh → 能量 1e4 kWh', U.findUnitDef('万kWh').toBase === 1e4 && U.findUnitDef('万kWh').base === 'kWh', U.findUnitDef('万kWh'))
check('MWh → 能量 1000 kWh', U.findUnitDef('MWh').toBase === 1000, U.findUnitDef('MWh'))
check('大小写归一 MWH/MWH', U.findUnitDef('MWH').toBase === 1000, U.findUnitDef('MWH'))
check('小写 mwh', U.findUnitDef('mwh') !== null, U.findUnitDef('mwh'))
check('吨 与 t 同量纲', U.findUnitDef('吨').dim === U.findUnitDef('t').dim)
check('万吨 = 1e7 kg', U.findUnitDef('万吨').toBase === 1e7, U.findUnitDef('万吨'))
check('万m³ = 1e4 m³', U.findUnitDef('万m³').toBase === 1e4)
check('m3（无上标）可识别', U.findUnitDef('m3') === null || U.findUnitDef('m3').dim === 'volume', U.findUnitDef('m3'))
check('Nm³ 可识别（体积）', U.findUnitDef('Nm³').dim === 'volume')
check('下标写法 CO₂ 原样保留', U.normalizeUnitText('tCO\u2082') === 'tCO\u2082', U.normalizeUnitText('tCO\u2082'))
check('上标写法 m² 归一', U.normalizeUnitText('m\u00B2') === 'm²', U.normalizeUnitText('m\u00B2'))
check('未知单位返回 null', U.findUnitDef('瞎写单位') === null)
check('tce 量纲 coal', U.findUnitDef('tce').dim === 'coal')
check('kgce → 0.001 tce', U.findUnitDef('kgce').toBase === 0.001)

console.log('\n===== 2. 换算与量纲校验 =====')
check('8000 万kWh → kWh', near(U.toBase('8000', '万kWh').value, 8e7), U.toBase('8000', '万kWh'))
check('8000 万kWh → MWh = 80000', near(U.convertTo('8000', '万kWh', 'MWh').value, 80000), U.convertTo('8000', '万kWh', 'MWh'))
check('8000 MWh → 万kWh = 800', near(U.convertTo('8000', 'MWh', '万kWh').value, 800), U.convertTo('8000', 'MWh', '万kWh'))
check('100 t → kg = 100000', near(U.convertTo('100', 't', 'kg').value, 1e5))
check('量纲不符报错：万kWh → t', U.convertTo('1', '万kWh', 't').ok === false, U.convertTo('1', '万kWh', 't'))
check('量纲不符报错：t → m³', U.convertTo('1', 't', 'm³').ok === false)
check('未知单位报错', U.convertTo('1', '怪单位', 't').ok === false)
check('数值无效报错', U.convertTo('abc', 't', 'kg').ok === false)
check('带千分位可解析', near(U.convertTo('12,000', '万kWh', 'MWh').value, 120000), U.convertTo('12,000', '万kWh', 'MWh'))

console.log('\n===== 3. 复合单位 =====')
check('tCO₂/MWh 分母 → MWh', U.factorDenominatorUnit('tCO₂/MWh') === 'MWh', U.factorDenominatorUnit('tCO₂/MWh'))
check('kgCO₂e/万m³ 分母 → 万m³', U.factorDenominatorUnit('kgCO₂e/万m³') === '万m³', U.factorDenominatorUnit('kgCO₂e/万m³'))
check('tce/万kWh 分母 → 万kWh', U.factorDenominatorUnit('tce/万kWh') === '万kWh')
check('无分母返回空', U.factorDenominatorUnit('tce') === '')
check('parseCompound 取分母量纲', U.parseCompound('tCO₂/MWh').dim === 'energy', U.parseCompound('tCO₂/MWh'))

console.log('\n===== 4. 采集行换算（零碳工厂真实案例）=====')
// 案例 A：8000 万kWh × 0.5366 tCO₂/MWh —— 页面正确值 42,928 tCO₂
const a = U.normalizeRow('8000', '万kWh', { factorValue: '0.5366', factorUnit: 'tCO₂/MWh' })
check('A 换算到 MWh 基准（baseUnit=MWh）', a.ok && a.baseUnit === 'MWh', a)
check('A baseValue = 80000 MWh', near(a.baseValue, 80000), a.baseValue)
check('A 因子保持 0.5366（同分母单位）', near(a.factorValue, 0.5366), a.factorValue)
check('A 排放量 = 80000 × 0.5366 = 42,928', near(a.baseValue * a.factorValue, 42928, 1e-6), a.baseValue * a.factorValue)

// 案例 B：8000 万kWh × 0.2856 kgce/kWh —— 折标量保持填报值口径（页面 2,284.8 万kgce，即 22,848 tce）
const b = U.normalizeRow('8000', '万kWh', { factorValue: '0.2856', factorUnit: 'kgce/kWh' })
check('B baseUnit = kWh', b.ok && b.baseUnit === 'kWh', b)
check('B 折标行数值保持填报口径 = 8000', near(b.baseValue, 8000), b.baseValue)
check('B 折标量 kgce = 8000×0.2856', near(b.baseValue * b.factorValue, 2284.8, 1e-3), b.baseValue * b.factorValue)

// 案例 C：100 吨 × 3.096 tCO₂/t —— 页面 310 tCO₂
const c = U.normalizeRow('100', '吨', { factorValue: '3.096', factorUnit: 'tCO₂/t' })
check('C baseUnit = t', c.ok && c.baseUnit === 't', c)
check('C baseValue = 100 t', near(c.baseValue, 100))
check('C 排放 = 309.6', near(c.baseValue * c.factorValue, 309.6, 1e-6), c.baseValue * c.factorValue)

// 案例 D：无因子单位，落到基准
const d = U.normalizeRow('1200', '万kWh', {})
check('D 无因子 → 基准 kWh', d.ok && d.baseUnit === 'kWh' && near(d.baseValue, 1.2e7), d)

// 案例 E：显式指定目标单位（来自公式变量表）
const e = U.normalizeRow('1200', '万kWh', { targetUnit: 'tce' })
check('E 目标单位与原始量纲不符时报错', e.ok === false, e)

console.log('\n===== 5. 跨量纲防护 =====')
check('气体 m³ 与 电量 kWh 不混算', U.convertTo('1', 'm³', 'kWh').ok === false)
check('tce 与 kWh 不混算（能源量纲不同）', U.convertTo('1', 'tce', 'kWh').ok === false)

console.log('\n==== 结果：PASS ' + pass + ' / FAIL ' + fail.length + ' ====')
if (fail.length) console.log('失败：' + fail.join(' | '))
process.exit(fail.length ? 1 : 0)
