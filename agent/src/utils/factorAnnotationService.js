import {
  FACTOR_KINDS,
  normalizeFactor,
  normalizeScenarioCode,
  parseList
} from './factorDataContract'

const ACTIVITY_RULES = [
  { test: /天然气.*生产|生产.*天然气/, activityId: 'fuel-production_natural-gas' },
  { test: /柴油.*生产|生产.*柴油/, activityId: 'fuel-production_diesel' },
  { test: /化石能源|火电/, activityId: 'electricity_grid-fossil_cn' },
  { test: /电网|外购电|购入电|市电/, activityId: 'electricity_grid-average_east-china' },
  { test: /光伏/, activityId: 'electricity_generation_pv' },
  { test: /风电|风力/, activityId: 'electricity_generation_wind' },
  { test: /水电|水力/, activityId: 'electricity_generation_hydro' },
  { test: /天然气|燃气/, activityId: 'fuel-combustion_natural-gas' },
  { test: /柴油/, activityId: 'fuel-combustion_diesel' },
  { test: /汽油/, activityId: 'fuel-combustion_gasoline' },
  { test: /无烟煤/, activityId: 'fuel-combustion_anthracite' },
  { test: /烟煤/, activityId: 'fuel-combustion_bituminous-coal' },
  { test: /热力|供热|蒸汽/, activityId: 'heat_supply_district-heating' },
  { test: /钢|铁/, activityId: 'material_steel_hot-rolled-bar' },
  { test: /铝|铸铝/, activityId: 'material_aluminium_cast' },
  { test: /铜/, activityId: 'material_copper' },
  { test: /塑料|聚丙烯|树脂|PP/i, activityId: 'material_plastic_thermoplastic' },
  { test: /橡胶|轮胎/, activityId: 'material_rubber' },
  { test: /玻璃/, activityId: 'material_glass' },
  { test: /自来水|供水/, activityId: 'water_supply' },
  { test: /废水|污水/, activityId: 'wastewater_treatment' },
  { test: /污泥|固废|垃圾|填埋/, activityId: 'waste_sludge-disposal' },
  { test: /公路|货车|卡车/, activityId: 'transport_road_freight-diesel' },
  { test: /铁路|火车/, activityId: 'transport_rail_freight' },
  { test: /海运|船运|航运/, activityId: 'transport_sea_freight' }
]

const TAG_LEXICON = [
  '电网', '电力', '外购电', '市电', '购入电力', '光伏', '风电', '水电', '绿电',
  '天然气', '燃气', '柴油', '汽油', '烟煤', '无烟煤', '煤', '燃烧', '锅炉',
  '热力', '供热', '蒸汽', '钢', '钢材', '铁', '铝', '铝合金', '铜', '塑料',
  '聚丙烯', '橡胶', '玻璃', '自来水', '供水', '废水', '污水', '污泥', '固废',
  '运输', '公路', '铁路', '海运', '物流', '货运'
]

function inferActivityId(name = '', category = '') {
  const text = `${name} ${category}`
  const hit = ACTIVITY_RULES.find(rule => rule.test.test(text))
  if (hit) return hit.activityId
  const slug = String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[（）()]/g, '')
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return slug ? `activity_${slug}` : ''
}

function inferTags(name = '', region = '', activityId = '') {
  const text = String(name || '')
  const tags = TAG_LEXICON.filter(tag => text.indexOf(tag) > -1)
  if (region && region.length <= 4) tags.push(region)
  if (activityId) {
    const parts = activityId.split(/[_\-]/).filter(Boolean)
    parts.forEach(part => {
      if (/^[a-z]{3,}$/i.test(part)) tags.push(part)
    })
  }
  return [...new Set(tags)].slice(0, 8)
}

function inferBoundary(name = '', scope = '') {
  const text = `${name} ${scope}`
  if (/燃烧|锅炉|窑炉/.test(text)) return 'direct-combustion'
  if (/上游|生产环节|原材料/.test(text)) return 'cradle-to-gate'
  if (/电力|外购电|市电/.test(text)) return 'consumption'
  return ''
}

function inferFactorKindForAnnotation(record = {}) {
  if (record.factorKind && record.factorKind !== FACTOR_KINDS.EMISSION) return record.factorKind
  const text = (String(record.name || '') + ' ' + String(record.factorUnit || '')).toLowerCase()
  if (/低位热值|热值|折标|tce\//.test(text)) return FACTOR_KINDS.ENERGY
  if (/回收率|效率|损耗率|浓度|掺混比|%/i.test(text)) return FACTOR_KINDS.PROCESS
  return FACTOR_KINDS.EMISSION
}

function inferScenarios(name = '', factorKind = FACTOR_KINDS.EMISSION) {
  if (factorKind === FACTOR_KINDS.ENERGY || factorKind === FACTOR_KINDS.PROCESS) return []
  return ['footprint', 'pef', 'org-accounting', 'park-accounting', 'green-factory', 'zero-carbon-factory']
}

export function annotateFactor(record = {}) {
  const normalized = normalizeFactor(record)
  const activityId = normalized.activityId || inferActivityId(normalized.name, normalized.category)
  const factorKind = inferFactorKindForAnnotation(normalized)
  const tags = parseList(normalized.tags)
  if (!tags.length) tags.push(...inferTags(normalized.name, normalized.region, activityId))
  return {
    ...normalized,
    activityId,
    tags,
    factorKind,
    systemBoundary: normalized.systemBoundary || inferBoundary(normalized.name, normalized.scope),
    scenarioCodes: normalized.scenarioCodes && normalized.scenarioCodes.length
      ? normalized.scenarioCodes.map(normalizeScenarioCode)
      : inferScenarios(normalized.name, factorKind)
  }
}

export function annotateFactors(records = []) {
  return records.map(annotateFactor)
}

export function parseCsvRows(text = '') {
  const rows = []
  let row = []
  let field = ''
  let inQuotes = false
  const source = String(text || '').replace(/^\uFEFF/, '')
  for (let i = 0; i < source.length; i++) {
    const ch = source[i]
    if (inQuotes) {
      if (ch === '"' && source[i + 1] === '"') {
        field += '"'
        i++
      } else if (ch === '"') {
        inQuotes = false
      } else {
        field += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(field)
      field = ''
    } else if (ch === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else if (ch !== '\r') {
      field += ch
    }
  }
  if (field !== '' || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter(r => r.some(cell => String(cell).trim()))
}

export function rowsToFactorCandidates(rows = []) {
  if (!rows.length) return []
  const headers = rows[0].map(item => String(item).trim())
  const candidates = []
  for (let i = 1; i < rows.length; i++) {
    const cells = rows[i]
    const get = name => {
      const idx = headers.findIndex(header => header === name)
      return idx > -1 ? String(cells[idx] == null ? '' : cells[idx]).trim() : ''
    }
    const name = get('因子名称') || get('名称') || get('物料') || get('活动名称')
    if (!name) continue
    candidates.push({
      name,
      value: get('因子值') || get('实测值') || get('数值'),
      unit: get('因子单位') || get('单位'),
      activityUnit: get('活动数据单位') || get('活动单位'),
      region: get('适用地区') || get('地区'),
      scope: get('适用边界') || get('适用范围'),
      lab: get('检测机构'),
      reportNo: get('溯源凭证号') || get('凭证号') || get('报告编号'),
      testDate: get('检测日期'),
      expireDate: get('有效期至') || get('失效日期')
    })
  }
  return candidates
}
