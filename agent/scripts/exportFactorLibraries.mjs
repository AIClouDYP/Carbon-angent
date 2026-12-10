/**
 * 把本地 4 个排放因子库 Excel 解析成统一因子行，每个库导出一个标准化 Excel。
 * 复用已验证的 factorImportAdapters.js + factorDataContract.js，不重新实现解析逻辑。
 *
 * 用法：node exportFactorLibraries.mjs
 */
import * as XLSX from 'xlsx'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join, resolve } from 'node:path'
import { runAdapter } from '../src/utils/factorImportAdapters.js'
import { normalizeFactor } from '../src/utils/factorDataContract.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SRC = resolve(__dirname, '../../98输出材料/09排放因子库')
const OUT = resolve(__dirname, '../../98输出材料/09排放因子库/统一因子Excel')
mkdirSync(OUT, { recursive: true })

// 库 id → 源文件名
const LIBS = [
  { id: 'NATIONAL-GEF', file: '国家温室气体排放因子数据库_第二版_完整.xlsx', out: '国家温室气体排放因子数据库_统一因子.xlsx' },
  { id: 'CPCD', file: 'CPCD（2026）V1.xlsx', out: 'CPCD2026_统一因子.xlsx' },
  { id: 'IPCC', file: 'IPCC_EFDB_output.xlsx', out: 'IPCC_EFDB_统一因子.xlsx' },
  { id: 'ELCD', file: 'EF-LCIAMethod_CF(EF-v3.1).xlsx', out: 'EF-LCIAMethod_统一因子.xlsx' }
]

// 统一导出列（与 normalizeFactor 输出对齐，选核心字段，稳定顺序）
const COLS = [
  ['factorId', '因子ID'],
  ['sourceLibraryId', '来源库'],
  ['factorKind', '因子种类'],
  ['name', '名称'],
  ['nameEn', '英文名'],
  ['activityId', '活动ID'],
  ['category', '类别'],
  ['gasType', '气体'],
  ['factorValue', '因子值'],
  ['factorUnit', '因子单位'],
  ['activityUnit', '活动数据单位'],
  ['region', '地区'],
  ['regionCode', '地区代码'],
  ['regionLevel', '地区层级'],
  ['year', '年份'],
  ['tags', '标签'],
  ['techRoute', '技术路线'],
  ['materialOrigin', '物料来源'],
  ['systemBoundary', '系统边界'],
  ['methodology', '方法学'],
  ['systemModel', '系统模型'],
  ['gwpVersion', 'GWP版本'],
  ['dataQuality', '数据质量'],
  ['dqr', 'DQR'],
  ['uncertainty', '不确定性'],
  ['authoritative', '权威性'],
  ['sourceRecordId', '源记录ID'],
  ['sourceUrl', '来源链接'],
  ['citation', '引用']
]

function cell(v) {
  if (v == null) return ''
  if (Array.isArray(v)) return v.join('；')
  if (typeof v === 'object') return JSON.stringify(v)
  return v
}

const summary = []

for (const lib of LIBS) {
  const srcPath = join(SRC, lib.file)
  const buf = readFileSync(srcPath)
  const fileData = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)

  const { rows, errors } = runAdapter(lib.id, fileData, {})
  // 逐行规范化，得到完整统一字段
  const normalized = rows.map(r => normalizeFactor(r, { sourceLibraryId: lib.id }))

  // 组装导出二维表
  const header = COLS.map(([k, label]) => label)
  const data = normalized.map(f => COLS.map(([k]) => cell(f[k])))

  const ws = XLSX.utils.aoa_to_sheet([header, ...data])
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, '统一因子')
  const outPath = join(OUT, lib.out)
  XLSX.writeFile(wb, outPath)

  summary.push({
    lib: lib.id,
    label: lib.out,
    rawRows: rows.length,
    normalized: normalized.length,
    errors: errors.length,
    outPath
  })
  console.log(`[${lib.id}] raw=${rows.length} normalized=${normalized.length} errors=${errors.length} → ${outPath}`)
  if (errors.length) {
    console.log('  前5条错误:')
    errors.slice(0, 5).forEach(e => console.log(`    row${e.rowNo}: ${e.reason}`))
  }
}

writeFileSync(join(OUT, '_导出汇总.json'), JSON.stringify(summary, null, 2), 'utf8')
console.log('\n完成，汇总写入 _导出汇总.json')
