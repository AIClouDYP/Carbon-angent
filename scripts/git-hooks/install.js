#!/usr/bin/env node
/**
 * 一键安装 Git 钩子（团队成员 / 新克隆仓库只需跑一次）
 *
 *   npm run hooks:install          仅本仓库
 *   npm run hooks:install:global   本仓库 + git 全局 core.hooksPath（AI 会话在任意目录也生效）
 *
 * 做的事：
 *  本仓库：把 scripts/git-hooks/{pre-commit,prepare-commit-msg,commit-msg} 复制到 .git/hooks/
 *  全局：在 ~/.git-hooks 放转发器，只对路径含「零碳园区_智能体」的仓库生效，其他仓库直接放行。
 *
 * pre-commit 做两件事：text-guard 校验暂存区编码/换行（UTF-8 no-BOM + LF，脚本例外），
 * 以及 check-docs-pairing 校验文档配对。两者都是 node 实现，不依赖 PS/mlang。
 */
const fs = require('fs')
const os = require('os')
const path = require('path')
const { execFileSync } = require('child_process')

const ROOT = path.resolve(__dirname, '..', '..')
const FROM = path.join(ROOT, 'scripts', 'git-hooks')
const HOOKS = ['pre-commit', 'prepare-commit-msg', 'commit-msg']
const REPO_MARKER = '零碳园区_智能体'
const global = process.argv.includes('--global')

function gitHooksDir() {
  return execFileSync('git', ['rev-parse', '--git-path', 'hooks'], { cwd: ROOT, encoding: 'utf8' }).trim()
}

if (!global) {
  const dir = path.resolve(ROOT, gitHooksDir())
  for (const name of HOOKS) {
    const to = path.join(dir, name)
    fs.copyFileSync(path.join(FROM, name), to)
    fs.chmodSync(to, 0o755)
    console.log('installed ' + to)
  }
  console.log('')
  console.log('钩子已安装。临时绕过：git commit --no-verify')
  console.log('同步到全局（AI 会话在任意目录也生效）：npm run hooks:install:global')
  process.exit(0)
}

const dir = path.join(os.homedir(), '.git-hooks')
fs.mkdirSync(dir, { recursive: true })
for (const name of HOOKS) {
  const lines = [
    '#!/bin/sh',
    '# 由 scripts/git-hooks/install.js --global 生成',
    'ROOT="$(git rev-parse --show-toplevel 2>/dev/null)"',
    'case "$ROOT" in',
    '  */' + REPO_MARKER + ') exec "$ROOT/scripts/git-hooks/' + name + '" "$@" ;;',
    'esac',
    'exit 0',
    '',
  ]
  fs.writeFileSync(path.join(dir, name), lines.join('\n'), { mode: 0o755 })
  console.log('installed global forwarder ' + path.join(dir, name))
}
execFileSync('git', ['config', '--global', 'core.hooksPath', dir], { cwd: ROOT, stdio: 'inherit' })
console.log('')
console.log('core.hooksPath = ' + dir)
console.log('仅对路径含「' + REPO_MARKER + '」的仓库生效，其他仓库直接放行。')
