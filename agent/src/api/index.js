/**
 * 统一出口：业务代码里用 this.$api.agents.getAgents() 或 import { api } from '@/api'
 */
import * as agents from './agents'
import * as tasks from './tasks'
import * as notifications from './notifications'
import * as chat from './chat'
import * as formulas from './formulas'
import http, { USE_MOCK, API_BASE_URL, handleError } from './request'

const api = { agents, tasks, notifications, chat, formulas, http, USE_MOCK, API_BASE_URL, handleError }

export { agents, tasks, notifications, chat, formulas, http, USE_MOCK, API_BASE_URL, handleError }
export default api
