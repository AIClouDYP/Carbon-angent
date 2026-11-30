/**
 * 统一请求层
 *
 * 作用：把「数据从哪来」收敛到一处，业务代码只关心 this.$api.xxx()。
 *
 * 两种模式：
 *   1. 后端模式（默认）：走 HTTP，路径 /api/**，由 vue.config.js 的 proxy 转发到 server/。
 *   2. Mock 模式：npm run serve:mock 时 VUE_APP_USE_MOCK=true，
 *      直接调用 src/mock 里的同名函数（MockJS 拦截 /api，返回结构一致）。
 *
 * 后端模式下的约定：
 *   - 响应体统一 { code, data, message }，code !== 200 视为失败；
 *   - 网络错误统一走 handleError，默认打日志 + Element Message 提示，不打断页面；
 *   - 超时 15s，避免后端没起来时页面一直转圈。
 */
import axios from 'axios'
import { Message } from 'element-ui'

// eslint-disable-next-line no-undef
const env = (typeof process !== 'undefined' && process.env) || {}

/** 是否使用 MockJS 模拟数据（true 时完全不需要后端） */
export const USE_MOCK = env.VUE_APP_USE_MOCK === 'true'

/** 接口前缀；后端模式下默认 /api，由 devServer proxy 转发 */
export const API_BASE_URL = env.VUE_APP_API_BASE_URL || '/api'

const http = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' }
})

// 请求拦截：预留 token 位置（目前后端无鉴权，接真实后端时在这里加 Authorization）
http.interceptors.request.use(
  function(config) {
    // const token = localStorage.getItem('zcip_token')
    // if (token) config.headers.Authorization = 'Bearer ' + token
    return config
  },
  function(error) {
    return Promise.reject(error)
  }
)

// 响应拦截：剥掉 axios 外壳，统一返回后端原始体；业务错误在此抛出
http.interceptors.response.use(
  function(response) {
    const body = response.data
    if (body && typeof body === 'object' && 'code' in body) {
      if (body.code !== 200) {
        return Promise.reject(new Error(body.message || '接口返回失败 code=' + body.code))
      }
      return body
    }
    return body
  },
  function(error) {
    return Promise.reject(normalizeError(error))
  }
)

function normalizeError(error) {
  if (error.response) {
    const body = error.response.data
    const msg = (body && body.message) || '请求失败 ' + error.response.status
    const e = new Error(msg)
    e.status = error.response.status
    return e
  }
  if (error.code === 'ECONNABORTED') {
    return new Error('请求超时，请检查后端服务（server/）是否已启动')
  }
  return new Error(
    '无法连接后端接口 ' + API_BASE_URL + '。请确认已执行 cd server && npm run db:init && npm run dev'
  )
}

let lastErrorTime = 0

/**
 * 统一的错误出口：默认弹一次提示（2 秒内不重复弹），并返回 null 让调用方降级。
 */
export function handleError(error, options) {
  const opts = options || {}
  const message = (error && error.message) || '未知错误'
  console.error('[api]', message, error)
  if (opts.silent) return null
  const now = Date.now()
  if (now - lastErrorTime > 2000) {
    lastErrorTime = now
    try {
      Message.error(message)
    } catch (e) {
      /* Message 在极早期可能还未挂载，忽略 */
    }
  }
  return null
}

export default http
