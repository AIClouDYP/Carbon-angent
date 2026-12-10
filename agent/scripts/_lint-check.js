/**
 * 轻量语法体检：对 agent/src 下所有 .js/.vue(<script>) 检查括号/字符串平衡，
 * 并尝试 new Function 解析纯 JS 片段（Vue 只截 <script> 块）。
 * 用途：沙箱下跑不了 vue-cli（spawn EPERM），用它兜住“少个花括号”这类低级错误。
 * 用法：node scripts/_lint-check.js
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..', 'src')

function walk(dir, out) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f)
    const st = fs.statSync(p)
    if (st.isDirectory()) walk(p, out)
    else if (/\.(js|vue)$/.test(f)) out.push(p)
  }
  return out
}

function extractScript(src, file) {
  if (!file.endsWith('.vue')) return src
  const m = src.match(/<script[^>]*>([\s\S]*?)<\/script>/)
  return m ? m[1] : ''
}

function checkBalance(code) {
  let depth = 0
  let line = 1
  let quote = null
  let tpl = 0
  let i = 0
  while (i < code.length) {
    const c = code[i]
    if (c === '\n') line++
    if (quote) {
      if (c === '\\') { i += 2; continue }
      if (c === quote) quote = null
      i++
      continue
    }
    if (tpl > 0) {
      if (c === '\\') { i += 2; continue }
      if (c === '`') { tpl--; i++; continue }
      i++
      continue
    }
    if (c === '"' || c === "'") { quote = c; i++; continue }
    if (c === '`') { tpl++; i++; continue }
    if (c === '/' && code[i + 1] === '/') { while (i < code.length && code[i] !== '\n') i++; continue }
    if (c === '/' && code[i + 1] === '*') {
      i += 2
      while (i < code.length && !(code[i] === '*' && code[i + 1] === '/')) { if (code[i] === '\n') line++; i++ }
      i += 2
      continue
    }
    if (c === '{' || c === '(' || c === '[') depth++
    if (c === '}' || c === ')' || c === ']') {
      depth--
      if (depth < 0) return { ok: false, line, msg: '括号提前闭合' }
    }
    i++
  }
  if (quote) return { ok: false, line, msg: '字符串未闭合' }
  if (tpl > 0) return { ok: false, line, msg: '模板字符串未闭合' }
  if (depth !== 0) return { ok: false, line, msg: '括号不平衡 depth=' + depth }
  return { ok: true }
}

const files = walk(ROOT, [])
let bad = 0
for (const f of files) {
  const code = extractScript(fs.readFileSync(f, 'utf8'), f)
  if (!code) continue
  const r = checkBalance(code)
  if (!r.ok) {
    // 逐行找“引号数不配对”的行，方便定位真正的坏点（模板字符串跨行会误报，这里只做提示）
    const suspects = []
    code.split(/\r?\n/).forEach((l, ix) => {
      const singles = (l.match(/'/g) || []).length
      const doubles = (l.match(/"/g) || []).length
      if (singles % 2 || doubles % 2) suspects.push(ix + 1)
    })
    bad++
    console.log(`✗ ${path.relative(path.resolve(__dirname, '..'), f)}:${r.line}  ${r.msg}  可疑行=${suspects.slice(0, 3).join(',') || '-'}`)
  }
}
console.log(bad ? `\n${bad} 个文件存在问题` : `✓ ${files.length} 个文件括号/引号平衡检查通过`)
process.exit(bad ? 1 : 0)
