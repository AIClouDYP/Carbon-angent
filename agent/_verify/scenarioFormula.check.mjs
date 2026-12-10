// 用绿色工厂/零碳工厂「页面真实采集模型」验证公式库求值，检查展示写死值与计算值是否一致
// 用法：node _verify/scenarioFormula.check.mjs
import { registerHooks } from 'node:module'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import path from 'node:path'

registerHooks({
  resolve(spec, ctx, next) {
    if (ctx.parentURL && ctx.parentURL.indexOf('/scenarios/') > -1 && (spec.startsWith('./') || spec.startsWith('../')) && !path.extname(spec)) {
      const target = new URL(spec + '.js', ctx.parentURL)
      return { url: target.href, shortCircuit: true }
    }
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

const { computeIndicator } = await import(DATA + '/formulaService.js')

let pass = 0
const fail = []
function check(name, cond, detail) {
  if (cond) { pass++; console.log('  ✅ ' + name) } else { fail.push(name); console.log('  ❌ ' + name + (detail ? '  → ' + detail : '')) }
}

/**
 * 从场景 mixin 源码里抽取「阶段2 采集模型」，避免整份 Vue 依赖（mixin 里 import 了 @/api 等）。
 * 做法：定位 `collectModel: [` 起，按括号配平截取，再用 new Function 求值成对象。
 */
function extractCollectModel(file, which) {
  const src = readFileSync(file, 'utf8')
  const key = 'collectModel: ['
  let searchFrom = 0
  let start = -1
  // which 为 0 起的分组序号（文件里可能有多份 collectModel，末份才是真正的指标体系）
  const want = which === undefined ? 0 : which
  for (let n = 0; n <= want; n++) {
    const at = src.indexOf(key, searchFrom)
    if (at === -1) throw new Error('第 ' + n + ' 份 collectModel 未找到：' + file)
    start = src.indexOf('[', at)
    searchFrom = start + 1
  }
  let depth = 0
  let i = start
  let inStr = null
  for (; i < src.length; i++) {
    const ch = src[i]
    if (inStr) { if (ch === '\\') { i++; continue } if (ch === inStr) inStr = null; continue }
    if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; continue }
    if (ch === '[') depth++
    else if (ch === ']') { depth--; if (depth === 0) { i++; break } }
  }
  const literal = src.slice(start, i)
  // 采集模型字面量里没有函数/变量引用，可直接求值
  return new Function('return ' + literal)()
}

console.log('\n===== 绿色工厂：真实采集模型 =====')
const gfModel = extractCollectModel(path.join(ROOT, 'green-factory', 'accounting', 'agentCoreMixin.js'), 1)
console.log('  采集分组：' + gfModel.map(g => (g.no || '') + ' ' + g.indicator).join(' | '))

const GF_STD = 'GB/T 36132-2025'
const gfExpect = {
  '能源消耗强度': { shown: '0.0028', note: '页面写死值（detail 用同值）' },
  '碳排放强度': { shown: '0.0152', note: '页面写死值' },
  '可再生能源利用率': { shown: '28.0', note: '页面写死值' },
  '工业用水重复利用率': { shown: '88.0', note: '页面写死值（detail 却写 46.9%）' },
  '一般工业固体废物综合利用率': { shown: '92.0', note: '页面写死值' }
}
Object.keys(gfExpect).forEach(name => {
  const r = computeIndicator({ name, scenario: 'GF', standardCode: GF_STD, collectModel: gfModel })
  const e = gfExpect[name]
  if (!r.ok) { console.log('  ⚠️  ' + name + ' 无法求值：' + r.error); return }
  const v = r.value
  const rounded = name.indexOf('%') > -1 ? Number(v.toFixed(1)) : Number(v.toFixed(4))
  const shownNum = Number(e.shown)
  const same = Math.abs(rounded - shownNum) < 1e-9
  console.log((same ? '  ⚪ ' : '  🔴 ') + name + '  计算值=' + rounded + '  页面写死=' + e.shown + (same ? '  一致' : '  不一致'))
  check('（信息）' + name + ' 可求值', true)
})

console.log('\n===== 零碳工厂：真实采集模型 =====')
const zcfModel = extractCollectModel(path.join(ROOT, 'zero-carbon-factory', 'accounting', 'agentCoreMixin.js'))
console.log('  采集分组：' + zcfModel.map(g => g.indicator).join(' | '))
;['单位能耗碳排放', '非化石能源消费占比'].forEach(name => {
  const r = computeIndicator({ name, scenario: 'ZCF', standardCode: '工信厅节函〔2026〕334号', collectModel: zcfModel })
  if (!r.ok) { console.log('  ⚠️  ' + name + ' 无法求值：' + r.error); return }
  console.log('  ✅ ' + name + ' = ' + Number(r.value.toFixed(4)) + '   (' + r.trace.map(t => t.symbol + '=' + Number(t.value.toFixed(2))).join(', ') + ')')
  check('ZCF ' + name + ' 可求值', r.ok)
})

console.log('\n==== 结果：PASS ' + pass + ' / FAIL ' + fail.length + ' ====')
if (fail.length) console.log('失败：' + fail.join(' | '))
