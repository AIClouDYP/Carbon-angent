/** 校验 .vue 的 <script> 块语法（剥离 import 后 new Function 解析） */
const fs = require('fs')
const file = process.argv[2]
const src = fs.readFileSync(file, 'utf8')
const m = src.match(/<script[^>]*>([\s\S]*?)<\/script>/)
if (!m) { console.log('无 script 块'); process.exit(1) }
let body = m[1]
// 去掉 import 语句（含多行）
body = body.replace(/^[ \t]*import[\s\S]*?from\s+['"][^'"]+['"][ \t]*;?[ \t]*$/gm, '')
body = body.replace(/^[ \t]*import\s+['"][^'"]+['"][ \t]*;?[ \t]*$/gm, '')
body = body.replace(/export\s+default/, 'const __component =')
try {
  new Function(body)
  console.log('✓ script 语法 OK:', file)
} catch (e) {
  console.log('✗ script 语法错误:', e.message)
  process.exitCode = 1
}
