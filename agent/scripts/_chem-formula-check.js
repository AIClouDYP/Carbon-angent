/**
 * 化学式显示规范检查（只读）
 * ---------------------------------------------------------------------------
 * 规范：展示给人看的化学式一律使用下标写法 —— CO₂ / CO₂e / CH₄ / N₂O / SF₆ / NF₃ ...
 * 允许的例外（代码口径，不做修改）：
 *   1) 正则字面量 /.../ 内部（匹配用，必须保持 ASCII）
 *   2) normalize* 归一化函数（负责把 ASCII 输入转成下标）
 *   3) 生成的播种数据 *.generated.js 与 gwpLibrary.js 里的 source/tags 原文
 *   4) units.js 的单位映射表（第一列 ASCII 是输入别名）
 *
 * 用法： node scripts/_chem-formula-check.js
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..', 'src')
const SKIP_FILES = new Set(['gwpSeed.generated.js', 'units.js'])
// 这些文件里的 ASCII 化学式是匹配/归一化口径，保留
const SKIP_LINE = /normalizeUnitCode|normalizeGas|parseGasType|syncGasTypeFromUnit/

const PATTERNS = [
  [/CO2e/g, 'CO₂e'],
  [/CO2/g, 'CO₂'],
  [/CH4/g, 'CH₄'],
  [/N2O/g, 'N₂O'],
  [/SF6/g, 'SF₆'],
  [/NF3/g, 'NF₃'],
  [/CF4/g, 'CF₄'],
  [/C2F6/g, 'C₂F₆']
]

function walk(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name)
    const st = fs.statSync(full)
    if (st.isDirectory()) walk(full, out)
    else if (/\.(js|vue)$/.test(name)) out.push(full)
  }
  return out
}

/** 去掉注释与正则字面量，返回 {line, text} 列表，尽量减少误报 */
function stripNoise(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:\\])\/\/[^\n]*/g, (m, p1) => p1 + ' '.repeat(m.length - p1.length))
}

const results = []
for (const file of walk(ROOT)) {
  const name = path.basename(file)
  if (SKIP_FILES.has(name)) continue
  const raw = fs.readFileSync(file, 'utf8')
  const src = stripNoise(raw)
  src.split(/\r?\n/).forEach((line, i) => {
    if (SKIP_LINE.test(line)) return
    for (const [re, want] of PATTERNS) {
      const m = line.match(new RegExp(re.source, 'g'))
      if (m) {
        results.push({
          file: path.relative(ROOT, file),
          line: i + 1,
          found: m[0],
          want,
          text: line.trim().slice(0, 120)
        })
        break
      }
    }
  })
}

if (!results.length) {
  console.log('✓ 没有发现需要下标的 ASCII 化学式')
  process.exit(0)
}

const byFile = new Map()
for (const r of results) {
  if (!byFile.has(r.file)) byFile.set(r.file, [])
  byFile.get(r.file).push(r)
}
console.log(`发现 ${results.length} 处 ASCII 化学式（涉及 ${byFile.size} 个文件）：\n`)
for (const [file, list] of [...byFile.entries()].sort((a, b) => b[1].length - a[1].length)) {
  console.log(`▌ ${file}  (${list.length})`)
  for (const r of list) console.log(`  L${r.line}  ${r.found} → ${r.want}   | ${r.text}`)
  console.log('')
}
process.exitCode = 1
