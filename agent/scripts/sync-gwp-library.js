/**
 * 把 agent/src/utils/gwpLibrary.js（ESM·单一事实源）转成 server 可直接 require 的 CJS 镜像。
 *
 * 为什么需要：
 *   - 前端（vue-cli/webpack）用 ESM，import 的是 agent/src/utils/gwpLibrary.js；
 *   - 后端 server 是 CommonJS（各 package.json 无 "type":"module"），无法 require 纯 ESM 文件；
 *   - 为保证 GWP 数值全平台只有一份，这里做「机械转换」生成 server/knowledgeSeeds/gwpLibrary.js，
 *     禁止手工改镜像文件。
 *
 * 用法：node scripts/sync-gwp-library.js          生成/覆盖镜像
 *       node scripts/sync-gwp-library.js --check  只校验镜像是否与源一致（不一致 exit 1）
 */
const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')

const ROOT = path.resolve(__dirname, '..')
const SRC = path.join(ROOT, 'src', 'utils', 'gwpLibrary.js')
const DEST = path.join(ROOT, 'server', 'knowledgeSeeds', 'gwpLibrary.js')

function transform(esm) {
  let out = esm

  // export 声明 → 普通声明
  out = out.replace(/^export const /gm, 'const ')
  out = out.replace(/^export function /gm, 'function ')
  out = out.replace(/^export async function /gm, 'async function ')
  out = out.replace(/^export default makeGwpDb\s*$/gm, '')

  // 末尾追加 CommonJS 导出（与 ESM 导出面保持一致）
  const exported = []
  esm.replace(/^export const (\w+)/gm, (_, name) => { exported.push(name) })
  esm.replace(/^export (?:async )?function (\w+)/gm, (_, name) => { exported.push(name) })

  const hasDefault = /^export default makeGwpDb/m.test(esm)
  out = out.trimEnd() + '\n\n' + 'module.exports = {\n' +
    exported.map((name) => `  ${name}`).join(',\n') +
    (hasDefault ? ',\n  default: makeGwpDb' : '') +
    '\n}\n'

  const header = [
    '/* eslint-disable */',
    '// ⚠️ 自动生成的 CJS 镜像，请勿手改。',
    '// 源文件：agent/src/utils/gwpLibrary.js（GWP 全平台唯一事实源）',
    '// 重新生成：node scripts/sync-gwp-library.js',
    ''
  ].join('\n')
  return header + out
}

function main() {
  const checkOnly = process.argv.includes('--check')
  const esm = fs.readFileSync(SRC, 'utf8')
  const cjs = transform(esm)

  if (checkOnly) {
    const current = fs.existsSync(DEST) ? fs.readFileSync(DEST, 'utf8') : ''
    if (current !== cjs) {
      console.error('[sync-gwp-library] 镜像与源不一致，请执行 node scripts/sync-gwp-library.js')
      process.exit(1)
    }
    console.log('[sync-gwp-library] 镜像与源一致 ✓')
    return
  }

  fs.mkdirSync(path.dirname(DEST), { recursive: true })
  fs.writeFileSync(DEST, cjs, 'utf8')
  // 用子进程 require 避免本进程的 require 缓存/模块类型缓存干扰
  const probe = spawnSync(process.execPath, [
    '-e',
    `const l = require(${JSON.stringify(DEST)});const d = l.makeGwpDb();console.log(d.factorCount + '|' + d.version)`
  ], { encoding: 'utf8' })
  if (probe.status !== 0) {
    console.error(probe.stderr || probe.stdout)
    process.exit(1)
  }
  const [count, version] = String(probe.stdout).trim().split('|')
  console.log(`[sync-gwp-library] 已生成 ${path.relative(ROOT, DEST)}`)
  console.log(`[sync-gwp-library] 库条目 ${count} 条 | 版本 ${version}`)

  // 同步生成前端「首次播种种子」（只用于库表为空时，运行时不读）
  const probe2 = spawnSync(process.execPath, [
    '-e',
    `const l = require(${JSON.stringify(DEST)});console.log(JSON.stringify(l.makeGwpDb().factors))`
  ], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })
  if (probe2.status !== 0) {
    console.error(probe2.stderr)
    process.exit(1)
  }
  const factors = JSON.parse(probe2.stdout.trim())
  const seedFile = path.join(ROOT, 'src', 'pages', 'zcip', 'agent-center', 'data', 'gwpSeed.generated.js')
  fs.mkdirSync(path.dirname(seedFile), { recursive: true })
  fs.writeFileSync(seedFile, [
    '/* eslint-disable */',
    '// ⚠️ 自动生成，请勿手改。源：agent/src/utils/gwpLibrary.js',
    '// 用途：仅用于「库表为空时首次播种」，运行时不读这里。',
    'export default [',
    factors.map((f) => JSON.stringify(f)).join(',\n'),
    ']',
    ''
  ].join('\n'), 'utf8')
  console.log(`[sync-gwp-library] 已生成前端播种数据 ${path.relative(ROOT, seedFile)}（${factors.length} 条）`)
}

main()
