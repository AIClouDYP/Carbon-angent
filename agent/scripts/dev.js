#!/usr/bin/env node
/**
 * 一键启动本地开发环境：数据库 + 智能体后端（默认 3001）+ Vue 前端（默认 8080）。
 *
 * 用法：
 *   npm run dev
 *
 * 可选环境变量：
 *   PORT=3101 FRONTEND_PORT=8081 npm run dev
 */
'use strict'

const http = require('http')
const net = require('net')
const path = require('path')
const { spawn, spawnSync } = require('child_process')

const agentRoot = path.resolve(__dirname, '..')
const serverEntry = path.join(agentRoot, 'server', 'index.js')
const dbInitEntry = path.join(agentRoot, 'server', 'scripts', 'db-init.js')
const vueCli = require.resolve('@vue/cli-service/bin/vue-cli-service.js', { paths: [agentRoot] })

const backendPort = Number(process.env.PORT || 3001)
const frontendPort = Number(process.env.FRONTEND_PORT || 8080)
const backendHost = process.env.HOST || '127.0.0.1'
const backendProbeHost = ['0.0.0.0', '::', '[::]'].includes(backendHost) ? '127.0.0.1' : backendHost
const isWindows = process.platform === 'win32'

let backend = null
let frontend = null
let stopping = false

function log(message) {
  console.log('[dev] ' + message)
}

function fail(message) {
  console.error('[dev] ' + message)
  stop(1)
}

function canListen(port, host) {
  return new Promise(resolve => {
    const probe = net.createServer()
    probe.unref()
    probe.once('error', () => resolve(false))
    probe.once('listening', () => probe.close(() => resolve(true)))
    probe.listen(port, host)
  })
}

function healthCheck() {
  return new Promise(resolve => {
    const request = http.get({
      hostname: backendProbeHost,
      port: backendPort,
      path: '/api/health',
      timeout: 1500
    }, response => {
      response.resume()
      resolve(response.statusCode === 200)
    })
    request.on('timeout', () => request.destroy())
    request.on('error', () => resolve(false))
  })
}

function apiCheck(pathname) {
  return new Promise(resolve => {
    const request = http.get({
      hostname: backendProbeHost,
      port: backendPort,
      path: pathname,
      timeout: 1500
    }, response => {
      let body = ''
      response.setEncoding('utf8')
      response.on('data', chunk => { body += chunk })
      response.on('end', () => {
        if (response.statusCode !== 200) return resolve({ ok: false, body: body })
        try {
          const payload = JSON.parse(body)
          resolve({ ok: payload.code === 200, data: payload.data, body: body })
        } catch (e) {
          resolve({ ok: false, body: body })
        }
      })
    })
    request.on('timeout', () => request.destroy())
    request.on('error', () => resolve({ ok: false, body: '' }))
  })
}

function pageCheck() {
  return new Promise(resolve => {
    const request = http.get({
      hostname: '127.0.0.1',
      port: frontendPort,
      path: '/',
      timeout: 1500
    }, response => {
      response.resume()
      resolve(response.statusCode === 200)
    })
    request.on('timeout', () => request.destroy())
    request.on('error', () => resolve(false))
  })
}

async function waitForBackend(timeoutMs) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await healthCheck()) return true
    if (backend && backend.exitCode !== null) return false
    await new Promise(resolve => setTimeout(resolve, 300))
  }
  return false
}

function terminate(child) {
  if (!child || child.exitCode !== null) return
  if (isWindows) {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true
    })
    return
  }
  child.kill('SIGTERM')
}

function runNode(script, label) {
  const result = spawnSync(process.execPath, [script], {
    cwd: path.join(agentRoot, 'server'),
    env: process.env,
    stdio: 'inherit',
    windowsHide: true
  })
  if (result.error) throw new Error(label + '失败：' + result.error.message)
  if (result.status !== 0) throw new Error(label + '失败（退出码 ' + result.status + '）')
}

function stop(exitCode) {
  if (stopping) return
  stopping = true
  log('正在停止前后端服务...')
  terminate(frontend)
  terminate(backend)
  setTimeout(() => process.exit(exitCode), 300)
}

async function main() {
  if (!Number.isInteger(backendPort) || backendPort <= 0 || backendPort > 65535) {
    throw new Error('后端端口无效：' + process.env.PORT)
  }
  if (!Number.isInteger(frontendPort) || frontendPort <= 0 || frontendPort > 65535) {
    throw new Error('前端端口无效：' + process.env.FRONTEND_PORT)
  }
  if (backendPort === frontendPort) {
    throw new Error('前后端不能使用同一个端口：' + backendPort)
  }
  const backendHealthy = await healthCheck()
  const backendFree = await canListen(backendPort, backendHost)
  if (!backendHealthy && !backendFree) {
    throw new Error('后端端口 ' + backendPort + ' 被其他进程占用；请停止旧服务或设置 PORT')
  }
  const frontendFree = await canListen(frontendPort, '0.0.0.0')

  log('检查数据库...')
  runNode(dbInitEntry, '数据库初始化')

  if (backendHealthy) {
    log('复用已运行的智能体后端：http://' + backendProbeHost + ':' + backendPort)
  } else {
    log('启动智能体后端：http://' + backendProbeHost + ':' + backendPort)
    backend = spawn(process.execPath, [serverEntry], {
      cwd: path.join(agentRoot, 'server'),
      env: { ...process.env, PORT: String(backendPort), HOST: backendHost },
      stdio: 'inherit'
    })
    backend.on('error', error => fail('后端启动失败：' + error.message))
    backend.on('exit', code => {
      if (!stopping) fail('后端已退出（退出码 ' + code + '）')
    })

    if (!(await waitForBackend(20000))) {
      throw new Error('后端健康检查未通过，请查看上方日志')
    }
  }
  if (stopping) return

  const aiStatus = await apiCheck('/api/ai/status')
  if (!aiStatus.ok) {
    throw new Error('智能体状态接口不可用：/api/ai/status')
  }
  const ai = aiStatus.data || {}
  if (!ai.enabled) {
    throw new Error('智能体模型未配置，缺少：' + (ai.missing || []).join('、') + '。请检查 server/.env')
  }
  log('智能体已就绪：' + ai.model + ' @ ' + ai.baseUrl)

  if (!frontendFree) {
    if (await pageCheck()) {
      log('前端已在运行：http://localhost:' + frontendPort)
      log('项目启动检查完成。')
      return
    }
    throw new Error('前端端口 ' + frontendPort + ' 被其他进程占用；请设置 FRONTEND_PORT')
  }

  log('启动前端：http://localhost:' + frontendPort)
  frontend = spawn(process.execPath, [vueCli, 'serve', '--port', String(frontendPort)], {
    cwd: agentRoot,
    env: {
      ...process.env,
      API_PROXY_TARGET: 'http://' + backendProbeHost + ':' + backendPort
    },
    stdio: 'inherit'
  })
  frontend.on('error', error => fail('前端启动失败：' + error.message))
  frontend.on('exit', code => {
    if (!stopping) fail('前端已退出（退出码 ' + code + '）')
  })

}

process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))
process.on('SIGHUP', () => stop(0))

main().catch(error => fail(error.message))
