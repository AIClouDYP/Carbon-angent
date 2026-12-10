/**
 * 单文件 SFC 结构体检：统计 <template>/<div>/<el-*> 开闭标签数量是否平衡，
 * 用于沙箱内无法跑 vue-cli 时兜底（spawn EPERM）。
 * 用法：node scripts/_sfc-check.js <file.vue>
 */
const fs = require('fs')

const file = process.argv[2]
if (!file) {
  console.error('用法: node scripts/_sfc-check.js <file.vue>')
  process.exit(2)
}
const src = fs.readFileSync(file, 'utf8')
const tplEnd = src.indexOf('<script')
const tpl = tplEnd > 0 ? src.slice(0, tplEnd) : src

// 去掉自闭合与注释
const clean = tpl.replace(/<!--[\s\S]*?-->/g, '')

function count(tag) {
  const open = (clean.match(new RegExp(`<${tag}(\\s|>)`, 'g')) || []).length
  const selfClose = (clean.match(new RegExp(`<${tag}\\b[^>]*/>`, 'g')) || []).length
  const close = (clean.match(new RegExp(`</${tag}>`, 'g')) || []).length
  return { open: open - selfClose, close, selfClose }
}

const tags = ['template', 'div', 'el-table', 'el-table-column', 'el-dialog', 'el-form']
let bad = 0
for (const t of tags) {
  const c = count(t)
  if (c.open !== c.close) {
    bad++
    console.log(`✗ <${t}> 开=${c.open} 闭=${c.close} 自闭=${c.selfClose}  差 ${c.open - c.close}`)
  } else if (c.open) {
    console.log(`✓ <${t}> ${c.open} 对`)
  }
}
console.log(bad ? `\n${bad} 类标签不平衡` : '\n模板结构平衡')
process.exit(bad ? 1 : 0)
