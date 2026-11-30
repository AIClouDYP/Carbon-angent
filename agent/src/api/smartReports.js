/**
 * 智慧报告任务与工作区快照。
 */
import http from './request'

export async function listSmartReports() {
  const body = await http.get('/smart-reports')
  return { data: body.data || [], total: body.total || (body.data || []).length }
}

export async function getSmartReport(id) {
  const body = await http.get('/smart-reports/' + encodeURIComponent(id))
  return body.data
}

export async function createSmartReport(payload) {
  const body = await http.post('/smart-reports', payload)
  return body.data
}

export async function updateSmartReport(id, payload) {
  const body = await http.put('/smart-reports/' + encodeURIComponent(id), payload)
  return body.data
}

export async function deleteSmartReport(id) {
  const body = await http.delete('/smart-reports/' + encodeURIComponent(id))
  return body.data
}