/**
 * 把本地 4 个排放因子库 Excel 解析成统一因子行，合并导出为单个 Excel：
 *   - 每库一个 sheet（国家库/CPCD/IPCC/EF3.1）
 *   - 首 sheet「总览」汇总各库行数与覆盖范围
 * 复用已验证的 factorImportAdapters.js + factorDataContract.js，不重新实现解析逻辑。
 *
 * 用法：node exportFactorLibrariesCombined.mjs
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

// 库 id → 源文件名 + sheet 名
const LIBS = [
  { id: 'NATIONAL-GEF', file: '国家温室气体排放因子数据库_第二版_完整.xlsx', sheet: '国家库', label: '国家温室气体排放因子数据库' },
  { id: 'CPCD', file: 'CPCD（2026）V1.xlsx', sheet: 'CPCD', label: 'CPCD（2026）' },
  { id: 'IPCC', file: 'IPCC_EFDB_output.xlsx', sheet: 'IPCC', label: 'IPCC EFDB' },
  { id: 'ELCD', file: 'EF-LCIAMethod_CF(EF-v3.1).xlsx', sheet: 'EF3.1', label: 'EF-LCIAMethod（EF3.1）' }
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
  ['gasSymbol', '气体符号'],
  ['gasGroup', '气体分组'],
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

const wb = XLSX.utils.book_new()
const summaryRows = [['来源库', '库ID', 'Sheet名', '因子行数', '解析错误数', '覆盖范围']]

const KIND_CN = {
  emission_factor: '排放因子',
  energy_conversion: '折标系数',
  gwp: 'GWP值',
  process_parameter: '过程参数（含碳/氧化率等）',
  lca_unit_process: '生命周期单位过程',
  lcia_characterization_factor: 'LCIA特征化因子'
}

// GWP 归集：所有 factorKind === 'gwp' 的行，从各库 sheet 中抽出，独立成「GWP」sheet
const gwpRows = []

for (const lib of LIBS) {
  const srcPath = join(SRC, lib.file)
  const buf = readFileSync(srcPath)
  const fileData = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)

  const { rows, errors } = runAdapter(lib.id, fileData, {})
  const normalized = rows.map(r => normalizeFactor(r, { sourceLibraryId: lib.id }))

  // 抽出 GWP 因子（factorKind === 'gwp'）到独立 sheet；
  // EF3.1 的 LCIA 特征化因子（climate change 方法，语义同 GWP-100/AR5）也归入 GWP sheet，
  // 避免其被孤立在 EF3.1 sheet 里既不参与匹配也不参与折算。
  const nonGwp = []
  for (const f of normalized) {
    if (f.factorKind === 'gwp' || f.factorKind === 'lcia_characterization_factor') gwpRows.push(f)
    else nonGwp.push(f)
  }

  const header = COLS.map(([k, label]) => label)
  const data = nonGwp.map(f => COLS.map(([k]) => cell(f[k])))

  const ws = XLSX.utils.aoa_to_sheet([header, ...data])
  XLSX.utils.book_append_sheet(wb, ws, lib.sheet)

  // 覆盖范围：按 factorKind 统计（不含已抽出的 GWP）
  const kindCount = {}
  for (const f of nonGwp) {
    const k = f.factorKind || 'unknown'
    kindCount[k] = (kindCount[k] || 0) + 1
  }
  const coverage = Object.entries(kindCount)
    .map(([k, n]) => `${KIND_CN[k] || k}(${n})`)
    .join('、')

  summaryRows.push([lib.label, lib.id, lib.sheet, nonGwp.length, errors.length, coverage])
  console.log(`[${lib.id}] ${lib.sheet} rows=${nonGwp.length} (gwp抽出=${normalized.length - nonGwp.length}) errors=${errors.length}`)
}

// 独立 GWP sheet（GWP 全球增温潜势系数库）
const gwpHeader = COLS.map(([k, label]) => label)
const gwpData = gwpRows.map(f => COLS.map(([k]) => cell(f[k])))
const wsGwp = XLSX.utils.aoa_to_sheet([gwpHeader, ...gwpData])
XLSX.utils.book_append_sheet(wb, wsGwp, 'GWP')
summaryRows.push(['GWP 全球增温潜势系数库', 'GWP', 'GWP', gwpRows.length, 0, 'GWP值(AR5/AR6) + LCIA气候特征化因子(AR5)'])

const wsOverview = XLSX.utils.aoa_to_sheet(summaryRows)
wsOverview['!cols'] = [{ wch: 30 }, { wch: 16 }, { wch: 10 }, { wch: 10 }, { wch: 12 }, { wch: 60 }]
XLSX.utils.book_append_sheet(wb, wsOverview, '总览')
// 总览放最前（xlsx 0.18.5 无 book_set_sheet_order，手动重排 SheetNames）
wb.SheetNames = ['总览', ...LIBS.map(l => l.sheet), 'GWP']

const outPath = join(OUT, '排放因子库_统一合并.xlsx')
XLSX.writeFile(wb, outPath)
console.log(`\n完成 → ${outPath}`)
console.log(`总因子行数：${summaryRows.slice(1).reduce((s, r) => s + r[3], 0)}`)
