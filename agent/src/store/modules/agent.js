import { getAgents } from '@/api/agents'
import { handleError } from '@/api/request'

export default {
  namespaced: true,
  state: {
    agents: [],
    loading: false
  },
  mutations: {
    SET_AGENTS(state, agents) { state.agents = agents },
    SET_LOADING(state, v) { state.loading = v }
  },
  actions: {
    async fetchAgents({ commit }) {
      commit('SET_LOADING', true)
      try {
        const res = await getAgents()
        commit('SET_AGENTS', res.data || [])
      } catch (e) {
        handleError(e)
      } finally {
        commit('SET_LOADING', false)
      }
    }
  }
}
