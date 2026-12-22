import Vue from 'vue'
import App from './App.vue'
import router from './router'
import store from './store'

// Element UI
import ElementUI from 'element-ui'
import 'element-ui/lib/theme-chalk/index.css'

// 全局样式
import './styles/global.css'
import './styles/light-theme.css'

// 数据来源开关：
//   默认走本地后端（server/，端口 3001），由 vue.config.js 的 proxy 转发 /api。
//   执行 npm run serve:mock 时 VUE_APP_USE_MOCK=true，回到 MockJS 拦截层，不依赖后端。
import { USE_MOCK } from './api/request'
if (USE_MOCK) {
  require('./mock')
  console.info('[data] 当前使用 MockJS 模拟数据（VUE_APP_USE_MOCK=true）')
} else {
  console.info('[data] 当前使用本地后端接口 ' + (process.env.VUE_APP_API_BASE_URL || '/api'))
}

Vue.use(ElementUI, { size: 'small' })
Vue.config.productionTip = false

// 渲染错误完整堆栈（定位 renderList 类崩溃的精确位置）
Vue.config.errorHandler = function (err, vm, info) {
  console.error("[VueErrorHandler]", info)
  console.error(err && err.stack ? err.stack : err)
  if (vm && vm.$options && vm.$options.name) console.error("组件:", vm.$options.name)
}
Vue.config.errorHandler = function(err, vm, info) {
  console.error('[Vue Error]', err, info)
  var errDiv = document.createElement('div')
  errDiv.style.cssText = 'position:fixed;bottom:0;left:0;width:100%;background:#ff4d4f;color:#fff;padding:12px;z-index:99999;font-size:12px;max-height:200px;overflow:auto;'
  errDiv.textContent = 'Vue Error: ' + err.message + '\n' + (err.stack || '') + '\nInfo: ' + info
  document.body.appendChild(errDiv)
}

new Vue({
  router,
  store,
  render: h => h(App)
}).$mount('#app')
