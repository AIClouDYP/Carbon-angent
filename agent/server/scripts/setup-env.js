/**
 * 从共享模板生成本地 .env，不覆盖已有配置。
 * 真实密钥只写入被 Git 忽略的 server/.env。
 */
const fs = require('fs')
const path = require('path')

const serverDir = path.resolve(__dirname, '..')
const template = path.join(serverDir, '.env.example')
const target = path.join(serverDir, '.env')

if (!fs.existsSync(template)) {
  console.error('[env] 缺少模板：' + template)
  process.exit(1)
}

if (fs.existsSync(target)) {
  console.log('[env] 已存在本地配置：' + target)
  console.log('[env] 未覆盖；请只在其中填写 LLM_API_KEY，不要把该文件提交到 Git。')
  process.exit(0)
}

fs.copyFileSync(template, target)
console.log('[env] 已生成本地配置：' + target)
console.log('[env] 下一步：只填写 LLM_API_KEY，然后启动后端 npm run server。')
