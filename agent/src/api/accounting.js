/**
 * 核算任务与报告归档接口。
 */
import http from './request'

export async function listAccountingTasks(filters) {
  const params = {}
  if (filters && filters.scenarioCode) params.scenarioCode = filters.scenarioCode
  if (filters && filters.status) params.status = filters.status
  const body = await http.get('/accounting/tasks', { params })
  return { data: body.data || [], total: body.total || (body.data || []).length }
}

export async function getAccountingTask(id) {
  const body = await http.get('/accounting/tasks/' + encodeURIComponent(id))
  return body.data
}

export async function createAccountingTask(payload) {
  const body = await http.post('/accounting/tasks', payload)
  return body.data
}

export async function updateAccountingTask(id, payload) {
  const body = await http.put('/accounting/tasks/' + encodeURIComponent(id), payload)
  return body.data
}

export async function deleteAccountingTask(id) {
  const body = await http.delete('/accounting/tasks/' + encodeURIComponent(id))
  return body.data
}

export async function evaluateGreenFactoryEligibility(id, payload) {
  const body = await http.post('/accounting/green-factory/tasks/' + encodeURIComponent(id) + '/eligibility', payload)
  return body.data
}

export async function confirmGreenFactoryPhaseOne(id, payload) {
  const body = await http.post('/accounting/green-factory/tasks/' + encodeURIComponent(id) + '/confirm-phase-one', payload || {})
  return body.data
}

export async function listReportArchives(filters) {
  const params = {}
  if (filters && filters.type) params.type = filters.type
  if (filters && filters.status) params.status = filters.status
  if (filters && filters.keyword) params.keyword = filters.keyword
  const body = await http.get('/accounting/reports', { params })
  return { data: body.data || [], total: body.total || (body.data || []).length }
}

export async function createReportArchive(payload) {
  const body = await http.post('/accounting/reports', payload)
  return body.data
}

export async function deleteReportArchive(id) {
  const body = await http.delete('/accounting/reports/' + encodeURIComponent(id))
  return body.data
}