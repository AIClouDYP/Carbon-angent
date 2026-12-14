#!/usr/bin/env node
/**
 * git-hooks 的 git 调用封装（沙箱友好）
 *
 * 背景：本机部分执行环境（DSH workspace-write 沙箱）禁止子进程用管道捕获输出，
 * 直接 spawn + stdio:'pipe' 会 EPERM。这里按可用性依次降级：
 *
 *   1. 直接 execFileSync（正常环境，最快）
 *   2. 通过临时文件转存输出（stdio 指向文件描述符，不经过管道）
 *   3. 以上都不行 → 抛错，由调用方打印有意义的提示（不再静默跳过检查）
 *
 * 不依赖任何 shell 重定向，行为在任何 Windows / POSIX 上一致。
 */
const fs = require('fs')
const os = require('os')
const path = require('path')
const { execFileSync } = require('child_process')

function spawnCapture(cmd, args, cwd) {
  try {
    return execFileSync(cmd, args, { cwd, maxBuffer: 256 * 1024 * 1024 })
  } catch (err) {
    if (err.code !== 'EPERM' && err.code !== 'EACCES') throw err
  }
  // 降级：把 stdout/stderr 重定向到临时文件
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-git-'))
  const outFile = path.join(tmp, 'out')
  const errFile = path.join(tmp, 'err')
  const fdOut = fs.openSync(outFile, 'w')
  const fdErr = fs.openSync(errFile, 'w')
  try {
    execFileSync(cmd, args, { cwd, stdio: ['ignore', fdOut, fdErr], maxBuffer: 256 * 1024 * 1024 })
    return fs.readFileSync(outFile)
  } catch (err) {
    if (err.status !== undefined && err.status !== 0) {
      const stderr = fs.readFileSync(errFile, 'utf8')
      const e = new Error(`git ${args.join(' ')} 失败 (${err.status}): ${stderr.trim()}`)
      e.status = err.status
      throw e
    }
    throw err
  } finally {
    fs.closeSync(fdOut)
    fs.closeSync(fdErr)
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

/** 找到可用的 git 可执行文件；找不到返回 null（不是所有提交场景都有 git） */
function gitBinary() {
  if (process.env.TEXT_GUARD_GIT) return process.env.TEXT_GUARD_GIT
  const candidates = process.platform === 'win32' ? [
    'git',
    'C:/Program Files/Git/cmd/git.exe',
    'C:/Program Files (x86)/Git/cmd/git.exe',
  ] : ['git', '/usr/bin/git', '/usr/local/bin/git']
  for (const c of candidates) {
    try {
      spawnCapture(c, ['--version'], process.cwd())
      return c
    } catch (_) {
      /* 试下一个 */
    }
  }
  return null
}

/** 执行 git 并返回 UTF-8 字符串输出；git 不可用时抛错 */
function git(args, cwd) {
  const bin = gitBinary()
  if (!bin) throw new Error('找不到 git 可执行文件')
  return spawnCapture(bin, args, cwd).toString('utf8')
}

/** 是否在 git 仓库内 */
function inGitRepo(cwd) {
  try {
    git(['rev-parse', '--is-inside-work-tree'], cwd)
    return true
  } catch (_) {
    return false
  }
}

module.exports = { git, gitBinary, inGitRepo }
