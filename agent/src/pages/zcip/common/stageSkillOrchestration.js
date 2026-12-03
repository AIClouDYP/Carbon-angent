/**
 * 标准知识 + Skill 驱动的共享阶段编排。
 * 页面负责提供业务输入与工具输出，模块负责绑定当前阶段的知识依据和 Skill。
 */
import { getSkillConfigById } from '@/pages/zcip/agent-center/data/skillPrompts'

export const SKILL_STAGE_SPECS = {
  1: { skillId: 'boundary-config', name: '核算边界' },
  2: { skillId: 'model-material-parsing', name: '材料解析' },
  3: { skillId: 'data-collection', name: '数据采集' },
  4: { skillId: 'factor-matching', name: '因子匹配' },
  5: { skillId: 'data-validation', name: '数据校验' },
  6: { skillId: 'calculation-orchestration', name: '计算编排' },
  7: { skillId: 'analysis-orchestration', name: '分析编排' },
  8: { skillId: 'report-generation', name: '报告生成' }
}

function normalizeDimensions(dimensions) {
  return (Array.isArray(dimensions) ? dimensions : []).map(dim => ({
    key: dim.key || '',
    name: dim.name || dim.label || dim.key || '',
    desc: dim.desc || '',
    type: dim.type || 'list',
    points: (dim.points || []).map(pt => ({
      text: pt.text || '',
      clauseRefs: Array.isArray(pt.clauseRefs) ? pt.clauseRefs.slice() : []
    }))
  }))
}

/** 取当前标准中与阶段最相关的知识依据；保留分组和条款，供页面/任务追溯。 */
export function selectStageKnowledge(standard, stageIndex) {
  const dimensions = normalizeDimensions(standard && standard.dimensions)
  if (!dimensions.length) return []
  const groups = {
    1: ['boundary', 'scope', 'principle'],
    2: ['boundary', 'scope', 'factor', 'data'],
    3: ['data', 'factor', 'scope'],
    4: ['factor', 'data', 'scope'],
    5: ['data', 'quality', 'report'],
    6: ['factor', 'result', 'method'],
    7: ['result', 'report', 'quality'],
    8: ['report', 'quality']
  }
  const keys = groups[stageIndex] || []
  const selected = dimensions.filter(dim => keys.indexOf(dim.key) > -1)
  return selected.length ? selected : dimensions.slice(0, 1)
}

export function buildStageSkillRun(standard, stageIndex, input, options) {
  const spec = SKILL_STAGE_SPECS[stageIndex]
  if (!spec) return null
  const scenarioKey = (options && options.scenarioKey) || (input && input.scenarioKey) || ''
  const skill = getSkillConfigById(spec.skillId, scenarioKey)
  return {
    stageIndex,
    stageName: spec.name,
    skillId: spec.skillId,
    skillName: (skill && skill.name) || spec.name,
    skillModified: Boolean(skill && skill.modified),
    skillUpdatedAt: (skill && skill.updatedAt) || '',
    promptTemplate: (skill && skill.promptTemplate) || '',
    standardCode: (standard && standard.code) || '',
    standardName: (standard && standard.name) || '',
    knowledge: selectStageKnowledge(standard, stageIndex),
    input: input || null,
    status: 'idle',
    startedAt: '',
    finishedAt: '',
    output: null,
    error: ''
  }
}

export function stageSkillStateMap() {
  const result = {}
  Object.keys(SKILL_STAGE_SPECS).forEach(key => {
    result[key] = buildStageSkillRun(null, Number(key), null)
  })
  return result
}

/**
 * 执行一个阶段：调用页面提供的业务处理器，并把 Skill/知识/输入/输出固化。
 * handler 返回业务结果；handler 必须由当前场景实现，共享层负责执行契约和审计记录。
 */
export async function runStageSkill({ standard, stageIndex, input, handler, state }) {
  const run = buildStageSkillRun(standard, stageIndex, input, {
    outputContract: state && state.outputContract
  })
  if (!run) throw new Error('未知核算阶段：' + stageIndex)
  run.status = 'running'
  run.startedAt = new Date().toLocaleString('zh-CN', { hour12: false })
  if (state) Object.assign(state, run)
  try {
    if (typeof handler !== 'function') throw new Error('阶段 ' + stageIndex + ' 缺少 Skill 业务处理器')
    const output = await handler({ skill: run, knowledge: run.knowledge, input: input || null })
    run.output = output == null ? null : output
    run.status = 'completed'
    run.finishedAt = new Date().toLocaleString('zh-CN', { hour12: false })
    if (state) Object.assign(state, run)
    return { run, output }
  } catch (e) {
    run.status = 'failed'
    run.error = e && e.message ? e.message : String(e)
    run.finishedAt = new Date().toLocaleString('zh-CN', { hour12: false })
    if (state) Object.assign(state, run)
    throw e
  }
}