/**
 * 平台模板 / 组织模板 / 佐证材料 的统一资产引用契约。
 *
 * - 平台模板库：公域模板定义，可发布、可版本化；
 * - 组织模板库：企业私域模板，来源于平台模板、历史任务或手工创建；
 * - 佐证材料库：企业私域材料与凭证，可被模板、因子、数据、报告字段引用。
 */

export const ASSET_SOURCES = {
  PLATFORM: 'platform',
  TASK: 'task',
  MANUAL: 'manual',
  IMPORT: 'import'
}

export const REFERENCE_TYPES = {
  ORG_TEMPLATE: 'org_template',
  ENTERPRISE_FACTOR: 'enterprise_factor',
  ACTIVITY_DATA: 'activity_data',
  CALCULATION_RESULT: 'calculation_result',
  REPORT_FIELD: 'report_field',
  DECLARATION_CONDITION: 'declaration_condition'
}

export const PLATFORM_TEMPLATE_TYPES = {
  ACCOUNTING: '核算模板',
  REPORT: '报告与报表',
  DECLARATION: '申报材料',
  GENERAL: '通用配置'
}

export const ACCOUNTING_TEMPLATE_ROLES = {
  BOUNDARY: '边界规则',
  MODEL: '核算模型',
  DATA: '数据采集',
  PARAMETER: '参数配置'
}

export function normalizePlatformTemplateType(record = {}) {
  const type = record.type || ''
  const subType = record.subType || ''
  if (Object.values(PLATFORM_TEMPLATE_TYPES).includes(type)) return type
  if (type === '边界模板' || subType === ACCOUNTING_TEMPLATE_ROLES.BOUNDARY) return PLATFORM_TEMPLATE_TYPES.ACCOUNTING
  if (type === '模型模板' || subType === ACCOUNTING_TEMPLATE_ROLES.MODEL) return PLATFORM_TEMPLATE_TYPES.ACCOUNTING
  if (type === '数据模板' || subType === ACCOUNTING_TEMPLATE_ROLES.DATA) return PLATFORM_TEMPLATE_TYPES.ACCOUNTING
  if (type === '申报模板') return PLATFORM_TEMPLATE_TYPES.DECLARATION
  if (type === '报告模板') return PLATFORM_TEMPLATE_TYPES.REPORT
  return PLATFORM_TEMPLATE_TYPES.GENERAL
}

export function inferAccountingTemplateRole(record = {}) {
  if (record.subType) return record.subType
  if (record.type === '边界模板') return ACCOUNTING_TEMPLATE_ROLES.BOUNDARY
  if (record.type === '模型模板') return ACCOUNTING_TEMPLATE_ROLES.MODEL
  if (record.type === '数据模板') return ACCOUNTING_TEMPLATE_ROLES.DATA
  return ''
}

export function withPlatformTemplateTaxonomy(record = {}) {
  const type = normalizePlatformTemplateType(record)
  const subType = type === PLATFORM_TEMPLATE_TYPES.ACCOUNTING ? inferAccountingTemplateRole(record) : ''
  return { ...record, legacyType: record.legacyType || record.type, type, subType }
}

export function buildAssetReference({ assetType, assetId, assetVersion = '', referenceType, referenceId, referenceField = '' }) {
  return {
    assetType,
    assetId,
    assetVersion,
    referenceType,
    referenceId,
    referenceField,
    createdAt: new Date().toISOString()
  }
}

export function hasActiveReference(references = []) {
  return Array.isArray(references) && references.some(ref => ref && !ref.releasedAt)
}
export function referenceLabel(reference) {
  if (!reference) return ''
  if (typeof reference === 'string') return reference
  return reference.label || reference.referenceName || reference.referenceId || reference.assetId || ''
}

export function normalizeAssetReferences(references = []) {
  if (!Array.isArray(references)) return []
  return references.map(item => {
    if (typeof item === 'string') {
      return {
        referenceType: 'legacy',
        referenceId: item,
        label: item,
        legacy: true
      }
    }
    return {
      ...item,
      label: referenceLabel(item)
    }
  }).filter(item => item.label || item.referenceId || item.assetId)
}

export function upsertAssetReference(references = [], reference = {}) {
  const list = normalizeAssetReferences(references)
  const key = reference.referenceId || reference.assetId || reference.label
  if (!key) return list
  const index = list.findIndex(item => (item.referenceId || item.assetId || item.label) === key)
  if (index > -1) {
    list[index] = { ...list[index], ...reference, label: referenceLabel(reference) || list[index].label }
  } else {
    list.push({ ...reference, label: referenceLabel(reference) })
  }
  return list
}

export function removeAssetReference(references = [], matcher = {}) {
  const list = normalizeAssetReferences(references)
  const key = matcher.referenceId || matcher.assetId || matcher.label
  if (!key) return list
  return list.filter(item => (item.referenceId || item.assetId || item.label) !== key)
}