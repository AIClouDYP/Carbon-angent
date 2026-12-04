<template>
  <div class="carbon-accounting-page">
  <agent-app-layout
    agent-name="小易"
    agent-icon="ai-core"
    agent-theme-color="rgb(0,103,254)"
    avatar-bg-color="rgba(0,103,254,0.1)"
    placeholder-text="提问或输入指令（如：新建任务）…"
    :messages="messages"
    :show-default-welcome="false"
    :show-history-sidebar="true"
    @send="onUserSend"
    @cmd-click="showCmdHint"
    ref="layoutRef"
  >
    <!-- 对话框中内嵌创建任务表单 -->
    <template #msg-form="{ msg }">
      <div class="msg-form">
        <div class="form-title"><i class="el-icon-edit-outline"></i> 创建核算任务</div>
        <el-form :model="newTask" label-width="80px" size="small">
          <el-form-item label="核算产品">
            <el-select v-model="newTask.productId" filterable placeholder="选择企业产品" style="width:100%;" @change="onProductSelect">
              <el-option v-for="p in enterpriseProducts" :key="p.id" :label="p.name" :value="p.id">
                <span style="float:left">{{ p.name }}</span>
                <span style="float:right;color:#8492a6;font-size: 13px;">{{ p.category }}</span>
              </el-option>
            </el-select>
          </el-form-item>
        </el-form>
        <div class="form-actions">
          <el-button size="small" @click="cancelCreate">取消</el-button>
          <el-button size="small" type="primary" style="background:rgb(0,103,254);border-color:rgb(0,103,254);" @click="submitCreate">创建并开始核算</el-button>
        </div>
      </div>
    </template>

    <!-- 右侧联动面板 -->
    <template #right-panel>
      <div class="unified-right-tabs">
        <div class="unified-right-tabbar">
          <button :class="{ active: rightPanel === 'tasks' }" @click="rightPanel = 'tasks'"><i class="el-icon-s-order"></i>任务列表</button>
          <button :class="{ active: rightPanel === 'products' }" @click="rightPanel = 'products'"><i class="el-icon-s-goods"></i>企业产品库</button>
        </div>
        <unified-task-panel
          v-if="rightPanel === 'tasks'"
          :tasks="tasks"
          @enter-task="enterTask"
          @start-create="startCreateTask"
          @delete-task="deleteTask"
        />
        <unified-product-panel
          v-else
          :products="enterpriseProducts"
          @quick-calc="quickCalcWithSOP"
          @go-to-product-library="goToProductLibrary"
        />
      </div>
    </template>

    <!-- 标题栏右侧操作区 -->
    <template #chat-header-actions>
      <span class="token-counter" v-if="estimatedTokens > 0"><i class="el-icon-coin"></i> {{ formattedTokens }}</span>
      <span class="header-onboarding-btn" @click="startOnboarding"><i class="el-icon-aim"></i> 新手引导</span>
      <span class="header-onboarding-btn" @click="newConversation"><i class="el-icon-plus"></i> 新建对话</span>
    </template>

    <!-- 左侧历史对话栏内容 -->
    <template #history-sidebar>
      <div class="fp-side-history">
        <div class="fp-side-head">
          <span>历史对话</span>
          <span class="fp-side-count">{{ conversations.length }}</span>
        </div>
        <div class="fp-side-list">
          <div v-for="c in conversations" :key="c.id" class="fp-side-item" @click="$message.info('恢复对话：' + c.name)">
            <div class="fp-side-name">{{ c.name }}</div>
            <div class="fp-side-meta">{{ c.messageCount }} 条 · {{ c.updateTime }}</div>
          </div>
          <div v-if="conversations.length === 0" class="fp-side-empty">
            <i class="el-icon-chat-line-square"></i>
            <span>暂无历史对话</span>
          </div>
        </div>
      </div>
    </template>
  </agent-app-layout>

  <!-- 新手引导 -->
  <onboarding-guide
    :visible="showOnboarding"
    :step="onboardingStep"
    @skip="finishOnboarding"
    @prev="onboardingStep--"
    @next="onboardingStep++"
    @finish="finishOnboarding"
  />
  </div>
</template>

<script>
import AgentAppLayout from './components/AgentAppLayout.vue'
import UnifiedTaskPanel from './components/UnifiedTaskPanel.vue'
import UnifiedProductPanel from './components/UnifiedProductPanel.vue'
import OnboardingGuide from '../components/OnboardingGuide.vue'
import { listAccountingTasks, createAccountingTask, deleteAccountingTask } from '@/api/accounting'
import { chatWithAi } from '@/api/ai'
import { listEnterpriseProducts } from '@/api/resources'

export default {
  name: 'PefAccountingCenter',
  components: {
    AgentAppLayout,
    UnifiedTaskPanel,
    UnifiedProductPanel,
    OnboardingGuide
  },
  data() {
    return {
      rightPanel: 'tasks',
      showOnboarding: false,
      onboardingStep: 0,
      newTask: { name: '', productId: '', product: '', standard: 'EU PEF', sopId: null },
      messages: [],
      tasks: [],
      conversations: [
        { id: 'C-001', name: '塔筒钢材环境足迹咨询', preview: '关于Q355E塔筒128t的多类别环境影响核算流程...', messageCount: 12, updateTime: '2026-07-14 10:30' },
        { id: 'C-002', name: '风电叶片LCA标准选择', preview: 'EU PEF与ISO 14040/14044在叶片核算中的差异...', messageCount: 8, updateTime: '2026-07-12 15:20' },
        { id: 'C-003', name: '变流器特征化因子查询', preview: '全功率变流器3.0MW的酸化与富营养化因子如何选取...', messageCount: 5, updateTime: '2026-07-10 09:15' },
        { id: 'C-004', name: '机舱罩数据采集指导', preview: '玻璃钢机舱罩的BOM清单与初级数据采集方法...', messageCount: 15, updateTime: '2026-07-08 14:00' },
        { id: 'C-005', name: '基础混凝土回收阶段影响', preview: 'C40混凝土基础报废回收阶段的资源消耗如何核算...', messageCount: 10, updateTime: '2026-07-05 16:45' }
      ],
      enterpriseProducts: [],
      productSOPs: []
    }
  },
  computed: {
    estimatedTokens() {
      let total = 0
      this.messages.forEach(m => {
        const content = m.text || ''
        total += Math.ceil(content.length * 1.5)
      })
      return total
    },
    formattedTokens() {
      const t = this.estimatedTokens
      if (t >= 10000) return (t / 10000).toFixed(1) + '万 tokens'
      if (t >= 1000) return (t / 1000).toFixed(1) + 'k tokens'
      return t + ' tokens'
    }
  },
  beforeDestroy() {
    window.removeEventListener('cfp-products-changed', this._onProductsChanged)
    if (typeof this._routeRefreshOff === 'function') this._routeRefreshOff()
  },
  async mounted() {
    await this.loadTasksFromBackend()
    await this.loadProducts()
      const savedSOPs = localStorage.getItem('cfp_sops')
      if (savedSOPs) this.productSOPs = JSON.parse(savedSOPs)

    // 企业产品库增删改后实时刷新（自定义事件广播）
    this._onProductsChanged = () => { this.loadProducts() }
    window.addEventListener('cfp-products-changed', this._onProductsChanged)
    this._routeRefreshOff = this.$router.afterEach((to, from) => {
      var isWorkbench = to.path === '/agent-center/apps/pef-accounting'
      var isDetail = from.path === '/pef-accounting/accounting/agent'
      if (isWorkbench && isDetail) this.loadTasksFromBackend()
    })

    // 首次访问自动弹出新手引导
    try {
      if (!localStorage.getItem('cfp_onboarding_done')) {
        this.showOnboarding = true
      }
    } catch (e) { /* ignore */ }

    this.pushWelcomeMessage()
  },
  methods: {
    async loadProducts() {
      let products = []
      try {
        const res = await listEnterpriseProducts()
        products = Array.isArray(res.data) ? res.data : []
        localStorage.setItem('cfp_products_v4', JSON.stringify(products))
      } catch (e) {
        products = loadCfpProducts()
      }
      products.forEach(p => { if (!p.sopIds) p.sopIds = [] })
      this.enterpriseProducts = products
    },
    async loadTasksFromBackend() {
      try {
        const res = await listAccountingTasks({ scenarioCode: 'PEF' })
        const rows = res.data || []
        this.tasks = rows.map(function(item) {
          var snapshot = item.stageSnapshot || {}
          var standardCode = item.standard || snapshot.selectedStandard || ''
          var standardName = item.standardName || snapshot.standardName || standardCode
          var archived = !!snapshot.isReportArchived
          var stepIndex = Number(item.currentStepIndex) || 0
          return { id: item.id, name: item.productName || item.name, standard: standardName, product: item.productName || item.name, standardCode: standardCode, status: archived ? '已归档' : (item.status === 'completed' ? '已完成' : '运行中'), progress: Math.min(100, Math.round((stepIndex + 1) / 9 * 100)), currentStage: '阶段' + (stepIndex + 1) + '·' + (archived ? '报告已归档' : '进行中'), updateTime: item.updatedAt || item.createdAt, taskId: item.id, isReportArchived: archived }
        })
      } catch (e) { this.tasks = [] }
    },
    onUserSend(text) {
      this.messages.push({ role: 'user', text, time: '刚刚', type: 'text' })
      if (text.includes('新建') || text.includes('创建') || text.includes('开始核算') || text.includes('新建任务')) {
        this.startCreateTask(text)
        return
      }
      const ruleReply = this.reply(text)
      if (ruleReply) {
        this.messages.push({ role: 'agent', text: ruleReply, time: '刚刚', type: 'text' })
        return
      }
      chatWithAi({
        agentName: '小易',
        scenario: 'PEF产品环境足迹核算',
        stageName: '核算工作台',
        content: text
      }).then(ai => {
        this.messages.push({ role: 'agent', text: ai.content || '暂未生成有效回复。', time: '刚刚', type: 'text' })
      }).catch(() => {
        this.messages.push({ role: 'agent', text: '智能体服务暂不可用，请稍后重试。', time: '刚刚', type: 'text' })
      })
    },
    reply(input) {
      if (input.includes('进度') || input.includes('状态')) return '当前共有 ' + this.tasks.length + ' 个核算任务，其中 ' + this.tasks.filter(t => t.status === '运行中').length + ' 个运行中，' + this.tasks.filter(t => t.status === '已完成').length + ' 个已完成。点击右侧"任务列表"可查看详情。'
      if (input.includes('异常') || input.includes('错误')) return '发现1个异常任务：充电桩设备核算（T-003），3月用电量数据缺失。点击右侧该任务进行查看和处理。'
      return ''
    },
    goToProductLibrary() {
      if (this.$router) this.$router.push('/agent-center/apps/enterprise-product-library')
    },
    onTabSwitch(panel) {
      this.rightPanel = panel
      if (panel === 'conversations') {
        this.messages.push({ role: 'agent', text: '已切换至历史对话列表，右侧展示您的对话记录。点击任一对话可查看详情。', time: '刚刚', type: 'text' })
      } else if (panel === 'tasks') {
        this.messages.push({ role: 'agent', text: '已切换至近期核算任务列表，右侧展示您的历史核算任务。点击任一任务可进入九阶段流程。', time: '刚刚', type: 'text' })
      } else if (panel === 'products') {
        this.messages.push({ role: 'agent', text: '已切换至企业产品库。绿色标记的产品已有核算模型SOP，可一键继承模型核算；灰色标记的产品需从零构建模型。', time: '刚刚', type: 'text' })
      }
    },
    startCreateTask() {
      this.newTask = { name: '', productId: '', product: '', standard: '', sopId: null }
      this.messages.push({ role: 'agent', text: '', time: '刚刚', type: 'form' })
    },
    cancelCreate() {
      const lastFormIdx = this.messages.findIndex((m, i) => i >= this.messages.length - 2 && m.type === 'form')
      if (lastFormIdx !== -1) {
        const guideIdx = lastFormIdx - 1
        this.messages.splice(guideIdx >= 0 ? guideIdx : lastFormIdx, guideIdx >= 0 ? 2 : 1)
      }
    },
    async submitCreate() {
      if (!this.newTask.productId) {
        this.$message.warning('请选择核算产品')
        return
      }
      const product = this.enterpriseProducts.find(p => p.id === this.newTask.productId)
      if (!product) {
        this.$message.warning('核算产品不存在，请重新选择')
        return
      }
      this.newTask.product = product.name
      this.newTask.name = product.name + '环境足迹核算'
      const cfpTaskId = 'task-' + Date.now()
      const rawTask = {
        id: cfpTaskId,
        productName: this.newTask.name,
        productId: product.id,
        productCategory: product.category,
        productSpecs: product.specs,
        productLocation: product.productionLocation || '',
        standard: this.newTask.standard || '',
        sopId: this.newTask.sopId || null,
        currentStepIndex: 0,
        createdAt: new Date().toLocaleString('zh-CN'),
        updatedAt: new Date().toLocaleString('zh-CN'),
        status: 'in-progress',
        scenarioCode: 'PEF'
      }
      try {
        await createAccountingTask(rawTask)
      } catch (e) {
        this.$message.error('任务创建失败：' + (e.message || '请检查后端服务'))
        return
      }
      const task = {
        id: cfpTaskId,
        name: this.newTask.name,
        standard: this.newTask.standard,
        product: this.newTask.product,
        status: '运行中',
        progress: 5,
        currentStage: '阶段1·目标定义',
        updateTime: '刚刚',
        taskId: cfpTaskId
      }
      this.tasks.unshift(task)
      const lastFormIdx = this.messages.findIndex((m, i) => i >= this.messages.length - 2 && m.type === 'form')
      if (lastFormIdx !== -1) {
        const guideIdx = lastFormIdx - 1
        const removeStart = guideIdx >= 0 ? guideIdx : lastFormIdx
        this.messages.splice(removeStart, this.messages.length - removeStart)
      }
      if (this.newTask.sopId) {
        this.writeSopInheritance()
        this.messages.push({ role: 'agent', text: '已创建核算任务' + task.name + '，产品：' + task.product + '，标准：' + this.newTask.standard + '（已关联SOP，将自动继承模型配置）。正在进入九阶段核算流程...', time: '刚刚', type: 'text' })
      } else {
        this.messages.push({ role: 'agent', text: '已创建核算任务' + task.name + '，产品：' + task.product + '，标准：' + this.newTask.standard + '。正在进入九阶段核算流程...', time: '刚刚', type: 'text' })
      }
      this.rightPanel = 'tasks'
      var self = this
      setTimeout(function() {
        self.enterTask(task)
        self.newTask = { name: '', productId: '', product: '', standard: '', sopId: null }
      }, 800)
    },
    showCmdHint() {
      this.messages.push({ role: 'agent', text: '常用指令：<br/>• "新建任务" — 创建核算任务<br/>• "查看进度" — 查询任务状态<br/>• "异常处理" — 查看异常任务', time: '官方建议', type: 'text' })
    },
    async deleteTask(task) {
      if (!task || !task.id) return
      if (task.isReportArchived) {
        this.$message.warning('报告已归档，任务不可删除')
        return
      }
      try {
        await this.$confirm('确定删除任务「' + task.name + '」吗？删除后不可恢复。', '删除任务', {
          confirmButtonText: '删除',
          cancelButtonText: '取消',
          type: 'warning'
        })
        await deleteAccountingTask(task.id)
        await this.loadTasksFromBackend()
        this.$message.success('任务已删除')
      } catch (e) {
        if (e !== 'cancel' && e !== 'close') this.$message.error('任务删除失败：' + (e.message || '请稍后重试'))
      }
    },
    enterTask(task) {
      var inheritFlag = ''
      var productFlag = ''
      if (this.newTask.sopId) {
        this.writeSopInheritance()
        inheritFlag = '&inheritSop=1'
      }
      if (this.newTask.product) {
        productFlag = '&productName=' + encodeURIComponent(this.newTask.product)
      } else if (task && task.product) {
        productFlag = '&productName=' + encodeURIComponent(task.product)
      }
      var taskFlag = task && task.taskId ? ('&taskId=' + encodeURIComponent(task.taskId)) : ''
      if (task && task.productCategory) productFlag += '&productCategory=' + encodeURIComponent(task.productCategory)
      if (task && task.productSpecs) productFlag += '&productSpecs=' + encodeURIComponent(task.productSpecs)
      if (task && task.productLocation) productFlag += '&productLocation=' + encodeURIComponent(task.productLocation)
      if (task && task.standardCode) productFlag += '&standardCode=' + encodeURIComponent(task.standardCode)
      if (this.$router) this.$router.push('/pef-accounting/accounting/agent?direct=true' + inheritFlag + productFlag + taskFlag)
    },
    onProductSelect(productId) {
      var product = this.enterpriseProducts.find(function(p) { return p.id === productId })
      if (product) {
        this.newTask.product = product.name
        this.newTask.standard = product.standard
        if (!this.newTask.name) {
          this.newTask.name = product.name + '环境足迹核算'
        }
        if (product.sopIds && product.sopIds.length > 0) {
          var sop = this.productSOPs.find(function(s) { return s.id === product.sopIds[0] })
          if (sop) {
            this.newTask.sopId = sop.id
          }
        } else {
          this.newTask.sopId = null
        }
      }
    },
    async writeSopInheritance() {
      if (!this.newTask.sopId) return
      var sop = this.productSOPs.find(function(s) { return s.id === this.newTask.sopId }, this)
      if (!sop) return
      try {
        var res = await listAccountingTasks({ scenarioCode: 'PEF' })
        var savedTasks = Array.isArray(res.data) ? res.data : []
        var sourceTask = savedTasks.find(function(t) { return t.id === sop.sourceTaskId })
        localStorage.setItem('cfp_inherit_sop', JSON.stringify({
          sopId: sop.id,
          sopName: sop.name,
          productId: this.newTask.productId,
          productName: this.newTask.product,
          standard: this.newTask.standard,
          modelSnapshot: (sourceTask && sourceTask.stageSnapshot) ? sourceTask.stageSnapshot : null,
          createTime: new Date().toISOString()
        }))
      } catch (e) { /* ignore */ }
    },
    async quickCalcWithSOP(product) {
      var sopId = product.sopIds && product.sopIds.length > 0 ? product.sopIds[0] : null
      var sop = sopId ? this.productSOPs.find(function(s) { return s.id === sopId }) : null
      if (!sop) {
        this.$message.warning('该产品暂无可用SOP')
        return
      }
      try {
        var res = await listAccountingTasks({ scenarioCode: 'PEF' })
        var savedTasks = Array.isArray(res.data) ? res.data : []
        var sourceTask = savedTasks.find(function(t) { return t.id === sop.sourceTaskId })
        localStorage.setItem('cfp_inherit_sop', JSON.stringify({
          sopId: sop.id,
          sopName: sop.name,
          productId: product.id,
          productName: product.name,
          standard: product.standard,
          modelSnapshot: (sourceTask && sourceTask.stageSnapshot) ? sourceTask.stageSnapshot : null,
          createTime: new Date().toISOString()
        }))
      } catch (e) { /* ignore */ }
      this.messages.push({ role: 'agent', text: '已匹配SOP"' + sop.name + '"，正在继承模型配置并进入九阶段核算...', time: '刚刚', type: 'text' })
      var self = this
      setTimeout(function() {
        if (self.$router) self.$router.push('/pef-accounting/accounting/agent?direct=true&inheritSop=1')
      }, 800)
    },
    startOnboarding() {
      this.onboardingStep = 0
      this.showOnboarding = true
    },
    finishOnboarding() {
      this.showOnboarding = false
      try {
        localStorage.setItem('cfp_onboarding_done', '1')
      } catch (e) { /* ignore */ }
    },
    // 新建对话：清空消息并重推与初始化一致的欢迎语
    newConversation() {
      this.messages = []
      this.pushWelcomeMessage()
      this.$message.success('已开启新对话')
      this.$nextTick(() => {
        if (this.$refs.layoutRef && this.$refs.layoutRef.$refs.chatMessagesRef) {
          this.$refs.layoutRef.$refs.chatMessagesRef.scrollTop = 0
        }
      })
    },
    // 公共欢迎语（初始化与新建对话共用，数据动态实时计算）
    pushWelcomeMessage() {
      const running = this.tasks.filter(t => t.status === '运行中').length
      const done = this.tasks.filter(t => t.status === '已完成').length
      const expt = this.tasks.filter(t => t.status === '异常').length
      const sopCount = this.enterpriseProducts.filter(p => p.sopIds && p.sopIds.length > 0).length
      const noSopCount = this.enterpriseProducts.length - sopCount
      this.messages.push({
        role: 'agent',
        text:
          '<strong>您好，我是小易！</strong>产品环境足迹智能体已就绪。<br/><br/>' +
          '基于全生命周期评价（LCA）与欧盟 PEF 方法论，为您提供从目标定义到报告生成的<strong>九阶段多类别环境足迹核算</strong>服务（气候变化 / 水资源 / 酸化 / 富营养化 / 资源消耗）。<br/><br/>' +
          '<div style="margin:8px 0;padding:12px 14px;background:rgba(0,103,254,0.04);border-radius:8px;border-left:3px solid #0067FE;">' +
          '<strong style="color:#0067FE;">核心能力</strong><br/>' +
          '• <strong>创建核算任务</strong> — 输入"新建任务"启动九阶段核算流程<br/>' +
          '• <strong>查询任务进度</strong> — 实时掌握运行中 / 已完成 / 异常任务状态<br/>' +
          '• <strong>企业产品库管理</strong> — 查看企业产品与已有SOP模型，一键继承核算<br/>' +
          '• <strong>多类别影响评价</strong> — 十六类环境影响指标可选，输出类别 × 阶段影响矩阵<br/>' +
          '• <strong>异常诊断处理</strong> — 自动识别数据缺失、因子过期等问题' +
          '</div>' +
                    '<div style="margin-top:8px;padding:10px 14px;background:rgba(230,126,34,0.04);border-radius:8px;border-left:3px solid #E67E22;">' +
          '<strong style="color:#E67E22;">企业产品库</strong><br/>' +
          '共 ' + this.enterpriseProducts.length + ' 个产品：<span style="color:#0067fe;font-weight:600;">' + sopCount + ' 个已建SOP可一键核算</span> · <span style="color:#E6A23C;">' + noSopCount + ' 个待构建模型</span>' +
          '<br/><span style="font-size: 13px;color:#909399;">点击右侧"企业产品库"Tab查看详情，有SOP的产品支持一键继承模型核算</span>' +
          '</div>' +
          '<div style="margin-top:8px;padding:10px 14px;background:rgba(0,103,254,0.04);border-radius:8px;border-left:3px solid #0067fe;">' +
          '<strong style="color:#0067fe;">当前状态</strong><br/>' +
          '共 ' + this.tasks.length + ' 个核算任务：' + running + ' 个运行中 · ' + done + ' 个已完成' +
          (expt > 0 ? ' · <span style="color:#F56C6C;font-weight:600;">' + expt + ' 个异常待处理</span>' : '') +
          '</div>' +
          '<div style="margin-top:10px;color:#909399;font-size: 13px;">直接在下方输入问题，或点击右侧面板查看历史对话、核算任务和企业产品。</div>',
        time: '刚刚',
        type: 'text'
      })
    }
  }
}
</script>

<style scoped>
.carbon-accounting-page {
  height: 100%;
  position: relative;

/* ===== 左侧历史对话栏内容 ===== */
.fp-side-history {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}
.fp-side-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  font-size: 13px;
  font-weight: 700;
  color: #303133;
  border-bottom: 1px solid rgba(0,103,254,0.06);
}
.fp-side-count {
  background: rgba(0,103,254,0.08);
  border-radius: 10px;
  padding: 1px 8px;
  font-size: 13px;
  color: #909399;
  font-weight: 400;
}
.fp-side-list {
  flex: 1;
  overflow-y: auto;
  padding: 6px;
}
.fp-side-list::-webkit-scrollbar { width: 4px; }
.fp-side-list::-webkit-scrollbar-thumb { background: rgba(0,103,254,0.15); border-radius: 4px; }
.fp-side-item {
  padding: 8px 10px;
  border-radius: 6px;
  cursor: pointer;
  margin-bottom: 4px;
  transition: background 0.2s;
}
.fp-side-item:hover { background: rgba(0,103,254,0.06); }
.fp-side-name {
  font-size: 13px;
  color: #303133;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.fp-side-meta { font-size: 12px; color: #c0c4cc; margin-top: 2px; }
.fp-side-empty {
  text-align: center;
  padding: 30px 0;
  color: #c0c4cc;
  font-size: 13px;
}
.fp-side-empty i { font-size: 28px; display: block; margin-bottom: 6px; }
}
/* 内建创建表单在气泡里的额外局部样式 */
.msg-form {
  max-width: 320px;
}
.form-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: 12px;
  display: flex;
  align-items: center;
  gap: 6px;
}
.msg-form >>> .el-form-item { margin-bottom: 10px !important; }
.form-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 12px;
}

/* 标题栏新手引导/新建对话按钮（与 agent-global.css 的胶囊样式一致） */
.header-onboarding-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;
  color: #475569;
  cursor: pointer;
  transition: all 0.2s ease;
  user-select: none;
  padding: 5px 12px;
  border-radius: 8px;
  border: 1px solid #dbe5f1;
  background: rgba(255, 255, 255, 0.7);
  font-family: inherit;
}
.header-onboarding-btn:hover {
  border-color: #0067fe;
  color: #0067fe;
  background: rgba(255, 255, 255, 0.9);
}
.header-onboarding-btn i {
  font-size: 13px;
}
/* token 消耗 */
.token-counter {
  font-size: 13px;
  color: #94a3b8;
  padding: 3px 10px;
  background: rgba(0,103,254,0.04);
  border: 1px solid rgba(0,103,254,0.08);
  border-radius: 10px;
  margin-right: 8px;
  display: flex;
  align-items: center;
  gap: 4px;
  font-family: inherit;
}
.token-counter i { font-size: 13px; color: #E6A23C; }

.unified-right-tabs { height: 100%; display: flex; flex-direction: column; overflow: hidden; }
.unified-right-tabbar { height: 44px; flex-shrink: 0; display: flex; gap: 4px; padding: 5px; background: rgba(255,255,255,.72); border: 1px solid var(--border-color,#e4e7ed); border-bottom: 0; border-radius: 12px 12px 0 0; }
.unified-right-tabbar button { flex: 1; border: 0; border-radius: 7px; background: transparent; color: #64748b; font-size: 13px; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 5px; }
.unified-right-tabbar button.active { background: #fff; color: #0067FE; font-weight: 600; box-shadow: 0 1px 4px rgba(15,23,42,.08); }
.unified-right-tabs > .unified-task-panel, .unified-right-tabs > .unified-product-panel { flex: 1; min-height: 0; border-radius: 0 0 12px 12px; }
</style>
