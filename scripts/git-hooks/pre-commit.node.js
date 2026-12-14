#!/usr/bin/env node
/**
 * text-guard pre-commit（node 版，无 sh 依赖）
 *
 * 用途：Windows 上 git 执行 .git/hooks/pre-commit 时其实是交给 MSYS sh 解释的，
 *       本文件是给"必须用 node 直接执行"的场景（npm 脚本、CI、无 sh 环境）。
 * 安装：node scripts/git-hooks/install.js   → 生成 .git/hooks/pre-commit（sh 包装 + node 检查）
 * 体检：node scripts/text-guard.js --staged
 *
 * 本文件是 _tools/text-guard/git-hooks/pre-commit.node.js 的分发副本，受管块不要手改。
 */
const { spawnSync } = require('child_process')
const path = require('path')

const ROOT = path.resolve(__dirname, '..', '..')

// >>> text-guard:managed v1.1.2
const checks = []

function run(script, args) {
  // 先同步检查文件存在，避免在受限环境里 spawn 失败后才暴露问题
  const abs = path.resolve(ROOT, script)
  if (!require('fs').existsSync(abs)) {
    console.error('✗ 缺少脚本: ' + script)
    return 1
  }
  const r = spawnSync(process.execPath, [abs, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    windowsHide: true,
  })
  // 沙箱下 spawn 可能直接被拒（EPERM）：此时 r.error 有值、没有 status，
  // 闸门不能崩，但也绝不冒充通过 —— 按失败处理并说明原因
  if (r.error) {
    console.error('✗ 无法启动 ' + script + ': ' + r.error.code + ' ' + r.error.message)
    return 1
  }
  if (r.stdout) process.stdout.write(r.stdout)
  if (r.stderr) process.stderr.write(r.stderr)
  return r.status === 0 ? 0 : 1
}

function main() {
  let fail = 0
  fail |= run('scripts/text-guard.js', ['--staged'])

// >>> text-guard:user
// 项目自有检查（分发时保留本段不动）。不通过 → fail = 1
// <<< text-guard:user

  if (fail) {
    console.error('')
    console.error('✗ 提交被拦截：先修正上面的问题，再 git add 后重新提交')
    console.error('  自动修复文本编码/换行: node scripts/text-guard.js --fix <文件>')
  }
  process.exit(fail === 0 ? 0 : 1)
}
// <<< text-guard:managed

main()

// >>> text-guard:user
// 项目自有检查（分发时保留本段不动）。不通过 → fail = 1
// <<< text-guard:user

if (fail) {
  console.error('')
  console.error('✗ 提交被拦截：先修正上面的问题，再 git add 后重新提交')
  console.error('  自动修复文本编码/换行: node scripts/text-guard.js --fix <文件>')
}
process.exit(fail === 0 ? 0 : 1)
