/**
 * GWP 运行时读库层（前端唯一取数入口）
 *
 * 为什么不直接 import gwpLibrary 的数值：
 *   —— 库（/api/factors/gwp）才是唯一数据源，代码里的常量只在入库时用一次。
 * 为什么单独成文件：
 *   —— 避免 gwpLibrary.js（纯计算/口径）反向依赖 src/api，保持可被 Node 脚本直接复用。
 */
import { getGwpLibrary, convertGwp } from '@/api/knowledge'

const TTL = 60 * 1000
let cache = { at: 0, factors: null, library: null }

/** 读库拿全量因子（带 60s 缓存，避免核算循环里反复打接口） */
export async function fetchGwpFactorsFromDb(options = {}) {
  const now = Date.now()
  if (!options.force && cache.factors && now - cache.at < TTL) return cache.factors
  const data = await getGwpLibrary({})
  cache = { at: now, factors: data.factors || [], library: data.library || null }
  return cache.factors
}

/** 读库拿库元信息（名称/版本/条数/同步时间） */
export async function fetchGwpLibraryMeta(options = {}) {
  await fetchGwpFactorsFromDb(options)
  return cache.library
}

/** 服务端折算（口径路由与熔断都在服务端，前端只负责展示） */
export async function convertGasesOnServer(gases, context) {
  return convertGwp(gases, context)
}

/** 清缓存：同步入库 / 手工改库后调用 */
export function invalidateGwpCache() {
  cache = { at: 0, factors: null, library: null }
}
