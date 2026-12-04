#!/usr/bin/env node
/**
 * 提交前文档配对检查（pre-commit）
 *
 * 规则：
 *  1. 暂存区有 agent/src/** 改动、且 agent/docs/** 无任何改动 → 拒绝提交。
 *     豁免：commit message 含 [docs-skip]（用于文案/样式/注释类改动）。
 *  2. 提交标题必须带角色前缀：planner: / designer: / dev: / test: / docs: / chore:
 *     豁免：Merge / Revert / fixup! / squash! / Initial commit
 *
 * commit message 的来源（按可信度）：
 *  - DOCS_CHECK_MESSAGE 环境变量（仅供脚本自测）
 *  - git 标准输入的形式  <message-file> <source>: 由 prepare-commit-msg 钩子把
 *    真实 message 存到 .git/docs-check-message 后调用本脚本
 *  - .git/COMMIT_EDITMSG（最后一档，仅当上面都没有时使用）
 *
 * 只读 git 索引，不修改任何被追踪的文件。
 */
const fs = require('fs')
const { execFileSync } = require('child_process')

const SRC_PREFIX = 'agent/src/'
const DOCS_PREFIX = 'agent/docs/'
const ROLES = ['planner', 'designer', 'dev', 'test', 'docs', 'chore']
const SKIP_TAG = '[docs-skip]'
const MESSAGE_STORE = '.git/docs-check-message'

function git(args) {
  return execFileSync('git', args, { encoding: 'utf8' })
}

function stagedFiles() {
  // 允许通过环境变量注入，便于脚本自测；否则读真实暂存区
  if (process.env.DOCS_CHECK_FILES !== undefined) {
    return process.env.DOCS_CHECK_FILES.split(',').map((s) => s.trim()).filter(Boolean)
  }
  const out = git(['diff', '--cached', '--name-only', '--diff-filter=ACMRD'])
  return out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
}

function commitMessage() {
  if (process.env.DOCS_CHECK_MESSAGE !== undefined) return process.env.DOCS_CHECK_MESSAGE
  const store = process.argv[2]
  try {
    return fs.readFileSync(store || MESSAGE_STORE, 'utf8')
  } catch (_) {
    try {
      return fs.readFileSync('.git/COMMIT_EDITMSG', 'utf8')
    } catch (_) {
      return ''
    }
  }
}

function subjectOf(raw) {
  return (
    raw
      .split(/\r?\n/)
      .map((line) => line.replace(/\r$/, ''))
      .find((line) => line.trim() && !line.trimStart().startsWith('#')) || ''
  ).trim()
}

function fail(lines) {
  console.error('')
  console.error('✗ 提交被拒绝（文档配对检查）')
  console.error('')
  for (const line of lines) console.error('  ' + line)
  console.error('')
  process.exit(1)
}

const files = stagedFiles()
const subject = subjectOf(commitMessage())
const srcFiles = files.filter((f) => f.startsWith(SRC_PREFIX))
const docsFiles = files.filter((f) => f.startsWith(DOCS_PREFIX))

const problems = []

if (srcFiles.length > 0 && docsFiles.length === 0 && !subject.includes(SKIP_TAG)) {
  problems.push(
    `暂存区有 ${srcFiles.length} 个 agent/src/** 改动，但 agent/docs/** 一份没动。`,
    '按 agent/docs/README.md「硬性约定」第 1 条，页面代码必须配文档变更。',
    '请二选一：',
    '  - 补上对应文档（业务设计/页面规格/实现状态，视改动类型而定）后重新 git add；',
    `  - 若本次仅文案/样式/注释类改动，在 commit message 里带上 ${SKIP_TAG}。`,
    '',
    '本次 src 改动文件（最多列 10 个）：',
    ...srcFiles.slice(0, 10).map((f) => '    ' + f),
    ...(srcFiles.length > 10 ? [`    ... 另有 ${srcFiles.length - 10} 个`] : [])
  )
}

if (problems.length === 0 && subject) {
  const exempt = /^(Merge |Revert |fixup!|squash!|Initial commit)/i.test(subject)
  const m = subject.match(/^([a-zA-Z]+)(\([^)]*\))?!?:/)
  if (!exempt) {
    if (!m) {
      problems.push(
        '提交标题缺少角色前缀。',
        '格式：<角色>: <说明>，角色取其一 —— ' + ROLES.join(' / '),
        '示例：dev: 园区阶段3 因子匹配改为双通道',
        '     designer: 补充智慧报告工作台异常态规格',
        '     planner: 确定零碳工厂独立成文业务设计',
        '当前标题：' + subject
      )
    } else if (!ROLES.includes(m[1].toLowerCase())) {
      problems.push(
        `提交标题前缀「${m[1]}:」不在允许角色内。`,
        '允许：' + ROLES.join(' / '),
        '当前标题：' + subject
      )
    }
  }
}

if (problems.length > 0) fail(problems)
process.exit(0)
