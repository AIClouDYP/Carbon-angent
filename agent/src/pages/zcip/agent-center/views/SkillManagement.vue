<template>
  <div class="resource-library-page skill-management-page">
    <!-- 页头 -->
    <div class="page-header">
      <div class="header-left">
        <h2 class="page-title"><i class="el-icon-magic-stick"></i> Skill 管理</h2>
      </div>
    </div>



    <div class="toolbar">
      <el-input v-model="searchText" placeholder="搜索名称 / 描述 / Prompt" size="small" clearable prefix-icon="el-icon-search" style="width: 280px;"></el-input>
      <el-select v-model="filterKnowledge" placeholder="知识库" size="small" clearable style="width: 150px;">
        <el-option v-for="item in knowledgeOptions" :key="item" :label="item" :value="item"></el-option>
      </el-select>
      <el-select v-model="filterTemplateStatus" placeholder="模板状态" size="small" clearable style="width: 140px;">
        <el-option label="默认模板" value="default"></el-option>
        <el-option label="已修改" value="modified"></el-option>
      </el-select>
      <el-button size="small" @click="resetFilters">重置</el-button>
    </div>
    <!-- Skill 列表 -->
    <div class="table-wrapper">
      <div class="table-title-bar">
        <span class="table-title-text">Skill 列表</span>
        <span class="table-title-count">共 {{ filteredSkills.length }} 项</span>
      </div>
      <div class="table-scroll">
    <el-table :data="pagedSkills" border stripe size="small" style="width: 100%;" :header-cell-style="headerCellStyle">
      <el-table-column label="Skill 名称" prop="name" width="180">
        <template slot-scope="{ row }">
          <div class="skill-name">
            <i :class="row.icon" :style="{ color: row.color }"></i>
            <span>{{ row.name }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="功能描述" prop="desc" min-width="360" show-overflow-tooltip></el-table-column>
      <el-table-column label="模板状态" width="100" align="center">
        <template slot-scope="{ row }">
          <el-tag v-if="row.modified" size="mini" type="warning" effect="plain">已修改</el-tag>
          <el-tag v-else size="mini" type="info" effect="plain">默认</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="详情" width="70" align="center" fixed="right">
        <template slot-scope="{ row }">
          <el-button type="text" size="mini" @click="openDetail(row)">查看</el-button>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="150" align="center" fixed="right">
        <template slot-scope="{ row }">
          <el-button type="text" size="mini" @click="editPrompt(row)">编辑模板</el-button>
          <el-button v-if="row.modified" type="text" size="mini" @click="resetPrompt(row)">恢复默认</el-button>
        </template>
      </el-table-column>
    </el-table>
      </div>
      <div class="pagination-bar">
        <el-pagination background layout="total, sizes, prev, pager, next, jumper" :total="filteredSkills.length" :page-sizes="[10, 20, 50]" :page-size="pageSize" :current-page="currentPage" @size-change="handleSizeChange" @current-change="handlePageChange"></el-pagination>
      </div>
    </div>

    <!-- Prompt 模板编辑对话框 -->
    <el-dialog
      :title="`编辑 Prompt 模板 — ${editingSkill ? editingSkill.name : ''}`"
      :visible.sync="showEditDialog"
      width="720px"
      :close-on-click-modal="false"
    >
      <div v-if="editingSkill" class="prompt-edit-area">
        <el-alert type="info" :closable="false" style="margin-bottom: 16px;">
          <template slot="title">
            <i class="el-icon-info"></i>
            仅可编辑文字描述内容；花括号内容由系统自动填充，请勿修改
          </template>
        </el-alert>

        <div class="prompt-editor">
          <div class="editor-label">
            <span>Prompt 模板</span>
            <div class="editor-actions">
              <el-button size="mini" @click="previewPrompt">预览效果</el-button>
            </div>
          </div>
          <el-input
            type="textarea"
            :rows="18"
            v-model="editingSkill.promptTemplate"
            placeholder="请输入 Prompt 模板..."
            class="prompt-textarea"
          ></el-input>
          <div class="editor-hint">
            字符数：{{ editingSkill.promptTemplate.length }}
          </div>
        </div>
      </div>
      <span slot="footer" class="dialog-footer">
        <el-button @click="showEditDialog = false">取消</el-button>
        <el-button type="primary" @click="savePrompt">保存模板</el-button>
      </span>
    </el-dialog>

    <!-- 预览对话框 -->
    <el-dialog title="Prompt 预览" :visible.sync="showPreviewDialog" width="640px" append-to-body>
      <div class="prompt-preview" v-html="previewContent"></div>
    </el-dialog>

    <!-- Skill 详情抽屉 -->
    <el-drawer
      :visible.sync="showDetailDrawer"
      size="640px"
      custom-class="skill-detail-drawer"
      :with-header="false"
      append-to-body
    >
      <div v-if="detailSkill" class="skill-detail">
        <div v-if="isScenarioPrompt && boundaryTemplate && boundaryTemplate.modified" class="boundary-inline-note"><i class="el-icon-warning-outline"></i> 当前场景已有用户修改；切换场景不会覆盖其他场景的配置。</div>
        <div class="detail-header">
          <div class="detail-icon" :style="{ background: detailSkill.color }"><i :class="detailSkill.icon"></i></div>
          <div class="detail-title">
            <h3>{{ detailSkill.name }}</h3>
            <p>{{ detailSkill.desc }}</p>
          </div>
          <el-button
            class="detail-close"
            type="text"
            size="mini"
            icon="el-icon-close"
            aria-label="关闭"
            @click="closeDetail"
          ></el-button>
        </div>
        <div class="detail-chips">
          <span class="detail-chip knowledge">{{ detailSkill.knowledgeBase }}</span>
          <span class="detail-chip" :class="detailSkill.modified ? 'warning' : 'muted'">{{ detailSkill.modified ? '模板已修改' : '默认模板' }}</span>
        </div>
        <div v-if="!isScenarioPrompt" class="detail-section">
          <div class="section-title">
            <span>Prompt 模板</span>
            <el-button type="text" size="mini" icon="el-icon-document-copy" @click="copyPrompt">复制</el-button>
          </div>
          <div class="prompt-panel">
            <pre class="detail-prompt">{{ detailSkill.promptTemplate }}</pre>
            <div class="prompt-footer">共 {{ detailSkill.promptTemplate.length }} 字 · 默认模板可在「恢复默认」时还原</div>
          </div>
        </div>
        <div v-if="!isScenarioPrompt" class="detail-section">
          <div class="section-title">
            <span>输入变量</span>
            <small>系统运行时自动填充</small>
          </div>
          <div class="variable-list">
            <el-tag v-for="variable in detailVariables" :key="variable" size="mini" effect="plain">{{ variable }}</el-tag>
            <span v-if="detailVariables.length === 0" class="empty-variables">该 Skill 无系统变量</span>
          </div>
        </div>
             <div v-if="isScenarioPrompt" class="detail-section boundary-scenario-section">
          <div class="section-title"><span>{{ isModelSkill ? '阶段3模型能力规则' : (hasScenarioSkillOverrides ? '场景 Skill 规则' : '场景边界模板') }}</span><small>按业务场景维护，运行工作台只读取当前场景</small></div>
          <div class="boundary-scenario-tabs">
            <button v-for="sc in activeScenarioList" :key="sc.key" type="button" class="boundary-scenario-tab" :class="{ active: boundaryActiveScenario === sc.key }" @click="openBoundaryScenario(sc.key)">
              <span>{{ sc.label }}</span><small>{{ sc.key }}</small>
              <em v-if="scenarioOverrideKeys.indexOf(sc.key) > -1" class="boundary-modified-dot">已修改</em>
            </button>
          </div>
          <div v-if="boundaryTemplate" class="boundary-editor">
            <div class="boundary-editor-head">
              <div>
                <strong>{{ boundaryTemplate.scenarioLabel }}</strong>
                <span>此页签内容会作为该场景的 {{ isModelSkill ? '模型能力' : (hasScenarioSkillOverrides ? 'Skill' : '边界配置') }} Prompt</span>
              </div>
              <el-tag size="mini" :type="boundaryTemplate.modified ? 'warning' : 'info'" effect="plain">{{ boundaryTemplate.modified ? '已修改' : '默认模板' }}</el-tag>
            </div>
            <el-input
              v-model="boundaryTemplate.promptTemplate"
              type="textarea"
              :rows="22"
              class="boundary-prompt-textarea"
              :placeholder="'请输入当前场景的' + (isModelSkill ? '模型能力' : (hasScenarioSkillOverrides ? 'Skill' : '边界配置')) + ' Prompt'"
              @input="onBoundaryPromptInput"
            ></el-input>
            <div class="boundary-editor-hint">
              <template v-if="isModelSkill">可直接修改材料识别、层级、过程来源、建模规则与输出契约。{{standardCode}} 等变量由运行时填充。</template><template v-else-if="hasScenarioSkillOverrides">可直接修改该场景的阶段目标、执行要求、职责边界和输出契约。{{standardCode}} 等变量由运行时填充。</template><template v-else>可直接修改场景说明、边界要求、JSON 默认值和固化规则。{{standardCode}} 由运行时填充。</template>
            </div>
            <div class="boundary-editor-actions">
              <el-button size="small" @click="resetBoundaryScenario">恢复本场景默认</el-button>
              <el-button size="small" type="primary" @click="saveBoundaryScenario">保存本场景</el-button>
            </div>

            <details v-if="!isModelSkill" class="boundary-json-details">
              <summary>查看从 Prompt 中读取的结构化默认边界</summary>
              <pre>{{ boundaryJsonPreview }}</pre>
            </details>
          </div>
        </div>
      </div>
    </el-drawer>

  </div>
</template>

<script>
import { DEFAULT_SKILLS } from '../data/skillPrompts'
import { BOUNDARY_SCENARIOS, getEditableBoundaryTemplate, getDefaultBoundaryTemplate, saveBoundaryOverride, resetBoundaryOverride, loadBoundaryOverrides } from '../data/boundaryConfig'
import { MODEL_SKILL_SCENARIOS, getEditableModelSkillTemplate, getDefaultModelSkillTemplate, saveModelSkillOverride, resetModelSkillOverride, loadModelSkillOverrides } from '../data/modelSkillConfig'
import { getDefaultScenarioSkillConfig, getEditableScenarioSkillConfig, saveScenarioSkillOverride, resetScenarioSkillOverride, loadScenarioSkillOverrides } from '../data/skillScenarioPrompts'

export default {
  name: 'SkillManagement',
  data() {
    return {
      showEditDialog: false,
      showPreviewDialog: false,
      showDetailDrawer: false,
      detailSkill: null,
      searchText: '',
      filterKnowledge: '',
      filterTemplateStatus: '',
      editingSkill: null,
      originalTemplate: '',
      previewContent: '',
      boundaryScenarios: BOUNDARY_SCENARIOS,
      modelScenarios: MODEL_SKILL_SCENARIOS,
      boundaryActiveScenario: 'PCF',
      boundaryTemplate: null,
      boundaryJsonPreview: '',
      scenarioOverrideKeys: [],
      currentPage: 1,
      pageSize: 10,
      skills: DEFAULT_SKILLS.map(s => JSON.parse(JSON.stringify(s)))
    }
  },
  computed: {
    knowledgeOptions() {
      return Array.from(new Set(this.skills.map(s => s.knowledgeBase).filter(v => v && v !== '—')))
    },
    filteredSkills() {
      const keyword = this.searchText.trim().toLowerCase()
      return this.skills.filter(skill => {
        const knowledgeMatched = !this.filterKnowledge || skill.knowledgeBase === this.filterKnowledge
        const statusMatched = !this.filterTemplateStatus || (this.filterTemplateStatus === 'modified' ? skill.modified : !skill.modified)
        const keywordMatched = !keyword || [skill.name, skill.desc, skill.knowledgeBase, skill.promptTemplate].some(value => String(value || '').toLowerCase().includes(keyword))
        return knowledgeMatched && statusMatched && keywordMatched
      })
    },
    pagedSkills() {
      const start = (this.currentPage - 1) * this.pageSize
      return this.filteredSkills.slice(start, start + this.pageSize)
    },
    isModelSkill() {
      return Boolean(this.detailSkill && (this.detailSkill.id === 'model-material-parsing' || this.detailSkill.id === 'model-construction'))
    },
    activeScenarioList() {
      if (this.hasScenarioSkillOverrides) return this.modelScenarios.filter(s => s.key !== 'PCF')
      return this.isModelSkill ? this.modelScenarios : this.boundaryScenarios
    },
    hasScenarioSkillOverrides() {
      if (!this.detailSkill) return false
      return ['data-collection', 'factor-matching', 'data-validation', 'calculation-orchestration', 'analysis-orchestration', 'report-generation'].indexOf(this.detailSkill.id) > -1
    },
    isScenarioPrompt() {
      if (!this.detailSkill) return false
      if (this.hasScenarioSkillOverrides) return true
      return this.detailSkill.promptScope === 'scenario'
    },
    detailVariables() {
      return this.detailSkill ? this.extractVariables(this.detailSkill.promptTemplate) : []
    }
  },
  watch: {
    searchText() { this.currentPage = 1 },
    filterKnowledge() { this.currentPage = 1 },
    filterTemplateStatus() { this.currentPage = 1 }
  },
  methods: {
    handleSizeChange(val) { this.pageSize = val; this.currentPage = 1 },
    handlePageChange(val) { this.currentPage = val },
    resetFilters() {
      this.searchText = ''
      this.filterKnowledge = ''
      this.filterTemplateStatus = ''
    },
    openDetail(row) {
      this.detailSkill = row
      this.showDetailDrawer = true
      if (this.isScenarioPrompt) {
        const firstKey = this.hasScenarioSkillOverrides ? 'PEF' : 'PCF'
        this.boundaryActiveScenario = firstKey
        this.openBoundaryScenario(firstKey)
      }
    },
    openBoundaryScenario(key) {
      this.boundaryActiveScenario = key
      if (this.hasScenarioSkillOverrides) {
        this.scenarioOverrideKeys = Object.keys(loadScenarioSkillOverrides()[this.detailSkill.id] || {})
        const cfg = getEditableScenarioSkillConfig(this.detailSkill.id, key)
        this.boundaryTemplate = cfg ? { ...cfg, scenarioLabel: (this.modelScenarios.find(s => s.key === key) || {}).label || key } : null
        this.boundaryJsonPreview = ''
        return
      }
      if (this.isModelSkill) {
        this.scenarioOverrideKeys = Object.keys(loadModelSkillOverrides()[this.detailSkill.id] || {})
        this.boundaryTemplate = getEditableModelSkillTemplate(this.detailSkill.id, key)
        this.boundaryJsonPreview = ''
        return
      }
      this.scenarioOverrideKeys = Object.keys(loadBoundaryOverrides())
      this.boundaryTemplate = getEditableBoundaryTemplate(key)
      this.refreshBoundaryJsonPreview()
    },
    refreshBoundaryJsonPreview() {
      if (!this.boundaryTemplate) { this.boundaryJsonPreview = ''; return }
      this.boundaryJsonPreview = JSON.stringify(this.boundaryTemplate.defaults || {}, null, 2)
    },
    onBoundaryPromptInput() {
      if (!this.boundaryTemplate) return
      this.boundaryTemplate.modified = true
      this.refreshBoundaryJsonPreview()
    },
    closeDetail() {
      this.boundaryTemplate = null
      this.showDetailDrawer = false
    },
    saveBoundaryScenario() {
      if (!this.boundaryTemplate) return
      if (this.hasScenarioSkillOverrides) {
        const ok = saveScenarioSkillOverride(this.detailSkill.id, this.boundaryActiveScenario, this.boundaryTemplate)
        if (!ok) { this.$message.error('保存失败，请检查浏览器存储权限'); return }
        const cfg = getEditableScenarioSkillConfig(this.detailSkill.id, this.boundaryActiveScenario)
        this.boundaryTemplate = { ...cfg, scenarioLabel: (this.modelScenarios.find(s => s.key === this.boundaryActiveScenario) || {}).label || this.boundaryActiveScenario }
        this.scenarioOverrideKeys = Object.keys(loadScenarioSkillOverrides()[this.detailSkill.id] || {})
        this.$message.success('已保存「' + this.boundaryTemplate.scenarioLabel + '」场景 Skill')
        return
      }
      if (this.isModelSkill) {
        const okModel = saveModelSkillOverride(this.detailSkill.id, this.boundaryActiveScenario, this.boundaryTemplate)
        if (!okModel) { this.$message.error('保存失败，请检查浏览器存储权限'); return }
        this.boundaryTemplate = getEditableModelSkillTemplate(this.detailSkill.id, this.boundaryActiveScenario)
        this.scenarioOverrideKeys = Object.keys(loadModelSkillOverrides()[this.detailSkill.id] || {})
        this.$message.success('已保存「' + this.boundaryTemplate.scenarioLabel + '」场景 Prompt')
        return
      }
      this.refreshBoundaryJsonPreview()
      const row = this.skills.find(s => s.id === 'boundary-config')
      if (row) {
        row.modified = true
        row.updatedAt = new Date().toLocaleString('zh-CN', { hour12: false })
        this.persistSkills()
      }
      const ok2 = saveBoundaryOverride(this.boundaryActiveScenario, this.boundaryTemplate)
      if (!ok2) { this.$message.error('保存失败，请检查浏览器存储权限'); return }
      this.boundaryTemplate = getEditableBoundaryTemplate(this.boundaryActiveScenario)
      this.scenarioOverrideKeys = Object.keys(loadBoundaryOverrides())
      this.$message.success('已保存「' + this.boundaryTemplate.scenarioLabel + '」场景 Prompt')
    },
    resetBoundaryScenario() {
      this.$confirm('确定恢复当前场景的默认模板吗？', '恢复默认', { type: 'warning' })
        .then(() => {
          if (this.hasScenarioSkillOverrides) {
            resetScenarioSkillOverride(this.detailSkill.id, this.boundaryActiveScenario)
            const cfg = getDefaultScenarioSkillConfig(this.detailSkill.id, this.boundaryActiveScenario)
            this.boundaryTemplate = cfg ? { ...cfg, scenarioLabel: (this.modelScenarios.find(s => s.key === this.boundaryActiveScenario) || {}).label || this.boundaryActiveScenario } : null
            this.scenarioOverrideKeys = Object.keys(loadScenarioSkillOverrides()[this.detailSkill.id] || {})
            this.$message.success('已恢复默认')
            return
          }
          if (this.isModelSkill) {
            resetModelSkillOverride(this.detailSkill.id, this.boundaryActiveScenario)
            this.boundaryTemplate = getDefaultModelSkillTemplate(this.detailSkill.id, this.boundaryActiveScenario)
            this.scenarioOverrideKeys = Object.keys(loadModelSkillOverrides()[this.detailSkill.id] || {})
            this.$message.success('已恢复默认')
            return
          }
          resetBoundaryOverride(this.boundaryActiveScenario)
          this.boundaryTemplate = getDefaultBoundaryTemplate(this.boundaryActiveScenario)
          this.scenarioOverrideKeys = Object.keys(loadBoundaryOverrides())
          this.refreshBoundaryJsonPreview()
          this.$message.success('已恢复默认')
        }).catch(() => {})
    },    copyPrompt() {
      if (!this.detailSkill) return
      const prompt = this.detailSkill.promptTemplate
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(prompt).then(() => {
          this.$message.success('Prompt 已复制')
        }).catch(() => {
          this.$message.warning('复制失败，请手动选择复制')
        })
      } else {
        this.$message.warning('当前浏览器不支持自动复制，请手动选择复制')
      }
    },
    editPrompt(row) {
      if (row.promptScope === 'scenario') {
        this.openDetail(row)
        this.$nextTick(() => {
          const body = this.$el.querySelector('.skill-detail-drawer .el-drawer__body')
          if (body) body.scrollTop = body.scrollHeight
        })
        return
      }
      this.editingSkill = JSON.parse(JSON.stringify(row))
      this.originalTemplate = row.promptTemplate
      this.showEditDialog = true
    },
    savePrompt() {
      // 变量完整性校验：模板中的花括号变量由系统自动填充，用户不应增删改
      const lost = this.checkVariablesLost(this.originalTemplate, this.editingSkill.promptTemplate)
      if (lost.length) {
        this.$message.warning(`花括号内容由系统自动填充，不可修改。请恢复以下内容后重试：${lost.join('、')}`)
        return
      }
      const idx = this.skills.findIndex(s => s.id === this.editingSkill.id)
      if (idx > -1) {
        this.skills[idx].promptTemplate = this.editingSkill.promptTemplate
        this.skills[idx].modified = this.editingSkill.promptTemplate !== this.originalTemplate
        this.skills[idx].updatedAt = new Date().toLocaleString('zh-CN', { hour12: false })
        this.persistSkills()
        this.$message.success('Prompt 模板已保存')
      }
      this.showEditDialog = false
      this.editingSkill = null
    },
    resetPrompt(row) {
      this.$confirm(`确定恢复「${row.name}」的默认 Prompt 模板吗？当前修改将丢失。`, '恢复确认', {
        confirmButtonText: '恢复默认',
        cancelButtonText: '取消',
        type: 'warning'
      }).then(() => {
        // 从原始定义恢复（实际应从服务端拉取默认模板）
        const defaultSkill = DEFAULT_SKILLS.find(s => s.id === row.id)
        row.promptTemplate = defaultSkill ? defaultSkill.promptTemplate : row.promptTemplate
        row.modified = false
        this.persistSkills()
        this.$message.success('已恢复默认模板')
      }).catch(() => {})
    },
    extractVariables(template) {
      const matches = String(template || '').match(/\{\{(\w+)\}\}/g)
      if (!matches) return []
      const names = matches.map(m => m.replace(/\{\{|\}\}/g, ''))
      return names.filter((name, index) => names.indexOf(name) === index)
    },
    /** 校验变量完整性：返回原模板中有、新模板中已丢失的变量 */
    checkVariablesLost(original, current) {
      const before = this.extractVariables(original)
      const after = this.extractVariables(current)
      return before.filter(v => after.indexOf(v) === -1)
    },
    previewPrompt() {
      let preview = this.editingSkill.promptTemplate
      const escapeHtml = value => String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
      // 模拟变量替换
      const sampleData = {
        standardCode: 'ISO 14067:2018',
        standardName: '温室气体-产品碳足迹-量化和声明指南',
        boundaryConfig: '{ lifecycleScope: "cradle-to-grave", ... }',
        activityData: '[{ name: "钢材", value: 620, unit: "kg" }]',
        factorPriority: '["cpcd", "ecoinvent"]',
        emissionResult: '{ total: 72.35, unit: "kgCO2e" }',
        productName: '燃油汽车 ICE-A160'
      }
      Object.keys(sampleData).forEach(key => {
        preview = preview.replace(new RegExp(`\\{\\{${key}\\}\\}`, 'g'), `<span class="var-highlight">${escapeHtml(sampleData[key])}</span>`)
      })
      this.previewContent = `<pre style="white-space:pre-wrap;font-size:13px;line-height:1.6;">${preview}</pre>`
      this.showPreviewDialog = true
    },
    persistSkills() {
      try {
        localStorage.setItem('carbon-skill-templates', JSON.stringify(this.skills))
      } catch (e) { /* ignore */ }
    },
    loadSkills() {
      try {
        const saved = localStorage.getItem('carbon-skill-templates')
        const savedSkills = saved ? JSON.parse(saved) : []
        this.skills = DEFAULT_SKILLS.map(defaultSkill => {
          const savedSkill = savedSkills.find(item => item.id === defaultSkill.id)
          const skill = savedSkill
            ? { ...JSON.parse(JSON.stringify(defaultSkill)), ...savedSkill }
            : JSON.parse(JSON.stringify(defaultSkill))
          skill.promptScope = defaultSkill.promptScope
          delete skill.phase
          delete skill.enabled
          return skill
        })
      } catch (e) {
        this.skills = DEFAULT_SKILLS.map(skill => JSON.parse(JSON.stringify(skill)))
      }
    },
  },
  mounted() {
    this.loadSkills()
  }
}
</script>

<style scoped>
.skill-management-page {
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.page-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 32px;
  margin: 0 0 10px;
  padding: 0 0 10px;
  border-bottom: 1px solid #edf1f7;
  flex-shrink: 0;
}
.page-title { font-size: 20px; color: #303133; margin: 0 0 6px 0; }
.page-title i { color: #0067FE; }
.page-desc { font-size: 13px; color: #909399; margin: 0; }
.stats-row { display: flex; gap: 16px; margin-bottom: 16px; flex-shrink: 0; }
.stat-card {
  flex: 1; background: #fff; border-radius: 8px; padding: 14px 18px;
  border: 1px solid #ebeef5; box-shadow: 0 1px 3px rgba(0,0,0,0.04);
  display: flex; align-items: center; gap: 14px;
}
.stat-icon {
  width: 44px; height: 44px; border-radius: 10px;
  display: flex; align-items: center; justify-content: center;
  font-size: 20px; flex-shrink: 0;
}
.stat-content { flex: 1; min-width: 0; }
.stat-num { font-size: 24px; font-weight: 700; color: #303133; line-height: 1.2; }
.stat-label { font-size: 13px; color: #909399; margin-top: 2px; }
.skill-name { display: flex; align-items: center; gap: 8px; }
.skill-name i { font-size: 16px; }
.code-font { font-family: 'Consolas', 'Monaco', monospace; font-size: 13px; }

/* Prompt 编辑区 */
.prompt-edit-area { padding: 4px 0; }
.prompt-editor { border: 1px solid #dcdfe6; border-radius: 8px; overflow: hidden; }
.editor-label {
  display: flex; align-items: center; justify-content: space-between;
  padding: 10px 14px; background: #f5f7fa; border-bottom: 1px solid #dcdfe6;
  font-size: 13px; font-weight: 600; color: #303133;
}
.editor-actions { display: flex; gap: 8px; }
.prompt-textarea { border: none; }
.prompt-textarea >>> .el-textarea__inner { border: none; border-radius: 0; font-family: 'Consolas', 'Monaco', monospace; font-size: 13px; line-height: 1.6; }
.editor-hint { padding: 8px 14px; background: #fafbfc; border-top: 1px solid #ebeef5; font-size: 13px; color: #909399; }

/* 预览高亮 */
.prompt-preview >>> .var-highlight {
  background: rgba(0,103,254,0.1); color: #0067FE;
  padding: 2px 6px; border-radius: 4px; font-weight: 600;
}

/* 表格区 */
.table-wrapper {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: #fff;
  border: 1px solid #e6ebf2;
  border-radius: 6px;
  box-shadow: none;
}
.table-title-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 12px;
  border-bottom: 1px solid var(--border-color);
  flex-shrink: 0;
}
.table-title-text {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary, #0f172a);
}

.skill-detail {
  padding: 0 20px 24px;
}
.skill-detail-drawer >>> .el-drawer__header {
  margin-bottom: 12px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--border-color, #ebeef5);
  color: #303133;
  font-weight: 600;
}
.skill-detail-drawer >>> .el-drawer__body {
  height: 100%;
  overflow: auto;
}
.detail-header {
  display: flex;
  gap: 14px;
  align-items: flex-start;
  padding-top: 24px;
}
.detail-close {
  margin-left: auto;
  margin-right: -6px;
  padding: 4px;
  color: #909399;
  font-size: 18px;
}
.detail-close:hover {
  color: #303133;
  background: #f2f3f5;
}
.detail-icon {
  width: 46px;
  height: 46px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 22px;
  flex-shrink: 0;
}
.detail-icon i {
  color: #fff;
}
.detail-title h3 {
  margin: 0 0 6px;
  font-size: 17px;
  color: #303133;
}
.detail-title p {
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
  color: #909399;
}
.detail-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 16px;
}
.detail-chip {
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.4;
  background: #f1f5f9;
  color: #64748b;
}
.detail-chip.knowledge {
  background: rgba(0,168,160,0.1);
  color: #00A8A0;
}
.detail-chip.warning {
  background: rgba(230,162,60,0.14);
  color: #e6a23c;
}
.detail-section {
  margin-top: 22px;
  padding-top: 18px;
  border-top: 1px solid var(--border-color, #ebeef5);
}
.section-title {
  margin-bottom: 10px;
  font-size: 13px;
  font-weight: 600;
  color: #303133;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.section-title small {
  font-size: 13px;
  font-weight: 400;
  color: #909399;
}
.variable-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.variable-list .el-tag {
  font-family: 'Consolas', 'Monaco', monospace;
}
.empty-variables {
  font-size: 13px;
  color: #909399;
}
.prompt-panel {
  overflow: hidden;
  border: 1px solid var(--border-color, #ebeef5);
  border-radius: 10px;
  background: #fafbfc;
}
.detail-prompt {
  max-height: 380px;
  overflow: auto;
  margin: 0;
  padding: 14px 16px;
  white-space: pre-wrap;
  font-family: 'Consolas', 'Monaco', monospace;
  font-size: 13px;
  line-height: 1.6;
  color: #475569;
}
.prompt-footer {
  padding: 8px 16px;
  background: rgba(0,103,254,0.04);
  border-top: 1px solid var(--border-color, #ebeef5);
  font-size: 13px;
  color: #909399;
}
.table-scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 4px 4px 0 4px;
}
.pagination-bar {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  padding: 8px 12px;
  border-top: 1px solid var(--border-color);
  flex-shrink: 0;
}
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 60px 20px;
  color: var(--text-muted);
}
.empty-state i { font-size: 48px; margin-bottom: 12px; color: var(--text-placeholder); }
.empty-state p { font-size: 14px; margin: 0 0 4px; }
.empty-state span { font-size: 13px; }
.boundary-scenario-section { margin-top: 18px; }
.boundary-scenario-tabs { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 14px; }
.boundary-scenario-tab { border: 1px solid #dcdfe6; background: #fff; border-radius: 6px; padding: 6px 10px; cursor: pointer; color: #606266; display: flex; align-items: center; gap: 6px; font-size: 13px; }
.boundary-scenario-tab small { color: #a8abb2; font-size: 12px; }
.boundary-editor-head { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; margin-bottom: 10px; }
.boundary-editor-head > div { display: flex; flex-direction: column; gap: 4px; }
.boundary-editor-head strong { color: #303133; font-size: 13px; }
.boundary-editor-head span { color: #909399; font-size: 13px; }
.boundary-prompt-textarea >>> .el-textarea__inner { font-family: 'Consolas', 'Monaco', monospace; font-size: 13px; line-height: 1.65; }
.boundary-editor-hint { margin-top: 6px; color: #909399; font-size: 13px; }
.boundary-scenario-summary { display: flex; flex-direction: column; gap: 4px; padding: 9px 11px; margin-bottom: 12px; background: #f8fafc; border-left: 3px solid #0067FE; border-radius: 4px; font-size: 13px; color: #606266; }
.boundary-scenario-summary strong { color: #303133; font-size: 13px; }
.boundary-modified-dot { margin-left: 2px; padding: 1px 5px; border-radius: 999px; background: #fff4e5; color: #d48806; font-size: 12px; font-style: normal; }
.boundary-scenario-tab.active { border-color: #0067FE; color: #0067FE; background: rgba(0,103,254,.06); }
.boundary-purpose-row { display: grid; grid-template-columns: 72px 1fr; gap: 10px; align-items: start; margin-bottom: 10px; }
.boundary-purpose-label { font-size: 13px; color: #606266; padding-top: 6px; }
.boundary-field-row { display: grid; grid-template-columns: 108px 1fr; gap: 10px; align-items: start; margin-bottom: 9px; }
.boundary-field-row label { font-size: 13px; color: #606266; padding-top: 6px; line-height: 1.5; }
.boundary-editor-actions { display: flex; justify-content: flex-end; gap: 8px; margin: 14px 0; }
.boundary-json-details { margin-top: 10px; font-size: 13px; color: #606266; }
.boundary-json-details summary { cursor: pointer; color: #0067FE; }
.boundary-json-details pre { max-height: 220px; overflow: auto; padding: 10px; background: #f5f7fa; border-radius: 6px; font-size: 13px; }
.boundary-inline-note { margin-top: 12px; padding: 8px 10px; border-radius: 6px; background: #fff8e6; color: #b88230; font-size: 13px; }
</style>
