import { getNotifications, getUnreadCount } from '@/api/notifications'
import { handleError } from '@/api/request'

export default {
  namespaced: true,
  state: {
    notifications: [],
    unreadCount: 0,
    loading: false
  },
  mutations: {
    SET_NOTIFICATIONS(state, list) { state.notifications = list },
    SET_UNREAD_COUNT(state, n) { state.unreadCount = n },
    SET_LOADING(state, v) { state.loading = v }
  },
  actions: {
    async fetchNotifications({ commit }) {
      commit('SET_LOADING', true)
      try {
        const [listRes, countRes] = await Promise.all([getNotifications(), getUnreadCount()])
        commit('SET_NOTIFICATIONS', listRes.data || [])
        commit('SET_UNREAD_COUNT', countRes.data || 0)
      } catch (e) {
        handleError(e)
      } finally {
        commit('SET_LOADING', false)
      }
    }
  }
}
