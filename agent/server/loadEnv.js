/**
 * 零依赖读取 server/.env。
 * 已存在的进程环境变量优先，便于生产环境覆盖本地文件。
 */
const fs = require('fs')
const path = require('path')

module.exports = function loadEnv(file) {
  const target = file || path.join(__dirname, '.env')
  if (!fs.existsSync(target)) return
  const text = fs.readFileSync(target, 'utf8')
  text.split(/\r?\n/).forEach(line => {
    const item = String(line || '').trim()
    if (!item || item.charAt(0) === '#') return
    const index = item.indexOf('=')
    if (index <= 0) return
    const key = item.slice(0, index).trim()
    let value = item.slice(index + 1).trim()
    const first = value.charAt(0)
    const last = value.charAt(value.length - 1)
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      value = value.slice(1, -1)
    }
    if (process.env[key] === undefined) process.env[key] = value
  })
}