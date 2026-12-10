/**
 * .vue 模板标签深度校验（找闭合不匹配 / 多余标签）
 * 用法： node scripts/_tpl-check.js <file.vue> [--around=行号]
 */
const fs = require('fs')
const file = process.argv[2]
const aroundArg = process.argv.find(a => a.startsWith('--around='))
const around = aroundArg ? parseInt(aroundArg.split('=')[1], 10) : 0

const src = fs.readFileSync(file, 'utf8')
const tplEnd = src.search(/\n<script[\s>]/)
const tpl = tplEnd > 0 ? src.slice(0, tplEnd) : src

const VOID = new Set(['img', 'input', 'br', 'hr', 'meta', 'link', 'path', 'circle', 'rect',
  'line', 'polygon', 'polyline', 'ellipse', 'use', 'source', 'col', 'area', 'base',
  'embed', 'track', 'wbr', 'stop', 'animate'])

const re = /<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g
const comments = new Set()
// 收集注释区间
const cre = /<!--[\s\S]*?-->/g
let cm
while ((cm = cre.exec(tpl))) comments.add(cm.index)

const stack = []
const problems = []
let m
while ((m = re.exec(tpl))) {
  if (comments.has(m.index)) continue
  const line = tpl.slice(0, m.index).split('\n').length
  const [, slash, tag, , selfClose] = m
  if (selfClose === '/' || VOID.has(tag)) continue
  if (slash === '/') {
    if (!stack.length) { problems.push(`L${line} 多余闭合 </${tag}>`); continue }
    const top = stack[stack.length - 1]
    if (top.tag === tag) { stack.pop(); continue }
    problems.push(`L${line} 闭合不匹配：开于 L${top.line} 的 <${top.tag}> 却遇到 </${tag}>`)
    const k = stack.map(x => x.tag).lastIndexOf(tag)
    if (k >= 0) stack.length = k
    else stack.pop()
  } else {
    stack.push({ tag, line })
  }
}

if (!problems.length && !stack.length) {
  console.log('✓ 模板标签结构正确')
} else {
  if (stack.length) {
    console.log('未闭合标签（由内到外）：')
    stack.slice().reverse().slice(0, 10).forEach(x => console.log(`  L${x.line} <${x.tag}>`))
  }
  if (problems.length) {
    console.log(`闭合问题 ${problems.length} 处：`)
    problems.slice(0, 20).forEach(p => console.log('  ' + p))
  }
  process.exitCode = 1
}

if (around) {
  const lines = tpl.split('\n')
  const from = Math.max(0, around - 12)
  const to = Math.min(lines.length, around + 12)
  console.log(`\n--- L${from + 1} ~ L${to} ---`)
  for (let i = from; i < to; i++) console.log(`${i + 1}: ${lines[i]}`)
}
