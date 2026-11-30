/**
 * 智能场景依赖声明与任务依赖快照。
 *
 * 设计边界：
 * - 运维管理：提供公域规则与能力（标准/公式/因子/模板/过程/Skill）；
 * - 资源台账：提供企业私域事实与成果；
 * - 智能场景：消费上述依赖并产出业务结果。
 */

export const SCENARIO_DEPENDENCIES = {
  PCF: {
    scenarioCode: 'PCF',
    name: '产品碳足迹',
    publicLibraries: ['政策标准库', '核算公式库', '排放因子库', '单元过程库', '平台模板库', 'Skill管理'],
    privateLibraries: ['组织资源库', '企业产品库', '企业因子库', '佐证材料库', '产品SOP库'],
    outputs: ['产品SOP库', '报告与档案中心']
  },
  PEF: {
    scenarioCode: 'PEF',
    name: '产品环境足迹',
    publicLibraries: ['政策标准库', '核算公式库', '排放因子库', '单元过程库', '平台模板库', 'Skill管理'],
    privateLibraries: ['组织资源库', '企业产品库', '企业因子库', '佐证材料库', '产品SOP库'],
    outputs: ['产品SOP库', '报告与档案中心']
  },
  ORG: {
    scenarioCode: 'ORG',
    name: '组织碳核算',
    publicLibraries: ['政策标准库', '核算公式库', '排放因子库', '平台模板库', 'Skill管理'],
    privateLibraries: ['组织资源库', '企业因子库', '佐证材料库', '组织模板库'],
    outputs: ['组织模板库', '报告与档案中心']
  },
  BJ: {
    scenarioCode: 'BJ',
    name: '北京碳市场',
    publicLibraries: ['政策标准库', '核算公式库', '排放因子库', '平台模板库', 'Skill管理'],
    privateLibraries: ['组织资源库', '企业因子库', '佐证材料库', '组织模板库'],
    outputs: ['报告与档案中心']
  },
  PARK: {
    scenarioCode: 'PARK',
    name: '园区碳核算',
    publicLibraries: ['政策标准库', '核算公式库', '排放因子库', '单元过程库', '平台模板库', 'Skill管理'],
    privateLibraries: ['组织资源库', '企业因子库', '佐证材料库', '组织模板库'],
    outputs: ['组织模板库', '报告与档案中心']
  },
  ZCF: {
    scenarioCode: 'ZCF',
    name: '零碳工厂',
    publicLibraries: ['政策标准库', '核算公式库', '排放因子库', '平台模板库', 'Skill管理'],
    privateLibraries: ['组织资源库', '企业因子库', '佐证材料库', '组织模板库'],
    outputs: ['报告与档案中心']
  },
  GF: {
    scenarioCode: 'GF',
    name: '绿色工厂',
    publicLibraries: ['政策标准库', '核算公式库', '排放因子库', '平台模板库', 'Skill管理'],
    privateLibraries: ['组织资源库', '企业因子库', '佐证材料库', '组织模板库'],
    outputs: ['报告与档案中心']
  },
  REPORT: {
    scenarioCode: 'REPORT',
    name: '智慧报告',
    publicLibraries: ['平台模板库', '政策标准库', '核算公式库', '排放因子库', 'Skill管理'],
    privateLibraries: ['组织资源库', '企业产品库', '企业因子库', '佐证材料库'],
    outputs: ['报告与档案中心']
  }
}

export const DEPENDENCY_STORAGE_KEY = 'cfp_task_dependency_snapshots'

export function getScenarioDependency(scenarioCode) {
  return SCENARIO_DEPENDENCIES[scenarioCode] || null
}

export function buildTaskDependencySnapshot({ scenarioCode, taskId, taskName, standardCode = '', context = {} }) {
  const declaration = getScenarioDependency(scenarioCode)
  if (!declaration) return null
  return {
    scenarioCode: declaration.scenarioCode,
    scenarioName: declaration.name,
    taskId: taskId || '',
    taskName: taskName || '',
    standardCode,
    publicLibraries: [...declaration.publicLibraries],
    privateLibraries: [...declaration.privateLibraries],
    outputs: [...declaration.outputs],
    context: {
      productId: context.productId || '',
      productName: context.productName || '',
      enterprise: context.enterprise || '',
      region: context.region || '',
      period: context.period || ''
    },
    createdAt: new Date().toISOString()
  }
}

export function saveTaskDependencySnapshot(snapshot) {
  if (!snapshot || !snapshot.taskId) return false
  try {
    const saved = localStorage.getItem(DEPENDENCY_STORAGE_KEY)
    const list = saved ? JSON.parse(saved) : []
    const index = list.findIndex(item => item.taskId === snapshot.taskId)
    if (index > -1) list[index] = snapshot
    else list.unshift(snapshot)
    localStorage.setItem(DEPENDENCY_STORAGE_KEY, JSON.stringify(list.slice(0, 500)))
    return true
  } catch (e) {
    return false
  }
}

export function getTaskDependencySnapshot(taskId) {
  try {
    const saved = localStorage.getItem(DEPENDENCY_STORAGE_KEY)
    const list = saved ? JSON.parse(saved) : []
    return list.find(item => item.taskId === taskId) || null
  } catch (e) {
    return null
  }
}

export function recordDependencyAccess(taskId, access = {}) {
  const snapshot = getTaskDependencySnapshot(taskId)
  if (!snapshot) return false
  const current = snapshot.accessed || { publicLibraries: [], privateLibraries: [], evidenceIds: [], factorIds: [], formulaIds: [], standardCodes: [] }
  Object.keys(current).forEach(key => {
    const incoming = access[key]
    if (!incoming) return
    const values = Array.isArray(incoming) ? incoming : [incoming]
    current[key] = [...new Set([...(current[key] || []), ...values.filter(Boolean)])]
  })
  snapshot.accessed = current
  snapshot.updatedAt = new Date().toISOString()
  return saveTaskDependencySnapshot(snapshot)
}

export function attachDependencySnapshot(task, scenarioCode, context = {}) {
  if (!task || !task.id) return null
  const snapshot = buildTaskDependencySnapshot({
    scenarioCode,
    taskId: task.id,
    taskName: task.name || task.productName || '',
    standardCode: task.standard || task.standardCode || context.standardCode || '',
    context: {
      productId: task.productId || context.productId,
      productName: task.productName || context.productName,
      enterprise: task.enterprise || context.enterprise,
      region: task.region || context.region,
      period: task.periodText || task.period || context.period
    }
  })
  saveTaskDependencySnapshot(snapshot)
  task.dependencySnapshot = snapshot
  return snapshot
}