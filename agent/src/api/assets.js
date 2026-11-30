/**
 * 资源台账成果资产：产品 SOP / 组织模板 / 企业因子。
 */
import http from './request'

async function list(path) { const body = await http.get(path); return { data: body.data || [], total: body.total || (body.data || []).length } }
async function create(path, payload) { const body = await http.post(path, payload); return body.data }
async function remove(path, id) { const body = await http.delete(path + '/' + encodeURIComponent(id)); return body.data }

export function listSOPs() { return list('/assets/sops') }
export function createSOP(payload) { return create('/assets/sops', payload) }
export function updateSOP(id, payload) { return http.put('/assets/sops/' + encodeURIComponent(id), payload).then(body => body.data) }
export function deleteSOP(id) { return remove('/assets/sops', id) }

export function listOrgTemplates() { return list('/assets/templates') }
export function createOrgTemplate(payload) { return create('/assets/templates', payload) }
export function deleteOrgTemplate(id) { return remove('/assets/templates', id) }

export function listEnterpriseFactors() { return list('/assets/factors') }
export function createEnterpriseFactor(payload) { return create('/assets/factors', payload) }
export function deleteEnterpriseFactor(id) { return remove('/assets/factors', id) }
export function listPlatformTemplates() { return list('/assets/platform-templates') }
export function createPlatformTemplate(payload) { return create('/assets/platform-templates', payload) }
export function updatePlatformTemplate(id, payload) { return http.put('/assets/platform-templates/' + encodeURIComponent(id), payload).then(body => body.data) }
export function deletePlatformTemplate(id) { return remove('/assets/platform-templates', id) }