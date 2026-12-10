/**
 * 给「排放因子库_统一合并.xlsx」追加两个开发对照 sheet：
 *   - 字段字典：统一 Excel 29 列的列名/字段key/类型/枚举值/示例/说明
 *   - 入库映射：统一 Excel 列 → t_ef_factor / t_ef_database DDL 字段 的映射 + 库编码对应
 * 直接读现有合并文件追加，不重新解析源库。
 *
 * 用法：node appendFieldDictionary.mjs
 */
import * as XLSX from 'xlsx'
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(__dirname, '../../98输出材料/09排放因子库/统一因子Excel')
const FILE = join(OUT, '排放因子库_统一合并.xlsx')

// ---- 库编码映射（合并 Excel「来源库」列 → t_ef_database.db_code / db_type）----
const DB_MAP = [
  ['来源库值（Excel）', '库ID', 'db_code', 'db_name', 'db_type', 'source_tier', 'version'],
  ['NATIONAL-GEF', 'NATIONAL-GEF', 'NATIONAL-GEF', '国家温室气体排放因子数据库', '国家官方', 1, '第二版'],
  ['CPCD', 'CPCD', 'CPCD', 'CPCD（2026）', '国家官方', 1, '2026 V1'],
  ['IPCC', 'IPCC', 'IPCC', 'IPCC EFDB', '国际通用', 3, 'EFDB 2006'],
  ['ELCD', 'ELCD', 'ELCD', 'EF-LCIAMethod（EF3.1）', '生命周期数据库', 3, '3.1']
]

// ---- 字段字典：Excel 29 列逐一说明 ----
const FIELD_DICT = [
  ['序号', '列名（Excel表头）', '字段key', '类型', '枚举/取值', '说明'],
  [1, '因子ID', 'factorId', 'string', '库内业务编码，如 CPCD-EN-001', '入库后映射 t_ef_factor.factor_id，库内唯一'],
  [2, '来源库', 'sourceLibraryId', 'string', 'NATIONAL-GEF / CPCD / IPCC / ELCD', '见「入库映射」sheet 库编码对照，对应 t_ef_database.db_code'],
  [3, '因子种类', 'factorKind', 'enum', '见下方 factorKind 枚举表', '决定因子语义，对应业务维度；DDL 无此列，由 db_type/gas_type 等派生或加字段'],
  [4, '名称', 'name', 'string', '中文名', '映射 t_ef_factor.name'],
  [5, '英文名', 'nameEn', 'string', '国际库英文名', '映射 t_ef_factor.name_en'],
  [6, '活动ID', 'activityId', 'string', 'electricity_grid-average_east-china 等', '跨库对齐精确键，映射 t_ef_factor.activity_id'],
  [7, '类别', 'category', 'enum', '能源/原材料/资源/运输/废气/废水/固废/转换系数', '映射 t_ef_factor.category'],
  [8, '气体', 'gasType', 'enum', 'CO₂e/CO₂/CH₄/N₂O/SF₆/CF₄/NF₃/HFC...', '映射 t_ef_factor.gas_type（CO2e/CO2/CH4/N2O）'],
  [9, '因子值', 'factorValue', 'decimal', '数值字符串', '映射 t_ef_factor.value（DECIMAL(20,8)）'],
  [10, '因子单位', 'factorUnit', 'string', 'kgCO₂e/kWh、tCO₂/TJ...', '映射 t_ef_factor.factor_unit；入库前建议 normalizeUnitCode 归一（₂→2）'],
  [11, '活动数据单位', 'activityUnit', 'string', 'kWh、t、TJ...', '映射 t_ef_factor.activity_unit'],
  [12, '地区', 'region', 'string', '全国/华东/中国江苏/全球...', '映射 t_ef_factor.region'],
  [13, '地区代码', 'regionCode', 'string', 'CN、CN-JS...', 'DDL 无专用列，可并入 region 或另加'],
  [14, '地区层级', 'regionLevel', 'enum', 'national/grid/province/global/region', '辅助信息，DDL 无列，匹配时用于地理代表性别名'],
  [15, '年份', 'year', 'string', '2022、2006指南', '映射 t_ef_factor.year（VARCHAR 兼容非纯年份）'],
  [16, '标签', 'tags', 'list', '逗号分隔匹配关键词', '映射 t_ef_factor.tags（逗号分隔字符串）'],
  [17, '技术路线', 'techRoute', 'string', '热轧/电炉/转炉/燃烧/GWP折算', '映射 t_ef_factor.tech_route'],
  [18, '物料来源', 'materialOrigin', 'string', '原生/再生', '映射 t_ef_factor.material_origin'],
  [19, '系统边界', 'systemBoundary', 'enum', 'cradle-to-gate/gate-to-gate/direct-combustion/cradle-to-grave/consumption', '映射 t_ef_factor.system_boundary'],
  [20, '方法学', 'methodology', 'string', '如 IPCC 2006 Tier1', 'DDL 无列，可并入 tech_info'],
  [21, '系统模型', 'systemModel', 'enum', 'APOS/cut-off/Consequential/EN15804', 'Ecoinvent 专用，当前4库基本为空；DDL 无列'],
  [22, 'GWP版本', 'gwpVersion', 'enum', 'AR5/AR6', '映射 t_ef_factor.gwp_version（GWP参数库专用，防CO₂e二次乘算）'],
  [23, '数据质量', 'dataQuality', 'string', '实测/统计/文献/官方权威', '映射 t_ef_factor.data_grade'],
  [24, 'DQR', 'dqr', 'decimal', '1~5', '映射 t_ef_factor.dqr（DECIMAL(3,1)）'],
  [25, '不确定性', 'uncertainty', 'string', '±5%', '映射 t_ef_factor.uncertainty'],
  [26, '权威性', 'authoritative', 'bool', 'true/false', '映射 t_ef_factor.authoritative（1=官方权威）'],
  [27, '源记录ID', 'sourceRecordId', 'string', '源库内记录定位', '映射 t_ef_factor.source_json 的 dataset 或另存'],
  [28, '来源链接', 'sourceUrl', 'string', 'url', '映射 t_ef_factor.source_json 的 url'],
  [29, '引用', 'citation', 'string', '出处引用', '映射 t_ef_factor.source_json 或 tech_info']
]

// ---- factorKind 枚举表 ----
const KIND_ENUM = [
  ['factorKind 值', '中文', '语义', 'DDL 落地建议'],
  ['emission_factor', '排放因子', '绝对活动排放因子（能源/工业/废弃物/农业）', '正常因子，gas_type 必填'],
  ['energy_conversion', '折标系数', '标煤/热值折算系数（tce、TJ/万t）', '存 value，gas_type 可空'],
  ['gwp', 'GWP值', '增温潜势参数（AR5/AR6）', 'gwp_version 必填，gas_symbol 存气体符号'],
  ['process_parameter', '过程参数', '含碳量/碳氧化率/回收率/效率/损耗率等', 'value 为百分比或比值，gas_type 可空'],
  ['lcia_characterization_factor', 'LCIA特征化因子', 'flow×影响类别→CF 值（EF3.1）', '同 GWP 语义，gwp_version=AR6'],
  ['lca_unit_process', '生命周期单位过程', 'ecoSpold2 单位过程（Ecoinvent）', 'system_model 必填，当前4库无此数据']
]

// ---- 入库映射：Excel 列 → DDL 字段 ----
const IMPORT_MAP = [
  ['t_ef_factor 字段', '来源（合并Excel列）', '转换/校验规则', '备注'],
  ['db_id', '（按来源库 join t_ef_database）', '由 db_code 查 id', '外键，导入时先确保 t_ef_database 存在对应 db_code'],
  ['factor_id', '因子ID', '直接写入；需库内唯一（uk_factor_id）', '若源库无稳定编码，可 db_code + 序号 生成'],
  ['activity_id', '活动ID', '直接写入', '为空则匹配走 tags/名称模糊'],
  ['name', '名称', '直接写入，NOT NULL', ''],
  ['name_en', '英文名', '直接写入', '国际库有值'],
  ['category', '类别', '直接写入', ''],
  ['gas_type', '气体', '归一：CO₂e→CO2e、CO₂→CO2、CH₄→CH4、N₂O→N2O', 'DDL 注释口径为 CO2e/CO2/CH4/N2O'],
  ['value', '因子值', '字符串→DECIMAL(20,8)', ''],
  ['factor_unit', '因子单位', 'normalizeUnitCode 归一（₂→2，CO2-e→CO2e）', ''],
  ['activity_unit', '活动数据单位', '直接写入', ''],
  ['region', '地区', '直接写入', '匹配前建议 normalizeRegion 归一（江苏→中国江苏）'],
  ['year', '年份', '直接写入 VARCHAR', ''],
  ['tech_route', '技术路线', '直接写入', ''],
  ['material_origin', '物料来源', '直接写入', '原生≠再生，8~10倍差，匹配时严格区分'],
  ['system_boundary', '系统边界', '直接写入', '空值走近似边界判定（过渡兼容）'],
  ['data_grade', '数据质量', '数据质量列', '实测/统计/文献'],
  ['dqr', 'DQR', '数值→DECIMAL(3,1)', ''],
  ['uncertainty', '不确定性', '直接写入', ''],
  ['authoritative', '权威性', 'true→1 / false→0', '官方库建议标 1'],
  ['gas_symbol', '（GWP库按气体名推断）', 'GWP 因子填 CO2/CH4/N2O/SF6...', '仅 GWP/参数库用'],
  ['gwp_version', 'GWP版本', '直接写入，GWP因子必填', 'AR5/AR6'],
  ['tags', '标签', 'list→逗号分隔字符串', '匹配关键词'],
  ['source_json', '来源链接+引用+源记录ID', '拼 {dataset, publisher, url}', 'JSON 字符串']
]

function appendSheet(wb, name, aoa, colWidths) {
  const ws = XLSX.utils.aoa_to_sheet(aoa)
  if (colWidths) ws['!cols'] = colWidths
  XLSX.utils.book_append_sheet(wb, ws, name)
}

const wb = XLSX.read(readFileSync(FILE), { type: 'buffer' })

// 若已存在旧 sheet 则先移除，避免重名
for (const name of ['字段字典', '入库映射', '库编码对照', 'factorKind枚举']) {
  const idx = wb.SheetNames.indexOf(name)
  if (idx >= 0) {
    wb.SheetNames.splice(idx, 1)
    delete wb.Sheets[name]
  }
}

appendSheet(wb, '库编码对照', DB_MAP, [{ wch: 18 }, { wch: 14 }, { wch: 14 }, { wch: 30 }, { wch: 14 }, { wch: 12 }, { wch: 12 }])
appendSheet(wb, 'factorKind枚举', KIND_ENUM, [{ wch: 30 }, { wch: 14 }, { wch: 44 }, { wch: 44 }])
appendSheet(wb, '字段字典', FIELD_DICT, [{ wch: 6 }, { wch: 20 }, { wch: 18 }, { wch: 12 }, { wch: 40 }, { wch: 52 }])
appendSheet(wb, '入库映射', IMPORT_MAP, [{ wch: 22 }, { wch: 30 }, { wch: 46 }, { wch: 40 }])

// 排序：总览 + 4库 + 4个对照sheet
wb.SheetNames = ['总览', '国家库', 'CPCD', 'IPCC', 'EF3.1', '库编码对照', 'factorKind枚举', '字段字典', '入库映射']

XLSX.writeFile(wb, FILE)
console.log('已追加 4 个开发对照 sheet 到：' + FILE)
console.log('Sheet 列表：', wb.SheetNames.join(' / '))
