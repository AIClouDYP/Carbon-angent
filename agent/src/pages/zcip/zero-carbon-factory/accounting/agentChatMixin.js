/**
 * 零碳工厂辅助申报智能体 - 对话 Mixin
 *
 * 负责：消息处理、指令响应、多轮对话、自动回复
 */

import { chatWithAi } from '@/api/ai'

export default {
  data() {
    return {
      messages: [],        // task-active 模式消息
      tlMessages: [],      // task-list 模式消息（独立，避免两模式串扰）
      tlDialogStep: 'welcome' // 'welcome' | 'show-history'
    }
  },

  methods: {
    // 判断是否为最新一条 assistant 消息（实时快捷按钮只渲染在该消息上）
    isLastAssistantMsg(msg) {
      const last = [...this.messages].reverse().find(m => m.role === 'assistant')
      return !!last && last.id === msg.id
    },
    // ===== 任务列表模式对话 =====
    handleTlSendKey(e) {
      if (e.shiftKey || e.isComposing || e.keyCode === 229) return
      e.preventDefault()
      this.handleTlSend()
    },

    handleTlSend() {
      const text = this.tlInputText.trim()
      if (!text) return

      this.tlMessages.push({ role: 'user', text: text, time: '刚刚' })
      this.tlInputText = ''
      this.$nextTick(this.scrollTlToBottom)

      const self = this
      this.isTyping = true
      setTimeout(function() {
        self.isTyping = false
        const reply = self.processInput(text)
        if (reply) {
          self.tlMessages.push({ role: 'agent', text: reply, time: '刚刚' })
          self.$nextTick(self.scrollTlToBottom)
          return
        }
        chatWithAi({
          agentName: '小易',
          scenario: '零碳工厂辅助申报',
          stageName: '任务列表',
          content: text
        }).then(ai => {
          self.tlMessages.push({ role: 'agent', text: ai.content || '暂未生成有效回复。', time: '刚刚' })
          self.$nextTick(self.scrollTlToBottom)
        }).catch(() => {
          self.tlMessages.push({ role: 'agent', text: '智能体服务暂不可用，请稍后重试。', time: '刚刚' })
          self.$nextTick(self.scrollTlToBottom)
        })
      }, 600)
    },

    autoResizeTlTextarea() {
      const ta = this.$refs.tlInputTextareaRef
      if (ta) {
        ta.style.height = 'auto'
        ta.style.height = Math.min(ta.scrollHeight, 120) + 'px'
      }
    },

    scrollTlToBottom() {
      const c = this.$refs.tlDialogMessages
      if (c) c.scrollTop = c.scrollHeight
    },

    // ===== 任务对话模式 =====
    handleSendKey(e) {
      if (e.shiftKey || e.isComposing || e.keyCode === 229) return
      e.preventDefault()
      this.handleSend()
    },

    handleSend() {
      const text = this.inputText.trim()
      if (!text || this.isTyping) return

      this.messages.push({ id: Date.now(), role: 'user', content: text, timestamp: '刚刚' })
      this.inputText = ''
      this.$nextTick(this.scrollToBottom)

      const self = this
      this.isTyping = true
      setTimeout(function() {
        self.isTyping = false
        const reply = self.processActiveInput(text)
        if (reply) {
          self.messages.push({ id: Date.now() + 1, role: 'assistant', content: reply, timestamp: '刚刚', suggestions: self.getReplySuggestions() })
          self.$nextTick(self.scrollToBottom)
          self.updateTaskProgress()
          return
        }
        chatWithAi({
          agentName: '小易',
          scenario: '零碳工厂辅助申报',
          stageName: (self.phases && self.phases[self.currentStepIndex] ? self.phases[self.currentStepIndex].name : '当前阶段'),
          content: text
        }).then(ai => {
          self.messages.push({ id: Date.now() + 1, role: 'assistant', content: ai.content || '暂未生成有效回复。', timestamp: '刚刚', suggestions: self.getReplySuggestions() })
          self.$nextTick(self.scrollToBottom)
          self.updateTaskProgress()
        }).catch(() => {
          self.messages.push({ id: Date.now() + 1, role: 'assistant', content: '智能体服务暂不可用，请稍后重试。', timestamp: '刚刚' })
          self.$nextTick(self.scrollToBottom)
        })
      }, 800)
    },

    // 点击建议按钮直接发送
    sendSuggestion(text) {
      if (this.isTyping) return
      this.inputText = text
      this.handleSend()
    },

    // 根据当前阶段生成建议按钮（阶段1返回待传证明材料；阶段2返回材料上传建议；阶段3返回页签操作+推进建议；其余阶段为流程推进类）
    getReplySuggestions() {
      const i = this.currentStepIndex
      const last = this.phases.length - 1
      if (i === 0) {
        const q = this.phaseDetails[0].qualification
        const checks = [...q.autoChecks, ...q.manualChecks]
        const pendIds = [...new Set(checks.filter(c => c.proofStatus === 'pending').map(c => c.proofId))]
        return ['下载材料清单'].concat(pendIds.slice(0, 3).map(id => '上传' + ((q.proofPool[id] || {}).name || id)))
      }
      if (i === 1) {
        const pending = this.phaseDetails[1].materialHints.filter(m => !m.status)
        return pending.slice(0, 3).map(m => '上传' + m.cmd)
      }
      if (i === 2) {
        const pend = this.phaseDetails[2].validationItems.filter(v => v.status !== 'resolved')
        return pend.length
          ? ['查看待处理清单', '查看活动数据与因子', '数据确认']
          : ['查看活动数据与因子', '数据确认']
      }
      if (i === 4) {
        // 阶段5快捷按钮随确认状态分流；措施默认全采纳（可取消），确认后"下一步"常驻
        if (this.phaseOps.goalConfirmed) {
          return ['调整建设目标', '下一步：材料编制与数据溯源']
        }
        return ['确认建设目标']
      }
      if (i < last) {
        return ['下一步：' + this.phases[i + 1].name]
      }
      return ['重新申报']
    },

    autoResizeTextarea() {
      const ta = this.$refs.inputTextareaRef
      if (ta) {
        ta.style.height = 'auto'
        ta.style.height = Math.min(ta.scrollHeight, 120) + 'px'
      }
    },

    scrollToBottom() {
      const c = this.$refs.chatMessagesRef
      if (c) c.scrollTop = c.scrollHeight
    },

    // ===== 指令处理 =====
    processInput(input) {
      const isStartIntent = input.includes('新建') || input.includes('开始') || input.includes('申报') ||
        (this.currentFactoryName && input.includes(this.currentFactoryName))
      if (isStartIntent) {
        return this.startNewTask(input)
      }
      if (input.includes('历史') || input.includes('记录')) {
        this.tlDialogStep = 'show-history'
        return '以下是您的历史申报项目，点击即可继续推进：'
      }
      if (input.includes('指标') || input.includes('分类')) {
        return this.getIndicatorTypeInfo()
      }
      if (input.includes('库') || input.includes('基础库')) {
        return this.getLibraryInfo()
      }
      if (input.includes('溯源') || input.includes('来源')) {
        return this.getTraceabilityInfo()
      }
      return ''
    },

    processActiveInput(input) {
      // 阶段5：确认/调整建设目标（与底部确认按钮、①标题区「调整目标」同链路，引导语随确认状态切换；silent 防止双重推送）
      if (this.currentStepIndex === 4 && (input.includes('确认建设目标') || input.includes('调整建设目标'))) {
        if (input.includes('调整')) {
          this.phaseOps.goalConfirmed = false
          return this.buildOptGuideHtml()
        }
        this.toggleGoalConfirm(true)
        return this.buildGoalConfirmedGuideHtml()
      }
      // 阶段1：下载材料清单（资格证明材料备料清单，已匹配/待上传分状态）
      if (this.currentStepIndex === 0 && (input.includes('材料清单') || (input.includes('下载') && input.includes('材料')))) {
        const q = this.phaseDetails[0].qualification
        const checks = [...q.autoChecks, ...q.manualChecks]
        const total = [...new Set(checks.map(c => c.proofId).filter(id => id && q.proofPool[id]))]
        const done = [...new Set(checks.filter(c => c.proofStatus === 'matched' && c.proofId && q.proofPool[c.proofId]).map(c => c.proofId))]
        this.downloadMaterialChecklist()
        return '<strong>材料清单已生成并开始下载</strong><br/><br/>共 ' + total.length + ' 份资格证明材料：已匹配 <strong style="color:#52c41a;">' + done.length + '</strong> 份、待上传 <strong style="color:#E6A23C;">' + (total.length - done.length) + '</strong> 份。备齐后点击「上传申报材料」或输入「上传 + 材料名」，识别后自动关联右侧对应资格条件。'
      }
      // 材料上传识别（阶段1：上传 + 待关联资格证明材料名；通用入口「上传申报材料」返回待传清单）
      if (input.includes('上传') && this.currentStepIndex === 0) {
        const q = this.phaseDetails[0].qualification
        const checks = [...q.autoChecks, ...q.manualChecks]
        const pendIds = [...new Set(checks.filter(c => c.proofStatus === 'pending').map(c => c.proofId))]
        const pid = pendIds.find(id => q.proofPool[id] && input.includes(q.proofPool[id].name))
        if (pid) {
          this.uploadQualificationProof(pid)
          return null // 识别结果消息由 uploadQualificationProof 推送
        }
        if (!pendIds.length) {
          return '阶段1的资格证明材料已全部关联，无需再上传。核对右侧基本信息与资格条件后，点击底部「确认并进入核算模型搭建」推进。'
        }
        const rows = pendIds.map(id => '• ' + q.proofPool[id].name).join('<br/>')
        return '<strong>待上传证明材料清单</strong><br/><br/>以下资格条件尚缺证明材料，点击下方按钮或输入「上传 + 材料名」即可上传识别：<br/>' + rows
      }
      // 材料上传识别（阶段2：上传 + 材料指令短名）
      if (input.includes('上传') && this.currentStepIndex === 1) {
        const mhs = this.phaseDetails[1].materialHints
        const idx = mhs.findIndex(m => m.cmd && input.includes(m.cmd))
        if (idx > -1) {
          if (mhs[idx].status === 'done') {
            return '《' + mhs[idx].name + '》已完成识别，无需重复上传。可上传其他材料，或输入"下一步"推进阶段。'
          }
          this.uploadMaterialForModel(idx)
          return null // 识别结果消息由 uploadMaterialForModel 推送
        }
      }
      if (input.includes('下一步') || input.includes('继续') || input.includes('数据确认')) {
        // 阶段5：目标未确认 → 引导先确认；已确认（措施默认全采纳，可取消）→ 放行推进
        if (this.currentStepIndex === 4 && !this.phaseOps.goalConfirmed) {
          return '请先完成建设目标设定：在右侧调整建设期与各指标期末目标值（核心 3 项不得低于官方要求），点击底部「确认建设目标」或直接输入「确认建设目标」。'
        }
        if (this.currentStepIndex < this.phases.length - 1) {
          this.nextPhase()
          return null // 阶段进入引导消息由 nextPhase 统一推送
        }
        return '已是最后阶段。'
      }
      if (input.includes('进度') || input.includes('状态')) {
        const phase = this.phases[this.currentStepIndex]
        return '当前处于<strong>阶段 ' + (this.currentStepIndex + 1) + '：' + phase.name + '</strong>，进度 ' + this.progressPercent + '%。'
      }
      if (input.includes('指标') || input.includes('分类')) {
        return this.getIndicatorTypeInfo()
      }
      if (input.includes('库') || input.includes('基础库')) {
        return this.getLibraryInfo()
      }
      // 阶段3双页签切换指令
      if (this.currentStepIndex === 2 && (input.includes('待处理') || input.includes('待补充'))) {
        this.phaseOps.dataTab = 'validation'
        return '<strong>已切换至「待补充 / 待确认」页签</strong><br/><br/>右侧展示待处理清单：明细可下载、支持上传佐证材料、逐项填报数值 / 确认口径，每项可关联佐证材料库已有材料或上传新材料。'
      }
      if (this.currentStepIndex === 2 && (input.includes('活动数据') || input.includes('采集清单'))) {
        this.phaseOps.dataTab = 'activity'
        return '<strong>已切换至「活动数据与因子」页签</strong><br/><br/>按核算模型分组（指标→构成子模块→输入项）展示：每个输入项的活动数据与匹配因子成对呈现、数值可直接修正，每行数据 / 因子可独立关联或上传证明材料；填报指标直接填报结果值。'
      }
      if (input.includes('诊断') || input.includes('资格')) {
        return '<strong>企业基本信息与资格校验</strong><br/><br/>阶段一第②步：官方基本信息表由组织资源库自动带出（单位名称/地址/行业/主要产品/单位性质/信用代码等），用户确认补填；前置资质类资格条件（绿色工厂/能碳管理中心/能耗规模等）系统自动核验；负面清单承诺（近三年无安全环保事故、非失信被执行人等8项）由企业逐项填报，智能体自动校验并输出资格结论。'
      }
      if (input.includes('差距') || input.includes('改善') || input.includes('优化') || input.includes('建设目标')) {
        return '<strong>建设目标与优化建议</strong><br/><br/>目标先行，全指标覆盖：<strong>核心 3 项期末目标锚定官方目标要求（可调高、不得低于）；其余指标无官方量化要求，由企业自主设定建设目标（预填 AI 推荐参考值，可调整）</strong>；智能体按建设期自动分解各指标年度目标轨迹（逐年改善、期满达标，可逐项调整）。确认建设目标后（输入框锁定），对照目标量化差距（差值/改善幅度/优先级），推荐改善措施（绿电替代/光伏/能效升级/碳抵消等）并估算减排潜力；企业逐项采纳措施后生成改善计划，作为建设方案第四部分编制素材。需重新设定目标时，点击①标题区「调整目标」解锁。'
      }
      if (input.includes('材料') || input.includes('下载')) {
        return '<strong>材料编制与数据溯源</strong><br/><br/>从申报模板库加载官方《零碳工厂建设方案（大纲）》模板，按六章结构填充内容（素材来自阶段1-5：概况→建设基础→目标分析→建设路径→预期成效→证明材料目录）。数据与指标类全自动填充，叙述类由大模型生成草稿待企业确认补充，规划决策类（重点项目/建设目标）由企业主导编写；每项数据标注来源/统计口径/计算过程/判定依据及证明材料名称与页码，定稿归档至报告与方案库（哈希防篡改），支持下载材料包。'
      }
      // 阶段6：重新申报
      if (input.includes('重新申报') || input.includes('重新开始') || input.includes('重新核算')) {
        this.resetSession()
        return '<strong>已重新申报</strong><br/><br/>任务已重置，对话与进度恢复至阶段1，可重新开始零碳工厂申报流程。'
      }
      return ''
    },

    // ===== 信息卡片 =====
    startNewTask(input) {
      // 弹出新建任务对话框（方案 → 主体类型 → 企业名称/基准年自动带出）
      this.openNewTaskDialog()
      return '<strong>请确认申报信息</strong><br/><br/>' +
        '<div style="padding:12px 14px;background:rgba(0,103,254,0.04);border-radius:8px;border-left:3px solid #0067FE;">' +
        '请在右侧弹出的对话框中，先选择<b>申报依据</b>（依据版本决定评价标准、基准年与资格条件），再选择<b>申报主体类型</b>（制造型企业 / 零碳算力设施）。<br/>' +
        '企业名称与基准年自动带出；主体类型决定申报条件与适用指标，创建后不可更改。' +
        '</div>'
    },

    getIndicatorTypeInfo() {
      return '<strong>指标分类体系</strong><br/><br/>' +
        '<div style="padding:12px 14px;background:rgba(0,103,254,0.04);border-radius:8px;border-left:3px solid #0067FE;">' +
        '<strong style="color:#0067FE;">两类指标（按结果产生方式划分）</strong><br/><br/>' +
        '<strong>1. 计算指标</strong> — 有计算公式 → 系统按公式计算<br/>' +
        '输入参数可自动采集与人工填报混合（参数级属性，同一指标两者可并存）<br/>' +
        '示例：单位能耗碳排放、非化石能源消费占比、开展产品碳足迹分析占比<br/><br/>' +
        '<strong>2. 填报指标</strong> — 无计算公式、需逐项核查 → 用户填报结果值<br/>' +
        '示例：零碳供应链管理措施符合项数、碳排放信息披露透明度与质量<br/>' +
        '</div>' +
        '<div style="margin-top:6px;color:#909399;font-size:12px;">两类判定由智能体在阶段二依据指标体系（附件1）性质自动完成，用户可调整；两类均需数据来源跟踪，形成完整溯源链。</div>'
    },

    getLibraryInfo() {
      return '<strong>9 个基础库</strong><br/><br/>' +
        '<div style="padding:12px 14px;background:rgba(0,103,254,0.04);border-radius:8px;border-left:3px solid #0067FE;">' +
        '1. 政策标准库 — 标准/条款/指标体系/核心指标两级要求<br/>' +
        '2. 组织资源库 — 企业基本信息+排放源/用能设备<br/>' +
        '3. 组织模板库 — 保存已确认核算模型<br/>' +
        '4. 统一数据底座 — 自动采集活动数据<br/>' +
        '5. 排放因子库 — 因子匹配<br/>' +
        '6. 核算公式库 — 参数管理+公式管理<br/>' +
        '7. 申报模板库 — 官方建设方案（大纲）模板<br/>' +
        '8. 佐证材料库 — 原始支撑材料<br/>' +
        '9. 建设方案 — 定稿申报材料归档（建设方案+证明材料附件及目录）' +
        '</div>'
    },

    getTraceabilityInfo() {
      return '<strong>统一溯源链</strong><br/><br/>' +
        '<div style="padding:12px 14px;background:rgba(0,103,254,0.04);border-radius:8px;border-left:3px solid #0067FE;">' +
        '<strong>计算指标</strong>：指标结果 → 公式 → 输入参数 → 数据来源 → 原始凭证<br/>' +
        '自动采集参数记底座记录（采集时间/接口/记录编号），人工填报参数记用户标注凭证<br/><br/>' +
        '<strong>填报指标</strong>：指标结果 → 用户填报值 → 来源说明 → 上传材料' +
        '</div>'
    },

    showCmdHint() {
      const isList = this.pageMode === 'task-list'
      const hint = isList
        ? '常用指令：<br/>• "开始申报" — 启动零碳工厂申报流程<br/>• "历史记录" — 查看历史项目<br/>• "指标分类" — 了解指标体系<br/>• "基础库" — 查看9个基础库<br/>• "溯源链" — 了解数据来源跟踪'
        : '常用指令：<br/>• "下一步" — 推进流程<br/>• "上传XX" — 上传材料自动建模（阶段2：能源台账/购电合同/工艺说明等）<br/>• "查看进度" — 查询当前阶段<br/>• "指标分类" — 了解指标体系<br/>• "基础库" — 查看9个基础库<br/>• "资格诊断" — 企业基本信息与资格校验<br/>• "建设目标" — 建设目标设定与优化建议<br/>• "材料下载" — 申报材料编制与下载'

      if (isList) {
        this.tlMessages.push({ role: 'agent', text: hint, time: '官方建议' })
      } else {
        this.messages.push({ id: Date.now(), role: 'assistant', content: hint, timestamp: '官方建议' })
      }
      this.$nextTick(isList ? this.scrollTlToBottom : this.scrollToBottom)
    },

    useCmd(cmd) {
      this.inputText = cmd
      this.handleSend()
    },

    useTlCmd(cmd) {
      this.tlInputText = cmd
      this.handleTlSend()
    },

    copyMessageContent(content) {
      const temp = document.createElement('textarea')
      temp.value = content.replace(/<[^>]+>/g, '')
      document.body.appendChild(temp)
      temp.select()
      document.execCommand('copy')
      document.body.removeChild(temp)
      this.$message.success('已复制')
    }
  }
}
