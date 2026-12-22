import * as echarts from 'echarts'
import { attachDependencySnapshot } from '@/utils/scenarioDependencyService'
import { runtimeConfigVersions } from '@/pages/zcip/agent-center/data/runtime/standardRuntimeProfile'
import { listAccountingTasks, createAccountingTask, updateAccountingTask, deleteAccountingTask } from '@/api/accounting'
import { chatWithAi } from '@/api/ai'
import { listStandards } from '@/api/standards'
import { matchPcfStandard } from '@/utils/pcfStandardMatcher'
import { readExcelTable, formatExcelSummary, isExcelFile } from '@/utils/importService'

export default {
  methods: {
    // ===== 消息操作 =====
    copyMessageContent(content) {
      // 移除 markdown 标记，保留纯文本
      const plainText = content
        .replace(/\*\*(.+?)\*\*/g, '$1')  // 粗体
        .replace(/\*(.+?)\*/g, '$1')      // 斜体
        .replace(/\[(.+?)\]\(.+?\)/g, '$1') // 链接
        .replace(/`(.+?)`/g, '$1')        // 代码
        .replace(/\n/g, '\n')             // 保留换行

      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(plainText).then(() => {
          this.$message.success('已复制到剪贴板')
        }).catch(() => {
          this.fallbackCopy(plainText)
        })
      } else {
        this.fallbackCopy(plainText)
      }
    },
    fallbackCopy(text) {
      const textarea = document.createElement('textarea')
      textarea.value = text
      textarea.style.position = 'fixed'
      textarea.style.opacity = '0'
      document.body.appendChild(textarea)
      textarea.select()
      try {
        document.execCommand('copy')
        this.$message.success('已复制到剪贴板')
      } catch (e) {
        this.$message.error('复制失败，请手动选择文本复制')
      }
      document.body.removeChild(textarea)
    },
    regenerateMessage(msgId) {
      const msgIndex = this.messages.findIndex(m => m.id === msgId)
      if (msgIndex === -1) return

      const msg = this.messages[msgIndex]
      if (msg.role !== 'assistant') return

      // 找到该 assistant 消息之前的最后一条 user 消息
      let lastUserMsg = null
      for (let i = msgIndex - 1; i >= 0; i--) {
        if (this.messages[i].role === 'user') {
          lastUserMsg = this.messages[i]
          break
        }
      }

      if (!lastUserMsg) {
        this.$message.warning('未找到对应的用户提问，无法重新生成')
        return
      }

      // 删除当前 assistant 消息及其后续所有消息，重新发送用户消息
      this.messages = this.messages.slice(0, msgIndex)
      this.$message.success('正在重新生成回复…')

      // 模拟重新发送
      setTimeout(() => {
        if (typeof this.sendUserMessage === 'function') this.sendUserMessage(lastUserMsg.content)
        else if (typeof this.processInput === 'function') this.processInput(lastUserMsg.content)
      }, 300)
    },
    buildPhase7Content() {
      const stages = this.emissionTreeData
      const fmt = (v) => this.formatEmission(v)
      const raw = stages[0] ? fmt(stages[0].emission) : '—'
      const manu = stages[1] ? fmt(stages[1].emission) : '—'
      const trans = stages[2] ? fmt(stages[2].emission) : '—'
      const use = stages[3] ? fmt(stages[3].emission) : '—'
      const recycle = stages[4] ? fmt(stages[4].emission) : '—'
      const total = fmt(this.totalCarbonEmission)
      const subject = this.isWindTask() ? '6.5MW陆上风电机组' : '燃油汽车ICE-A160'
      const degreeLine = this.isWindTask() ? `\n* ━━━\n* **折算度电碳足迹：≈${this.degreeEmission} gCO₂e/kWh**\n* 全生命周期发电量 5.46亿 kWh（6.5MW × 4200h × 20年）\n* **行业参考**：陆上风机度电碳足迹集中于 5~15 gCO₂e/kWh，本机型参考目标值 5.56 gCO₂e/kWh（火电约 832 gCO₂e/kWh）` : ''
      return `**【阶段七：碳足迹计算 - 完成】**\n系统执行${subject}全生命周期各阶段碳足迹计算，结果如下：\n* **原材料获取阶段**：${raw} kgCO₂e\n* **生产制造阶段**：${manu} kgCO₂e\n* **运输分销阶段**：${trans} kgCO₂e\n* **产品使用阶段**：${use} kgCO₂e\n* **报废回收阶段**：${recycle} kgCO₂e\n* ━━━\n* **碳足迹总计：${total} kgCO₂e**${degreeLine}\n\n您可以在下方选择进入碳足迹分析与报告：`
    },
    selectStandard(code) {
      // 选中校验：仅允许选择当前列表中已通过初筛的标准（剔除失效/重复/不可计算项）
      if (!this.standards.some(s => s.code === code)) return
      this.selectedStandard = code
      this.standardPickerOpen = false
      const task = this.taskList.find(t => t.id === this.currentTaskId)
      if (task) {
        task.standard = code
        task.standardName = this.getStandardName(code)
        task.standardSelection = 'manual'
        attachDependencySnapshot(task, 'PCF', { productName: task.productName, standardCode: code })
        this.persistTaskList()
        this.saveStageSnapshot()
      }
      // 记录用户选择
      this.recordUserChoice('defaultStandard', code)
      this.runtimeProfile = this.refreshRuntimeProfile()
      this.syncBoundaryFromStandard()
      if (this.currentStepIndex === 0 && this.messages.length > 0) {
        this.messages[0] = {
          id: 'MSG-001',
          role: 'assistant',
          content: `您好！我是小易，产品碳足迹核算智能体。\n\n我将引导您对产品进行全生命周期（LCA）九阶段的碳足迹智能核算。\n当前系统处于 **【阶段一：政策标准】**。\n\n当前核算标准已调整为：**${code}**（《${this.getStandardName(code)}》）\n\n请确认该标准进入核算：`,
          timestamp: new Date().toLocaleTimeString('zh-CN'),
          suggestions: ['确认使用当前标准']
        }
      }
    },
    getStandardName(code) {
      const found = this.standards.find(s => s.code === code)
      return found ? found.name : ''
    },
    toggleFactorLib(lib) {
      if (lib.disabled) return
      lib.selected = !lib.selected
    },
    selectAllFactorLibs(flag) {
      this.factorDatabases.forEach(l => { if (!l.disabled) l.selected = flag })
    },
    confirmFactorLibs() {
      this.showFactorLibDialog = false
      const enabledLibs = this.factorDatabases.filter(l => l.selected)
      const disabledLibs = this.factorDatabases.filter(l => !l.selected)
      // 记录用户偏好的因子库组合
      this.recordUserChoice('preferredFactorLibs', enabledLibs.map(l => l.id))
      let libSummary = `已启用 ${enabledLibs.length} 个因子库：${enabledLibs.map(l => l.shortName).join('、')}`
      if (disabledLibs.length > 0) {
        libSummary += `\n已禁用 ${disabledLibs.length} 个因子库：${disabledLibs.map(l => l.shortName).join('、')}`
      }
      // 合并为一条消息：因子库确认 + 阶段二开始
      this.isTyping = true
      setTimeout(() => {
        this.isTyping = false
        this.messages.push({
          id: `MSG-${Date.now()}`,
          role: 'assistant',
          content: `**【排放因子库选择 - 已确认】**\n${libSummary}\n\n---\n\n**【阶段二：核算边界】**\n共5个配置步骤，请逐步确认。\n\n**步骤 1/5：确认核算生命周期阶段范围**\n请选择核算边界模式：\n* **摇篮到坟墓**：原材料获取阶段 + 生产制造阶段 + 运输分销阶段 + 产品使用阶段 + 报废回收阶段\n* **摇篮到大门**：原材料获取阶段 + 生产制造阶段\n* **大门到大门**：仅生产制造阶段`,
          timestamp: new Date().toLocaleTimeString('zh-CN'),
          suggestions: ['摇篮到坟墓', '摇篮到大门', '大门到大门']
        })
        this.currentStepIndex = 1
        this.initBoundaryFromSkill()
        this.scrollToBottom()
        this.saveStageSnapshot()
      }, 1000)
    },
    initChatFlow() {
      // 任务加载后校正标准（避免沿用其他场景的标准 code）
      this.ensureStandardValid && this.ensureStandardValid()
      // 构建个性化欢迎消息（风机任务定制：五环节 LCA、度电碳足迹目标）
      if (this.isWindTask()) {
        const windWelcome = `您好！我是小易，产品碳足迹核算智能体。\n\n当前核算对象为 **6.5MW陆上风电机组**（叶轮直径171m / 塔架高度110m / 设计寿命20年）。\n\n当前处于 **【阶段一：政策标准】**：系统已根据产品信息自动匹配核算标准，并解析其适用范围、生命周期阶段、边界量化规则与数据质量要求。\n\n当前已匹配标准：**${this.selectedStandard}**`
        this.messages = [
          { id: 'MSG-001', role: 'assistant', content: windWelcome, timestamp: new Date().toLocaleTimeString('zh-CN'), suggestions: ['确认使用当前标准'] }
        ]
        return
      }
      // 构建通用个性化欢迎消息
      let welcomeContent = `您好！我是小易，产品碳足迹核算智能体。\n\n我将引导您对产品进行全生命周期（LCA）九阶段的碳足迹智能核算。\n当前系统处于 **【阶段一：政策标准】**。\n\n系统已根据产品信息自动匹配标准：**${this.selectedStandard}**`

      // 添加用户偏好提示
      const prefHint = this.getPreferenceHint()
      if (prefHint) {
        welcomeContent += `\n\n💡 **根据您的历史偏好**：${prefHint}`
      }

      welcomeContent += `\n\n请确认该标准进入核算：`

      this.messages = [
        {
          id: 'MSG-001',
          role: 'assistant',
          content: welcomeContent,
          timestamp: new Date().toLocaleTimeString('zh-CN'),
          suggestions: ['确认使用当前标准']
        }
      ]
    },
    // ===== 任务管理方法 =====
    persistTaskList() {
      this.syncTasksToBackend()
      // 通知工作台（CarbonAccountingCenter）实时刷新任务列表
      try { window.dispatchEvent(new CustomEvent('cfp-tasks-changed')) } catch (e2) { /* ignore */ }
    },
    async syncTasksToBackend() {
      const list = Array.isArray(this.taskList) ? this.taskList : []
      for (const task of list) {
        if (!task || !task.id) continue
        const payload = { ...task, scenarioCode: task.scenarioCode || 'PCF' }
        try {
          if (task.backendSynced) {
            await updateAccountingTask(task.id, payload)
          } else {
            await createAccountingTask(payload)
            task.backendSynced = true
          }
        } catch (e) {
          if (e && e.status === 409) {
            try { await updateAccountingTask(task.id, payload); task.backendSynced = true } catch (e2) { /* ignore */ }
          }
        }
      }
    },
    async saveStageSnapshot() {
      if (!this.currentTaskId) return
      const task = this.taskList.find(t => t.id === this.currentTaskId)
      // 路由切换/异步恢复期间，旧页面任务不得把当前状态写回新任务。
      const routeTaskId = this.$route && this.$route.query && this.$route.query.taskId ? decodeURIComponent(this.$route.query.taskId) : ''
      if (routeTaskId && routeTaskId !== this.currentTaskId) return
      if (!task) return
      // 任务快照只写回当前任务；禁止把恢复出来的旧任务状态覆盖到其他同名任务。
      if (task.id !== this.currentTaskId) return
      // 打包所有阶段状态数据到快照
      task.currentStepIndex = this.currentStepIndex
      task.updatedAt = new Date().toLocaleString('zh-CN')
      task.status = this.isReportArchived ? 'completed' : 'in-progress'
      // 期间以阶段2确认的时间边界为准，回填到任务顶层供工作台卡片直接展示。
      const boundaryPeriod = this.boundaryConfig && this.boundaryConfig.timeBoundary ? String(this.boundaryConfig.timeBoundary).trim() : ''
      if (boundaryPeriod) {
        task.period = boundaryPeriod
        task.periodText = boundaryPeriod
      }
      // 顶层字段供工作台任务卡片直接读取；快照仍是完整阶段状态的唯一来源。
      if (this.selectedStandard) {
        task.standard = this.selectedStandard
        task.standardName = this.getStandardName(this.selectedStandard) || task.standardName || ''
        this.runtimeProfile = this.refreshRuntimeProfile()
        task.runtimeProfile = JSON.parse(JSON.stringify(this.runtimeProfile || {}))
        attachDependencySnapshot(task, 'PCF', { productName: task.productName, standardCode: this.selectedStandard })
      }
      if (!this.runtimeProfile) this.runtimeProfile = this.refreshRuntimeProfile()
      const versions = runtimeConfigVersions(this.runtimeProfile || {})
      task.stageSnapshot = {
        currentStepIndex: this.currentStepIndex,
        selectedStandard: this.selectedStandard,
        runtimeProfile: JSON.parse(JSON.stringify(this.runtimeProfile || {})),
        runtimeConfigVersions: versions,
        standardName: task.standardName || this.getStandardName(this.selectedStandard) || '',
        selectedUnit: this.selectedUnit,
        boundarySubStep: this.boundarySubStep,
        boundaryConfig: JSON.parse(JSON.stringify(this.boundaryConfig || {})),
        boundarySourceMeta: this.boundarySourceMeta ? JSON.parse(JSON.stringify(this.boundarySourceMeta)) : null,
        selectedFactorLibs: JSON.parse(JSON.stringify(this.selectedFactorLibs || [])),
        elecFactorMode: this.elecFactorMode,
        elecFactorGranularity: this.elecFactorGranularity,
        elecFactorSelection: JSON.parse(JSON.stringify(this.elecFactorSelection || null)),
        isModelBuilt: this.isModelBuilt,
        validationStep: this.validationStep,
        validationActiveTab: this.validationActiveTab,
        stage6FocusFlowId: this.stage6FocusFlowId,
        stage6FocusIssueId: this.stage6FocusIssueId,
        validationItems: JSON.parse(JSON.stringify(this.validationItems || [])),
        analysisActiveTab: this.analysisActiveTab,
        analysisSubStep: this.analysisSubStep,
        sensitivityRatio: this.sensitivityRatio,
        uncertaintyParams: JSON.parse(JSON.stringify(this.uncertaintyParams || {})),
        isReportArchived: this.isReportArchived,
        isSopPublished: this.isSopPublished,
        modelStages: JSON.parse(JSON.stringify(this.modelStages || [])),
        modelEntryInitialized: this.modelEntryInitialized,
        modelSourceType: this.modelSourceType,
        stage3SopApplied: this.stage3SopApplied ? JSON.parse(JSON.stringify(this.stage3SopApplied)) : null,
        stage3ParsedMaterial: this.stage3ParsedMaterial ? JSON.parse(JSON.stringify(this.stage3ParsedMaterial)) : null,
        stage3SkillState: JSON.parse(JSON.stringify(this.stage3SkillState || {})),
        stage456Orchestration: JSON.parse(JSON.stringify(this.stage456Orchestration || {})),
        stage456DataCollection: JSON.parse(JSON.stringify(this.stage456DataCollection || {})),
        stage456FactorMatches: JSON.parse(JSON.stringify(this.stage456FactorMatches || {})),
        stage456ValidationResult: JSON.parse(JSON.stringify(this.stage456ValidationResult || {})),
        stage456SkillInputs: JSON.parse(JSON.stringify(this.stage456SkillInputs || {})),
        stage7Calculation: JSON.parse(JSON.stringify(this.stage7Calculation || {})),
        stage9Report: JSON.parse(JSON.stringify(this.stage9Report || {})),
        stage8Analysis: JSON.parse(JSON.stringify(this.stage8Analysis || {})),
        emissionValueMap: JSON.parse(JSON.stringify(this.emissionValueMap || {})),
        standards: JSON.parse(JSON.stringify(this.standards || [])),
        // 任务标识：快照落库后任何入口都不应把它再当成「空壳/副本」重建
        taskId: task.id,
        productName: task.productName,
        messages: JSON.parse(JSON.stringify(this.messages || []))
      }
      this.persistTaskList()
      try { await this.syncTasksToBackend() } catch (e) { /* snapshot save retries */ }
    },
    restoreStageSnapshot(snapshot) {
      if (!snapshot) return
      // 从快照恢复所有阶段状态数据
      this.currentStepIndex = snapshot.currentStepIndex || 0
      this.selectedStandard = snapshot.selectedStandard || ''
      this.runtimeProfile = snapshot.runtimeProfile ? JSON.parse(JSON.stringify(snapshot.runtimeProfile)) : this.runtimeProfile
      this.selectedUnit = snapshot.selectedUnit || 'declaration'
      this.boundarySubStep = snapshot.boundarySubStep || 0
      this.boundaryConfig = snapshot.boundaryConfig ? JSON.parse(JSON.stringify(snapshot.boundaryConfig)) : this.boundaryConfig
      this.boundarySourceMeta = snapshot.boundarySourceMeta ? JSON.parse(JSON.stringify(snapshot.boundarySourceMeta)) : null
      if (this.runtimeProfile && Array.isArray(this.runtimeProfile.boundarySchema)) {
        this.runtimeProfile.boundarySchema.forEach(field => {
          if (field && field.key && this.boundaryConfig[field.key] === undefined && this.runtimeProfile.boundaryDefaults && this.runtimeProfile.boundaryDefaults[field.key] !== undefined) {
            this.$set(this.boundaryConfig, field.key, JSON.parse(JSON.stringify(this.runtimeProfile.boundaryDefaults[field.key])))
          }
        })
      }
      if (Array.isArray(snapshot.selectedFactorLibs)) {
        this.selectedFactorLibs = JSON.parse(JSON.stringify(snapshot.selectedFactorLibs))
        ;(this.factorDatabases || []).forEach(lib => {
          lib.selected = Boolean(lib.required || this.selectedFactorLibs.includes(lib.id || lib.key))
        })
      }
      this.elecFactorMode = snapshot.elecFactorMode || (snapshot.boundaryConfig && snapshot.boundaryConfig.elecFactorMode) || 'regular'
      this.elecFactorGranularity = snapshot.elecFactorGranularity || (snapshot.boundaryConfig && snapshot.boundaryConfig.elecFactorGranularity) || ''
      this.elecFactorSelection = snapshot.elecFactorSelection || (snapshot.boundaryConfig && snapshot.boundaryConfig.elecFactorSelection) || null
      if (this.elecFactorMode === 'timespace' && this.elecFactorGranularity) {
        this.elecFactorSelection = this.elecFactorSelection || { mode: 'timespace', granularity: this.elecFactorGranularity, region: this.boundaryConfig.region || '', sourceLibraryId: 'ELEC-TS', frozen: true }
      }
      this.$set(this.boundaryConfig, 'elecFactorMode', this.elecFactorMode)
      this.$set(this.boundaryConfig, 'elecFactorGranularity', this.elecFactorGranularity)
      this.$set(this.boundaryConfig, 'elecFactorSelection', this.elecFactorSelection)
      this.isModelBuilt = snapshot.isModelBuilt || false
      this.validationStep = snapshot.validationStep || 0
      this.validationActiveTab = snapshot.validationActiveTab || 'validation'
      this.stage6FocusFlowId = snapshot.stage6FocusFlowId || ''
      this.stage6FocusIssueId = snapshot.stage6FocusIssueId || ''
      this.validationItems = snapshot.validationItems ? JSON.parse(JSON.stringify(snapshot.validationItems)) : this.validationItems
      this.analysisActiveTab = snapshot.analysisActiveTab || 'routine'
      this.analysisSubStep = snapshot.analysisSubStep || 0
      this.sensitivityRatio = snapshot.sensitivityRatio || 10
      this.uncertaintyParams = snapshot.uncertaintyParams ? JSON.parse(JSON.stringify(snapshot.uncertaintyParams)) : this.uncertaintyParams
      this.isReportArchived = snapshot.isReportArchived || false
      this.isSopPublished = snapshot.isSopPublished || false
      this.modelStages = (snapshot.modelStages && snapshot.modelStages.length)
        ? JSON.parse(JSON.stringify(snapshot.modelStages))
        : this.modelStages
      this.modelEntryInitialized = snapshot.modelEntryInitialized || false
      this.modelSourceType = snapshot.modelSourceType || ''
      this.stage3SopApplied = snapshot.stage3SopApplied ? JSON.parse(JSON.stringify(snapshot.stage3SopApplied)) : null
      this.stage3ParsedMaterial = snapshot.stage3ParsedMaterial ? JSON.parse(JSON.stringify(snapshot.stage3ParsedMaterial)) : null
      this.stage3SkillState = snapshot.stage3SkillState ? JSON.parse(JSON.stringify(snapshot.stage3SkillState)) : { parseStatus: 'idle', buildStatus: 'idle', parsed: false, built: false, error: '' }
      this.stage456Orchestration = snapshot.stage456Orchestration ? JSON.parse(JSON.stringify(snapshot.stage456Orchestration)) : { running: false, currentStage: null, steps: [], completed: false, error: '' }
      this.stage456DataCollection = snapshot.stage456DataCollection ? JSON.parse(JSON.stringify(snapshot.stage456DataCollection)) : { records: [], missing: [], warnings: [], errors: [] }
      this.stage456FactorMatches = snapshot.stage456FactorMatches ? JSON.parse(JSON.stringify(snapshot.stage456FactorMatches)) : { matches: [], unmatched: [], warnings: [], errors: [] }
      this.stage456ValidationResult = snapshot.stage456ValidationResult ? JSON.parse(JSON.stringify(snapshot.stage456ValidationResult)) : { dqr: null, issues: [], summary: null, warnings: [], errors: [] }
      this.stage456SkillInputs = snapshot.stage456SkillInputs ? JSON.parse(JSON.stringify(snapshot.stage456SkillInputs)) : {}
      this.stage7Calculation = {
        status: 'idle', skillId: 'calculation-orchestration', toolId: 'emission-calculator', runId: '', startedAt: '', finishedAt: '', inputSnapshot: null, result: null, error: '',
        ...(snapshot.stage7Calculation || {})
      }
      this.stage8Analysis = {
        status: 'idle', skillId: 'analysis-orchestration', runId: '', startedAt: '', finishedAt: '', inputSnapshot: null, result: null, error: '',
        ...(snapshot.stage8Analysis || {})
      }
      this.stage9Report = {
        status: 'idle', skillId: 'report-generation', templateId: 'standard-carbon-report-v1', runId: '', startedAt: '', finishedAt: '', inputSnapshot: null, result: null, error: '',
        ...(snapshot.stage9Report || {})
      }
      if (Array.isArray(snapshot.standards) && snapshot.standards.length) {
        this.standards = JSON.parse(JSON.stringify(snapshot.standards))
      }
      this.messages = snapshot.messages ? JSON.parse(JSON.stringify(snapshot.messages)) : this.messages
    },
    // （原 handleTlSend/handleTlSendKey/autoResizeTlTextarea 系页内 task-list 对话输入，已随该模式回退移除）
    // 从第二层直接跳转进入九阶段（跳过初始化对话）
    async startDirectNineStage() {
      // 任务详情页同样只从后端恢复任务
      try { await this.loadTasksFromBackend() } catch (e) {
        console.error('[pcf-task] load failed', e && e.message)
        this.taskList = []
      }
      // 工作台点击已有任务进入：query.taskId 是任务隔离的唯一依据，禁止按产品名或最近任务复用其他同名任务。
      var queryTaskId = this.$route.query.taskId ? decodeURIComponent(this.$route.query.taskId) : ''
      // 兼容历史错误 URL：taskId 被拼进了 productName，形如“xxxtaskId%3Dtask-...”。
      if (!queryTaskId) {
        var queryProductNameRaw = this.$route.query.productName ? decodeURIComponent(this.$route.query.productName) : ''
        var embeddedTaskId = String(queryProductNameRaw).match(/taskId(?:=|%3D)(task-[A-Za-z0-9]+)/)
        if (embeddedTaskId) queryTaskId = embeddedTaskId[1]
      }
      if (queryTaskId) {
        var existTask = this.taskList.find(t => t.id === queryTaskId)
        if (!existTask) {
          for (var retry = 0; retry < 3 && !existTask; retry++) {
            await new Promise(resolve => setTimeout(resolve, 350))
            try { await this.loadTasksFromBackend() } catch (e) { /* retry */ }
            existTask = this.taskList.find(t => t.id === queryTaskId)
          }
        }
        if (existTask) {
          await this.continueTask(existTask)
          this.$nextTick(() => { this.scrollToBottom() })
          return
        }
        this.$message.error('刚创建的任务暂未同步，请返回任务列表后重新进入')
        this.pageMode = 'task-active'
        return
      }
      // 检查是否有SOP继承数据
      let inheritData = null
      if (this.$route.query.inheritSop === '1') {
        try {
          const raw = localStorage.getItem('cfp_inherit_sop')
          if (raw) {
            inheritData = JSON.parse(raw)
            localStorage.removeItem('cfp_inherit_sop')
          }
        } catch (e) { /* ignore */ }
      }
      // 显式 taskId 已在上方严格恢复；走到这里时禁止再按产品名复用同名任务，避免覆盖其他月份任务。
      var queryProductNameForReuse = ''
      var candidates = this.taskList.filter(t =>
        t && t.id &&
        (t.stageSnapshot || (t.currentStepIndex || 0) > 0 || t.status === 'completed') &&
        (!queryProductNameForReuse || t.productName === queryProductNameForReuse)
      )
      var reusableTask = candidates.find(t => t.id === this.currentTaskId) ||
        candidates.find(t => t.stageSnapshot && t.stageSnapshot.messages && t.stageSnapshot.messages.length) ||
        candidates.find(t => t.stageSnapshot && t.stageSnapshot.isModelBuilt) ||
        (candidates.length === 1 ? candidates[0] : null)
      var existsSameProduct = queryProductNameForReuse && this.taskList.some(t =>
        t && t.productName === queryProductNameForReuse
      )
      if (existsSameProduct && !reusableTask) {
        reusableTask = this.taskList.find(t => t.productName === queryProductNameForReuse)
      }
      var hasActiveFlow = inheritData || !!reusableTask || (
        this.currentTaskId &&
        ((this.messages && this.messages.length > 1) || this.currentStepIndex > 0 || this.isModelBuilt)
      )
      if (hasActiveFlow) {
        if (reusableTask && reusableTask.id !== this.currentTaskId) {
          await this.continueTask(reusableTask)
          this.$nextTick(() => { this.scrollToBottom() })
          return
        }
        if (reusableTask) this.currentTaskId = reusableTask.id
        this.pageMode = 'task-active'
        this.saveStageSnapshot()
        this.$nextTick(() => { this.scrollToBottom() })
        return
      }
      // 只有创建表单/产品一键核算显式声明 create=1 才允许创建。
      // 返回、刷新、页签切换、残留 query 一律不允许触发新建。
      if (this.$route.query.create !== '1') {
        var fallbackTask = this.taskList.find(t => t && t.id)
        if (fallbackTask) {
          await this.continueTask(fallbackTask)
          this.$nextTick(() => { this.scrollToBottom() })
          return
        }
        this.pageMode = 'task-active'
        this.initChatFlow()
        this.$nextTick(() => { this.scrollToBottom() })
        return
      }
      // 落库前先按 id 去重（防御：历史遗留的重复任务一次性收敛）
      const seen = {}
      this.taskList = this.taskList.filter(t => {
        if (!t || !t.id || seen[t.id]) return false
        seen[t.id] = true
        return true
      })
      const id = 'task-' + Date.now()
      // 产品名优先级：SOP继承 > query参数 > 默认值
      var queryProductName = this.$route.query.productName ? decodeURIComponent(this.$route.query.productName) : ''
      const task = {
        id: id,
        productName: inheritData ? inheritData.productName : (queryProductName || '产品碳足迹核算'),
        productCategory: this.$route.query.productCategory ? decodeURIComponent(this.$route.query.productCategory) : '',
        productSpecs: this.$route.query.productSpecs ? decodeURIComponent(this.$route.query.productSpecs) : '',
        standard: '',
        sopId: inheritData ? inheritData.sopId : null,
        currentStepIndex: 0,
        createdAt: new Date().toLocaleString('zh-CN'),
        updatedAt: new Date().toLocaleString('zh-CN'),
        status: 'in-progress'
      }
      attachDependencySnapshot(task, 'PCF', { productName: task.productName, standardCode: task.standard })
      this.taskList.unshift(task)
      this.persistTaskList()
      this.currentTaskId = id
      await this.autoMatchTaskStandard(task)
      this.resetSession()
      // resetSession 会清空当前会话状态，随后恢复刚匹配到的标准，避免首次快照写空。
      this.selectedStandard = task.standard || ''
      this.modelEntryInitialized = false
      this.stage3SopCandidates = []
      this.stage3SopStatus = 'idle'
      this.modelSourceType = ''
      this.stage3SopApplied = null
      this.stage3ParsedMaterial = null
      this.stage3SkillState = { parseStatus: 'idle', buildStatus: 'idle', parsed: false, built: false, error: '' }
      this.stage456Orchestration = { running: false, currentStage: null, steps: [], completed: false, error: '' }
      this.stage456DataCollection = { records: [], missing: [], warnings: [], errors: [] }
      this.stage456FactorMatches = { matches: [], unmatched: [], warnings: [], errors: [] }
      this.stage456ValidationResult = { dqr: null, issues: [], summary: null, warnings: [], errors: [] }
      this.stage456SkillInputs = {}

      if (inheritData && inheritData.modelSnapshot) {
        // 恢复模型快照，进入阶段3核对；仍需模型校核确认
        this.restoreStageSnapshot(inheritData.modelSnapshot)
        this.currentStepIndex = 2
        this.isModelBuilt = true
        this.modelEntryInitialized = true
        this.modelSourceType = 'sop'
        this.stage3SopApplied = { id: inheritData.sopId, name: inheritData.sopName, standard: inheritData.standard }
        this.stage3SopCandidates = []
        this.stage3SopStatus = 'done'
        this.stage3CreateMode = 'sop'
        this.modelValidated = false
        // 用新消息替代旧对话
        this.messages = [{
          id: 'msg-sop-' + Date.now(),
          role: 'assistant',
          content: `**【SOP模型继承成功】**\n\n已从SOP"${inheritData.sopName}"继承核算模型配置：\n* **核算产品**：${inheritData.productName}\n* **核算标准**：${inheritData.standard}\n* **模型来源**：SOP复用\n* **模型结构**：已覆盖到当前任务\n\n当前仍处于 **阶段3·核算模型**，请先核对继承的模型，必要时微调后重新校核并确认。`,
          suggestions: ['确认模型，启动数据收集'],
          timestamp: '刚刚'
        }]
        this.pageMode = 'task-active'
      } else if (inheritData) {
        // 有SOP元数据但无模型快照，从头开始但预填产品信息
        this.selectedStandard = inheritData.standard
        this.pageMode = 'task-active'
        this.initChatFlow()
        this.messages.push({
          id: 'msg-sop-hint-' + Date.now(),
          role: 'assistant',
          content: `💡 检测到该产品关联了SOP"${inheritData.sopName}"，但模型快照数据不可用。将从阶段0开始完整构建模型。`,
          timestamp: '刚刚'
        })
      } else {
        this.pageMode = 'task-active'
        this.initChatFlow()
      }
      this.$nextTick(() => {
        this.scrollToBottom()
      })
    },
    startNewTask(productName) {
      // 直接创建新任务并进入九阶段，产品名称和标准在九阶段内部收集
      const id = 'task-' + Date.now()
      const isWind = productName && (productName.indexOf('风机') > -1 || productName.indexOf('风电机组') > -1)
      const task = {
        id: id,
        productName: productName || '新核算任务',
        standard: '',
        currentStepIndex: 0,
        createdAt: new Date().toLocaleString('zh-CN'),
        updatedAt: new Date().toLocaleString('zh-CN'),
        status: 'in-progress'
      }
      attachDependencySnapshot(task, 'PCF', { productName: task.productName, standardCode: task.standard })
      this.taskList.unshift(task)
      this.persistTaskList()
      this.currentTaskId = id
      // 记录最近产品
      if (productName) {
        this.addRecentProduct(productName)
      }
      // 初始化九阶段对话会话
      this.resetSession()
      this.pageMode = 'task-active'
      this.autoMatchTaskStandard(task).then(() => {
        if (this.currentTaskId === id) {
          this.runtimeProfile = this.refreshRuntimeProfile()
          this.initChatFlow()
        }
      })
    },
    /** 工作台右栏产品库页签：读企业产品库（cfp_products_v4，与 EnterpriseProductLibrary 同源）。任务详情页已回退页签，本方法供外部复用 */
    loadTlProducts() {
      try {
        const saved = localStorage.getItem('cfp_products_v4')
        if (saved) {
          const arr = JSON.parse(saved)
          if (Array.isArray(arr) && arr.length) return arr
        }
      } catch (e) { /* ignore */ }
      return []
    },
    async autoMatchTaskStandard(task) {
      if (!task || !task.productName) return { matched: false, reason: '缺少核算产品' }
      try {
        const res = await listStandards()
        const standards = Array.isArray(res.data) ? res.data : []
        const match = matchPcfStandard({
          name: task.productName,
          category: task.productCategory,
          specs: task.productSpecs
        }, standards)
        if (!match.matched) {
          this.$message.warning(match.reason)
          return match
        }
        task.standard = match.standard.code
        task.standardName = match.standard.name
        task.standardMatchReason = match.reason
        task.standardSelection = 'auto'
        if (this.currentTaskId === task.id) this.selectedStandard = task.standard
        attachDependencySnapshot(task, 'PCF', { productName: task.productName, standardCode: task.standard })
        this.persistTaskList()
        task.backendSynced = true
        try { await updateAccountingTask(task.id, { ...task, scenarioCode: 'PCF' }) } catch (e) { /* snapshot save retries */ }
        return match
      } catch (e) {
        this.$message.warning('标准自动匹配失败：' + (e.message || '请检查标准库服务'))
        return { matched: false, reason: e.message || '标准库服务不可用' }
      }
    },
    createNewTask() {
      if (!this.newTaskProductName.trim()) {
        this.$message.warning('请输入产品名称')
        return
      }
      const id = 'task-' + Date.now()
      const nowStr = new Date().toLocaleString('zh-CN')
      const task = {
        id: id,
        productName: this.newTaskProductName.trim(),
        standard: this.newTaskStandard || '',
        currentStepIndex: 0,
        createdAt: nowStr,
        updatedAt: nowStr,
        status: 'in-progress'
      }
      attachDependencySnapshot(task, 'PCF', { productName: task.productName, standardCode: task.standard })
      this.taskList.unshift(task)
      this.persistTaskList()
      this.currentTaskId = id
      // 立即落一份基础快照：「已建任务」不等于空壳，避免工作台把它当脏数据清掉
      this.saveStageSnapshot()
      this.newTaskProductName = ''
      this.newTaskStandard = ''
      // 初始化新任务的对话会话
      this.resetSession()
      this.selectedStandard = task.standard
      this.pageMode = 'task-active'
      this.autoMatchTaskStandard(task).then(() => {
        if (this.currentTaskId === id) {
          this.runtimeProfile = this.refreshRuntimeProfile()
          this.initChatFlow()
        }
      })
    },
    async continueTask(task) {
      if (!task || !task.id) return
      this.currentTaskId = task.id
      const routedTaskId = this.$route && this.$route.query && this.$route.query.taskId ? decodeURIComponent(this.$route.query.taskId) : ''
      if (routedTaskId && routedTaskId !== task.id) {
        const routed = (this.taskList || []).find(item => item.id === routedTaskId)
        if (routed) task = routed
        this.currentTaskId = task.id
      }
      // 无快照恢复时按任务类型应用画像（风机/通用）；有快照时快照内已含对应状态
      // 无快照恢复时按任务类型应用画像（风机/通用）；有快照时快照内已含对应状态
      if (!task.stageSnapshot) {
        if (this.isWindTask()) this.applyWindTaskProfile()
        else this.applyDefaultTaskProfile()
      } else {
        // 风机任务即使有快照也校准模型与校验项（风机五环节模型可能已随版本更新）
        if (this.isWindTask()) {
          this.applyWindTaskProfile()
          this.validationItems = this.createWindValidationItems()
        }
      }
      // 从快照恢复所有阶段状态，不再重新初始化
      if (task.stageSnapshot) {
        this.restoreStageSnapshot(task.stageSnapshot)
      } else {
        // 旧任务没有快照，走兼容路径
        this.currentStepIndex = task.currentStepIndex || 0
        this.selectedStandard = task.standard || ''
        if (!this.selectedStandard) await this.autoMatchTaskStandard(task)
        if (task.currentStepIndex >= 2) this.isModelBuilt = true
        this.initChatFlow()
      }
      // 阶段4/5是自动编排段，刷新恢复时不得停留在半执行状态
      if ((this.currentStepIndex === 3 || this.currentStepIndex === 4) && !this.stage456Orchestration.running) {
        const wasCompleted = this.stage456Orchestration.completed
        this.stage456Orchestration.running = false
        this.stage456Orchestration.currentStage = 5
        this.currentStepIndex = 5
        this.validationStep = 1
        this.validationActiveTab = 'validation'
        if (!wasCompleted) {
          this.stage456Orchestration.steps = (this.stage456Orchestration.steps || []).map(step =>
            step.status === 'running' ? { ...step, status: 'pending' } : step
          )
        }
      }
      // 阶段3尚未选创建方式时，刷新恢复后重新给出左侧创建路径
      if (this.currentStepIndex === 2 && !this.isModelBuilt) {
        this.initializeStage3Model()
        const stage3Entry = this.buildStage3EntryMessage()
        this.messages = [{
          id: 'MSG-' + Date.now(),
          role: 'assistant',
          content: stage3Entry.content,
          suggestions: stage3Entry.suggestions,
          timestamp: new Date().toLocaleTimeString('zh-CN')
        }]
      }
      // 快照恢复可能带回汽车口径（旧快照），风机任务最后强制校准
      if (this.isWindTask()) {
        this.applyWindTaskProfile()
        this.validationItems = this.createWindValidationItems()
        if (!this.standards.some(x => x.code === this.selectedStandard)) this.selectedStandard = ''
      }
      this.pageMode = 'task-active'
    },
    deleteTask(taskId) {
      // 已归档任务不可删除（保护核算留痕）：进行中/已完成未归档均可删
      const target = this.taskList.find(t => t.id === taskId)
      if (target && target.isReportArchived) {
        this.$message.warning('该任务已完成报告归档，归档任务不可删除')
        return
      }
      this.taskList = this.taskList.filter(t => t.id !== taskId)
      this.persistTaskList()
      deleteAccountingTask(taskId).catch(() => {})
      if (this.currentTaskId === taskId) {
        this.currentTaskId = null
        // 删除当前任务后回工作台（原页内 task-list 模式已回退）
        this.$router.push('/agent-center/apps/carbon-accounting').catch(() => {})
      }
    },
    goBackToTaskList() {
      // 页内任务列表模式已回退：返回即回工作台（与 goBackToUpper 一致）
      this.saveStageSnapshot()
      var taskFlag = this.currentTaskId ? ('?taskId=' + encodeURIComponent(this.currentTaskId)) : ''
      this.$router.push('/agent-center/apps/carbon-accounting' + taskFlag).catch(() => {})
    },
    async goBackToUpper() {
      try {
        await this.saveStageSnapshot()
      } catch (e) {
        // 返回不被同步失败阻塞；顶层 standard 仍可供工作台展示。
      }
      var taskFlag = this.currentTaskId ? ('?taskId=' + encodeURIComponent(this.currentTaskId)) : ''
      this.$router.push('/agent-center/apps/carbon-accounting' + taskFlag).catch(() => {})
    },
    showCmdHint() {
      this.messages.push({
        id: 'cmd-' + Date.now(),
        role: 'assistant',
        content: '💡 常用指令：<br/>• 输入产品名称即可开始核算<br/>• "下一步" — 推进当前阶段<br/>• "查看结果" — 查看当前阶段输出<br/>• "重算" — 重新执行当前阶段计算<br/>• 右侧面板展示各阶段详细内容',
        suggestions: ['开始核算', '下一步', '查看结果'],
        timestamp: '刚刚'
      })
      this.scrollToBottom()
    },
    getTaskStatusLabel(status) {
      return status === 'completed' ? '已完成' : '进行中'
    },
    getTaskStatusType(status) {
      return status === 'completed' ? 'success' : 'warning'
    },
    getTaskPhaseName(stepIndex) {
      return this.phases[stepIndex] ? this.phases[stepIndex].name : '未开始'
    },
    /** 任务卡片"当前卡点"摘要：让快速进入变成快速决策 */
    getTaskSummary(task) {
      if (!task) return ''
      if (task.isReportArchived) return '报告已归档'
      const idx = task.currentStepIndex
      const snap = task.stageSnapshot || {}
      // 阶段6：有校验异常项时提示处理
      if (idx === 5 && Array.isArray(snap.validationItems)) {
        const abnormal = snap.validationItems.filter(v => v.status && v.status !== 'normal' && v.status !== 'passed').length
        if (abnormal > 0) return `校验中 · ${abnormal} 项数据待处理`
      }
      // 阶段3：模型未搭好
      if (idx === 2 && snap.isModelBuilt === false) return '核算模型待搭建'
      // 阶段4：数据清单缺项提示
      if (idx === 3 && typeof snap.missingDataCount === 'number' && snap.missingDataCount > 0) {
        return `活动数据 · 缺 ${snap.missingDataCount} 项待补充`
      }
      // 兜底：进行中显示当前阶段动作，已完成显示可进入下一环节
      if (task.status === 'completed') return '已走完全部阶段 · 可查看报告'
      return `${this.getTaskPhaseName(idx)} · 进行中`
    },
    resetSession() {
      this.currentStepIndex = 0
      this.selectedStandard = ''
      this.selectedUnit = 'declaration'
      this.boundarySubStep = 0
      this.validationStep = 0
      this.validationActiveTab = 'validation'
      this.isModelBuilt = false
      this.modelValidated = false
      this.modelEntryInitialized = false
      this.stage3SopStatus = 'idle'
      this.stage3SopCandidates = []
      this.stage3CreateMode = ''
      this.modelSourceType = ''
      this.stage3SopApplied = null
      this.stage3ParsedMaterial = null
      this.stage3SkillState = { parseStatus: 'idle', buildStatus: 'idle', parsed: false, built: false, error: '' }
      this.stage456Orchestration = { running: false, currentStage: null, steps: [], completed: false, error: '' }
      this.stage456DataCollection = { records: [], missing: [], warnings: [], errors: [] }
      this.stage456FactorMatches = { matches: [], unmatched: [], warnings: [], errors: [] }
      this.stage456ValidationResult = { dqr: null, issues: [], summary: null, warnings: [], errors: [] }
      this.stage456SkillInputs = {}
      this.analysisActiveTab = 'routine'
      this.analysisSubStep = 0
      this.sensitivityRatio = 10
      this.reportViewMode = 'report'
      this.isReportArchived = false
      this.isSopPublished = false
      this.runtimeProfile = null
      this.boundaryConfig = {
        lifecycleScope: 'cradle-to-grave',
        unitType: 'declaration',
        unitDetail: '1辆汽车（排量1.6L，整备质量1850kg，设计寿命15年/20万公里）',
        allocationRule: 'mass',
        cutoffThreshold: '1%/5%',
        cutoffItemThreshold: '1%',
        cutoffTotalThreshold: '5%',
        timeBoundary: '2024-01-01 - 2024-12-31'
      }
      this.validationItems.forEach(item => {
        item.status = item.type === 'completeness' ? 'missing' : 'pending'
        item.statusLabel = item.type === 'completeness' ? '待补充' : '待确认'
      })
      this.supplementFiles = []
      if (this.isWindTask()) this.applyWindTaskProfile()
      else this.applyDefaultTaskProfile()
      this.runtimeProfile = this.refreshRuntimeProfile()
      this.initChatFlow()
      // 重置后清空该任务的快照，防止返回列表后再继续时恢复旧数据
      if (this.currentTaskId) {
        const task = this.taskList.find(t => t.id === this.currentTaskId)
        if (task) {
          task.stageSnapshot = null
          task.currentStepIndex = 0
          task.updatedAt = new Date().toLocaleString('zh-CN')
          task.status = 'in-progress'
          this.persistTaskList()
        }
      }
      this.$message.success('会话已重置')
    },
    handleSend(e) {
      if (e && e.shiftKey) return
      if (!this.inputText.trim()) return
      const text = this.inputText.trim()
      this.processInput(text)
      // 保存对话到历史记录
      this.saveCurrentConversation()
    },
    handleSendKey(e) {
      if (e.shiftKey || e.isComposing || e.keyCode === 229) return
      e.preventDefault()
      this.handleSend()
    },
    autoResizeTextarea() {
      const el = this.$refs.inputTextareaRef
      if (el) {
        el.style.height = 'auto'
        el.style.height = Math.min(el.scrollHeight, 120) + 'px'
      }
    },
    confirmValidationIssues() {
      const unresolved = this.validationItems.filter(v => v.status !== 'resolved' && v.status !== 'skipped')
      if (unresolved.length > 0) {
        this.$message.warning('还有 ' + unresolved.length + ' 项校验未处理')
        return
      }
      this.validationStep = 5
      this.runStage7Calculation()
    },
    confirmActivityData() {
      // 数据调整后由智能体重新执行阶段4→5→6；只在阶段6保留人工确认
      this.validationItems.forEach(item => {
        item.status = item.type === 'completeness' ? 'missing' : 'pending'
        item.statusLabel = item.type === 'completeness' ? '待补充' : '待确认'
      })
      this.messages.push({
        id: 'MSG-' + Date.now(),
        role: 'assistant',
        content: '**【数据调整已确认】**\n智能体将重新执行数据采集、因子匹配和数据校验，结果统一在阶段6展示。',
        timestamp: new Date().toLocaleTimeString('zh-CN')
      })
      this.scrollToBottom()
      this.runStage456Orchestration()
    },
    sendSuggestion(text) {
      this.inputText = text
      this.processInput(text)
    },
    jumpToPhase(idx) {
      if (idx === this.currentStepIndex) return
      // 切回已完成阶段前，先固化当前阶段状态；各阶段内容通过 stageSnapshot 恢复，不因导航重建。
      if (idx > 2 && (!this.isModelBuilt || !this.modelValidated)) {
        this.$message.warning('请先在阶段3完成模型创建并确认模型，再进入后续阶段')
        return
      }
      // 阶段导航前先把当前阶段的编辑值写入任务快照，避免回退时丢失。
      this.saveStageSnapshot()
      // 阶段导航只切换视图，不重新初始化或覆盖已完成阶段的编辑状态。
      this.currentStepIndex = idx
      if (idx === 6 && (!this.stage7Calculation.result || this.stage7Calculation.status === 'failed')) {
        this.runStage7Calculation()
      }
      if (idx === 7 && this.stage7Calculation.result && (!this.stage8Analysis.result || this.stage8Analysis.status === 'failed')) {
        this.runStage8Analysis()
      }
      if (idx === 8 && this.stage7Calculation.result && this.stage8Analysis.result && (!this.stage9Report.result || this.stage9Report.status === 'failed')) {
        this.runStage9ReportGeneration()
      }
      if (idx === 2 && !this.modelEntryInitialized) {
        this.initializeStage3Model()
        this.messages.push({
          id: 'MSG-' + Date.now(),
          role: 'assistant',
          ...this.buildStage3EntryMessage(),
          timestamp: new Date().toLocaleTimeString('zh-CN')
        })
      }
      // 返回阶段2时保留当前边界编辑值；只有从未初始化的新任务才走 Skill 预填。
      if (idx === 1 && !this.boundarySourceMeta && !this.boundaryConfig.timeBoundary) this.initBoundaryFromSkill()
      // 阶段5（数据校验）：确保 validationStep 在 1-4 范围内，否则右侧面板不显示
      if (idx === 5 && (this.validationStep === 0 || this.validationStep > 4)) {
        this.validationStep = 1
      }
      // 阶段6跳转时，输出完整校验详情而非泛泛描述
      if (idx === 5) {
        this.messages.push({
          id: 'MSG-' + Date.now(),
          role: 'assistant',
          content: this.buildValidationSummary(),
          timestamp: new Date().toLocaleTimeString('zh-CN'),
          suggestions: ['全部使用建议值确认', '暂不处理，直接计算']
        })
        this.scrollToBottom()
        return
      }
      var summaries = [
        '**【阶段1·政策标准】**\n系统已根据产品信息自动匹配核算标准。请核对标准解析结果，确认后进入下一阶段。',
        '**【阶段2·核算边界】**\n配置生命周期范围、量化单位、分配规则、取舍规则和时间边界共5个步骤。',
        '**【阶段3·核算模型】**\n系统已自动初始化并校验SOP库，右侧已生成可编辑的空白模型。可直接手动编辑，也可在左侧选择SOP复用或上传材料自动生成。',
        '**【阶段4·活动数据（自动执行）】**\n确认模型后系统自动并发拉取多源活动数据（BOM清单、能耗数据等），无需人工操作。',
        '**【阶段5·核算因子（自动执行）】**\n活动数据采集完成后系统自动匹配排放因子并完成绑定，无需人工操作。',
        '**【阶段6·数据校验】**\n对活动数据与因子进行完整性、一致性、DQR 多重校验，处理待补充项与待确认项。',
        '**【阶段7·碳足迹计算】**\n右侧展示最终碳足迹计算结果及各单元过程排放贡献树形表。',
        '**【阶段8·碳足迹分析】**\n进行常规统计分析、不确定性分析和因子敏感性分析。',
        '**【阶段9·碳足迹报告】**\n查看并导出产品碳足迹核算报告，可发布为SOP或提交第三方认证。'
      ]
      var suggestionsMap = [
        ['确认自动匹配标准'],
        ['确认边界配置'],
        ['上传材料创建'],
        ['确认数据，进入因子匹配'],
        ['确认因子，进入数据校验'],
        ['启动数据校验'],
        ['查看排放贡献分析', '进入碳足迹分析'],
        ['导出碳足迹报告'],
        ['导出核算报告', '发布为SOP']
      ]
      this.messages.push({
        id: 'MSG-' + Date.now(),
        role: 'assistant',
        content: summaries[idx],
        timestamp: new Date().toLocaleTimeString('zh-CN'),
        suggestions: suggestionsMap[idx]
      })
      this.scrollToBottom()
    },
    processInput(text) {
      if (String(text).indexOf('返回补数工作台') > -1) {
        this.validationActiveTab = 'validation'
        this.inputText = ''
        this.$nextTick(() => {
          const issue = (this.validationItems || []).find(v => (v.id || v.issueId) === this.stage6FocusIssueId)
          if (issue) this.focusStage6IssueBack(issue)
        })
        return
      }
      // 数据清单行编辑指令优先处理（确认 / 因子来源 / 改数值）
      if (this.activeActivityRow) {
        if (text.indexOf('确认无误') > -1 && this.confirmActivityRow) {
          this.confirmActivityRow(); this.inputText = ''; return
        }
        if (text.indexOf('因子来源') > -1 && this.showFactorSource) {
          this.showFactorSource(); this.inputText = ''; return
        }
        if (/(改为|调整到|改成|设为)/.test(text) && this.applyActivityEdit && this.applyActivityEdit(text)) {
          this.inputText = ''; return
        }
      }
      // 视图切换类指令立即生效，不等待延迟
      const lower = text.toLowerCase()
      if (lower.includes('数据溯源') || lower.includes('溯源') || lower.includes('来源追溯')) {
        this.reportViewMode = 'traceability'
      } else if (lower.includes('核查推荐') || lower.includes('核查机构') || lower.includes('第三方核查')) {
        this.reportViewMode = 'verification'
      } else if (lower.includes('返回报告') || lower.includes('回到报告')) {
        this.reportViewMode = 'report'
        // 返回报告视图时重置图表初始化标记，让 updated() 重新初始化图表
        this._reportChartsInitDone = false
      }

      const userMsg = {
        id: `MSG-${Date.now()}`,
        role: 'user',
        content: text,
        timestamp: new Date().toLocaleTimeString('zh-CN')
      }
      this.messages.push(userMsg)
      this.inputText = ''
      this.scrollToBottom()
      this.isTyping = true

      this.resolveChatResponse(text).then(response => {
        this.isTyping = false
        if (!response) {
          this.saveStageSnapshot()
          return
        }
        // 第一条消息：阶段完成
        const aiMsg = {
          id: `MSG-${Date.now()}`,
          role: 'assistant',
          content: response.content,
          timestamp: new Date().toLocaleTimeString('zh-CN'),
          suggestions: response.followUpContent ? null : response.suggestions
        }
        this.messages.push(aiMsg)
        this.scrollToBottom()

        // 如果有后续消息（下一阶段开始），延迟推送第二条
        if (response.followUpContent) {
          this.isTyping = true
          setTimeout(() => {
            this.isTyping = false
            const followUpMsg = {
              id: `MSG-${Date.now()}`,
              role: 'assistant',
              content: response.followUpContent,
              timestamp: new Date().toLocaleTimeString('zh-CN'),
              suggestions: response.followUpSuggestions
            }
            this.messages.push(followUpMsg)
            if (response.nextStepIndex !== undefined) {
              this.currentStepIndex = response.nextStepIndex
            }
            if (response.validationStep !== undefined) {
              this.validationStep = response.validationStep
            }
            this.scrollToBottom()
            this.saveStageSnapshot()
          }, 1200)
        } else {
          // 无后续消息，立即处理状态变更
          if (response.nextStepIndex !== undefined) {
            this.currentStepIndex = response.nextStepIndex
          }
          if (response.validationStep !== undefined) {
            this.validationStep = response.validationStep
          }
          this.scrollToBottom()
          this.saveStageSnapshot()
        }
        // 编排类响应在消息和阶段状态落定后再启动，避免与当前对话状态更新竞争
        if (typeof response.afterRender === 'function') {
          this.$nextTick(() => {
            setTimeout(() => response.afterRender(), 100)
          })
        }
      }).catch(() => {
        this.isTyping = false
        this.saveStageSnapshot()
      })
    },
    async resolveChatResponse(text) {
      const response = this.generateAIResponse(text)
      if (response) return response
      try {
        const ai = await chatWithAi({
          agentName: '产品碳足迹核算智能体',
          scenario: '产品碳足迹核算',
          stageName: (this.stageName || ('阶段' + (this.currentStepIndex + 1))),
          content: text
        })
        const content = String(ai.content || '').trim()
        if (!content) return null
        return { content: content, suggestions: [] }
      } catch (e) {
        const reason = (e && e.message) ? e.message : '未知错误'
        return {
          content: `大模型暂不可用：${reason}\n\n请确认智能体服务已启动后重试。`,
          suggestions: ['重试']
        }
      }
    },
    generateAIResponse(input) {
      const lower = input.toLowerCase()

      // ===== 多轮澄清处理 =====
      if (this.isInClarification()) {
        // 逃生通道：阶段二完成指令优先于澄清流程（防止澄清状态卡死阶段推进）
        if (this.currentStepIndex === 1 && (lower.includes('确认边界') || lower.includes('进入核算模型'))) {
          this.cancelClarification()
        } else {
        // 检查是否是取消指令
        if (lower.includes('取消') || lower.includes('跳过') || lower.includes('不用了')) {
          this.cancelClarification()
          return {
            content: '已取消澄清流程。您可以随时通过快捷指令重新启动配置。'
          }
        }
        // 处理澄清回答
        const result = this.answerClarification(input)
        if (result.isComplete) {
          // 澄清完成，生成总结
          const summary = Object.entries(result.data).map(([k, v]) => `* **${k}**：${v}`).join('\n')
          return {
            content: `**【多轮澄清 - 完成】**\n感谢您的耐心确认，已记录以下配置：\n${summary}\n\n配置已自动应用，您可以继续当前阶段的核算工作。`,
            suggestions: ['查看当前配置', '继续下一步']
          }
        } else {
          // 继续下一问
          const nextQ = this.getCurrentClarification()
          if (nextQ) {
            return {
              content: `**【${nextQ.topicName}】** (${nextQ.stepNum}/${nextQ.totalSteps})\n\n${nextQ.question}`,
              suggestions: nextQ.options
            }
          }
        }
        } // else 闭合
      }

      // ===== 触发多轮澄清的关键词 =====
      // 注意：排除"确认边界配置"（阶段二完成指令，须走下方的阶段推进逻辑，不可触发澄清流程）
      if (lower.includes('配置边界') || lower.includes('设置边界') || (lower.includes('边界配置') && !lower.includes('确认'))) {
        if (this.startClarification('boundary')) {
          const q = this.getCurrentClarification()
          return {
            content: `**【${q.topicName}】** (${q.stepNum}/${q.totalSteps})\n\n${q.question}`,
            suggestions: q.options
          }
        }
      }
      if (lower.includes('确认数据') && lower.includes('来源')) {
        if (this.startClarification('dataCollection')) {
          const q = this.getCurrentClarification()
          return {
            content: `**【${q.topicName}】** (${q.stepNum}/${q.totalSteps})\n\n${q.question}`,
            suggestions: q.options
          }
        }
      }

      // ===== 阶段一：政策标准 (currentStepIndex === 0) =====
      if (this.currentStepIndex === 0 && (lower.includes('pdf') || lower.includes('上传') || lower.includes('新标准'))) {
        return {
          content: `💡 **提示**：标准文件的上传与解析已迁移至 **【运维管理 → 政策标准库】**。\n\n请在政策标准库页面点击右上角 **「上传解析标准」** 按钮，完成新标准的入库。入库后回到本页面，即可在右侧政策标准库中选择使用。`,
          suggestions: ['确认使用当前标准'],
          nextStepIndex: 0
        }
      }

      if (this.currentStepIndex === 0 && (lower.includes('确认') || lower.includes('当前标准') || lower.includes('选择'))) {
        this.boundarySubStep = 0
        // 先推送标准确认消息，再弹出因子库选择对话框
        return {
          content: `**阶段一：政策标准 - 完成**\n已确认适用标准：**${this.selectedStandard} 《${this.getStandardName(this.selectedStandard)}》**。标准解析完毕，政策条款与核算要求已提取。\n\n**【阶段二：核算边界】**\n右侧已进入核算边界配置（步骤 1/5）。\n\n本任务的生命周期模型与功能单位（请确认）：\n* **生命周期阶段**：${this.stdStageNames.join(' → ')}\n* **量化单位**：${this.stdUnitTypeLabel}${this.stdUnitDetail ? `（${this.stdUnitDetail}）` : ''}\n\n请依次确认：\n* 生命周期范围（由当前任务确认）\n* 量化单位（由标准与产品确认）\n* 分配规则（标准未规定时可选）\n* 取舍规则（单项阈值 / 累计阈值分别确认）\n* 时间边界（标准要求仅作推荐，必须由用户确认）\n\n同时选择 **可用排放因子库**（默认可用项不需选择）。确认无误后点击底部「确认边界配置，进入核算模型」。`,
          nextStepIndex: 1,
          suggestions: ['确认边界配置']
        }
      }

      // 进入确认分支前不再重新同步标准，避免把用户刚选择的时间边界覆盖掉。
      // 标准同步只在切换标准/初始化时执行；此处保留用户当前编辑值。

      // ===== 阶段二子步骤 =====
      if (this.currentStepIndex === 1) {
        // 拦截"确认边界配置"——用户点击右侧确认按钮，直接完成全部边界配置并进入阶段3
        if (lower.includes('确认边界') || lower.includes('进入核算模型')) {
            const boundaryError = this.validateBoundaryBeforeNextStage()
            if (boundaryError) {
              return {
                content: '**无法进入下一阶段**\n\n' + boundaryError,
                suggestions: ['确认边界配置']
              }
            }
          this.boundarySubStep = 5
          this.initializeStage3Model()
          const stage3Entry = this.buildStage3EntryMessage()
          return {
            content: `**【阶段二：核算边界 - 完成】**\n配置总览：\n* **生命周期范围**：${this.lifecycleScopeLabel}\n* **量化单位**：${this.unitTypeLabel} — ${this.boundaryConfig.unitDetail}\n* **分配规则**：${this.allocationRuleLabel}\n* **取舍规则**：${this.boundaryConfig.cutoffThreshold}（单项 < ${this.boundaryConfig.cutoffItemThreshold}，累计 ≤ ${this.boundaryConfig.cutoffTotalThreshold}）\n* **时间边界**：${this.boundaryConfig.timeBoundary}\n\n所有边界参数已保存。`,
            followUpContent: stage3Entry.content,
            followUpSuggestions: stage3Entry.suggestions,
            nextStepIndex: 2
          }
        }
        if (this.boundarySubStep === 0) {
          let scope = 'cradle-to-grave'
          if (lower.includes('摇篮到大门') || lower.includes('gate')) scope = 'cradle-to-gate'
          else if (lower.includes('大门到大门')) scope = 'gate-to-gate'
          this.boundaryConfig.lifecycleScope = scope
          this.boundarySubStep = 1
          return {
            content: `**【阶段二 - 步骤 2/5】量化单位配置**\n生命周期范围已确认：**${this.lifecycleScopeLabel}**\n\n请选择量化单位类型：`,
            suggestions: ['声明单位', '功能单位'],
            nextStepIndex: 1
          }
        }

        if (this.boundarySubStep === 1) {
          let unitType = 'declaration'
          if (lower.includes('功能单位')) unitType = 'functional'
          this.boundaryConfig.unitType = unitType
          this.selectedUnit = unitType
          this.boundarySubStep = 2
          const unitHint = unitType === 'declaration'
            ? '请输入声明单位的具体定义（如：1辆汽车（排量1.6L，整备质量1850kg，设计寿命15年/20万公里））'
            : '请输入功能单位的具体定义（如：1辆汽车（额定载客5人，在15年设计寿命内提供150,000 km的客运服务））'
          return {
            content: `**【阶段二 - 步骤 2/5】量化单位类型已选择**\n已选择：**${this.unitTypeLabel}**\n\n请输入该单位的<b>具体定义内容</b>：\n${unitHint}\n\n您可直接输入内容，或使用下方建议：`,
            suggestions: [unitType === 'declaration' ? '1辆汽车（排量1.6L，整备质量1850kg，设计寿命15年/20万公里）' : '1辆汽车（额定载客5人，在15年设计寿命内提供150,000 km的客运服务）'],
            nextStepIndex: 1
          }
        }

        if (this.boundarySubStep === 2) {
          if (lower.includes('1辆汽车') || lower.includes('1850kg') || lower.includes('整备质量') || lower.includes('排量') || lower.includes('20万公里')) {
            this.boundaryConfig.unitDetail = '1辆汽车（排量1.6L，整备质量1850kg，设计寿命15年/20万公里）'
          } else if (lower.includes('150,000') || lower.includes('150000') || lower.includes('客运服务') || lower.includes('额定载客')) {
            this.boundaryConfig.unitDetail = '1辆汽车（额定载客5人，在15年设计寿命内提供150,000 km的客运服务）'
          } else {
            this.boundaryConfig.unitDetail = input
          }
          this.boundarySubStep = 3
          return {
            content: `**【阶段二 - 步骤 3/5】分配规则配置**\n量化单位已确认：${this.boundaryConfig.unitType === 'declaration' ? '声明单位' : '功能单位'}定义：**${this.boundaryConfig.unitDetail}**\n\n多产出工艺的排放分配方式（ISO 14044 推荐）：\n* **质量分配**：按产出质量比例分配\n* **经济分配**：按产品经济价值比例分配\n* **能源分配**：按产品含能量比例分配`,
            suggestions: ['质量分配', '经济分配', '能源分配'],
            nextStepIndex: 1
          }
        }

        if (this.boundarySubStep === 3) {
          let rule = 'mass'
          if (lower.includes('经济分配') || lower.includes('economic')) rule = 'economic'
          else if (lower.includes('能源分配') || lower.includes('energy')) rule = 'energy'
          this.boundaryConfig.allocationRule = rule
          this.boundarySubStep = 4
          return {
            content: `**【阶段二 - 步骤 4/5】取舍规则配置**\n分配规则已确认：**${this.allocationRuleLabel}**\n\n根据标准规定，取舍规则最低要求为：\n* **单项物料/单元过程排放贡献 < 总碳足迹 1%** → 可舍弃不计\n* **所有舍弃项累计总和 ≤ 总排放 5%** → 总量控制\n\n您可以接受标准最低要求，或自定义更高要求（如 0.5%/3%）：`,
            suggestions: ['接受标准最低要求（1% / 5%）', '更高要求（0.5% / 3%）', '严格模式（0.1% / 1%）'],
            nextStepIndex: 1
          }
        }

        if (this.boundarySubStep === 4) {
          let cutoff = '1%/5%'
          let cutoffItem = '1%'
          let cutoffTotal = '5%'
          if (lower.includes('0.5') && lower.includes('3')) {
            cutoff = '0.5%/3%'
            cutoffItem = '0.5%'
            cutoffTotal = '3%'
          } else if (lower.includes('0.1') && lower.includes('1%')) {
            cutoff = '0.1%/1%'
            cutoffItem = '0.1%'
            cutoffTotal = '1%'
          }
          this.boundaryConfig.cutoffThreshold = cutoff
          this.boundaryConfig.cutoffItemThreshold = cutoffItem
          this.boundaryConfig.cutoffTotalThreshold = cutoffTotal
          this.boundarySubStep = 5
          return {
            content: `**【阶段二 - 步骤 5/5】时间边界配置**\n取舍规则已确认：**${this.boundaryConfig.cutoffThreshold}**（单项 < ${this.boundaryConfig.cutoffItemThreshold} 可舍弃，累计 ≤ ${this.boundaryConfig.cutoffTotalThreshold}）\n\n请确认核算的时间范围（默认格式：年月日-年月日）：`,
            suggestions: ['2024-01-01 - 2024-12-31', '2023-07-01 - 2024-06-30', '2025-01-01 - 2025-12-31'],
            nextStepIndex: 1
          }
        }

        if (this.boundarySubStep === 5) {
          // 如果用户输入中没有指定日期格式，尝试智能解析
          if (lower.includes('2024-01-01') || lower.includes('2024年度') || lower === '2024') {
            this.boundaryConfig.timeBoundary = '2024-01-01 - 2024-12-31'
          } else if (lower.includes('2023-07') || lower.includes('2023-2024')) {
            this.boundaryConfig.timeBoundary = '2023-07-01 - 2024-06-30'
          } else if (lower.includes('2025')) {
            this.boundaryConfig.timeBoundary = '2025-01-01 - 2025-12-31'
          } else {
            this.boundaryConfig.timeBoundary = input
          }
          this.boundarySubStep = 5
          this.initializeStage3Model()
          const stage3Entry = this.buildStage3EntryMessage()
          return {
            content: `**【阶段二：核算边界 - 完成】**\n配置总览：\n* **生命周期范围**：${this.lifecycleScopeLabel}\n* **量化单位**：${this.unitTypeLabel} — ${this.boundaryConfig.unitDetail}\n* **分配规则**：${this.allocationRuleLabel}\n* **取舍规则**：${this.boundaryConfig.cutoffThreshold}（单项 < ${this.boundaryConfig.cutoffItemThreshold}，累计 ≤ ${this.boundaryConfig.cutoffTotalThreshold}）\n* **时间边界**：${this.boundaryConfig.timeBoundary}\n\n所有边界参数已保存。`,
            followUpContent: stage3Entry.content,
            followUpSuggestions: stage3Entry.suggestions,
            nextStepIndex: 2
          }
        }
      }
      // ===== 阶段三：SOP候选与三种创建方式（均在左侧对话） =====
      if (this.currentStepIndex === 2 && lower.includes('使用sop创建')) {
        const matched = (this.stage3SopCandidates || []).find(sop => input.includes(sop.name))
        if (!matched) {
          return {
            content: '**未匹配到SOP候选**\n\n请从左侧对话列出的SOP候选中选择，或改用上传材料创建；也可以直接在右侧手动编辑当前空白模型。',
            suggestions: (this.stage3SopCandidates || []).map(sop => `使用SOP创建：${sop.name}`).concat(['上传材料创建'])
          }
        }
        this.applyStage3Sop(matched)
        return null
      }
      if (this.currentStepIndex === 2 && (lower.includes('上传材料创建') || lower.includes('上传材料'))) {
        this.chooseStage3UploadMode()
        return {
          content: '**【阶段三：上传材料创建】**\n请选择包含 BOM、能源台账或产品参数的 Excel 文件。上传后将依次调用「模型材料解析 Skill」和「模型构建 Skill」。',
          nextStepIndex: 2
        }
      }
      // ===== 阶段三：材料上传与模型构建 (currentStepIndex === 2) =====
      if (lower.includes('上传全部') || lower.includes('上传工艺流程') || lower.includes('上传bom') || lower.includes('上传能源') || lower.includes('解析工艺') || lower.includes('工艺平衡') || lower.includes('物料平衡')) {
        if (!this.modelEntryInitialized) this.initializeStage3Model()
        if (this.stage3CreateMode !== 'upload') {
          this.stage3CreateMode = 'upload'
          this.modelSourceType = 'upload'
        }
        if (!this.bomRows.length && !this.energyRows.length && !this.paramRows.length) {
          this.triggerUpload()
          return {
            content: '**【阶段三：上传材料创建】**\n请选择包含 BOM、能源台账或产品参数的 Excel 文件。上传后将依次调用「模型材料解析 Skill」和「模型构建 Skill」。',
            suggestions: ['上传全部材料并构建模型']
          }
        }
        this.runStage3UploadSkills(this.inputFileName || '已上传核算清单')
        return {
          content: `**【阶段三：材料解析与模型构建】**\n材料解析 Skill 与模型构建 Skill 已启动，完成后右侧将显示模型草稿。\n\n当前来源：${this.stage3SourceLabel()}`,
          suggestions: ['确认模型，启动数据收集'],
          nextStepIndex: 2
        }
      }
      // ===== 确认模型 / 重新确认（先校验模型结构，有问题抛出，无误才进下一阶段） =====
      if (this.currentStepIndex === 2 && lower.includes('确认模型') && !this.isModelBuilt) {
        return {
          content: '**当前模型尚未就绪**\n\n请在右侧继续编辑当前空白模型，或选择SOP复用、上传材料创建。',
          suggestions: (this.stage3SopCandidates || []).map(sop => `使用SOP创建：${sop.name}`).concat(['上传材料创建']),
          nextStepIndex: 2
        }
      }
      if (lower.includes('确认模型') || lower.includes('数据收集') || lower.includes('启动多源') || lower.includes('重新确认') || lower.includes('已修正')) {
        // 第一次确认：进行模型校验
        if (!this.modelValidated) {
          const issues = this.validateModel()
          if (issues.length > 0) {
            // 有问题：列出问题，要求用户修正后重新确认
            let issueText = issues.map((iss, i) => `${i + 1}. ${iss}`).join('\n')
            return {
              content: `**【模型结构校验】检测到 ${issues.length} 个问题**\n\n${issueText}\n\n请在右侧列表中修正上述问题后，点击「已修正，重新确认」继续。`,
              suggestions: ['已修正，重新确认模型'],
              nextStepIndex: 2
            }
          } else {
            // 无问题：标记已校验，进入下一阶段
            this.modelValidated = true
            this.validationItems[0].status = 'missing'
            this.validationItems[0].statusLabel = '待补充'
            this.validationItems[1].status = 'missing'
            this.validationItems[1].statusLabel = '待补充'
            this.validationItems[2].status = 'pending'
            this.validationItems[2].statusLabel = '待确认'
            this.validationItems[3].status = 'pending'
            this.validationItems[3].statusLabel = '待确认'

            // 阶段4、5、6由智能体连续编排；阶段4/5自动执行，阶段6统一人工确认
            return {
              content: `**【阶段三：核算模型 - 完成】**\n当前模型来源：${this.stage3SourceLabel()}。\n模型结构校验通过。\n\n智能体将自动执行：\n1. 阶段四 · 数据采集 Skill\n2. 阶段五 · 因子匹配 Skill\n3. 阶段六 · 数据校验 Skill\n\n阶段4、5无需单独确认，执行结果将统一进入阶段6由您确认。`,
              suggestions: ['查看智能体执行进度'],
              afterRender: () => this.runStage456Orchestration()
            }
          }
        } else {
          // 已校验过，直接进入下一阶段（防止重复触发）
          return null
        }
      }

      if (this.currentStepIndex === 5 && (lower.includes('确认数据，进入碳足迹计算') || lower.includes('进入碳足迹计算'))) {
        this.finishValidation()
        return null
      }

      if (this.currentStepIndex === 6 && lower.includes('重新计算碳足迹')) {
        this.runStage7Calculation()
        return null
      }
      if (this.currentStepIndex === 7 && lower.includes('重新执行碳足迹分析')) {
        this.runStage8Analysis()
        return null
      }
      if (this.currentStepIndex === 5 && lower.includes('重新执行数据采集')) {
        this.runStage456Orchestration()
        return {
          content: '**【重新执行阶段4-6】**\n智能体将重新执行数据采集、因子匹配和数据校验，结果统一进入阶段6确认。',
          nextStepIndex: 3
        }
      }
      // ===== 数据校验：逐项处理 + 一次性处理全部 =====
      if (this.validationStep === 1 && this.currentStepIndex === 5) {
        // 逐项处理（来自右侧面板点击 handleValItemClick，汽车+风机项文案均匹配）
        if (lower.includes('校验项已确认') || lower.includes('已处理该项') || lower.includes('确认数据项')) {
          const resolved = this.validationItems.filter(v => v.status === 'resolved' || v.status === 'skipped')
          const remaining = this.validationItems.filter(v => v.status !== 'resolved' && v.status !== 'skipped')
          if (remaining.length > 0) {
            return {
              content: `已处理该项校验（${resolved.length}/${this.validationItems.length}）。\n\n当前还有 **${remaining.length} 项**待处理：\n${remaining.map(r => `• 【${r.stage}·${r.process}】${r.label}（${r.statusLabel}）`).join('\n')}\n\n请继续在右侧逐项处理，或选择「全部使用建议值确认」一次性完成。`,
              suggestions: ['全部使用建议值确认', '暂不处理，直接计算']
            }
          } else {
            return {
              content: `**【阶段六：数据校验 - 全部完成】**\n所有校验项均已逐项处理通过，数据质量满足核算要求。`,
              afterRender: () => this.runStage7Calculation(),
              nextStepIndex: 6,
              validationStep: 5
            }
          }
        }        // 全部使用建议值确认（需同时包含"全部"和"确认/建议值"，通用：按 recommended 回填）
        if (this.validationItems.length === 0 || (lower.includes('全部') && (lower.includes('确认') || lower.includes('建议值')))) {
          this.validationItems.forEach(v => {
            if (v.recommended !== undefined) v.value = v.recommended
            v.status = 'resolved'
            v.statusLabel = '已处理'
          })
          return {
            content: `**【阶段六：数据校验 - 全部完成】**\n${this.validationItems.length}项校验均已处理通过：\n${this.validationItems.map(v => `* ✅ ${this.valTypeName(v.type)}：【${v.stage}·${v.process}】${v.ioName} ${v.value}${v.unit ? ' ' + v.unit : ''} 已确认`).join('\n')}\n\n数据质量满足核算要求。`,
            afterRender: () => this.runStage7Calculation(),
            nextStepIndex: 6,
            validationStep: 5
          }
        }
        // 暂不处理，直接计算（通用：缺失项跳过，其余按当前值确认）
        if (lower.includes('暂不') || lower.includes('直接计算')) {
          this.validationItems.forEach(v => {
            if (v.status === 'missing') {
              v.status = 'skipped'
              v.statusLabel = '已跳过'
            } else {
              v.status = 'resolved'
              v.statusLabel = '已处理'
            }
          })
          return {
            content: `**【阶段六：数据校验 - 已完成】**\n已跳过缺失项，确认项已处理：\n${this.validationItems.map(v => `* ${v.status === 'skipped' ? '⏭️' : '✅'} ${this.valTypeName(v.type)}：【${v.stage}·${v.process}】${v.ioName}${v.status === 'skipped' ? ' 暂未补充（已跳过）' : ` ${v.value}${v.unit ? ' ' + v.unit : ''} 已确认`}`).join('\n')}\n\n注意：跳过的缺失项可能影响核算精度。`,
            afterRender: () => this.runStage7Calculation(),
            nextStepIndex: 6,
            validationStep: 5
          }
        }
      }

      // ===== 阶段八：碳足迹分析（一次性展示常规+不确定性+敏感性三项分析） =====
      if (lower.includes('进入碳足迹分析') || (lower.includes('分析') && this.currentStepIndex === 6)) {
        this.analysisSubStep = 2
        this.analysisActiveTab = 'routine'
        this.uncertaintyParams.sampleSize = 10000
        this.uncertaintyParams.confidenceLevel = 95
        this.runStage8Analysis()
        return null
      }
      if (lower.includes('生成碳足迹报告') || lower.includes('导出碳足迹报告')) {
        this.runStage9ReportGeneration()
        return null
      }


      if (lower.includes('数据溯源') || lower.includes('溯源') || lower.includes('来源追溯')) {
        this.reportViewMode = 'traceability'
        return {
          content: '**【数据溯源】已加载**\\n右侧已切换至数据溯源视图，展示每项活动数据与排放因子的来源、版本与可信度等级。\\n\\n所有数据项均可追溯到原始来源：\\n* 高可信度数据（85%）— 来自实测记录或权威官方数据库\\n* 中等可信度数据（15%）— 来自行业报告或推算模型\\n\\n您可以切换回报告视图继续查看。',
          suggestions: ['核查推荐', '返回报告']
        }
      }

      if (lower.includes('核查推荐') || lower.includes('核查机构') || lower.includes('第三方核查')) {
        this.reportViewMode = 'verification'
        return {
          content: `**【核查推荐】已加载**\n右侧已切换至核查机构名片视图，推荐5家具备 ISO 14065 认证资质的第三方核查机构。\n\n建议优先选择国家级认证机构（如CQC），确保核查声明被国际认可。核查周期通常2-4周，费用 ¥2-8万不等。\n\n您可以切换回报告视图继续查看。`,
          suggestions: ['数据溯源', '返回报告']
        }
      }

      if (lower.includes('返回报告') || lower.includes('回到报告')) {
        this.reportViewMode = 'report'
        this._reportChartsInitDone = false
        return {
          content: `已切换回报告视图。您可继续查看碳足迹核算报告的各章节内容。`,
          suggestions: ['数据溯源', '核查推荐', '导出碳足迹报告', '重新开始核算']
        }
      }

      if (lower.includes('重新开始') || lower.includes('重置')) {
        return {
          content: `核算会话已重置。目前处于 **【阶段一：政策标准】**。\n请确认系统自动匹配的核算标准：`,
          suggestions: ['确认使用当前标准'],
          nextStepIndex: 0
        }
      }

      // 未命中本地业务/阶段指令时交由大模型处理，不再返回固定兜底回复。
      return null
    },
    statusTagType(status) {
      if (status === 'missing') return 'danger'
      if (status === 'pending') return 'warning'
      if (status === 'resolved') return 'success'
      if (status === 'skipped') return 'info'
      return 'info'
    },
    getValidationName(step) {
      const map = {
        1: '完整性校验 (Completeness Check)',
        2: '一致性校验 (Consistency Check)',
        3: '趋势校验 (Trend Check)',
        4: 'DQR 数据质量指标校验'
      }
      return map[step] || '数据校验'
    },
    handleValItemClick(item) {
      if (!item || item.status === 'resolved' || item.status === 'skipped') return
      const value = item.value == null ? '' : String(item.value)
      const missingValue = !value.trim()
      if (missingValue && item.status === 'missing') {
        this.$message.warning('请先填写该数据项，或使用智能体推荐值')
        return
      }
      item.status = 'resolved'
      item.statusLabel = '已处理'
      item.resolvedAt = new Date().toLocaleTimeString('zh-CN')
      const remaining = this.validationItems.filter(v => v.status !== 'resolved' && v.status !== 'skipped')
      if (remaining.length === 0) {
        this.validationActiveTab = 'activity'
        this.stage6FocusIssueId = ''
        this.stage6FocusFlowId = ''
      }
      const label = item.ioName || item.label || '数据项'
      this.messages.push({
        id: 'MSG-' + Date.now() + '-val',
        role: 'assistant',
        content: `**【校验项已确认】**\n${label}：${value}${item.unit ? ' ' + item.unit : ''}\n\n${remaining.length ? '还有 **' + remaining.length + '** 项待处理。' : '全部校验项已处理，可在右侧进入下一步。'}`,
        timestamp: new Date().toLocaleTimeString('zh-CN'),
        suggestions: remaining.length ? [] : ['确认数据，进入下一步']
      })
      this.scrollToBottom()
      this.saveStageSnapshot()
    },    downloadMissingChecklist() {
      var rows = [['序号', '阶段', '数据项', '状态', '问题描述', '处理建议']]
      var missing = this.validationItems.filter(function(v) { return v.status === 'missing' })
      missing.forEach(function(item, idx) {
        rows.push([idx + 1, item.stage, item.ioName || item.label, item.statusLabel || '待补充', item.label, item.supplementHint || '相关数据台账/清单文件'])
      })
      var csv = '\uFEFF' + rows.map(function(r) { return r.join(',') }).join('\n')
      var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
      var link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = '缺失数据清单.csv'
      link.click()
      URL.revokeObjectURL(link.href)
    },
    async handleSupplementFile(file) {
      if (!file || !file.name) return
      const raw = file.raw || file
      const fItem = { name: raw.name, raw, parsed: false, reviewStatus: 'pending' }
      this.supplementFiles.push(fItem)
      if (!isExcelFile(raw)) {
        this.messages.push({
          id: 'MSG-' + Date.now(),
          role: 'assistant',
          content: '**【材料已登记】** 「' + raw.name + '」\n未执行 OCR，也未自动写入任何数值。请人工审核原始材料后，在右侧逐项填报或确认。',
          timestamp: new Date().toLocaleTimeString('zh-CN')
        })
        this.$message.info('已登记材料，请人工审核后填报')
        // 阶段6：补充材料登记后按统一口径重算，并留痕
        this.recalcEmissionsAfterSupplement()
        this.saveStageSnapshot()
        this.scrollToBottom()
        return
      }
      this.isTyping = true
      this.messages.push({
        id: 'MSG-' + Date.now(),
        role: 'assistant',
        content: '**【数据补充】** 正在读取 Excel「' + raw.name + '」...',
        timestamp: new Date().toLocaleTimeString('zh-CN')
      })
      this.scrollToBottom()
      try {
        const table = await readExcelTable(raw)
        fItem.parsed = true
        fItem.table = table
        fItem.reviewStatus = 'pending'
        const sampleText = (table.samples || []).slice(0, 3).map(sample =>
          '• 第 ' + sample.rowNumber + ' 行：' + sample.values.filter(Boolean).slice(0, 8).join(' | ')
        ).join('\n')
        this.messages.push({
          id: 'MSG-' + Date.now(),
          role: 'assistant',
          content: '**【Excel 读取完成】** 「' + raw.name + '」\n' + formatExcelSummary(table) +
            '\n表头行：第 ' + table.headerRowNumber + ' 行\n' +
            (sampleText ? '\n样例行：\n' + sampleText + '\n' : '') +
            '\n已读取实际表格统计，未自动写入固定数值。请在右侧逐项核对并确认。',
          timestamp: new Date().toLocaleTimeString('zh-CN')
        })
      } catch (error) {
        fItem.reviewStatus = 'error'
        this.messages.push({
          id: 'MSG-' + Date.now(),
          role: 'assistant',
          content: '**【Excel 读取失败】** 「' + raw.name + '」\n' + (error.message || '文件格式不支持') + '\n请检查文件后重新上传，或手工填报。',
          timestamp: new Date().toLocaleTimeString('zh-CN')
        })
      } finally {
        this.isTyping = false
        // 阶段6：补充材料解析后按统一口径重算，并留痕
        this.recalcEmissionsAfterSupplement()
        this.scrollToBottom()
        this.saveStageSnapshot()
      }
    },
    // 采纳智能体推荐值：一键填入推荐值并按当前流程提交确认
    adoptRecommended(item) {
      if (!item || item.status === 'resolved' || item.status === 'skipped') return
      if (item.recommended !== undefined && item.recommended !== '') {
        item.value = item.recommended
      } else {
        this.$message.warning('该项没有可直接采纳的推荐值，请手工填写')
        return
      }
      this.handleValItemClick(item)
    },
    valTypeName(type) {
      return {
        completeness: '完整性校验',
        consistency: '一致性校验',
        accuracy: '准确性校验',
        timeliness: '时效性校验',
        geography: '地理代表性校验',
        dqr: 'DQR校验'
      }[type] || '数据校验'
    },
    // 右侧校验面板：全部校验项处理完毕后，点击按钮直接进入阶段七
    finishValidation() {
      const unresolved = this.validationItems.filter(v => v.status !== 'resolved' && v.status !== 'skipped')
      if (unresolved.length) {
        this.$message.warning('还有 ' + unresolved.length + ' 项校验未处理')
        return
      }
      const resolved = this.validationItems.filter(v => v.status === 'resolved')
      const skipped = this.validationItems.filter(v => v.status === 'skipped')
      const lines = this.validationItems.map(v => `* ${v.status === 'skipped' ? '⏭️' : '✅'} ${this.valTypeName(v.type)}：【${v.stage}·${v.process}】${v.ioName}${v.status === 'skipped' ? ' 暂未补充（已跳过）' : ` ${v.value}${v.unit ? ' ' + v.unit : ''} 已确认`}`).join('\n')
      const now = () => new Date().toLocaleTimeString('zh-CN')
      this.messages.push({
        id: 'MSG-' + Date.now(),
        role: 'assistant',
        content: `**【阶段六：数据校验 - 全部完成】**\n${resolved.length} 项已处理${skipped.length ? `、${skipped.length} 项已跳过` : ''}：\n${lines}\n\n数据质量满足核算要求。`,
        timestamp: now(),
        suggestions: ['进入碳足迹分析']
      })
      this.validationActiveTab = 'activity'
      this.stage6FocusFlowId = ''
      this.currentStepIndex = 6
      this.validationStep = 5
      // 阶段6：校验确认后按统一口径重算（保证阶段7 读到的 baseValue 是最新的）
      this.recalcEmissionsAfterSupplement()
      this.runStage7Calculation()
    },
    getFileIcon(name) {
      const ext = name.split('.').pop().toLowerCase()
      if (['xlsx', 'xls', 'csv'].includes(ext)) return 'el-icon-tickets'
      if (['pdf'].includes(ext)) return 'el-icon-document'
      if (['jpg', 'png', 'jpeg'].includes(ext)) return 'el-icon-picture-outline'
      return 'el-icon-document'
    },
    renderMarkdown(text) {
      if (!text) return ''
      return text
        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
        .replace(/\n/g, '<br>')
        .replace(/`(.*?)`/g, '<code>$1</code>')
    },
    scrollToBottom() {
      this.$nextTick(() => {
        const container = this.$refs.chatMessagesRef
        if (!container) return
        container.scrollTop = container.scrollHeight
        // 长消息（图表/富文本）渲染完成后再校准一次，确保真正到底
        this.$nextTick(() => {
          container.scrollTop = container.scrollHeight
        })
      })
    },
    // ===== ECharts 图表初始化 =====
    initReportCharts() {
      this.destroyReportCharts()
      this._chartInstances = this._chartInstances || []
      // 1. 饼图 - 各阶段排放占比（动态数据）
      if (this.$refs.reportPieChart) {
        const pie = echarts.init(this.$refs.reportPieChart)
        const pieColors = ['#607d8b', '#ff9800', '#722ed1', '#2196f3', '#52c41a']
        // 图例用阶段短名（与总览子卡命名一致），避免长括号说明换行挤压图表
        const pieData = this.emissionTreeData.map((s, i) => ({
          value: Math.round(s.emission * 10) / 10,
          name: String(s.name || '').split('（')[0],
          itemStyle: { color: pieColors[i] || '#999' }
        }))
        pie.setOption({
          backgroundColor: 'transparent',
          tooltip: { trigger: 'item', formatter: (p) => `${p.name}<br/>${p.value} kgCO₂e（${p.percent}%）` },
          // 图例（右侧垂直，阶段短名）+ 引出线标签（仅占比）：名称与数值分工，互不重复争位
          legend: {
            orient: 'vertical',
            right: 10,
            top: 'middle',
            itemWidth: 10,
            itemHeight: 8,
            itemGap: 10,
            textStyle: { fontSize: 10, color: 'rgba(0,0,0,0.6)' }
          },
          series: [{
            type: 'pie',
            radius: ['38%', '58%'],
            center: ['34%', '52%'],
            avoidLabelOverlap: true,
            minAngle: 3,
            itemStyle: { borderRadius: 4, borderColor: '#fff', borderWidth: 2 },
            label: {
              show: true,
              position: 'outside',
              formatter: '{d}%',
              fontSize: 10.5,
              color: '#4a5a72',
              fontWeight: 600
            },
            labelLine: {
              show: true,
              length: 8,
              length2: 10,
              smooth: false,
              lineStyle: { width: 1, color: '#c6cedb' }
            },
            labelLayout: { hideOverlap: true },
            emphasis: {
              label: { show: true, fontSize: 11.5, fontWeight: 700, color: '#1f2d3d' },
              itemStyle: { shadowBlur: 8, shadowColor: 'rgba(15,35,70,0.18)' }
            },
            data: pieData
          }]
        })
        this._chartInstances.push(pie)
      }

      // 2. DQR 雷达图
      if (this.$refs.reportDqrChart) {
        const dqr = echarts.init(this.$refs.reportDqrChart)
        dqr.setOption({
          radar: {
            indicator: [
              { name: '可靠性', max: 5 },
              { name: '完整性', max: 5 },
              { name: '时间相关性', max: 5 },
              { name: '地理相关性', max: 5 },
              { name: '技术相关性', max: 5 }
            ],
            radius: '60%',
            axisName: { fontSize: 10, color: 'rgba(0,0,0,0.45)' },
            splitArea: { areaStyle: { color: ['rgba(103,194,58,0.06)', 'rgba(0,188,212,0.06)', 'rgba(0,103,254,0.06)', 'rgba(114,46,209,0.06)'] } },
            splitLine: { lineStyle: { color: '#eeeeee' } }
          },
          tooltip: {},
          series: [{
            type: 'radar',
            data: [
              { value: [1.5, 2.0, 2.5, 2.0, 2.5], name: '实际评分', areaStyle: { color: 'rgba(82,196,26,0.3)' }, lineStyle: { color: '#52c41a', width: 2 }, itemStyle: { color: '#52c41a' } },
              { value: [3, 3, 3, 3, 3], name: '限值(3.0)', areaStyle: { color: 'rgba(250,173,20,0.1)' }, lineStyle: { color: '#faad14', width: 1, type: 'dashed' }, itemStyle: { color: '#faad14' }, symbol: 'none' }
            ]
          }],
          backgroundColor: 'transparent',
          legend: { bottom: 0, textStyle: { fontSize: 10, color: 'rgba(0,0,0,0.45)' }, itemWidth: 12, itemHeight: 8 }
        })
        this._chartInstances.push(dqr)
      }

      // 4. Tornado 敏感性分析横向柱状图（数据与报告第七章同源：reportSensitivityData 已按任务画像分叉）
      if (this.$refs.reportTornadoChart) {
        const tornado = echarts.init(this.$refs.reportTornadoChart)
        const sensData = this.reportSensitivityData.map(d => ({ name: d.name, coeff: d.coeff }))
        tornado.setOption({
          tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: function(params) { return params[0].name + ': ' + (params[0].value > 0 ? '+' : '') + params[0].value } },
          backgroundColor: 'transparent',
          grid: { left: 90, right: 30, top: 10, bottom: 20 },
          xAxis: { type: 'value', name: '敏感度系数', axisLabel: { fontSize: 9, color: 'rgba(0,0,0,0.45)' }, nameTextStyle: { fontSize: 9, color: '#909399' } },
          yAxis: { type: 'category', data: sensData.map(d => d.name), axisLabel: { fontSize: 9, color: 'rgba(0,0,0,0.45)' } },
          series: [{
            type: 'bar',
            barWidth: 14,
            data: sensData.map(d => ({
              value: d.coeff,
              itemStyle: { color: d.coeff > 0 ? '#ff4d4f' : '#52c41a', borderRadius: d.coeff > 0 ? [0, 3, 3, 0] : [3, 0, 0, 3] }
            })),
            label: { show: true, position: 'right', formatter: function(p) { return p.value > 0 ? '+' + p.value : p.value }, fontSize: 9 }
          }]
        })
        this._chartInstances.push(tornado)
      }

      // 5. 不确定性评价 - 蒙特卡洛模拟整体分布图
      if (this.$refs.reportUncertaintyChart) {
        const uncertainty = echarts.init(this.$refs.reportUncertaintyChart)
        const bins = this.monteCarloBins
        const curvePts = this.normalCurvePoints
        const mcTotal = this.totalCarbonEmission
        const mcSigma = mcTotal * 0.0594
        const ciLower = Math.round(mcTotal - 1.96 * mcSigma)
        const ciUpper = Math.round(mcTotal + 1.96 * mcSigma)
        const muLabel = bins.reduce(function(prev, curr) { return Math.abs(curr.center - mcTotal) < Math.abs(prev.center - mcTotal) ? curr : prev }).label
        const lowerLabel = bins.reduce(function(prev, curr) { return Math.abs(curr.center - ciLower) < Math.abs(prev.center - ciLower) ? curr : prev }).label
        const upperLabel = bins.reduce(function(prev, curr) { return Math.abs(curr.center - ciUpper) < Math.abs(prev.center - ciUpper) ? curr : prev }).label
        const muStr = Math.round(mcTotal).toLocaleString()
        uncertainty.setOption({
          backgroundColor: 'transparent',
          tooltip: {
            trigger: 'axis',
            formatter: function(params) {
              let tip = ''
              params.forEach(function(p) {
                if (p.seriesType === 'bar') tip += p.name + ': 频数 ' + p.value + ' 次<br/>'
                else if (p.seriesType === 'line') tip += '正态拟合: ' + Math.round(p.value) + ' 次<br/>'
              })
              return tip || ('均值: ' + muStr + ' kgCO₂e')
            }
          },
          grid: { left: 55, right: 20, top: 15, bottom: 35 },
          xAxis: {
            type: 'category',
            data: bins.map(function(b) { return b.label }),
            axisLabel: { fontSize: 9, interval: 2, color: 'rgba(0,0,0,0.45)' },
            name: 'kgCO₂e',
            nameTextStyle: { fontSize: 9, color: '#909399' }
          },
          yAxis: {
            type: 'value',
            name: '频数 (次)',
            axisLabel: { fontSize: 9, color: 'rgba(0,0,0,0.45)' },
            nameTextStyle: { fontSize: 9, color: '#909399' }
          },
          series: [
            {
              name: '频数分布',
              type: 'bar',
              barWidth: '60%',
              itemStyle: {
                color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                  { offset: 0, color: '#faad14' },
                  { offset: 1, color: 'rgba(250,173,20,0.3)' }
                ]),
                borderRadius: [2, 2, 0, 0]
              },
              data: bins.map(function(b) { return b.freq }),
              markLine: {
                silent: true,
                symbol: 'none',
                data: [
                  { xAxis: muLabel, label: { formatter: '均值 ' + muStr, fontSize: 9, color: '#0067FE' }, lineStyle: { color: '#0067FE', width: 2 } },
                  { xAxis: lowerLabel, label: { formatter: 'P2.5=' + ciLower, fontSize: 8, color: '#52c41a' }, lineStyle: { color: '#52c41a', width: 1.5, type: 'dashed' } },
                  { xAxis: upperLabel, label: { formatter: 'P97.5=' + ciUpper, fontSize: 8, color: '#ff4d4f' }, lineStyle: { color: '#ff4d4f', width: 1.5, type: 'dashed' } }
                ]
              },
              z: 1
            },
            {
              name: '正态拟合',
              type: 'line',
              smooth: true,
              symbol: 'none',
              lineStyle: { color: '#e6a23c', width: 2 },
              data: curvePts.map(function(pt) { return pt[1] }),
              z: 2
            }
          ]
        })
        this._chartInstances.push(uncertainty)
      }
    },
    destroyReportCharts() {
      if (this._chartInstances) {
        this._chartInstances.forEach(c => c && c.dispose())
        this._chartInstances = []
      }
    },
    // ===== 阶段八 蒙特卡洛直方图 ECharts =====
    initAnalysisCharts() {
      this.destroyAnalysisCharts()
      if (!this._analysisChartInstances) {
        this._analysisChartInstances = []
      }
      if (this.$refs.analysisMonteCarloChart) {
        var mc = echarts.init(this.$refs.analysisMonteCarloChart)
        var bins = this.monteCarloBins
        var curvePts = this.normalCurvePoints
        var mcTotal = this.totalCarbonEmission
        var mcSigma = mcTotal * 0.0594
        var ciLower = Math.round(mcTotal - (this.uncertaintyParams.confidenceLevel === 95 ? 1.96 : 1.645) * mcSigma)
        var ciUpper = Math.round(mcTotal + (this.uncertaintyParams.confidenceLevel === 95 ? 1.96 : 1.645) * mcSigma)
        var muLabel = bins.reduce(function(prev, curr) { return Math.abs(curr.center - mcTotal) < Math.abs(prev.center - mcTotal) ? curr : prev }).label
        mc.setOption({
          backgroundColor: 'transparent',
          tooltip: {
            trigger: 'axis',
            axisPointer: { type: 'shadow' },
            formatter: function(params) {
              var tip = ''
              params.forEach(function(p) {
                if (p.seriesType === 'bar') {
                  tip += p.name + ': 频数 ' + p.value + ' 次<br/>'
                } else if (p.seriesType === 'line') {
                  tip += '正态拟合: ' + Math.round(p.value) + ' 次<br/>'
                }
              })
              return tip
            }
          },
          grid: { left: 60, right: 20, top: 30, bottom: 35 },
          xAxis: {
            type: 'category',
            data: bins.map(function(b) { return b.label }),
            axisLabel: { fontSize: 9, interval: 2, color: 'rgba(0,0,0,0.45)' },
            name: 'kgCO₂e',
            nameTextStyle: { fontSize: 9, color: '#909399' }
          },
          yAxis: {
            type: 'value',
            name: '频数 (次)',
            axisLabel: { fontSize: 9, color: 'rgba(0,0,0,0.45)' },
            nameTextStyle: { fontSize: 9, color: '#909399' }
          },
          series: [
            {
              name: '频数直方',
              type: 'bar',
              barWidth: '85%',
              data: bins.map(function(b) {
                return {
                  value: b.freq,
                  itemStyle: {
                    color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                      { offset: 0, color: '#faad14' },
                      { offset: 1, color: 'rgba(250,173,20,0.4)' }
                    ]),
                    borderRadius: [2, 2, 0, 0]
                  }
                }
              }),
              z: 1
            },
            {
              name: '正态拟合',
              type: 'line',
              smooth: true,
              symbol: 'none',
              lineStyle: { color: '#e6a23c', width: 2 },
              data: curvePts.map(function(pt) { return pt[1] }),
              z: 2
            },
            {
              name: '均值',
              type: 'markLine',
              silent: true,
              symbol: 'none',
              lineStyle: { color: '#0067FE', width: 2, type: 'solid' },
              data: [{ xAxis: muLabel, label: { formatter: '均值 ' + Math.round(mcTotal).toLocaleString(), fontSize: 9, color: '#0067FE' } }]
            },
            {
              name: '95%CI下界',
              type: 'markLine',
              silent: true,
              symbol: 'none',
              lineStyle: { color: '#52c41a', width: 1.5, type: 'dashed' },
              data: [{ xAxis: bins.reduce(function(prev, curr) { return Math.abs(curr.center - ciLower) < Math.abs(prev.center - ciLower) ? curr : prev }).label, label: { formatter: 'P2.5=' + ciLower, fontSize: 8, color: '#52c41a' } }]
            },
            {
              name: '95%CI上界',
              type: 'markLine',
              silent: true,
              symbol: 'none',
              lineStyle: { color: '#ff4d4f', width: 1.5, type: 'dashed' },
              data: [{ xAxis: bins.reduce(function(prev, curr) { return Math.abs(curr.center - ciUpper) < Math.abs(prev.center - ciUpper) ? curr : prev }).label, label: { formatter: 'P97.5=' + ciUpper, fontSize: 8, color: '#ff4d4f' } }]
            }
          ]
        })
        this._analysisChartInstances.push(mc)
      }
    },
    destroyAnalysisCharts() {
      if (this._analysisChartInstances) {
        this._analysisChartInstances.forEach(function(c) { c && c.dispose() })
        this._analysisChartInstances = []
      }
    },
    // 图表尺寸自适应：窗口变化/侧栏展开收起时重绘，避免以旧尺寸绘制造成溢出错位
    handleChartResize() {
      const all = [].concat(this._chartInstances || [], this._analysisChartInstances || [])
      all.forEach(c => { try { c && c.resize() } catch (e) { /* ignore */ } })
    },
    // 已移除燃油汽车/风电机组预置任务；任务列表仅保留用户创建的任务。
    async loadTasksFromBackend() {
      const res = await listAccountingTasks({ scenarioCode: 'PCF' })
      if (!Array.isArray(res.data)) throw new Error('产品碳足迹任务列表返回格式错误')
      this.taskList = res.data.map(task => ({ ...task, periodText: task.periodText || task.period || (task.stageSnapshot && task.stageSnapshot.boundaryConfig && task.stageSnapshot.boundaryConfig.timeBoundary) || '', batch: task.batch || '', backendSynced: true }))
      const routeTaskId = this.$route && this.$route.query && this.$route.query.taskId ? decodeURIComponent(this.$route.query.taskId) : ''
      if (routeTaskId) {
        const routed = this.taskList.find(task => task.id === routeTaskId)
        if (routed) this.currentTaskId = routed.id
      }
    },
    removeLegacyPresetTasks() {
      const before = this.taskList.length
      this.taskList = this.taskList.filter(t => t && t.id !== 'task-wind-preset' && t.id !== 'task-ice-a160-preset')
      if (this.taskList.length !== before) this.persistTaskList()
      return before - this.taskList.length
    }
  },
  created() {
    // 图表尺寸自适应监听
    if (typeof window !== 'undefined') {
      this._onWinResize = () => this.handleChartResize()
      window.addEventListener('resize', this._onWinResize)
    }
    // 任务唯一数据源为后端；任务详情页入口会按 query.taskId 从后端恢复
    this.taskList = []
  },
  beforeDestroy() {
    if (typeof window !== 'undefined' && this._onWinResize) {
      window.removeEventListener('resize', this._onWinResize)
      this._onWinResize = null
    }
  }
}
