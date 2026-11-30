/**
 * 智慧报告工作台快照：页面只调用 collect / restore / save 三个入口。
 */
import { listSmartReports, createSmartReport, updateSmartReport } from '@/api/smartReports'

const WORKSPACE_FIELDS = [
  'docViewMode', 'docOverrides', 'manualEdits', 'aiPolish', 'aiNarratives',
  'adopted', 'regenNarratives', 'regenSeq', 'auditFlow', 'signRecord',
  'stagePanels', 'nybgPanels', 'profileValues', 'collectOpen', 'narrOpen',
  'disposeFlows', 'chapterFilter', 'variantOverride', 'docActiveKey', 'docAuditPassed',
  'bodyContents', 'annexContents', 'materialItems', 'polishTone'
]

export function collectSmartReportWorkspace(vm) {
  const workspace = {}
  WORKSPACE_FIELDS.forEach(key => {
    if (vm[key] !== undefined) workspace[key] = JSON.parse(JSON.stringify(vm[key]))
  })
  return workspace
}

export function restoreSmartReportWorkspace(vm, workspace) {
  if (!workspace || typeof workspace !== 'object') return
  WORKSPACE_FIELDS.forEach(key => {
    if (workspace[key] !== undefined) vm[key] = JSON.parse(JSON.stringify(workspace[key]))
  })
}

export function buildSmartReportPayload(vm, report) {
  return {
    ...JSON.parse(JSON.stringify(report || {})),
    workspace: collectSmartReportWorkspace(vm)
  }
}

export async function loadSmartReportTaskList(fallback) {
  try {
    const res = await listSmartReports()
    if (Array.isArray(res.data) && res.data.length) return res.data
    if (Array.isArray(fallback) && fallback.length) await syncSmartReportList(fallback)
    return Array.isArray(fallback) ? fallback : []
  } catch (e) {
    return fallback
  }
}

export async function saveSmartReportTask(vm, report) {
  if (!report || report.id == null) return
  const payload = buildSmartReportPayload(vm, report)
  try {
    await updateSmartReport(String(report.id), payload)
  } catch (e) {
    try { await createSmartReport(payload) } catch (e2) { /* 保留本地缓存 */ }
  }
}
export async function syncSmartReportList(reports) {
  const list = Array.isArray(reports) ? reports : []
  for (const report of list) {
    if (!report || report.id == null) continue
    try { await updateSmartReport(String(report.id), report) }
    catch (e) { try { await createSmartReport(report) } catch (e2) { /* 保留本地缓存 */ } }
  }
}