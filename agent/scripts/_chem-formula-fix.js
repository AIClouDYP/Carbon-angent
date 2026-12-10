/**
 * 一次性脚本：把展示用的 ASCII 化学式改为下标写法（保留匹配/归一化口径不动）
 * 用法： node scripts/_chem-formula-fix.js
 */
const fs = require('fs')
const path = require('path')
const ROOT = path.resolve(__dirname, '..')

const JOBS = [
  // ---- 引号里的显示串：SF6 → SF₆ ----
  {
    file: 'src/pages/zcip/beijing-carbon/accounting/agentCoreMixin.js',
    pairs: [["'SF6 逃逸'", "'SF₆ 逃逸'"]]
  },
  {
    file: 'src/pages/zcip/org-accounting/accounting/agentCoreMixin.js',
    pairs: [["'SF6 逃逸'", "'SF₆ 逃逸'"], ['（SF6）', '（SF₆）']]
  },
  {
    file: 'src/pages/zcip/agent-center/data/modelSkillConfig.js',
    pairs: [["'SF6 逃逸'", "'SF₆ 逃逸'"]]
  },
  {
    file: 'src/pages/zcip/common/stageSkillOrchestration.js',
    pairs: [["'SF6 逃逸'", "'SF₆ 逃逸'"], ['|SF6|', '|SF₆|SF6|']]
  },
  // ---- 物料流名称：CO2 → CO₂ ----
  {
    file: 'src/pages/zcip/footprint/accounting/agentCoreMixin.js',
    pairs: [["{ name: 'CO2', value", "{ name: 'CO₂', value"]]
  },
  {
    file: 'src/pages/zcip/park-accounting/accounting/stages9/agentCoreMixin.js',
    pairs: [["{ name: 'CO2', value", "{ name: 'CO₂', value"]]
  },
  {
    file: 'src/pages/zcip/pef-accounting/accounting/agentCoreMixin.js',
    pairs: [["{ name: 'CO2', value", "{ name: 'CO₂', value"]]
  },
  // ---- 公式与规范原文 ----
  {
    file: 'src/pages/zcip/agent-center/data/formulaLibrary.js',
    pairs: [["'E_CO2e = Σ", "'E_CO₂e = Σ"], ['（CO2-e）', '（CO₂-e）']]
  },
  {
    file: 'src/mock/tasks.js',
    pairs: [['kgCO2e/台', 'kgCO₂e/台']]
  },
  {
    file: 'src/pages/zcip/agent-center/views/SkillManagement.vue',
    pairs: [['"kgCO2e"', '"kgCO₂e"']]
  },
  // ---- 单位：展示单位用下标，换算口径由 units.js 归一，不影响匹配 ----
  {
    file: 'src/pages/zcip/agent-center/data/skillScenarioPrompts.js',
    pairs: [['"unit":"tCO2e"', '"unit":"tCO₂e"']]
  },
  {
    file: 'src/utils/gwpLibrary.js',
    pairs: [['convertToCO2e', 'convertToCO₂e']]
  }
]

// 所有 CreateTaskDialog 的示例单位
const dialogs = [
  'src/pages/zcip/beijing-carbon/accounting/components/CreateTaskDialog.vue',
  'src/pages/zcip/footprint/accounting/components/CreateTaskDialog.vue',
  'src/pages/zcip/org-accounting/accounting/components/CreateTaskDialog.vue',
  'src/pages/zcip/park-accounting/accounting/components/CreateTaskDialog.vue',
  'src/pages/zcip/pef-accounting/accounting/components/CreateTaskDialog.vue'
]
for (const f of dialogs) JOBS.push({ file: f, pairs: [["unit: 'kgCO2e'", "unit: 'kgCO₂e'"]] })

let total = 0
for (const job of JOBS) {
  const full = path.join(ROOT, job.file)
  if (!fs.existsSync(full)) { console.log('跳过（不存在）', job.file); continue }
  let src = fs.readFileSync(full, 'utf8')
  let n = 0
  for (const [from, to] of job.pairs) {
    const cnt = src.split(from).length - 1
    if (cnt > 0) { src = src.split(from).join(to); n += cnt }
  }
  if (n > 0) fs.writeFileSync(full, src, 'utf8')
  total += n
  console.log(`${n > 0 ? '✓' : '·'} ${job.file}  ${n} 处`)
}
console.log(`\n合计 ${total} 处`)
