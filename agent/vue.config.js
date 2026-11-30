const { defineConfig } = require('@vue/cli-service')

// npm run serve:mock 会带 --use-mock 参数，此时前端用 MockJS 拦截 /api，不启动后端也能看页面。
// 其余情况（npm run serve / npm run build）都走真实 HTTP 接口。
const useMock = process.argv.includes('--use-mock')
process.env.VUE_APP_USE_MOCK = useMock ? 'true' : 'false'

module.exports = defineConfig({
  transpileDependencies: true,
  lintOnSave: false,
  // 开发环境用绝对路径，生产环境用相对路径（支持双击打开dist/index.html）
  publicPath: process.env.NODE_ENV === 'production' ? './' : '/',
  // 关闭生产环境 source map，减小体积并避免暴露源码
  productionSourceMap: false,
  // 资源输出目录统一为 static，便于移动后路径一致
  assetsDir: 'static',

  devServer: {
    port: 8080,
    open: true,
    // 把 /api 转发到本地后端（server/，默认 3001）。
    // 未启动后端时，代理失败只会在控制台报 ECONNREFUSED，不影响页面本身。
    // 想改端口改这里，同时改 .env.development 里的 VUE_APP_API_BASE_URL 即可。
    proxy: {
      '/api': {
        target: process.env.API_PROXY_TARGET || 'http://127.0.0.1:3001',
        changeOrigin: true
      }
    },
    // 关闭 webpack-dev-server 的运行时错误 overlay（兜底防护）
    // MockJS 的全局XHR拦截可能在某些边界场景仍触发非致命错误
    client: {
      overlay: {
        warnings: false,
        errors: false
      }
    }
  },

  // 别名路径
  configureWebpack: {
    resolve: {
      alias: {
        '@': require('path').resolve(__dirname, 'src')
      }
    }
  }
})
