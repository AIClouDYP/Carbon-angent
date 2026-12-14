#!/usr/bin/env node
/**
 * install-node.js — 装一个**纯 node** 的 .git/hooks/pre-commit
 *
 * 与同目录 install.js 的区别：install.js 装的是 sh 包装（git 自己用 sh 跑），
 * 本脚本把 .git/hooks/pre-commit 直接写成 node 脚本（首行带 #!，Windows 上 git 仍会交给 sh 解释，
 * 但脚本本体纯 node，不依赖 msys 工具）。适合不想让钩子依赖 sh 行为的项目。
 *
 * 用法：node scripts/git-hooks/install-node.js [--force]
 * 规则：已存在且不是本脚本装的 pre-commit 时默认拒绝覆盖，--force 才备份后覆盖。
 * 输出恒为 UTF-8 无 BOM + LF（工作区根 AGENTS.md §12）。
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..', '..')
const GIT_DIR = path.join(ROOT, '.git')
const HOOK = path.join(GIT_DIR, 'hooks', 'pre-commit')
const SOURCE = path.join(__dirname, 'pre-commit.node.js')
const FORCE = process.argv.includes('--force')
const MARK = 'text-guard pre-commit（node 版，无 sh 依赖）'

function main() {
  if (!fs.existsSync(GIT_DIR)) {
    console.log('该目录不是 git 仓库（没有 .git），跳过安装：' + ROOT)
    return 0
  }
  if (!fs.existsSync(SOURCE)) {
    console.error('✗ 找不到 ' + SOURCE)
    return 2
  }

  fs.mkdirSync(path.dirname(HOOK), { recursive: true })

  const body = fs.readFileSync(SOURCE, 'utf8').replace(/\r\n/g, '\n')
  // pre-commit.node.js 的 ROOT 是按 scripts/git-hooks/ 推导的；装到 .git/hooks 后需要固定成项目根
  const installed = body.replace(
    "const ROOT = path.resolve(__dirname, '..', '..')",
    'const ROOT = ' + JSON.stringify(ROOT)
  )
  if (installed === body) {
    console.error('✗ 模板里没有可替换的 ROOT 行，安装中止（避免钩子找错目录）')
    return 2
  }

  if (fs.existsSync(HOOK) && !FORCE) {
    const cur = fs.readFileSync(HOOK, 'utf8')
    if (!cur.includes(MARK)) {
      console.log('已存在其它 pre-commit，未覆盖：' + HOOK)
      console.log('  确认要替换时加 --force（会先备份为 pre-commit.bak）')
      return 1
    }
  }
  if (fs.existsSync(HOOK) && FORCE) {
    fs.renameSync(HOOK, HOOK + '.bak')
    console.log('  已备份旧钩子 → pre-commit.bak')
  }

  const buf = Buffer.from(installed, 'utf8')
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    console.error('✗ 生成结果带 BOM，中止')
    return 2
  }
  fs.writeFileSync(HOOK, buf)
  try {
    fs.chmodSync(HOOK, 0o755)
  } catch (_) {
    // Windows 上 chmod 可能不被支持；git 执行钩子本身不依赖它
  }
  console.log('✓ 已安装 node 版 pre-commit：' + HOOK)
  console.log('  校验：git commit 时自动 node scripts/text-guard.js --staged；也可先手动 node scripts/text-guard.js --staged')
  return 0
}

process.exit(main())
