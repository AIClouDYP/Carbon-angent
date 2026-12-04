#!/usr/bin/env node
// 包装：把 prepare-commit-msg 收到的真实 message 文件转交 check-docs-pairing.js
const { execFileSync } = require('child_process')
const path = require('path')
const target = path.resolve(__dirname, '..', 'check-docs-pairing.js')
try {
  execFileSync(process.execPath, [target, ...process.argv.slice(2)], { stdio: 'inherit' })
} catch (err) {
  process.exit(err.status === undefined ? 1 : err.status)
}
