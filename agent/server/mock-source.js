/**
 * 读取前端 src/mock/*.js 里的数据源，供 seed 使用。
 *
 * 为什么不是简单的 require()：
 *   src/mock 下的文件是 ES Module（import Mock from 'mockjs'），且带副作用（Mock.mock 注册拦截规则），
 *   而 src/mock/data.js 里还引用了 html 模板字符串。
 * 做法：
 *   1. 复制一份到系统临时目录，用正则去掉 import / export 关键字，拼成普通 script 注入 vm 沙箱；
 *   2. 沙箱里提供 Mock 的桩（只用到 Pick / Integer / Guid / Random / mock，且只用固定种子）；
 *   3. 跑完后取沙箱里声明的变量。
 * 结果：seed 的数据源始终是仓库里那份 mock 数据，不另存副本，改 mock 后重新 db:init 即可同步。
 */
const fs = require('fs')
const path = require('path')
const vm = require('vm')

const MOCK_DIR = path.join(__dirname, '..', 'src', 'mock')

/**
 * 固定种子的最小 Mock 桩：保证每次 db:init 生成的数据一致（可复现）。
 */
function createMockStub(seed) {
  let s = seed || 20260101
  const next = () => {
    // xorshift32，稳定且不依赖 mockjs
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    return Math.abs(s) / 2147483647
  }
  const int = (min, max) => min + Math.floor(next() * (max - min + 1))
  const pick = (arr) => arr[int(0, arr.length - 1)]
  const guid = () => {
    let out = ''
    for (let i = 0; i < 4; i++) out += int(0, 65535).toString(16).padStart(4, '0')
    return out.slice(0, 8) + '-' + out.slice(8, 12) + '-' + out.slice(12)
  }
  const datetime = () => {
    const d = new Date(2026, int(0, 11), int(1, 28), int(0, 23), int(0, 59), int(0, 59))
    const p = (n) => String(n).padStart(2, '0')
    return (
      d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' +
      p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds())
    )
  }
  const Mock = {
    Random: {
      integer: int,
      pick: pick,
      guid: guid,
      datetime: datetime,
      cparagraph: () => '示例文本',
      cword: () => '示例'
    },
    mock: () => {},
    setup: () => {}
  }
  return Mock
}

/**
 * 读取一个 mock 源文件，返回其顶部声明的变量集合。
 * @param {string} fileName 相对 src/mock 的文件名，如 'agents.js'
 * @param {string} seed 随机种子
 */
function loadMockModule(fileName, seed) {
  const abs = path.join(MOCK_DIR, fileName)
  if (!fs.existsSync(abs)) throw new Error('[seed] 找不到 mock 源文件: ' + abs)
  let code = fs.readFileSync(abs, 'utf8')

  // 去掉 ES Module 的 import / export 语法，保留变量声明
  code = code
    .replace(/^\s*import\s+.*?from\s+['"][^'"]+['"];?\s*$/gm, '')
    .replace(/^\s*import\s+['"][^'"]+['"];?\s*$/gm, '')
    .replace(/^\s*export\s+function\s+/gm, 'function ')
    .replace(/^\s*export\s+(const|let|var)\s+/gm, '$1 ')

  const sandbox = {
    Mock: createMockStub(seed),
    window: { XMLHttpRequest: function () {} },
    console: { log: () => {}, warn: () => {}, error: () => {} },
    module: { exports: {} },
    exports: {},
    require: () => ({}),
    JSON,
    Math,
    Date,
    Array,
    Object,
    String,
    Number,
    RegExp
  }
  vm.createContext(sandbox)
  // 注意：let/const 声明不会挂到上下文对象上（只有 var 会），
  // 所以在脚本末尾把关注的名字显式导出到 this.__out。
  const declared = []
  const re = /(?:^|\n)\s*(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/g
  let m
  while ((m = re.exec(code)) !== null) declared.push(m[1])
  code +=
    '\n;this.__out = {' +
    declared.map((n) => n + ': typeof ' + n + ' === "undefined" ? undefined : ' + n).join(',') +
    '};'
  vm.runInContext(code, sandbox, { filename: 'seed-virtual/' + fileName })

  return sandbox.__out || {}
}

/**
 * 取所有智能体种子数据（与前端 /api/agents 返回一致）。
 */
function getAgentsSeed() {
  const mod = loadMockModule('agents.js', 20260101)
  return mod.agents || []
}

/**
 * 取任务种子（含手工插入的燃油汽车任务）+ 步骤模板。
 */
function getTasksSeed() {
  const mod = loadMockModule('tasks.js', 20260101)
  return { tasks: mod.tasks || [], stepTemplates: mod.stepTemplates || {} }
}

/**
 * 取告警种子。
 */
function getNotificationsSeed() {
  const mod = loadMockModule('notifications.js', 20260101)
  return mod.notifications || []
}

/**
 * 取聊天文案：快捷问题 + 各智能体回复池。
 * agentReplies / defaultReply 是 loadMockModule 内部变量，需要显式暴露。
 */
function getChatSeed() {
  const absChat = path.join(MOCK_DIR, 'chat.js')
  let code = fs.readFileSync(absChat, 'utf8')
  code = code
    .replace(/^\s*import\s+.*?from\s+['"][^'"]+['"];?\s*$/gm, '')
    .replace(/^\s*export\s+function\s+/gm, 'function ')
    .replace(/^\s*export\s+(const|let|var)\s+/gm, '$1 ')
  // 把内部变量挂到上下文上，便于取出
  code += '\n;this.__out = { quickQuestions: quickQuestions, agentReplies: agentReplies, defaultReply: defaultReply };'

  const sandbox = {
    Mock: createMockStub(20260101),
    console: { log: () => {}, warn: () => {}, error: () => {} },
    JSON,
    Math,
    Date,
    Array,
    Object,
    String,
    Number,
    RegExp
  }
  vm.createContext(sandbox)
  vm.runInContext(code, sandbox, { filename: 'seed-virtual/chat.js' })
  return sandbox.__out || { quickQuestions: [], agentReplies: {}, defaultReply: null }
}

module.exports = {
  getAgentsSeed,
  getTasksSeed,
  getNotificationsSeed,
  getChatSeed,
  loadMockModule
}
