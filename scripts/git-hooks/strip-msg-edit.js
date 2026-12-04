const fs = require('fs')
const path = process.argv[2]
if (path) {
  try {
    let raw = fs.readFileSync(path, 'utf8')
    if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1)
    raw = raw.replace(/\r\n/g, '\n').replace(/^\s*#.*$/gm, '').replace(/^\s*\n+/, '')
    fs.writeFileSync(path, raw, 'utf8')
  } catch (_) {}
}
