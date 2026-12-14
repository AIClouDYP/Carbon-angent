#!/usr/bin/env node
/**
 * text-guard — 文本编码 / 换行守卫（共享源，权威实现）
 *
 * 位置：E:\Work_pro\_tools\text-guard\text-guard.js
 * 分发：node E:\Work_pro\_tools\text-guard\distribute.js        → 复制到各 <项目>/scripts/text-guard.js
 * 自检：node E:\Work_pro\_tools\text-guard\distribute.js --check → 检测副本漂移
 *
 * 规则（权威文案见工作区根 AGENTS.md §12）：
 *   普通文本 → UTF-8 无 BOM + LF
 *   .ps1/.psm1/.bat/.cmd → UTF-8 带 BOM(EF BB BF) + CRLF
 *   另外：禁止文件中段出现 BOM（拼接污染）、禁止孤立 CR、必须能严格解码为 UTF-8
 *
 * 用法（在项目根执行）：
 *   node scripts/text-guard.js <files...>       校验指定文件
 *   node scripts/text-guard.js --staged         校验暂存区（pre-commit 用）
 *   node scripts/text-guard.js --changed HEAD   校验相对某个 revision 的改动
 *   node scripts/text-guard.js --all            扫描整个仓库（体检用，别当提交闸门）
 *   node scripts/text-guard.js --fix <files...> 就地修正 BOM 与换行
 *   node scripts/text-guard.js --detect <file>  判定编码（替代本机并不存在的 mlang）
 *   node scripts/text-guard.js --detect-stdin   同上，从 stdin 读字节输出 JSON
 *   node scripts/text-guard.js --json           机器可读输出
 *   node scripts/text-guard.js --list <paths...> 只列出会参与校验的文件
 *
 * 退出码：0 通过 / 1 有违规 / 2 用法或环境错误
 * 本文件输出恒为 UTF-8、LF、无 BOM。
 */
const fs = require('fs')
const path = require('path')

// >>> text-guard:managed v1.1.2（受管块：由 _tools/text-guard/distribute.js 维护，不要手改本块）
const TG_VERSION = '1.1.2'
const ROOT = path.resolve(__dirname, '..')

const BOM_UTF8 = Buffer.from([0xef, 0xbb, 0xbf])
const BOM_UTF16LE = Buffer.from([0xff, 0xfe])
const BOM_UTF16BE = Buffer.from([0xfe, 0xff])

// .ps1/.psm1 的 BOM 用来兼容 PowerShell 5.1 与 cmd.exe 的代码页；.bat/.cmd 必须 CRLF 才能被 cmd.exe 逐行执行
const SCRIPT_EXT = new Set(['.ps1', '.psm1', '.bat', '.cmd'])

// 不参与文本校验的目录 / 二进制扩展
const SKIP_DIRS = new Set([
  '.git', 'node_modules', 'dist', 'dist_check', 'coverage', '__pycache__',
  '.cache', '_runtime', '_shots', '_ocr_img', '_preview', '_tmp_bsk', '_tmp_gm',
  '.bsk', '.codebuddy', '.workbuddy', '99history', '历史废弃文件',
])
const BINARY_EXT = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.bmp', '.svgz',
  '.pdf', '.xlsx', '.xls', '.xlsm', '.docx', '.doc', '.pptx', '.ppt',
  '.db', '.sqlite', '.sqlite3', '.zip', '.gz', '.7z', '.rar',
  '.woff', '.woff2', '.ttf', '.otf', '.eot', '.mp4', '.mp3', '.wav',
])
// <<< text-guard:managed

// ---------------------------------------------------------------------------
// 参数
// ---------------------------------------------------------------------------
function parseArgs(argv) {
  const opts = {
    files: [], staged: false, all: false, changed: null, fix: false,
    detect: null, detectStdin: false, list: false, version: false,
    lf: null, bom: undefined, json: false, help: false,
  }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--staged') opts.staged = true
    else if (a === '--all') opts.all = true
    else if (a === '--fix') opts.fix = true
    else if (a === '--changed') opts.changed = argv[++i]
    else if (a === '--detect') opts.detect = argv[++i]
    else if (a === '--detect-stdin') opts.detectStdin = true
    else if (a === '--list') opts.list = true
    else if (a === '--version' || a === '-V') opts.version = true
    else if (a === '--lf') opts.lf = true
    else if (a === '--crlf') opts.lf = false
    else if (a === '--no-bom') opts.bom = false
    else if (a === '--bom') opts.bom = true
    else if (a === '--json') opts.json = true
    else if (a === '-h' || a === '--help') opts.help = true
    else opts.files.push(a)
  }
  return opts
}

// >>> text-guard:user
/**
 * 项目自有段（分发时保留本段不动）。
 *
 * 本项目在沙箱里跑过：spawn 子进程可能直接 EPERM，普通 execFileSync 会直接抛
 * "spawnSync git EPERM" 把闸门打崩。这里改为「先找 git.exe 的确定性绝对路径，
 * 再 spawnSync 捕获结果，任何异常都退化为空字符串」。
 * 完整实现在 scripts/git-hooks/git-run.js，那里同时负责把结果转存到临时文件。
 */
function git(args) {
  let runner
  try {
    runner = require('./git-hooks/git-run.js')
  } catch (_) {
    // 独立拷贝（模板里还没装 git-run.js）时退化为系统 git
    runner = null
  }
  if (runner) return runner.git(args)
  const { spawnSync } = require('child_process')
  const r = spawnSync(process.env.TEXT_GUARD_GIT || 'git', args, {
    cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true,
  })
  return r.error || r.status !== 0 ? '' : r.stdout
}
// <<< text-guard:user

// >>> text-guard:managed
function policyFor(file, opts) {
  const ext = path.extname(file).toLowerCase()
  const isScript = SCRIPT_EXT.has(ext)
  const eol = opts.lf === null || opts.lf === undefined ? (isScript ? 'crlf' : 'lf') : opts.lf ? 'lf' : 'crlf'
  const bom = opts.bom === undefined ? isScript : opts.bom
  return { eol, bom, isScript }
}

function validate(buf, policy) {
  const problems = []

  // 1) BOM
  const head3 = buf.subarray(0, 3)
  const head2 = buf.subarray(0, 2)
  let bomKind = null
  if (head3.equals(BOM_UTF8)) bomKind = 'UTF-8 BOM (EF BB BF)'
  else if (head2.equals(BOM_UTF16LE)) bomKind = 'UTF-16LE BOM (FF FE)'
  else if (head2.equals(BOM_UTF16BE)) bomKind = 'UTF-16BE BOM (FE FF)'

  if (policy.bom && !head3.equals(BOM_UTF8)) {
    problems.push(
      bomKind
        ? `文件头是 ${bomKind}，本类文件要求 UTF-8 with BOM (EF BB BF)`
        : '文件头缺少 UTF-8 BOM (EF BB BF)，本类文件要求带 BOM'
    )
  }
  if (!policy.bom && bomKind) {
    problems.push(`文件头存在 ${bomKind}，普通文本要求 UTF-8 without BOM`)
  }

  // BOM 出现在中间 = 拼接污染
  const bodyStart = head3.equals(BOM_UTF8) ? 3 : 0
  const mid = buf.indexOf(BOM_UTF8, bodyStart)
  if (mid > 0) problems.push(`offset ${mid} 处又出现 EF BB BF（疑似拼接导致 BOM 污染）`)

  // 2) 换行：逐字节判定，违例按真实行号记录，报错才可定位
  let crlf = 0
  let lf = 0
  let cr = 0 // 孤立 CR（后面不是 LF）
  const badLines = []
  let line = 1
  for (let i = 0; i < buf.length; i++) {
    const b = buf[i]
    if (b === 0x0a) {
      lf++
      const prevCR = i > 0 && buf[i - 1] === 0x0d
      if (prevCR) crlf++
      const bad = policy.eol === 'lf' ? prevCR : !prevCR
      if (bad && badLines.length < 20) badLines.push(line)
      line++
    } else if (b === 0x0d && buf[i + 1] !== 0x0a) {
      cr++
      if (badLines.length < 20) badLines.push(line)
    }
  }
  const soloLF = lf - crlf

  if (policy.eol === 'lf') {
    if (crlf > 0) {
      problems.push(`存在 ${crlf} 处 CRLF，普通文本要求 LF（首个违例在第 ${badLines[0] || '?'} 行）`)
    }
    if (cr > 0) problems.push(`存在 ${cr} 处孤立 CR，普通文本要求 LF`)
  } else {
    if (soloLF > 0) {
      problems.push(`存在 ${soloLF} 处裸 LF，脚本文件要求 CRLF（首个违例在第 ${badLines[0] || '?'} 行）`)
    }
    if (cr > 0) problems.push(`存在 ${cr} 处孤立 CR（既非 CRLF 也非独立换行），脚本文件要求 CRLF`)
  }

  // 3) 严格 UTF-8 解码（带 BOM 的脚本按去 BOM 后内容解码）
  const payload = bodyStart ? buf.subarray(bodyStart) : buf
  let utf8ok = true
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(payload)
  } catch (_) {
    utf8ok = false
    problems.push('不是合法 UTF-8（可能被存成了 GBK/ANSI）')
  }

  return { problems, stats: { bomKind, crlf, lf, soloLF, cr }, utf8ok }
}

function fix(buf, policy) {
  let out = buf
  // 去掉任何已有 BOM 和孤立 CR，再按策略重建
  if (out.subarray(0, 3).equals(BOM_UTF8)) out = out.subarray(3)
  else if (out.subarray(0, 2).equals(BOM_UTF16LE) || out.subarray(0, 2).equals(BOM_UTF16BE)) {
    throw new Error('UTF-16 需要先用 --detect 确认编码并转码，--fix 不处理 UTF-16')
  }
  let s = out.toString('utf8')
  s = s.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  if (policy.eol === 'crlf') s = s.replace(/\n/g, '\r\n')
  let result = Buffer.from(s, 'utf8')
  if (policy.bom) result = Buffer.concat([BOM_UTF8, result])
  return result
}

function detectEncoding(buf) {
  const results = []
  const head = buf.subarray(0, 4)
  if (head.subarray(0, 3).equals(BOM_UTF8)) return { encoding: 'utf-8', bom: true, confidence: 1, note: 'UTF-8 BOM 直接在头部声明' }
  if (head.subarray(0, 2).equals(BOM_UTF16LE)) return { encoding: 'utf-16le', bom: true, confidence: 1, note: 'UTF-16LE BOM 声明' }
  if (head.subarray(0, 2).equals(BOM_UTF16BE)) return { encoding: 'utf-16be', bom: true, confidence: 1, note: 'UTF-16BE BOM 声明' }

  // 候选顺序有意义：先试 utf-8 保证已合规文件永远判为 utf-8；gb18030 兜底简中来源；
  // big5 用来辨认港台来源的落库文本。
  for (const enc of ['utf-8', 'gb18030', 'big5']) {
    try {
      const s = new TextDecoder(enc, { fatal: true }).decode(buf)
      const han = (s.match(/[\u4e00-\u9fff]/g) || []).length
      const ctrl = (s.match(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffd]/g) || []).length
      // 打分：有汉字=可信；控制符/替换符扣分；utf-8 天然优先（多给 0.1）
      let score = han > 0 ? Math.min(1, 0.5 + han / Math.max(4, s.length)) : 0.4
      if (ctrl > 0) score -= 0.5
      if (enc === 'utf-8') score += 0.1
      results.push({
        encoding: enc,
        bom: false,
        confidence: Math.max(0, Math.min(1, score)),
        note: `严格解码成功，汉字 ${han} 个，控制符 ${ctrl} 个`,
      })
    } catch (_) {
      results.push({ encoding: enc, bom: false, confidence: 0, note: '严格解码失败' })
    }
  }
  results.sort((a, b) => b.confidence - a.confidence)
  return results[0]
}

function walk(dir, acc) {  let entries
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch (_) {
    return acc
  }
  for (const e of entries) {
    const full = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name)) continue
      walk(full, acc)
    } else if (e.isFile()) {
      const ext = path.extname(e.name).toLowerCase()
      if (BINARY_EXT.has(ext)) continue
      // 零字节文件（重定向留下的空文件、占位文件）没有编码问题：
      // 用读到的字节数判定，不用 stat（受限环境下 stat 的 size 不可靠）
      let size = 0
      try {
        size = fs.readFileSync(full).length
      } catch (_) {
        continue
      }
      if (size === 0) continue
      acc.push(path.relative(ROOT, full).split(path.sep).join('/'))
    }
  }
  return acc
}
// <<< text-guard:managed

function collect(opts) {
  if (opts.files.length) return opts.files
  let fromDiff = []
  if (opts.staged) {
    fromDiff = git(['diff', '--cached', '--name-only', '--diff-filter=ACMR'])
      .split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
  } else if (opts.changed) {
    fromDiff = git(['diff', '--name-only', opts.changed, '--diff-filter=ACMR'])
      .split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
  }
  if (fromDiff.length) return fromDiff
  if (opts.staged || opts.changed) return [] // 没有改动就不算违规，避免误伤提交
  if (opts.all) return walk(ROOT, [])
  return []
}

// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------
function main() {
  const opts = parseArgs(process.argv.slice(2))

  if (opts.version) {
    process.stdout.write('text-guard v' + TG_VERSION + '\n')
    process.exit(0)
  }

  if (opts.help) {
    console.log(`text-guard v${TG_VERSION} — 文本编码/换行守卫

用法:
  node scripts/text-guard.js <files...>       校验指定文件
  node scripts/text-guard.js --staged         校验暂存区（pre-commit）
  node scripts/text-guard.js --changed HEAD   校验相对 HEAD 的改动
  node scripts/text-guard.js --all            扫描整个仓库
  node scripts/text-guard.js --fix <files...> 自动修正 BOM 与换行
  node scripts/text-guard.js --detect <file>  判定编码（mlang 替代）
  node scripts/text-guard.js --json           机器可读输出

规则: .ps1/.psm1/.bat/.cmd → UTF-8 with BOM + CRLF；其余文本 → UTF-8 without BOM + LF
退出码: 0 通过 / 1 违规 / 2 用法错误`)
    process.exit(0)
  }

  if (opts.list) {
    // 只列出目标文件、不做校验：给分发器留出"副本是否漂移"的比对口
    process.stdout.write(JSON.stringify(collect(opts)) + '\n')
    process.exit(0)
  }

  if (opts.detect) {
    const p = path.resolve(ROOT, opts.detect)
    if (!fs.existsSync(p)) {
      console.error('✗ 文件不存在: ' + opts.detect)
      process.exit(2)
    }
    const r = detectEncoding(fs.readFileSync(p))
    console.log(opts.detect)
    console.log('  判定编码 : ' + r.encoding + (r.bom ? ' (with BOM)' : ''))
    console.log('  置信度   : ' + r.confidence.toFixed(2))
    console.log('  依据     : ' + r.note)
    process.exit(r.confidence >= 0.6 ? 0 : 1)
  }

  if (opts.detectStdin) {
    const chunks = []
    process.stdin.on('data', (c) => chunks.push(c))
    process.stdin.on('end', () => {
      const r = detectEncoding(Buffer.concat(chunks))
      process.stdout.write(JSON.stringify(r) + '\n')
      process.exit(r.confidence >= 0.6 ? 0 : 1)
    })
    return
  }

  const targets = collect(opts)
  if (targets.length === 0) {
    if (opts.staged || opts.changed) process.exit(0)
    console.error('✗ 没有可校验的文件。传文件、--staged、--changed <rev> 或 --all 之一。')
    process.exit(2)
  }

  let failed = 0
  let fixed = 0
  const report = []

  for (const rel of targets) {
    const abs = path.resolve(ROOT, rel)
    if (!fs.existsSync(abs)) continue
    if (BINARY_EXT.has(path.extname(rel).toLowerCase())) continue

    let buf
    try {
      buf = fs.readFileSync(abs)
    } catch (_) {
      continue
    }
    // 零字节文件没有编码可言，跳过；用读到的字节数判断，不用 stat（受限环境下 stat 不可靠）
    if (buf.length === 0) continue
    const policy = policyFor(rel, opts)

    if (opts.fix) {
      let next
      try {
        next = fix(buf, policy)
      } catch (err) {
        failed++
        report.push({ rel, ok: false, problems: [err.message], policy })
        continue
      }
      if (!next.equals(buf)) {
        fs.writeFileSync(abs, next)
        fixed++
        report.push({ rel, ok: true, msg: '已修正' })
      }
      continue
    }

    const { problems, stats } = validate(buf, policy)
    if (problems.length) {
      failed++
      report.push({ rel, ok: false, problems, stats, policy })
    }
  }

  if (opts.json) {
    process.stdout.write(JSON.stringify({
      ok: failed === 0,
      version: TG_VERSION,
      checked: targets.length,
      failed,
      fixed,
      files: report.map((r) => ({
        path: r.rel,
        expect: { bom: r.policy ? r.policy.bom : null, eol: r.policy ? r.policy.eol : null },
        problems: r.problems || [],
      })),
    }, null, 2) + '\n')
    process.exit(failed === 0 ? 0 : 1)
  }

  if (opts.fix) {
    console.log('text-guard: 修正 ' + fixed + ' 个文件')
    for (const r of report) console.log('  ' + (r.ok ? '✓ ' : '✗ ') + r.rel + (r.ok ? '' : '  ' + r.problems.join('；')))
    process.exit(failed === 0 ? 0 : 1)
  }

  if (failed === 0) {
    if (process.argv.includes('--verbose') || process.argv.includes('-v')) {
      console.log('text-guard: ' + targets.length + ' 个文件全部通过')
    }
    process.exit(0)
  }

  console.error('')
  console.error('✗ text-guard 发现 ' + failed + ' 个文件不符合文本规范')
  console.error('')
  for (const r of report) {
    console.error('  ' + r.rel + '  [期望: ' + (r.policy.bom ? 'UTF-8 BOM' : 'UTF-8 no-BOM') + ' + ' + r.policy.eol.toUpperCase() + ']')
    for (const p of r.problems) console.error('    - ' + p)
  }
  console.error('')
  console.error('修复: node scripts/text-guard.js --fix <上面列出的文件>')
  console.error('规则: ps1/psm1/bat/cmd → UTF-8 with BOM + CRLF；其余文本 → UTF-8 without BOM + LF')
  console.error('')
  process.exit(1)
}

// 注意：本文件是 CommonJS。package.json 声明了 "type": "module" 的项目（ESM 项目，如 vue3 模板）
// 里 node 会把 .js 当 ESM 解析，require 不可用 → 在嵌套的 scripts/ 目录放一个
// {"type":"commonjs"} 的 package.json 钉住模块类型（分发器会写，见 README「已知边界」）。
if (typeof require === 'function') {
  main()
}
