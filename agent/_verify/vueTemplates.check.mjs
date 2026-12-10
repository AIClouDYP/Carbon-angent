// 全站 .vue 模板编译检查（Vue 2 编译器）
// 用法：node _verify/vueTemplates.check.mjs [目录相对路径...]
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const compiler = require(path.resolve(process.cwd(), 'node_modules', 'vue-template-compiler'))
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const roots = process.argv.slice(2).length ? process.argv.slice(2) : ['src']

function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, out)
    else if (e.name.endsWith('.vue')) out.push(p)
  }
}

const files = []
roots.forEach(r => walk(path.join(ROOT, r), files))
let pass = 0
const fail = []
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8')
  const sfc = compiler.parseComponent(src)
  if (!sfc.template) { pass++; continue }
  const res = compiler.compile(sfc.template.content, { outputSourceRange: true })
  const errors = (res.errors || []).filter(Boolean)
  const tips = (res.tips || []).filter(Boolean)
  if (errors.length) fail.push({ file: path.relative(ROOT, f), errors: errors.slice(0, 3).map(e => typeof e === 'string' ? e : e.msg) })
  else {
    pass++
    if (tips.length) console.log('⚠️ ' + path.relative(ROOT, f) + ' tips: ' + tips.slice(0, 2).map(t => typeof t === 'string' ? t : t.msg).join(' | '))
  }
}
console.log('\n==== 模板编译：PASS ' + pass + ' / FAIL ' + fail.length + ' / 共 ' + files.length + ' ====')
fail.forEach(x => console.log('❌ ' + x.file + '\n   ' + x.errors.join('\n   ')))
process.exit(fail.length ? 1 : 0)
