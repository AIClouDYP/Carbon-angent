/**
 * 核算公式库 · 页面展示辅助
 * 业务事实来自后端接口，这里只做状态名称、目录分组和展示格式化。
 */

export const FORMULA_STATUS = {
  draft: { label: '草稿', type: 'info', color: '#909399' },
  pending_review: { label: '待审核', type: 'warning', color: '#E6A23C' },
  published: { label: '已发布', type: 'success', color: '#67C23A' },
  deprecated: { label: '已停用', type: 'info', color: '#C0C4CC' },
  superseded: { label: '已替代', type: 'info', color: '#A8ABB2' }
}

export const FORMULA_KIND = {
  emission: '排放量',
  indicator: '评价指标',
  aggregation: '汇总聚合',
  conversion: '换算派生'
}

export const FORMULA_LAYER = {
  flow: '流级',
  process: '过程级',
  product: '产品级'
}

export const EXECUTION_MODE = {
  expression: '受控表达式',
  engine: '引擎算子',
  manual: '人工确认'
}

export function statusMeta(status) {
  return FORMULA_STATUS[status] || { label: status || '未知', type: 'info', color: '#909399' }
}

export function kindLabel(kind) {
  return FORMULA_KIND[kind] || kind || '—'
}

export function layerLabel(layer) {
  return FORMULA_LAYER[layer] || '非产品类'
}

export function execLabel(mode) {
  return EXECUTION_MODE[mode] || mode || '—'
}

export function currentVersion(family) {
  if (!family) return null
  const versions = Array.isArray(family.versions) ? family.versions : []
  return versions.find(v => v.status === 'published') || versions[0] || null
}

export function buildCatalog(families) {
  const scenarios = {}
  ;(families || []).forEach(f => {
    const codes = Array.isArray(f.scenarioCodes) && f.scenarioCodes.length ? f.scenarioCodes : ['OTHER']
    codes.forEach(code => {
      if (!scenarios[code]) scenarios[code] = { code, families: [] }
      scenarios[code].families.push(f)
    })
  })
  return Object.keys(scenarios).sort().map(code => {
    const objects = {}
    scenarios[code].families.forEach(f => {
      const key = f.objectCode || 'UNKNOWN'
      if (!objects[key]) objects[key] = { code: key, name: f.objectName || key, indicators: {} }
      const ik = f.indicatorCode || 'UNKNOWN'
      if (!objects[key].indicators[ik]) {
        objects[key].indicators[ik] = { code: ik, name: f.indicatorName || ik, families: [] }
      }
      objects[key].indicators[ik].families.push(f)
    })
    return {
      code,
      objects: Object.keys(objects).map(k => ({
        code: objects[k].code,
        name: objects[k].name,
        indicators: Object.keys(objects[k].indicators).map(i => objects[k].indicators[i])
      }))
    }
  })
}

export function formatDate(value) {
  if (!value) return '—'
  return String(value).replace('T', ' ').slice(0, 16)
}

export function standardSummary(refs) {
  if (!Array.isArray(refs) || !refs.length) return '未关联'
  return refs.map(r => r.standardCode).filter(Boolean).join(' · ')
}

export function verifiedSummary(refs) {
  if (!Array.isArray(refs) || !refs.length) return '无引用'
  return refs.every(r => r.verified) ? '已核对' : '未核对'
}
