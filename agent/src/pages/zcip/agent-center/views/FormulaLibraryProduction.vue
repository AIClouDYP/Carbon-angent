<template>
  <div class="resource-library-page formula-production-page">
    <div class="page-header">
      <div class="header-left">
        <h2 class="page-title"><i class="el-icon-s-operation"></i> 核算公式库</h2>
        <div class="page-desc">碳核算规则中心 · 前端设计版 · 公式族 / 不可变版本 / 变量契约 / 任务快照</div>
      </div>
      <div class="header-right">
        <el-button size="mini" icon="el-icon-refresh-left" @click="resetDesign">重置设计数据</el-button>
        <el-button size="mini" icon="el-icon-refresh" :loading="loading" @click="loadAll">刷新</el-button>
        <el-button size="mini" type="primary" icon="el-icon-plus" @click="openCreate">新建公式族</el-button>
      </div>
    </div>

    <div class="overview-bar">
      <div class="ov-item"><div class="ov-num">{{ families.length }}</div><div class="ov-label">公式族</div></div>
      <div class="ov-item"><div class="ov-num">{{ versions.length }}</div><div class="ov-label">版本</div></div>
      <div class="ov-item is-ok"><div class="ov-num">{{ statusCount.published }}</div><div class="ov-label">已发布</div></div>
      <div class="ov-item is-warn"><div class="ov-num">{{ statusCount.pending_review }}</div><div class="ov-label">待审核</div></div>
      <div class="ov-item"><div class="ov-num">{{ statusCount.draft }}</div><div class="ov-label">草稿</div></div>
      <div class="ov-item is-danger" @click="openCoverage"><div class="ov-num">{{ coverageGap }}</div><div class="ov-label">覆盖缺口</div></div>
    </div>

    <div class="view-tabs">
      <div v-for="tab in tabs" :key="tab.key" class="view-tab" :class="{ 'is-active': activeTab === tab.key }" @click="activeTab = tab.key">
        <i :class="tab.icon"></i><span>{{ tab.label }}</span>
      </div>
    </div>

    <div v-show="activeTab === 'catalog'" class="main-body">
      <aside class="catalog-pane">
        <div class="pane-title"><i class="el-icon-guide"></i>业务目录</div>
        <el-input v-model="catalogSearch" size="mini" clearable prefix-icon="el-icon-search" placeholder="搜索公式族 / 指标" @input="filterTree"></el-input>
        <div class="tree-scroll">
          <el-tree
            ref="catalogTree"
            :data="catalogTree"
            node-key="key"
            :props="{ label: 'label', children: 'children' }"
            :filter-node-method="filterCatalog"
            :expand-on-click-node="false"
            default-expand-all
            @node-click="onCatalogClick"
          >
            <span class="tree-node" slot-scope="{ data }">
              <i :class="data.icon"></i>
              <span class="tree-label">{{ data.label }}</span>
              <span v-if="data.count" class="tree-count">{{ data.count }}</span>
            </span>
          </el-tree>
        </div>
      </aside>

      <section class="list-pane">
        <div class="toolbar">
          <el-input v-model="keyword" size="small" clearable prefix-icon="el-icon-search" placeholder="名称 / 编码 / 对象 / 指标" style="width: 240px" @keyup.enter.native="loadFamilies"></el-input>
          <el-select v-model="filterStatus" size="small" clearable placeholder="版本状态" style="width: 130px">
            <el-option v-for="s in statusOptions" :key="s.value" :label="s.label" :value="s.value"></el-option>
          </el-select>
          <el-button size="small" type="primary" plain @click="loadFamilies">查询</el-button>
          <el-button size="small" type="text" @click="resetFilters">清空</el-button>
        </div>
        <div class="table-wrapper">
          <div class="table-title-bar">
            <span class="table-title-text">公式族</span>
            <span class="table-title-count">共 {{ filteredFamilies.length }} 个 / {{ versions.length }} 个版本</span>
          </div>
          <div class="table-scroll">
            <el-table :data="filteredFamilies" size="small" border stripe v-loading="loading" :header-cell-style="headerCellStyle">
              <el-table-column label="公式族" min-width="210">
                <template slot-scope="{ row }">
                  <div class="fam-name">{{ row.name }}</div>
                  <div class="fam-code">{{ row.familyCode }}</div>
                </template>
              </el-table-column>
              <el-table-column label="业务键" min-width="230">
                <template slot-scope="{ row }">
                  <div class="biz-line"><el-tag size="mini" type="info">{{ (row.scenarioCodes || []).join(' / ') }}</el-tag> {{ row.objectName }}</div>
                  <div class="biz-sub">{{ row.indicatorName }} · {{ kindLabel(row.formulaKind) }} · {{ layerLabel(row.layer) }}</div>
                </template>
              </el-table-column>
              <el-table-column label="当前版本" width="150">
                <template slot-scope="{ row }">
                  <template v-if="row.currentVersion">
                    <span class="version-code">{{ row.currentVersion.version }}</span>
                    <el-tag size="mini" :type="statusMeta(row.currentVersion.status).type" effect="plain">{{ statusMeta(row.currentVersion.status).label }}</el-tag>
                  </template>
                  <span v-else class="muted">未发布</span>
                </template>
              </el-table-column>
              <el-table-column label="标准依据" min-width="220">
                <template slot-scope="{ row }">
                  <div class="std-text">{{ standardSummary(row.currentVersion && row.currentVersion.standardRefs) }}</div>
                  <div class="std-sub" :class="{ 'is-warn': verifiedSummary(row.currentVersion && row.currentVersion.standardRefs) === '未核对' }">
                    {{ verifiedSummary(row.currentVersion && row.currentVersion.standardRefs) }}
                  </div>
                </template>
              </el-table-column>
              <el-table-column label="版本数" width="70" align="center">
                <template slot-scope="{ row }">{{ (row.versions || []).length }}</template>
              </el-table-column>
              <el-table-column label="操作" width="150" align="center">
                <template slot-scope="{ row }">
                  <el-button type="text" size="mini" @click="selectFamily(row)">查看</el-button>
                  <el-button type="text" size="mini" @click="newRevision(row)">修订</el-button>
                </template>
              </el-table-column>
            </el-table>
          </div>
        </div>
      </section>
    </div>

    <div v-show="activeTab === 'coverage'" class="coverage-body">
      <div class="cov-summary">
        <div class="cov-card is-covered"><div class="cov-card-num">{{ coverageStats.covered }}</div><div class="cov-card-label">已覆盖</div></div>
        <div class="cov-card is-unpublished"><div class="cov-card-num">{{ coverageStats.unpublished }}</div><div class="cov-card-label">未发布</div></div>
        <div class="cov-card is-unverified"><div class="cov-card-num">{{ coverageStats.unverified }}</div><div class="cov-card-label">未核对</div></div>
      </div>
      <div class="table-wrapper">
        <div class="table-title-bar"><span class="table-title-text">标准覆盖矩阵</span></div>
        <div class="table-scroll">
          <el-table :data="coverageRows" size="small" border stripe :header-cell-style="headerCellStyle">
            <el-table-column label="场景" width="100"><template slot-scope="{ row }">{{ (row.scenarios || []).join(' / ') }}</template></el-table-column>
            <el-table-column label="对象" width="140" prop="objectName"></el-table-column>
            <el-table-column label="指标" min-width="180" prop="indicatorName"></el-table-column>
            <el-table-column label="公式族" min-width="210" prop="familyCode"></el-table-column>
            <el-table-column label="发布版本" width="90" align="center" prop="publishedCount"></el-table-column>
            <el-table-column label="核对" width="90" align="center">
              <template slot-scope="{ row }"><el-tag size="mini" :type="row.verified ? 'success' : 'warning'">{{ row.verified ? '已核对' : '未核对' }}</el-tag></template>
            </el-table-column>
            <el-table-column label="状态" width="100" align="center">
              <template slot-scope="{ row }"><el-tag size="mini" :type="coverageType(row.status)">{{ coverageLabel(row.status) }}</el-tag></template>
            </el-table-column>
          </el-table>
        </div>
      </div>
    </div>

    <el-drawer :visible.sync="detailVisible" size="700px" append-to-body :show-close="false" custom-class="formula-detail-drawer">
      <div v-if="selectedFamily" class="detail-content">
        <button class="detail-close" @click="detailVisible = false"><i class="el-icon-close"></i></button>
        <div class="detail-hero">
          <div class="detail-hero-top">
            <div class="detail-icon"><i class="el-icon-s-operation"></i></div>
            <div class="detail-heading">
              <div class="detail-name">{{ selectedFamily.name }}</div>
              <div class="detail-code">{{ selectedFamily.familyCode }}</div>
            </div>
            <el-tag size="small" :type="statusMeta(selectedFamily.status).type">{{ selectedFamily.status }}</el-tag>
          </div>
          <div class="detail-meta">
            <span><i class="el-icon-collection-tag"></i>{{ (selectedFamily.scenarioCodes || []).join(' / ') }}</span>
            <span><i class="el-icon-crop"></i>{{ selectedFamily.objectName }}</span>
            <span><i class="el-icon-data-line"></i>{{ selectedFamily.indicatorName }}</span>
            <span><i class="el-icon-user"></i>{{ selectedFamily.ownerDept }}</span>
          </div>
          <div class="detail-desc">{{ selectedFamily.description || '暂无说明' }}</div>
        </div>

        <section class="detail-section">
          <div class="detail-section-title"><i class="el-icon-time"></i>版本时序</div>
          <div class="version-list">
            <div v-for="v in selectedFamily.versions" :key="v.versionId" class="version-item" :class="['is-' + v.status, { 'is-active': currentDetailVersion && currentDetailVersion.versionId === v.versionId }]" @click="selectVersion(v)">
              <div class="version-head">
                <span class="version-code">{{ v.version }}</span>
                <el-tag size="mini" :type="statusMeta(v.status).type">{{ statusMeta(v.status).label }}</el-tag>
                <span class="version-meta">{{ formatDate(v.publishedAt || v.createdAt) }}</span>
              </div>
              <div class="version-expr">{{ v.executionMode === 'manual' ? '人工确认项' : v.expression || v.engineOperator || '—' }}</div>
              <div class="version-foot">{{ v.methodName }} · {{ execLabel(v.executionMode) }} · {{ v.output && v.output.unit }}</div>
            </div>
          </div>
        </section>

        <section v-if="currentDetailVersion" class="detail-section">
          <div class="detail-section-title"><i class="el-icon-document"></i>版本详情 <span class="section-hint">{{ currentDetailVersion.versionId }}</span></div>
          <div class="detail-grid">
            <div class="detail-field is-wide"><label>执行表达式</label><code class="detail-expr">{{ currentDetailVersion.expression || currentDetailVersion.engineOperator || '—' }}</code></div>
            <div class="detail-field"><label>输出单位</label><span>{{ currentDetailVersion.output && currentDetailVersion.output.unit || '—' }}</span></div>
            <div class="detail-field"><label>舍入规则</label><span>{{ currentDetailVersion.output && currentDetailVersion.output.precision }} 位 · {{ currentDetailVersion.output && currentDetailVersion.output.rounding }}</span></div>
            <div class="detail-field is-wide"><label>内容指纹</label><code class="hash-text">{{ currentDetailVersion.contentHash || '未发布' }}</code></div>
          </div>
        </section>

        <section v-if="currentDetailVersion && currentDetailVersion.variables.length" class="detail-section">
          <div class="detail-section-title"><i class="el-icon-set-up"></i>变量契约</div>
          <div class="contract-list">
            <div v-for="v in currentDetailVersion.variables" :key="v.symbol" class="contract-item">
              <code class="contract-symbol">{{ v.symbol }}</code>
              <span class="contract-name">{{ v.name }}</span>
              <span class="contract-unit">{{ v.unit }}</span>
              <el-tag size="mini" :type="v.required ? 'danger' : 'info'" effect="plain">{{ v.required ? '必填' : '可选' }}</el-tag>
            </div>
          </div>
        </section>

        <section v-if="currentDetailVersion && currentDetailVersion.standardRefs.length" class="detail-section">
          <div class="detail-section-title"><i class="el-icon-collection"></i>标准依据</div>
          <div class="std-ref-list">
            <div v-for="r in currentDetailVersion.standardRefs" :key="r.standardCode + r.clause" class="std-ref" :class="{ 'is-unverified': !r.verified }">
              <span class="std-ref-code">{{ r.standardCode }}</span>
              <span class="std-ref-clause">{{ r.clause }}</span>
              <el-tag size="mini" :type="r.verified ? 'success' : 'warning'">{{ r.verified ? '已核对' : '未核对' }}</el-tag>
            </div>
          </div>
        </section>

        <section class="detail-section">
          <div class="detail-section-title"><i class="el-icon-check"></i>校验结果</div>
          <div v-if="validation && validation.ok" class="check-ok"><i class="el-icon-circle-check"></i>全部阻断项通过</div>
          <div v-else-if="validation" class="check-issues">
            <div v-for="item in validation.items" :key="item.code + item.message" class="check-issue" :class="'is-' + item.level">
              <strong>{{ item.code }}</strong><span>{{ item.message }}</span>
            </div>
          </div>
          <div v-else class="muted">选择版本后运行校验</div>
        </section>

        <div class="detail-actions">
          <el-button size="small" @click="runValidation">校验</el-button>
          <el-button v-if="currentDetailVersion && currentDetailVersion.status === 'draft'" size="small" type="primary" @click="submitCurrent">提交审核</el-button>
          <el-button v-if="currentDetailVersion && currentDetailVersion.status === 'pending_review'" size="small" type="success" @click="approveCurrent">审核通过</el-button>
          <el-button v-if="currentDetailVersion && currentDetailVersion.status === 'published'" size="small" type="danger" plain @click="deprecateCurrent">停用</el-button>
        </div>
      </div>
    </el-drawer>

    <el-dialog title="新建公式族" :visible.sync="createVisible" width="620px" :close-on-click-modal="false">
      <el-form :model="createForm" label-width="110px" size="small">
        <el-form-item label="公式族编码" required><el-input v-model="createForm.familyCode" placeholder="CALC-PARK-ENERGY-INTENSITY"></el-input></el-form-item>
        <el-form-item label="名称" required><el-input v-model="createForm.name"></el-input></el-form-item>
        <el-form-item label="场景" required><el-select v-model="createForm.scenarioCode" style="width:100%"><el-option v-for="s in scenarios" :key="s" :label="s" :value="s"></el-option></el-select></el-form-item>
        <el-form-item label="边界" required><el-input v-model="createForm.boundaryType" placeholder="B-PARK-ADMIN"></el-input></el-form-item>
        <el-form-item label="对象编码" required><el-input v-model="createForm.objectCode"></el-input></el-form-item>
        <el-form-item label="对象名称" required><el-input v-model="createForm.objectName"></el-input></el-form-item>
        <el-form-item label="指标编码" required><el-input v-model="createForm.indicatorCode"></el-input></el-form-item>
        <el-form-item label="指标名称" required><el-input v-model="createForm.indicatorName"></el-input></el-form-item>
        <el-form-item label="公式类型"><el-select v-model="createForm.formulaKind" style="width:100%"><el-option v-for="(label, key) in kinds" :key="key" :label="label" :value="key"></el-option></el-select></el-form-item>
        <el-form-item label="产品层级"><el-select v-model="createForm.layer" clearable style="width:100%"><el-option label="流级" value="flow"></el-option><el-option label="过程级" value="process"></el-option><el-option label="产品级" value="product"></el-option></el-select></el-form-item>
      </el-form>
      <div slot="footer"><el-button @click="createVisible = false">取消</el-button><el-button type="primary" @click="createFamily">保存草稿</el-button></div>
    </el-dialog>

    <el-dialog title="新建修订版本" :visible.sync="revisionVisible" width="620px" :close-on-click-modal="false">
      <el-form :model="revisionForm" label-width="110px" size="small">
        <el-form-item label="版本号" required><el-input v-model="revisionForm.version" placeholder="v1.1"></el-input></el-form-item>
        <el-form-item label="方法编码"><el-input v-model="revisionForm.methodCode"></el-input></el-form-item>
        <el-form-item label="方法名称"><el-input v-model="revisionForm.methodName"></el-input></el-form-item>
        <el-form-item label="执行方式"><el-select v-model="revisionForm.executionMode" style="width:100%"><el-option label="受控表达式" value="expression"></el-option><el-option label="引擎算子" value="engine"></el-option><el-option label="人工确认" value="manual"></el-option></el-select></el-form-item>
        <el-form-item label="表达式"><el-input type="textarea" :rows="2" v-model="revisionForm.expression"></el-input></el-form-item>
        <el-form-item label="输出单位"><el-input v-model="revisionForm.outputUnit"></el-input></el-form-item>
        <el-form-item label="变更说明"><el-input type="textarea" :rows="2" v-model="revisionForm.changeNote"></el-input></el-form-item>
      </el-form>
      <div slot="footer"><el-button @click="revisionVisible = false">取消</el-button><el-button type="primary" @click="createRevision">保存草稿</el-button></div>
    </el-dialog>
  </div>
</template>

<script>
import { formulaDesignStore } from '../data/formulaDesignStore'
import { statusMeta, kindLabel, layerLabel, execLabel, buildCatalog, formatDate, standardSummary, verifiedSummary, FORMULA_KIND } from '../data/formulaProduction'

export default {
  name: 'FormulaLibraryProduction',
  data() {
    return {
      loading: false,
      families: [],
      versions: [],
      coverageRows: [],
      activeTab: 'catalog',
      tabs: [
        { key: 'catalog', label: '公式目录', icon: 'el-icon-guide' },
        { key: 'coverage', label: '覆盖矩阵', icon: 'el-icon-s-grid' }
      ],
      catalogSearch: '',
      keyword: '',
      filterStatus: '',
      selectedFamily: null,
      currentDetailVersion: null,
      validation: null,
      detailVisible: false,
      createVisible: false,
      revisionVisible: false,
      createForm: {},
      revisionForm: {},
      scenarios: ['PCF', 'PEF', 'ORG', 'BJ', 'PARK', 'ZCF', 'GF', 'REPORT'],
      kinds: FORMULA_KIND,
      statusOptions: [
        { value: 'draft', label: '草稿' },
        { value: 'pending_review', label: '待审核' },
        { value: 'published', label: '已发布' },
        { value: 'deprecated', label: '已停用' },
        { value: 'superseded', label: '已替代' }
      ],
      headerCellStyle: { background: '#f8fafc', color: '#0f172a', fontWeight: 600, textAlign: 'center' }
    }
  },
  computed: {
    catalogTree() {
      const tree = buildCatalog(this.families).map(s => ({
        key: 'scenario:' + s.code,
        label: s.code,
        icon: 'el-icon-office-building',
        count: s.objects.reduce((n, o) => n + o.indicators.length, 0),
        children: s.objects.map(o => ({
          key: 'object:' + s.code + ':' + o.code,
          label: o.name,
          icon: 'el-icon-crop',
          count: o.indicators.length,
          children: o.indicators.map(i => ({
            key: 'indicator:' + s.code + ':' + o.code + ':' + i.code,
            label: i.name,
            icon: 'el-icon-data-line',
            families: i.families
          }))
        }))
      }))
      return [{ key: 'all', label: '全部公式族', icon: 'el-icon-menu', children: tree }]
    },
    filteredFamilies() {
      let rows = this.families
      if (this._catalogFilter) rows = rows.filter(this._catalogFilter)
      if (this.filterStatus) rows = rows.filter(f => (f.versions || []).some(v => v.status === this.filterStatus))
      return rows
    },
    statusCount() {
      const c = { draft: 0, pending_review: 0, published: 0, deprecated: 0, superseded: 0 }
      this.versions.forEach(v => { if (c[v.status] !== undefined) c[v.status]++ })
      return c
    },
    coverageStats() {
      const c = { covered: 0, unpublished: 0, unverified: 0 }
      this.coverageRows.forEach(r => { if (c[r.status] !== undefined) c[r.status]++ })
      return c
    },
    coverageGap() {
      return this.coverageRows.filter(r => r.status !== 'covered').length
    }
  },
  mounted() { this.loadAll() },
  methods: {
    statusMeta, kindLabel, layerLabel, execLabel, formatDate, standardSummary, verifiedSummary,
    async loadAll() {
      this.loading = true
      try {
        const families = formulaDesignStore.listFamilies({})
        const coverage = formulaDesignStore.coverage()
        const details = families
        this.families = details.map(f => Object.assign({}, f, {
          currentVersion: (f.versions || []).find(v => v.status === 'published') || (f.versions || [])[0] || null
        }))
        this.versions = this.families.flatMap(f => f.versions || [])
        this.coverageRows = coverage || []
        if (this.selectedFamily) {
          this.selectedFamily = this.families.find(f => f.familyCode === this.selectedFamily.familyCode) || null
          const currentId = this.currentDetailVersion && this.currentDetailVersion.versionId
          this.currentDetailVersion = this.selectedFamily ? (this.selectedFamily.versions.find(v => v.versionId === currentId) || this.selectedFamily.versions[0]) : null
        }
      } catch (e) {
        this.$message.error(e.message || '公式库加载失败')
      } finally {
        this.loading = false
      }
    },
    async loadFamilies() {
      try {
        const details = formulaDesignStore.listFamilies({ keyword: this.keyword })
        this.families = details.map(f => Object.assign({}, f, {
          currentVersion: (f.versions || []).find(v => v.status === 'published') || (f.versions || [])[0] || null
        }))
        this.versions = this.families.flatMap(f => f.versions || [])
      } catch (e) {
        this.$message.error(e.message || '公式族查询失败')
      }
    },
    resetFilters() {
      this.keyword = ''
      this.filterStatus = ''
      this._catalogFilter = null
      this.loadFamilies()
    },
    resetDesign() {
      this.$confirm('重置后将恢复设计版初始公式数据，当前本地修改会丢失。是否继续？', '重置设计数据', { type: 'warning' })
        .then(() => {
          formulaDesignStore.resetDesignData()
          this.detailVisible = false
          this.selectedFamily = null
          this.currentDetailVersion = null
          this.validation = null
          this.loadAll()
          this.$message.success('设计数据已重置')
        })
        .catch(() => {})
    },
    filterCatalog(value, data) {
      if (!value) return true
      return String(data.label || '').includes(value)
    },
    filterTree(value) {
      if (this.$refs.catalogTree) this.$refs.catalogTree.filter(value)
    },
    onCatalogClick(data) {
      if (!data.families) {
        this._catalogFilter = null
        return
      }
      const codes = new Set(data.families.map(f => f.familyCode))
      this._catalogFilter = f => codes.has(f.familyCode)
    },
    selectFamily(row) {
      this.selectedFamily = row
      this.currentDetailVersion = this.currentVersion(row) || null
      this.validation = null
      this.detailVisible = true
    },
    selectVersion(v) {
      this.currentDetailVersion = v
      this.validation = null
    },
    async runValidation() {
      if (!this.currentDetailVersion) return
      try {
        this.validation = formulaDesignStore.validateVersion(this.currentDetailVersion.versionId)
      } catch (e) {
        this.$message.error(e.message || '校验失败')
      }
    },
    async submitCurrent() {
      try {
        formulaDesignStore.transition(this.currentDetailVersion.versionId, 'pending_review', '提交审核')
        this.$message.success('已提交审核')
        await this.loadAll()
      } catch (e) {
        this.$message.error(e.message || '提交失败')
      }
    },
    async approveCurrent() {
      try {
        formulaDesignStore.transition(this.currentDetailVersion.versionId, 'published', '审核通过')
        this.$message.success('审核通过')
        await this.loadAll()
      } catch (e) {
        this.$message.error(e.message || '审核失败')
      }
    },
    async deprecateCurrent() {
      try {
        formulaDesignStore.transition(this.currentDetailVersion.versionId, 'deprecated', '停用')
        this.$message.success('已停用')
        await this.loadAll()
      } catch (e) {
        this.$message.error(e.message || '停用失败')
      }
    },
    openCreate() {
      this.createForm = { formulaKind: 'indicator', scenarioCode: 'PARK' }
      this.createVisible = true
    },
    async createFamily() {
      try {
        const f = formulaDesignStore.createFamily({
          familyCode: this.createForm.familyCode,
          name: this.createForm.name,
          scenarioCodes: [this.createForm.scenarioCode],
          boundaryTypes: [this.createForm.boundaryType],
          objectCode: this.createForm.objectCode,
          objectName: this.createForm.objectName,
          indicatorCode: this.createForm.indicatorCode,
          indicatorName: this.createForm.indicatorName,
          formulaKind: this.createForm.formulaKind,
          layer: this.createForm.layer || null
        })
        this.createVisible = false
        this.$message.success('公式族已创建')
        await this.loadAll()
        this.selectFamily(this.families.find(x => x.familyCode === f.familyCode))
      } catch (e) {
        this.$message.error(e.message || '创建失败')
      }
    },
    newRevision(family) {
      const current = family.versions && family.versions[0]
      this.selectedFamily = family
      this.revisionForm = {
        familyCode: family.familyCode,
        version: this.nextVersion(family),
        methodCode: current && current.methodCode || 'METHOD-DEFAULT',
        methodName: current && current.methodName || '缺省方法',
        executionMode: current && current.executionMode || 'expression',
        expression: current && current.expression || '',
        outputUnit: current && current.output && current.output.unit || '',
        changeNote: '新建修订版本'
      }
      this.revisionVisible = true
    },
    async createRevision() {
      try {
        const f = this.selectedFamily
        const current = (f.versions || [])[0] || {}
        formulaDesignStore.createVersion({
          familyCode: f.familyCode,
          version: this.revisionForm.version,
          methodCode: this.revisionForm.methodCode,
          methodName: this.revisionForm.methodName,
          status: 'draft',
          executionMode: this.revisionForm.executionMode,
          expression: this.revisionForm.expression,
          output: { unit: this.revisionForm.outputUnit, dimension: this.revisionForm.outputUnit, precision: 6, rounding: 'half_up' },
          changeNote: this.revisionForm.changeNote,
          variables: (current.variables || []).map(v => Object.assign({}, v)),
          standardRefs: (current.standardRefs || []).map(r => Object.assign({}, r, { verified: false }))
        })
        this.revisionVisible = false
        this.$message.success('修订草稿已创建')
        await this.loadAll()
        this.selectFamily(this.families.find(x => x.familyCode === f.familyCode))
      } catch (e) {
        this.$message.error(e.message || '创建修订失败')
      }
    },
    currentVersion(family) {
      const versions = (family && family.versions) || []
      return versions.find(v => v.status === 'published') || versions.find(v => v.status === 'pending_review') || versions[0] || null
    },
    nextVersion(family) {
      const versions = (family && family.versions) || []
      const nums = versions.map(v => String(v.version || '').replace(/^v/, '').split('.').map(Number))
      const maxMinor = nums.reduce((m, parts) => {
        if (!Number.isFinite(parts[0])) return m
        return Math.max(m, Number.isFinite(parts[1]) ? parts[1] : 0)
      }, 0)
      return 'v1.' + (maxMinor + 1)
    },
    openCoverage() { this.activeTab = 'coverage' },
    coverageType(status) {
      return status === 'covered' ? 'success' : status === 'unverified' ? 'warning' : 'info'
    },
    coverageLabel(status) {
      return status === 'covered' ? '已覆盖' : status === 'unverified' ? '未核对' : '未发布'
    }
  }
}
</script>

<style scoped>
.formula-production-page { height: 100%; display: flex; flex-direction: column; overflow: hidden; }
.page-header { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 0 0 10px; margin-bottom: 10px; border-bottom: 1px solid #edf1f7; flex-shrink: 0; }
.page-title { margin: 0; font-size: 18px; font-weight: 600; color: #0f172a; display: flex; align-items: center; gap: 6px; }
.page-title i { color: #0067fe; }
.page-desc { margin-top: 4px; font-size: 12px; color: #94a3b8; }
.header-right { display: flex; gap: 8px; }
.overview-bar { display: flex; gap: 10px; padding: 0 0 10px; flex-shrink: 0; }
.ov-item { flex: 1; padding: 10px 12px; border: 1px solid #edf1f7; border-radius: 7px; background: #fbfcfe; }
.ov-item.is-ok { border-left: 3px solid #67c23a; }
.ov-item.is-warn { border-left: 3px solid #e6a23c; }
.ov-item.is-danger { border-left: 3px solid #f56c6c; cursor: pointer; }
.ov-num { font-size: 20px; font-weight: 700; color: #1e293b; }
.ov-label { margin-top: 2px; font-size: 12px; color: #64748b; }
.view-tabs { display: flex; gap: 6px; padding-bottom: 8px; flex-shrink: 0; }
.view-tab { display: flex; align-items: center; gap: 5px; padding: 6px 12px; border: 1px solid #e6ebf2; border-radius: 6px; background: #fff; color: #64748b; font-size: 13px; cursor: pointer; }
.view-tab.is-active { border-color: #a9d0ff; background: #f0f7ff; color: #0067fe; }
.main-body { display: flex; flex: 1; min-height: 0; gap: 10px; }
.catalog-pane { width: 250px; display: flex; flex-direction: column; gap: 8px; padding: 10px; border: 1px solid #e6ebf2; border-radius: 6px; background: #fff; flex-shrink: 0; }
.pane-title { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; color: #334155; }
.pane-title i { color: #0067fe; }
.tree-scroll { flex: 1; min-height: 0; overflow: auto; }
.tree-node { display: flex; align-items: center; gap: 5px; min-width: 0; font-size: 12px; }
.tree-node i { color: #7aa7e8; }
.tree-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tree-count { margin-left: auto; padding: 0 5px; border-radius: 8px; background: #eef4ff; color: #0067fe; font-size: 10px; }
.list-pane { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px; }
.toolbar { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.table-wrapper { flex: 1; min-height: 0; display: flex; flex-direction: column; overflow: hidden; border: 1px solid #e6ebf2; border-radius: 6px; background: #fff; }
.table-title-bar { display: flex; align-items: center; gap: 10px; padding: 8px 12px; border-bottom: 1px solid #edf1f7; }
.table-title-text { font-size: 14px; font-weight: 600; color: #0f172a; }
.table-title-count { font-size: 12px; color: #94a3b8; }
.table-scroll { flex: 1; min-height: 0; overflow: auto; padding: 4px; }
.fam-name { font-weight: 600; color: #0f172a; }
.fam-code { margin-top: 2px; font-family: monospace; font-size: 11px; color: #94a3b8; }
.biz-line { display: flex; align-items: center; gap: 5px; font-size: 12px; color: #334155; }
.biz-sub { margin-top: 3px; font-size: 11px; color: #94a3b8; }
.version-code { margin-right: 6px; font-family: monospace; font-size: 12px; color: #334155; }
.std-text { font-size: 12px; color: #334155; }
.std-sub { margin-top: 3px; font-size: 11px; color: #67c23a; }
.std-sub.is-warn { color: #e6a23c; }
.muted { color: #94a3b8; font-size: 12px; }
.coverage-body { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 10px; }
.cov-summary { display: flex; gap: 10px; flex-shrink: 0; }
.cov-card { flex: 1; padding: 11px 14px; border: 1px solid #edf1f7; border-left: 3px solid #c8d3e1; border-radius: 7px; background: #fbfcfe; }
.cov-card.is-covered { border-left-color: #67c23a; }
.cov-card.is-unpublished { border-left-color: #909399; }
.cov-card.is-unverified { border-left-color: #e6a23c; }
.cov-card-num { font-size: 20px; font-weight: 700; color: #1e293b; }
.cov-card-label { font-size: 12px; color: #64748b; }
.formula-detail-drawer >>> .el-drawer__header { display: none; }
.formula-detail-drawer >>> .el-drawer__body { height: 100%; overflow: auto; padding: 0; }
.detail-content { position: relative; padding: 20px 22px 30px; }
.detail-close { position: absolute; right: 14px; top: 14px; z-index: 2; width: 30px; height: 30px; border: 1px solid #e3eaf3; border-radius: 50%; background: #fff; color: #708198; cursor: pointer; }
.detail-hero { padding: 18px 48px 18px 18px; border: 1px solid #d9e9ff; border-radius: 10px; background: linear-gradient(135deg,#f0f7ff,#f8fbff); }
.detail-hero-top { display: flex; align-items: flex-start; gap: 10px; }
.detail-icon { width: 36px; height: 36px; display: flex; align-items: center; justify-content: center; border-radius: 9px; background: #fff; color: #0067fe; }
.detail-heading { flex: 1; }
.detail-name { font-size: 16px; font-weight: 600; color: #1e293b; }
.detail-code { margin-top: 3px; font-family: monospace; font-size: 11px; color: #7c8ca3; }
.detail-meta { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 14px; padding-top: 10px; border-top: 1px solid rgba(0,103,254,.1); font-size: 12px; color: #52637a; }
.detail-desc { margin-top: 10px; font-size: 12px; line-height: 1.7; color: #475569; }
.detail-section { margin-top: 20px; }
.detail-section-title { display: flex; align-items: center; gap: 6px; margin-bottom: 10px; font-size: 14px; font-weight: 600; color: #334155; }
.detail-section-title i { color: #0067fe; }
.section-hint { margin-left: auto; font-family: monospace; font-size: 10px; font-weight: 400; color: #94a3b8; }
.version-list { display: flex; flex-direction: column; gap: 7px; }
.version-item { padding: 9px 11px; border: 1px solid #edf1f7; border-radius: 7px; background: #fbfcfe; cursor: pointer; }
.version-item.is-active { border-color: #0067fe; background: #f0f7ff; }
.version-head { display: flex; align-items: center; gap: 7px; }
.version-meta { margin-left: auto; font-size: 11px; color: #94a3b8; }
.version-expr { margin-top: 5px; font-family: monospace; font-size: 12px; color: #b88230; }
.version-foot { margin-top: 4px; font-size: 11px; color: #94a3b8; }
.detail-grid { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 1px; overflow: hidden; border: 1px solid #edf1f7; border-radius: 8px; background: #edf1f7; }
.detail-field { min-height: 52px; padding: 10px 12px; background: #fff; }
.detail-field.is-wide { grid-column: 1 / -1; }
.detail-field label { display: block; margin-bottom: 5px; font-size: 11px; color: #94a3b8; }
.detail-field > span { font-size: 13px; color: #334155; }
.detail-expr { font-family: monospace; font-size: 13px; color: #0f172a; }
.hash-text { font-family: monospace; font-size: 11px; color: #64748b; word-break: break-all; }
.contract-list, .std-ref-list { display: flex; flex-direction: column; gap: 6px; }
.contract-item, .std-ref { display: flex; align-items: center; gap: 8px; padding: 7px 9px; border: 1px solid #edf1f7; border-radius: 6px; background: #fbfcfe; }
.contract-symbol { min-width: 70px; font-family: monospace; font-weight: 700; color: #e6a23c; }
.contract-name { flex: 1; font-size: 12px; color: #334155; }
.contract-unit { font-family: monospace; font-size: 11px; color: #64748b; }
.std-ref.is-unverified { background: #fffaf0; border-color: #f5e2c0; }
.std-ref-code { min-width: 170px; font-size: 12px; color: #0067fe; }
.std-ref-clause { flex: 1; font-size: 12px; color: #64748b; }
.check-ok { padding: 9px 11px; border: 1px solid #d9f0c8; border-radius: 6px; background: #f6fdf2; color: #52a338; font-size: 12px; }
.check-issues { display: flex; flex-direction: column; gap: 5px; }
.check-issue { display: flex; gap: 8px; padding: 8px 10px; border-radius: 6px; font-size: 12px; }
.check-issue.is-block { background: #fff2f0; border: 1px solid #ffd8d2; color: #c53030; }
.check-issue.is-warn { background: #fffaf0; border: 1px solid #f5e2c0; color: #b88230; }
.detail-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 22px; padding-top: 14px; border-top: 1px solid #edf1f7; }
.tree-scroll::-webkit-scrollbar, .table-scroll::-webkit-scrollbar, .formula-detail-drawer >>> .el-drawer__body::-webkit-scrollbar { width: 10px; height: 10px; }
.tree-scroll::-webkit-scrollbar-thumb, .table-scroll::-webkit-scrollbar-thumb { background: #c8d0dc; border-radius: 5px; border: 2px solid #f5f7fa; }
</style>
