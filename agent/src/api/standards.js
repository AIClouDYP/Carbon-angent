/**
 * 政策标准库接口。
 */
import http from './request'

export async function listStandards(filters) {
  const params = {}
  if (filters && filters.scope) params.scope = filters.scope
  if (filters && filters.parseStatus) params.parseStatus = filters.parseStatus
  if (filters && filters.keyword) params.keyword = filters.keyword
  const body = await http.get('/standards', { params })
  return { data: body.data || [], total: body.total || (body.data || []).length }
}

export async function getStandardFormulaLinks(code, version) {
  const body = await http.get('/standards/' + encodeURIComponent(code) + '/formula-links', { params: { version: version || '' } })
  return body.data
}

export async function bulkUpsertStandards(items) {
  const body = await http.post('/standards/bulk', items)
  return body.data
}

export async function createStandard(payload) {
  const body = await http.post('/standards', payload)
  return body.data
}

export async function updateStandard(code, version, payload) {
  const body = await http.put('/standards/' + encodeURIComponent(code) + '?version=' + encodeURIComponent(version || ''), payload)
  return body.data
}

export async function deleteStandard(code, version) {
  const body = await http.delete('/standards/' + encodeURIComponent(code) + '?version=' + encodeURIComponent(version || ''))
  return body.data
}