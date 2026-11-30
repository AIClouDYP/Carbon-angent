/**
 * 资源台账接口：组织资源 / 企业产品 / 佐证材料
 */
import http from './request'

function query(params) {
  const out = {}
  Object.keys(params || {}).forEach(key => {
    if (params[key] !== '' && params[key] !== null && params[key] !== undefined) out[key] = params[key]
  })
  return out
}

export async function listOrgResources(filters) {
  const body = await http.get('/resources/org-resources', { params: query(filters) })
  return { data: body.data || [], total: body.total || (body.data || []).length }
}

export async function createOrgResource(payload) {
  const body = await http.post('/resources/org-resources', payload)
  return body.data
}

export async function updateOrgResource(id, payload) {
  const body = await http.put('/resources/org-resources/' + encodeURIComponent(id), payload)
  return body.data
}

export async function deleteOrgResource(id) {
  const body = await http.delete('/resources/org-resources/' + encodeURIComponent(id))
  return body.data
}

export async function listEnterpriseProducts(filters) {
  const body = await http.get('/resources/enterprise-products', { params: query(filters) })
  return { data: body.data || [], total: body.total || (body.data || []).length }
}

export async function createEnterpriseProduct(payload) {
  const body = await http.post('/resources/enterprise-products', payload)
  return body.data
}

export async function updateEnterpriseProduct(id, payload) {
  const body = await http.put('/resources/enterprise-products/' + encodeURIComponent(id), payload)
  return body.data
}

export async function deleteEnterpriseProduct(id) {
  const body = await http.delete('/resources/enterprise-products/' + encodeURIComponent(id))
  return body.data
}

export async function listEvidenceMaterials(filters) {
  const body = await http.get('/resources/evidence-materials', { params: query(filters) })
  return { data: body.data || [], total: body.total || (body.data || []).length }
}

export async function createEvidenceMaterial(payload) {
  const body = await http.post('/resources/evidence-materials', payload)
  return body.data
}

export async function updateEvidenceMaterial(code, payload) {
  const body = await http.put('/resources/evidence-materials/' + encodeURIComponent(code), payload)
  return body.data
}

export async function deleteEvidenceMaterial(code) {
  const body = await http.delete('/resources/evidence-materials/' + encodeURIComponent(code))
  return body.data
}