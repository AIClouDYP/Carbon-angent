/**
 * 排放因子库「按库适配器」导入架构。
 *
 * 背景：四类主流数据库（国家库/CPCD/IPCC EFDB/EF3.1）+ Ecoinvent(ecoSpold2) 格式各异，
 *      无法用单一 CSV 固定表头导入。本模块把「解析原始文件 → 统一因子行」抽象为适配器，
 *       按 sourceLibraryId（库 id）路由到对应解析器，产出「一行一因子」的中间行（factor row）。
 *
 * 统一中间行字段（与 factorDataContract.normalizeFactor 输入对齐）：
 *   factorId / activityId / name / nameEn / category / gasType / factorValue / factorUnit /
 *   activityUnit / region / regionCode / regionLevel / year / tags / techRoute / materialOrigin /
 *   systemBoundary / methodology / systemModel / gwpVersion / dataQuality / dqr / uncertainty /
 *   authoritative / sourceRecordId / sourceUrl / citation
 *
 * 每个适配器输出 { rows: [factorRow], errors: [{rowNo, reason}] }。
 */
import * as XLSX from 'xlsx'

// ============================================================================
// 公共工具
// ============================================================================
function clean(v) {
  if (v == null) return ''
  return String(v).replace(/\s+/g, ' ').trim()
}

function toNum(v) {
  if (v == null || v === '') return null
  const n = parseFloat(String(v).replace(/[,，\s]/g, ''))
  return Number.isFinite(n) ? n : null
}

/**
 * 从 SheetJS 工作表读取为二维数组（单元格值），跳过全空行。
 */
export function sheetToRows(sheet, { headerRowIndex } = {}) {
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: true })
  return rows.filter(r => r.some(c => String(c ?? '').trim() !== ''))
}

/**
 * 定位真实表头行：在指定范围（默认前 12 行）内找含「必需关键词」最多的行。
 * CPCD 等文件表头不在第 1 行（有合并单元格/封面）。
 */
export function findHeaderRow(rows, requiredKeywords, scanTop = 12) {
  let bestIdx = -1
  let bestScore = 0
  const limit = Math.min(scanTop, rows.length)
  for (let i = 0; i < limit; i++) {
    const cells = (rows[i] || []).map(clean)
    const score = requiredKeywords.reduce((s, kw) => s + (cells.some(c => c.includes(kw)) ? 1 : 0), 0)
    if (score > bestScore) { bestScore = score; bestIdx = i }
  }
  return { headerIdx: bestIdx, score: bestScore }
}

/**
 * 用表头名定位列下标（支持中文/英文表头，首个命中的列）。
 */
export function colIndex(headerRow, ...names) {
  for (const n of names) {
    const i = headerRow.findIndex(h => clean(h).includes(n))
    if (i >= 0) return i
  }
  return -1
}

// ============================================================================
// 适配器 1：国家温室气体排放因子数据库（第二版）
//   94 张 sheet，绝大多数是「纵向键值表」：
//     row 0 = 表标题（跳过），row 1 = 表头，row 2+ = 数据
//   表头特征：含「因子/排放因子/单位」的列（标题行不含这些词，据此区分）
//   特例：04-CCER 区域电网基准线是「区域 × 年份-方法」二维矩阵，需透视。
// ============================================================================
export function nationalGefAdapter(sheets) {
  const rows = []
  const errors = []
  Object.keys(sheets).forEach(sheetName => {
    const sheet = sheets[sheetName]
    if (!sheet || !sheet['!ref']) return
    // 跳过说明/封面类 sheet
    if (/^00-|说明|封面|目录/i.test(sheetName)) return
    const grid = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: true })
    if (grid.length < 3) return

    // ===== 特例：CCER 区域电网基准线（二维矩阵透视）=====
    if (/CCER|基准线/.test(sheetName)) {
      const header = (grid[1] || []).map(clean) // ["区域电网","OM 2024","BM 2024",...]
      for (let r = 2; r < grid.length; r++) {
        const line = grid[r] || []
        const region = clean(line[0])
        if (!region) continue
        for (let c = 1; c < header.length; c++) {
          const val = toNum(line[c])
          if (val == null) continue
          const methodYear = clean(header[c]) // 如 "OM 2024" / "BM 2024"
          const mm = methodYear.match(/^(OM|BM)\s*(20\d{2})$/i)
          rows.push({
            factorId: null,
            name: region + '·' + methodYear,
            category: '能源',
            gasType: 'CO₂',
            factorValue: String(val),
            factorUnit: 'tCO₂/MWh',
            activityUnit: 'MWh',
            region: region.replace(/区域电网|区域|电网/g, ''),
            regionLevel: 'grid',
            year: mm ? mm[2] : '',
            tags: [region, methodYear, 'CCER'],
            systemBoundary: 'consumption',
            authoritative: true,
            methodology: mm ? (mm[1].toUpperCase() === 'OM' ? 'OM 电量边际' : 'BM 容量边际') : '',
            sourceRecordId: sheetName + ':' + region + ':' + methodYear
          })
        }
      }
      return
    }

    // ===== 常规纵向键值表 =====
    // 表头行：同时含「名称类」列(燃料/类型/区域/省份/气体/类别/工艺/适用条件/名称)
    //         且含「因子/排放因子/因子值/单位」列的行（标题行如「…排放因子」只含后者不含前者）
    const NAME_CLASS = /燃料|类型|区域|省份|气体|类别|工艺|适用条件|名称/
    const FACTOR_CLASS = /因子|排放因子|因子值|^单位$|单位\(|\(单位/
    let headerIdx = -1
    for (let i = 0; i < Math.min(4, grid.length); i++) {
      const cells = (grid[i] || []).map(clean)
      const hasName = cells.some(c => NAME_CLASS.test(c))
      const hasFactor = cells.some(c => FACTOR_CLASS.test(c))
      if (hasName && hasFactor) { headerIdx = i; break }
    }
    if (headerIdx < 0) return
    const header = grid[headerIdx].map(clean)
    // 名称列 = 第一个「燃料/类型/区域/省份/气体/类别/工艺/适用条件/名称」列
    const nameCol = header.findIndex(h => /燃料|类型|区域|省份|气体|类别|工艺|适用条件|名称/.test(h))
    if (nameCol < 0) return
    // 单位列：仅匹配「单位」精确列（如发电行业/GWP），或表头内嵌单位
    const unitCol = header.findIndex(h => /^单位$/.test(h))
    // 因子值列：排除名称列、单位列、变异系数列后的「因子/排放因子」列，否则首个非空数值列
    let valueCol = header.findIndex((h, i) => i !== nameCol && i !== unitCol && !/变异系数|系数/.test(h) && /因子|排放因子|因子值/.test(h))
    if (valueCol < 0) {
      valueCol = header.findIndex((h, i) => i !== nameCol && i !== unitCol && !/变异系数|系数/.test(h) && h !== '')
    }
    if (valueCol < 0) return
    const baseUnit = inferUnitFromSheet(sheetName)
    const baseActivityUnit = inferActivityUnitFromSheet(sheetName)
    const baseCategory = inferCategoryFromSheet(sheetName)
    for (let r = headerIdx + 1; r < grid.length; r++) {
      const line = grid[r] || []
      const rowName = clean(line[nameCol])
      if (!rowName || rowName === '—' || rowName === '--') continue
      // 独立单位列优先，其次表头内嵌单位，最后按 sheet 名推断
      const unit = (unitCol >= 0 && clean(line[unitCol]))
        ? clean(line[unitCol])
        : (extractUnitFromHeader(header[valueCol]) || baseUnit)
      const val = toNum(line[valueCol])
      if (val == null) continue
      const gasType = inferGasFromSheet(sheetName, unit)
      // 活动数据单位：优先从因子单位的分母推导（kgCO₂/TJ→TJ、tCO₂/t→t、kgN₂O/(head·year)→head·year）
      const activityUnit = inferActivityUnitFromFactorUnit(unit) || baseActivityUnit
      rows.push({
        factorId: null,
        name: rowName,
        category: baseCategory,
        gasType,
        factorValue: String(val),
        factorUnit: unit,
        activityUnit,
        region: inferRegionFromName(rowName, sheetName),
        regionLevel: inferRegionLevelFromName(rowName),
        year: inferYearFromSheet(sheetName),
        tags: [rowName, sheetName],
        systemBoundary: inferBoundaryFromSheet(sheetName),
        authoritative: true,
        sourceRecordId: sheetName + ':' + rowName
      })
    }
  })
  return { rows, errors }
}

// 从表头内嵌单位提取（如「因子(tCO₂/TJ)」「因子(kg/(head·day))」「因子(kgN₂O-N/kgN)」）
// 括号平衡匹配：从第一个「(」开始配对，取最外层括号内的完整单位串
function extractUnitFromHeader(h) {
  if (!h) return ''
  const open = h.indexOf('(')
  const openC = h.indexOf('（')
  // 优先用「(」，若「（」更靠前则用全角
  let lo = open
  if (open < 0 || (openC >= 0 && openC < open)) lo = openC
  if (lo < 0) return ''
  const openCh = h[lo]
  const closeCh = openCh === '(' ? ')' : '）'
  let depth = 0
  for (let i = lo; i < h.length; i++) {
    if (h[i] === openCh) depth++
    else if (h[i] === closeCh) { depth--; if (depth === 0) { const inner = h.slice(lo + 1, i).trim(); if (inner && !/^AR\d+$/i.test(inner)) return inner; break } }
  }
  return ''
}

// ============================================================================
// 适配器 2：CPCD（2026）
//   范围一：header@row3，列 序号/排放源/燃料·物料·过程/活动数据单位/排放因子tCO2e/
//           排放因子tCO₂/排放因子kgCH₄/排放因子kgN₂O/计算方法·数据来源/备注
//           → 每行按 4 个气体列拆成多行（tCO2e 与 tCO₂/CH₄/N₂O 分开）
//   范围二：header@row3，单「排放因子」列 + 「排放因子单位」列（外购电/热/蒸汽）
//   范围三：header@row3，单「排放因子」列 + 「排放因子单位」列（产品碳足迹，摇篮到大门）
// ============================================================================
export function cpcdAdapter(sheets) {
  const rows = []
  const errors = []
  Object.keys(sheets).forEach(sheetName => {
    if (/^GWP值$/.test(sheetName)) {
      rows.push(...parseCpcdGwpSheet(sheets[sheetName], errors))
      return
    }
    if (!/范围[一二三]/.test(sheetName)) return
    const sheet = sheets[sheetName]
    const grid = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: true })
    if (grid.length < 4) return
    // 定位真实表头行（范围一/二/三表头都在 row3）
    const { headerIdx } = findHeaderRow(grid, ['排放因子', '活动数据', '单位', '来源', '能源类型', '产品或服务', '燃料'], 12)
    if (headerIdx < 0) { errors.push({ rowNo: 0, reason: sheetName + ' 未定位到表头' }); return }
    const header = grid[headerIdx].map(clean)

    const scopeLabel = /范围一/.test(sheetName) ? '范围一（直接排放）' : /范围二/.test(sheetName) ? '范围二（外购能源）' : '范围三（全生命周期）'
    const boundary = /范围三/.test(sheetName) ? 'cradle-to-gate' : /范围二/.test(sheetName) ? 'consumption' : 'direct-combustion'

    for (let r = headerIdx + 1; r < grid.length; r++) {
      const line = grid[r] || []
      const seq = clean(line[0])
      if (!seq && !line.some(c => clean(c))) continue

      // ===== 范围一：4 气体列拆分 =====
      if (/范围一/.test(sheetName)) {
        const name = clean(line[2]) // 燃料/物料/过程
        if (!name) continue
        const unit = clean(line[3]) // 活动数据单位
        const source = clean(line[8]) // 计算方法/数据来源
        const note = clean(line[9]) // 备注
        const gasCols = [
          { key: 'CO₂e', idx: 4, u: 'tCO₂e/' + unit },
          { key: 'CO₂', idx: 5, u: 'tCO₂/' + unit },
          { key: 'CH₄', idx: 6, u: 'kgCH₄/' + unit },
          { key: 'N₂O', idx: 7, u: 'kgN₂O/' + unit }
        ]
        gasCols.forEach(g => {
          const val = toNum(line[g.idx])
          if (val == null) return
          rows.push({
            factorId: null,
            name: name,
            category: inferCategoryFromName(name),
            gasType: g.key,
            factorValue: String(val),
            factorUnit: g.u,
            activityUnit: unit,
            region: '全国',
            year: '2026',
            tags: [name, scopeLabel, clean(line[1])],
            systemBoundary: boundary,
            authoritative: true,
            citation: source + (note ? '（' + note + '）' : ''),
            sourceRecordId: sheetName + ':' + name + ':' + g.key
          })
        })
        continue
      }

      // ===== 范围二 / 范围三：单因子列 =====
      let name = ''
      let unit = ''
      let value = null
      let source = ''
      let region = '全国'
      if (/范围二/.test(sheetName)) {
        name = clean(line[2]) // 能源类型
        region = clean(line[3]) || '全国'
        unit = clean(line[4]) // 活动数据单位
        value = toNum(line[5]) // 排放因子
        const fu = clean(line[6]) // 排放因子单位
        source = clean(line[7])
        if (value == null || !name) return
        // 因子单位 = 排放因子单位 / 活动数据单位（如 t CO2/MWh）
        const factorUnit = fu || 'tCO₂/' + unit
        rows.push({
          factorId: null,
          name: name,
          category: inferCategoryFromName(name),
          gasType: inferGasFromUnit(factorUnit),
          factorValue: String(value),
          factorUnit: factorUnit,
          activityUnit: unit,
          region: region,
          regionLevel: inferRegionLevelFromName(region),
          year: '2026',
          tags: [name, scopeLabel, clean(line[1])],
          systemBoundary: boundary,
          authoritative: true,
          citation: source,
          sourceRecordId: sheetName + ':' + name + ':' + region
        })
      } else {
        name = clean(line[3]) // 产品或服务
        const sb = clean(line[4]) // 系统边界
        value = toNum(line[5]) // 排放因子
        const fu = clean(line[6]) // 排放因子单位
        source = clean(line[7]) // 计算方法
        if (value == null || !name) return
        rows.push({
          factorId: null,
          name: name,
          category: inferCategoryFromName(name),
          gasType: 'CO₂e',
          factorValue: String(value),
          factorUnit: fu || 'kgCO₂e/kg',
          activityUnit: inferActivityUnitFromUnit(fu),
          region: '全国',
          year: '2026',
          tags: [name, scopeLabel, clean(line[1]), clean(line[2])],
          systemBoundary: sb && /摇篮到大门|cradle-to-gate/i.test(sb) ? 'cradle-to-gate' : (sb || boundary),
          authoritative: true,
          methodology: source,
          sourceRecordId: sheetName + ':' + name
        })
      }
    }
  })
  return { rows, errors }
}

function inferGasFromUnit(unit) {
  if (!unit) return 'CO₂e'
  if (/CH4|CH₄|甲烷/.test(unit)) return 'CH₄'
  if (/N2O|N₂O|氧化亚氮/.test(unit)) return 'N₂O'
  if (/CO2|CO₂/.test(unit)) return 'CO₂'
  return 'CO₂e'
}

// ============================================================================
// CPCD「GWP值」sheet：温室气体全球增温潜势（AR5/AR6 双版本）
//   表头@row3：温室气体类别 / 物质名称牌号 / 化学式组分 / GWP100(IPCC AR5) / GWP100(IPCC AR6)
//   数据@row4+：每气体一行，AR5 与 AR6 列拆成两行 GWP 因子（factorKind=gwp）
//   归入「GWP 全球增温潜势系数库」，与 gwpLibrary.js 口径对齐。
// ============================================================================
const GWP_GAS_GROUP_MAP = {
  '二氧化碳': '基准气体', '甲烷': '甲烷', '氧化亚氮': '氧化亚氮',
  '氢氟碳化物': 'HFCs', '全氟碳化物': 'PFCs', '六氟化硫': '其他含氟气体',
  '三氟化氮': '其他含氟气体', '混合物': '混合物'
}

// 化学式原文 → 与 gwpLibrary.js 种子库一致的「标准气体符号」（带下标）。
// 目的：CPCD 导入的 GWP 因子 gasSymbol 必须与种子库 gasSymbol 同口径，
//       否则 convertWithFactors 里 gasSymbol.toLowerCase() === key 匹配不上。
const FORMULA_TO_SYMBOL = {
  'CO2': 'CO₂',
  'CH4': 'CH₄',
  'N2O': 'N₂O',
  'SF6': 'SF₆',
  'NF3': 'NF₃',
  'CF4': 'CF₄',
  'C2F6': 'C₂F₆',
  'C3F8': 'C₃F₈',
  'C4F10': 'C₄F₁₀',
  'C5F12': 'C₅F₁₂',
  'C6F14': 'C₆F₁₄',
  'C7F16': 'C₇F₁₆',
  'C8F18': 'C₈F₁₈',
  'c-C4F8': 'c-C₄F₈',
  'n-C7F16': 'C₇F₁₆',
  'n-C8F18': 'C₈F₁₈',
  'CHF3': 'HFC-23',
  'CH2F2': 'HFC-32',
  'CHF2CF3': 'HFC-125',
  'CHF2CHF2': 'HFC-134',
  'CH2FCF3': 'HFC-134a',
  'CH2FCHF2': 'HFC-143',
  'CH3CF3': 'HFC-143a',
  'CH3CHF2': 'HFC-152a',
  'CF3CF2CHF2': 'HFC-227ca',
  'CF3CHFCF3': 'HFC-227ea',
  'CHF2CHFCF3': 'HFC-236ea',
  'CF3CH2CF3': 'HFC-236fa',
  'CH2FCHFCF3': 'HFC-245eb',
  'CHF2CH2CF3': 'HFC-245fa',
  'CH3CF2CH2CF3': 'HFC-365mfc',
  'CF3CHFCHFCF2CF3': 'HFC-43-10mee',
  '(E)-CF3CH=CHF': 'HFO-1234ze(E)',
  'CF3CF=CH2': 'HFO-1234yf',
  '(E)-CF3CH=CHCF3': 'HFO-1336mzz(E)',
  '(Z)-CF3CH=CHCF3': 'HFO-1336mzz(Z)'
}
function normalizeGasSymbol(formula, name) {
  if (formula && FORMULA_TO_SYMBOL[formula]) return FORMULA_TO_SYMBOL[formula]
  // HFC/HFO 兜底：名称里带 HFC-xxx / HFO-xxx 直接用名称
  const m = clean(name).match(/\b(HFC|HFO)-\d+[a-z]*(?:\([EeZz]\))?/i)
  if (m) return m[0].replace(/\(e\)/i, '(E)').replace(/\(z\)/i, '(Z)')
  return formula || name
}

function parseCpcdGwpSheet(sheet, errors) {
  const rows = []
  const grid = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: true })
  if (grid.length < 5) { errors.push({ rowNo: 0, reason: 'GWP值 sheet 无数据' }); return rows }
  const header = grid[3].map(clean)
  const c = {
    group: colIndex(header, '温室气体类别'), name: colIndex(header, '物质名称'),
    formula: colIndex(header, '化学式'), ar5: colIndex(header, 'AR5'), ar6: colIndex(header, 'AR6')
  }
  if (c.name < 0) { errors.push({ rowNo: 0, reason: 'GWP值 sheet 未定位到表头' }); return rows }
  const ar5Idx = c.ar5 >= 0 ? c.ar5 : header.findIndex(h => /AR5/.test(h))
  const ar6Idx = c.ar6 >= 0 ? c.ar6 : header.findIndex(h => /AR6/.test(h))
  for (let r = 4; r < grid.length; r++) {
    const line = grid[r] || []
    const group = clean(line[c.group])
    const name = clean(line[c.name])
    const formula = clean(line[c.formula])
    if (!name || /当量|计算采用|一致/.test(name)) continue
    const gasSymbol = normalizeGasSymbol(formula, name)
    const gasGroup = GWP_GAS_GROUP_MAP[group] || '其他'
    // 甲烷口径统一：与 gwpLibrary.js 种子一致——AR6 必须区分化石源/非化石源，
    // 「不区分来源」只有 AR5 单一值(28)合法；AR6 的混合值(27.9)是无效口径，跳过以免三行打架触发熔断。
    const isCh4NoSplit = gasSymbol === 'CH₄' && /不区分来源/.test(name)
    const pushVersion = (version, idx, val) => {
      const n = toNum(val)
      if (n == null) return
      if (isCh4NoSplit && version === 'AR6') return
      rows.push({
        factorId: null,
        activityId: 'gwp_' + name.replace(/[^\w\u4e00-\u9fa5]/g, '-').toLowerCase() + '_' + version.toLowerCase(),
        name: name + '（' + version + '）',
        category: 'GWP折算',
        gasType: formula || name,
        gasSymbol,
        gasGroup,
        factorValue: String(n),
        factorUnit: 'kgCO₂e/kg',
        activityUnit: 'kg',
        region: '全球',
        year: version === 'AR5' ? '2013' : '2021',
        tags: ['GWP', '折算系数', gasSymbol, version, group].filter(Boolean),
        techRoute: 'GWP折算',
        techInfo: version + ' GWP-100 · ' + name,
        gwpVersion: version,
        factorKind: 'gwp',
        authoritative: true,
        sourceRecordId: 'GWP值:' + name + ':' + version,
        citation: 'CPCD（2026）GWP值 · IPCC ' + version
      })
    }
    pushVersion('AR5', ar5Idx, line[ar5Idx])
    pushVersion('AR6', ar6Idx, line[ar6Idx])
  }
  return rows
}

function inferActivityUnitFromUnit(factorUnit) {
  if (!factorUnit) return ''
  const m = String(factorUnit).match(/\/(.+)$/)
  return m ? m[1].trim() : ''
}

// ============================================================================
// 适配器 3：IPCC EFDB（宽表 21 列 → 统一行）
// ============================================================================
const IPCC_GAS_MAP = {
  'CARBON DIOXIDE': 'CO₂', 'METHANE': 'CH₄', 'NITROUS OXIDE': 'N₂O',
  'CF4': 'CF₄', 'C2F6': 'C₂F₆', 'SF6': 'SF₆', 'NF3': 'NF₃'
}
export function ipccEfdbAdapter(sheets) {
  const rows = []
  const errors = []
  const sheet = sheets['Sheet1'] || sheets[Object.keys(sheets)[0]]
  if (!sheet) return { rows, errors }
  const grid = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: true })
  if (grid.length < 2) return { rows, errors }
  const header = grid[0].map(clean)
  const c = {
    id: colIndex(header, 'EF ID'), cat: colIndex(header, '2006 Source'), gas: colIndex(header, 'Gas'),
    fuel: colIndex(header, 'Fuel 2006'), type: colIndex(header, 'Type of parameter'),
    desc: colIndex(header, 'Description'), region: colIndex(header, 'Region'),
    value: colIndex(header, 'Value'), unit: colIndex(header, 'Unit'), source: colIndex(header, 'Source of data')
  }
  if (c.id < 0 || c.value < 0) { errors.push({ rowNo: 0, reason: 'EFDB 表头缺少 EF ID 或 Value 列' }); return { rows, errors } }
  for (let r = 1; r < grid.length; r++) {
    const line = grid[r] || []
    const val = toNum(line[c.value])
    if (val == null) continue
    const gasRaw = clean(line[c.gas]).toUpperCase()
    const gasType = IPCC_GAS_MAP[gasRaw] || gasRaw
    const typeRaw = clean(line[c.type])
    const isDefault = /default/i.test(typeRaw)
    rows.push({
      factorId: clean(line[c.id]),
      name: clean(line[c.desc]) || clean(line[c.fuel]),
      nameEn: clean(line[c.fuel]),
      category: clean(line[c.cat]),
      gasType,
      factorValue: String(val),
      factorUnit: clean(line[c.unit]),
      activityUnit: clean(line[c.unit]).split('/')[1] || '',
      region: clean(line[c.region]),
      regionLevel: inferRegionLevel(clean(line[c.region])),
      year: '',
      tags: [clean(line[c.fuel]), clean(line[c.cat])],
      dataQuality: typeRaw,
      dqr: isDefault ? 2 : 3, // default 比 measured 更权威（层级1缺省值）
      authoritative: isDefault,
      sourceRecordId: clean(line[c.id]),
      citation: clean(line[c.source])
    })
  }
  return { rows, errors }
}

// ============================================================================
// 适配器 4：EF-LCIAMethod_CF（EF3.1 特征化因子表）
//   flow × impact category → CF 值，定位为 LCIA_CF / GWP 语义。
// ============================================================================
export function efLciaAdapter(sheets) {
  const rows = []
  const errors = []
  const sheet = sheets['lciamethods_CF'] || sheets[Object.keys(sheets).find(k => /CF/i.test(k))]
  if (!sheet) { errors.push({ rowNo: 0, reason: '未找到 lciamethods_CF 工作表' }); return { rows, errors } }
  const grid = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: true })
  if (grid.length < 2) return { rows, errors }
  const header = grid[0].map(clean)
  const c = {
    flow: colIndex(header, 'FLOW_name'), method: colIndex(header, 'LCIAMethod_name'),
    cf: colIndex(header, 'CF'), loc: colIndex(header, 'LCIAMethod_location'),
    cls0: colIndex(header, 'FLOW_class0'), cls1: colIndex(header, 'FLOW_class1'), uuid: colIndex(header, 'FLOW_uuid')
  }
  if (c.flow < 0 || c.cf < 0) { errors.push({ rowNo: 0, reason: 'CF 表头缺少 FLOW_name 或 CF 列' }); return { rows, errors } }
  // 只取气候相关影响类别
  const CLIMATE_RE = /climate/i
  for (let r = 1; r < grid.length; r++) {
    const line = grid[r] || []
    const method = clean(line[c.method])
    if (!CLIMATE_RE.test(method)) continue
    const val = toNum(line[c.cf])
    if (val == null) continue
    const flowName = clean(line[c.flow])
    // EF3.1 Climate change 方法学特征化因子采用 IPCC AR5 GWP-100（2019 发布，非 AR6）
    const gasSymbol = inferGasSymbolFromFlowName(flowName)
    rows.push({
      factorId: null,
      name: flowName,
      nameEn: flowName,
      category: 'GWP折算',
      gasType: flowName.includes('carbon dioxide') || flowName.includes('CO2') ? 'CO₂' : flowName,
      gasSymbol,
      gasGroup: inferGasGroupFromSymbol(gasSymbol),
      factorValue: String(val),
      factorUnit: 'kgCO₂e/kg',
      activityUnit: 'kg',
      region: clean(line[c.loc]),
      year: '2013',
      tags: [flowName, method, clean(line[c.cls0]), clean(line[c.cls1])].filter(Boolean),
      systemBoundary: 'cradle-to-gate',
      methodology: method,
      gwpVersion: 'AR5',
      factorKind: 'lcia_characterization_factor',
      sourceRecordId: clean(line[c.uuid])
    })
  }
  return { rows, errors }
}

// ============================================================================
// 适配器 5：Ecoinvent（ecoSpold2 XML）
//   1 文件 = 1 activity dataset；每条 elementaryExchange = 归一化环境流。
//   factorKind = lca_unit_process，需 systemModel。
// ============================================================================
export function ecoSpold2Adapter(xmlText, { systemModel = 'cut-off' } = {}) {
  const rows = []
  const errors = []
  const doc = parseXml(xmlText)
  if (!doc) { errors.push({ rowNo: 0, reason: 'XML 解析失败' }); return { rows, errors } }
  const activityName = textOf(doc, 'activityName') || ''
  const nameId = attrOf(doc, 'activity', 'id') || ''
  const geography = textOf(doc, 'shortname') || ''
  const classifications = [...doc.getElementsByTagName('classification')].map(n => textOf(n, 'classificationValue')).filter(Boolean)
  const elementaryExchanges = doc.getElementsByTagName('elementaryExchange')
  if (!elementaryExchanges.length) { errors.push({ rowNo: 0, reason: '无 elementaryExchange（非单位过程或文件不含环境流）' }); return { rows, errors } }
  // 参考流：outputGroup=0 的 intermediateExchange
  const intermediates = doc.getElementsByTagName('intermediateExchange')
  let refFlowName = ''
  let refFlowUnit = ''
  for (const n of intermediates) {
    if (n.getAttribute('outputGroup') === '0') {
      refFlowName = textOf(n, 'name') || ''
      refFlowUnit = n.getAttribute('unitName') || ''
      break
    }
  }
  for (const ex of elementaryExchanges) {
    const amount = toNum(ex.getAttribute('amount'))
    const flowName = textOf(ex, 'name') || ''
    const unit = ex.getAttribute('unitName') || ''
    const compartment = textOf(ex, 'compartment') || ''
    const subCompartment = textOf(ex, 'subcompartment') || ''
    if (amount == null || !flowName) continue
    rows.push({
      factorId: null,
      activityId: nameId || 'ecoinvent-' + activityName.replace(/\s+/g, '-').toLowerCase(),
      name: flowName,
      nameEn: flowName,
      category: classifications[0] || '单位过程',
      gasType: inferGasFromName(flowName),
      factorValue: String(amount),
      factorUnit: unit + '/kg', // 归一化到参考产出 kg
      activityUnit: refFlowUnit || 'kg',
      region: geography,
      regionLevel: inferRegionLevel(geography),
      year: '',
      tags: [activityName, compartment, subCompartment].filter(Boolean),
      systemBoundary: 'cradle-to-gate',
      methodology: 'ecoinvent ecoSpold2',
      systemModel,
      factorKind: 'lca_unit_process',
      dqr: 3,
      sourceRecordId: nameId,
      citation: '参考产品: ' + refFlowName + ' (' + refFlowUnit + ')'
    })
  }
  return { rows, errors }
}

// ============================================================================
// 适配器注册表：按 sourceLibraryId 路由
// ============================================================================
export const FACTOR_IMPORT_ADAPTERS = {
  'NATIONAL-GEF': { label: '国家温室气体排放因子数据库', accept: '.xlsx,.xls', parse: nationalGefAdapter },
  'CPCD': { label: 'CPCD（2026）', accept: '.xlsx,.xls', parse: cpcdAdapter },
  'IPCC': { label: 'IPCC EFDB', accept: '.xlsx,.xls', parse: ipccEfdbAdapter },
  'ELCD': { label: 'EF-LCIAMethod（EF3.1）', accept: '.xlsx,.xls', parse: efLciaAdapter },
  'ECOINVENT': { label: 'Ecoinvent（ecoSpold2）', accept: '.spold,.xml', parse: ecoSpold2Adapter }
}

/**
 * 根据文件内容 + 库 id 解析出统一因子行。
 * @param {string} libraryId 库 id（决定适配器）
 * @param {File|ArrayBuffer|string} fileData 文件内容
 * @param {object} opts { systemModel }
 */
export function runAdapter(libraryId, fileData, opts = {}) {
  const adapter = FACTOR_IMPORT_ADAPTERS[libraryId]
  if (!adapter) return { rows: [], errors: [{ rowNo: 0, reason: '该库未注册导入适配器，请使用标准 CSV 模板' }] }
  // ecoSpold2 走 XML 文本解析
  if (libraryId === 'ECOINVENT') {
    const text = typeof fileData === 'string' ? fileData : new TextDecoder().decode(fileData)
    return adapter.parse(text, opts)
  }
  // xlsx 走 SheetJS
  const wb = XLSX.read(fileData, { type: 'array' })
  return adapter.parse(wb.Sheets)
}

// ============================================================================
// 公共推断工具（供各适配器 + 界面复用）
// ============================================================================
function inferUnitFromSheet(sheetName) {
  if (/CH₄|CH4|甲烷/.test(sheetName)) return 'kgCH₄/TJ'
  if (/N₂O|N2O|氧化亚氮/.test(sheetName)) return 'kgN₂O/TJ'
  if (/CO₂|CO2|二氧化碳/.test(sheetName)) return 'kgCO₂/TJ'
  if (/低位发热量|热值/.test(sheetName)) return 'TJ/万t'
  if (/含碳量/.test(sheetName)) return 'tC/TJ'
  if (/氧化率/.test(sheetName)) return '%'
  return 'kgCO₂/TJ'
}

function inferActivityUnitFromSheet(sheetName) {
  if (/电力|电网|kWh/.test(sheetName)) return 'kWh'
  if (/低位发热量|热值|含碳量/.test(sheetName)) return 'TJ'
  return 'TJ'
}

// 从因子单位推导活动数据单位：取「/」后的分母部分
//   kgCO₂/TJ → TJ；tCO₂/t → t；kgN₂O/(head·year) → head·year；tCO₂/万t → 万t
//   无量纲（%/tCO₂e/tCO₂ 无斜杠）返回 ''
function inferActivityUnitFromFactorUnit(unit) {
  const u = String(unit || '').trim()
  const idx = u.lastIndexOf('/')
  if (idx < 0 || idx === u.length - 1) return ''
  const denom = u.slice(idx + 1).replace(/^[\(（]|[\)）]$/g, '').trim()
  if (!denom) return ''
  // 若分母是「TJ 发热量」之类的复合说明，仅取数值/单位部分
  return denom
}

function inferGasFromSheet(sheetName, unit) {
  if (/CH₄|CH4|甲烷/.test(sheetName)) return 'CH₄'
  if (/N₂O|N2O|氧化亚氮/.test(sheetName)) return 'N₂O'
  return 'CO₂'
}

function inferCategoryFromSheet(sheetName) {
  if (/能源活动|化石燃料|燃烧|逸散/.test(sheetName)) return '能源'
  if (/工业|生产过程/.test(sheetName)) return '原材料'
  if (/农业|畜禽|水稻|种植/.test(sheetName)) return '资源'
  if (/废弃物|废水|垃圾/.test(sheetName)) return '固废'
  return '能源'
}

function inferCategoryFromName(name) {
  if (/钢|铝|铜|玻璃|水泥|塑料|金属/.test(name)) return '原材料'
  if (/运输|物流|货运|船|铁路|公路/.test(name)) return '运输'
  if (/电|天然气|柴油|汽油|煤|燃气|热力|蒸汽/.test(name)) return '能源'
  return '其他'
}

function inferGasFromName(name) {
  const n = String(name).toUpperCase()
  if (/CARBON DIOXIDE|CO2(?!E)/.test(n)) return 'CO₂'
  if (/METHANE|CH4/.test(n)) return 'CH₄'
  if (/NITROUS|N2O/.test(n)) return 'N₂O'
  if (/SF6/.test(n)) return 'SF₆'
  if (/CF4/.test(n)) return 'CF₄'
  if (/C2F6/.test(n)) return 'C₂F₆'
  if (/NF3/.test(n)) return 'NF₃'
  if (/HFC/.test(n)) return 'HFC'
  return 'CO₂e'
}

// 从 EF3.1 flow 名称（如 "Carbon dioxide, fossil"、"Methane"、"Sulfur hexafluoride"）推断标准气体符号
function inferGasSymbolFromFlowName(flowName) {
  const n = String(flowName).toUpperCase()
  if (/CARBON DIOXIDE|CO2(?!E)/.test(n)) return 'CO₂'
  if (/METHANE|CH4/.test(n)) return 'CH₄'
  if (/NITROUS OXIDE|N2O/.test(n)) return 'N₂O'
  if (/SULFUR HEXAFLUORIDE|SULPHUR HEXAFLUORIDE|SF6/.test(n)) return 'SF₆'
  if (/NITROGEN TRIFLUORIDE|NF3/.test(n)) return 'NF₃'
  if (/CARBON TETRAFLUORIDE|CF4|TETRAFLUOROMETHANE/.test(n)) return 'CF₄'
  if (/HEXAFLUOROETHANE|C2F6/.test(n)) return 'C₂F₆'
  if (/OCTAFLUOROPROPANE|C3F8/.test(n)) return 'C₃F₈'
  if (/PERFLUOROBUTANE|C4F10/.test(n)) return 'C₄F₁₀'
  if (/PERFLUOROPENTANE|C5F12/.test(n)) return 'C₅F₁₂'
  if (/PERFLUOROHEXANE|C6F14/.test(n)) return 'C₆F₁₄'
  const hfc = n.match(/\bHFC-\d+[a-z]*/i)
  if (hfc) return hfc[0].toUpperCase()
  const hfo = n.match(/\bHFO-\d+[a-z]*/i)
  if (hfo) return hfo[0].toUpperCase()
  return ''
}

// 按标准符号归类气体分组（与 GWP_GAS_GROUP_MAP 对齐）
function inferGasGroupFromSymbol(symbol) {
  const s = String(symbol || '')
  if (s === 'CO₂') return '基准气体'
  if (s === 'CH₄') return '甲烷'
  if (s === 'N₂O') return '氧化亚氮'
  if (/^HFC/.test(s)) return 'HFCs'
  if (/^HFO/.test(s)) return 'HFCs'
  if (/^C[₀-₉0-9]?F/.test(s) || /^c-C/.test(s) || /^CF|^C₂F|^C₃F|^C₄F|^C₅F|^C₆F|^C₇F|^C₈F/.test(s)) return 'PFCs'
  if (s === 'SF₆' || s === 'NF₃') return '其他含氟气体'
  return '其他'
}

function inferRegionLevel(region) {
  if (!region) return ''
  if (/GLO|global|RER|全球/i.test(region)) return 'global'
  if (/CN|China|中国/i.test(region)) return 'national'
  if (/Japan|Korea|USA|US|United States|India|Brazil|Canada/i.test(region)) return 'national'
  return 'region'
}

// 从因子名称/表名推断适用地区（国家库电力消费表的「区域/省份」列名）
function inferRegionFromName(name, sheetName) {
  const n = clean(name)
  if (/全国|国家|全国平均/.test(n) || /全国/.test(sheetName)) return '全国'
  if (/华北|东北|华东|华中|西北|南方|西南/.test(n)) return n.replace(/区域电网|区域|电网/g, '')
  return '全国'
}

// 地区层级：区域电网名 → grid；省份名 → province；全国 → national
const PROVINCE_SET = ['北京', '天津', '河北', '山西', '内蒙古', '辽宁', '吉林', '黑龙江', '上海', '江苏', '浙江', '安徽', '福建', '江西', '山东', '河南', '湖北', '湖南', '广东', '广西', '海南', '重庆', '四川', '贵州', '云南', '西藏', '陕西', '甘肃', '青海', '宁夏', '新疆']
function inferRegionLevelFromName(name) {
  const n = clean(name)
  if (!n) return ''
  if (/全国|全球|世界/.test(n)) return 'national'
  if (/华北|东北|华东|华中|西北|南方|西南/.test(n)) return 'grid'
  if (PROVINCE_SET.some(p => n.startsWith(p) || n === p)) return 'province'
  return ''
}

function inferYearFromSheet(sheetName) {
  const m = String(sheetName).match(/(20\d{2})/)
  return m ? m[1] : ''
}

function inferBoundaryFromSheet(sheetName) {
  if (/电力|热力|电网/.test(sheetName)) return 'consumption'
  if (/逸散|开采|生产/.test(sheetName)) return 'cradle-to-gate'
  return 'direct-combustion'
}

function parseXml(text) {
  try {
    const parser = new DOMParser()
    const doc = parser.parseFromString(text, 'text/xml')
    if (doc.getElementsByTagName('parsererror').length) return null
    return doc
  } catch (e) {
    return null
  }
}

function textOf(parent, tagName) {
  const nodes = typeof parent.getElementsByTagName === 'function'
    ? parent.getElementsByTagName(tagName)
    : []
  return nodes.length ? (nodes[0].textContent || '').trim() : ''
}

function attrOf(doc, tagName, attr) {
  const nodes = doc.getElementsByTagName(tagName)
  return nodes.length ? nodes[0].getAttribute(attr) || '' : ''
}
