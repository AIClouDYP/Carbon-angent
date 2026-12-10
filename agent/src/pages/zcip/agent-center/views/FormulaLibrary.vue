<template>
  <div class="resource-library-page formula-library-page">
    <!-- 页头 -->
    <div class="page-header">
      <div class="header-left">
        <h2 class="page-title"><i class="el-icon-s-operation"></i> 核算公式库</h2>
      </div>
    </div>

    <!-- 搜索栏 -->
    <div class="toolbar">
      <el-input placeholder="搜索公式名称、编号..." prefix-icon="el-icon-search" size="small" v-model="searchText" clearable style="width: 220px;"></el-input>
      <el-select v-model="filterObject" placeholder="核算对象" size="small" clearable filterable style="width: 160px; margin-left: 8px;">
        <el-option v-for="o in objectOptions" :key="o" :label="o" :value="o"></el-option>
      </el-select>
      <el-select v-model="filterStatus" placeholder="状态" size="small" clearable style="width: 100px; margin-left: 8px;">
        <el-option label="启用" value="启用"></el-option>
        <el-option label="停用" value="停用"></el-option>
      </el-select>
    </div>

    <!-- 公式列表表格 -->
    <div class="table-wrapper">
      <div class="table-title-bar">
        <span class="table-title-text">公式列表</span>
        <span class="table-title-count">共 {{ filteredFormulas.length }} 条</span>
        <div class="table-title-actions">
          <el-button type="primary" size="small" icon="el-icon-plus" style="margin-left: auto;" @click="openAdd">新增公式</el-button>
        </div>
      </div>
      <div class="table-scroll" ref="formulaTableBox">
        <el-table :data="pagedFormulas" border stripe size="small" style="width: 100%;" class="formula-table" :max-height="tableHeight ? tableHeight + 'px' : undefined" :header-cell-style="headerCellStyle">
          <el-table-column type="index" label="序号" width="55" align="center"></el-table-column>
          <el-table-column label="编号" prop="id" width="90" align="center">
            <template slot-scope="{ row }">
              <span style="font-family: monospace; font-size: 13px; color: #909399;">{{ row.id }}</span>
            </template>
          </el-table-column>
          <el-table-column label="核算对象" prop="calcObject" width="140">
            <template slot-scope="{ row }">
              <el-tag size="mini" type="info">{{ row.calcObject }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="核算指标（输出）" min-width="160">
            <template slot-scope="{ row }">
              <span style="font-weight: 600; color: var(--text-primary);">{{ row.indicator }}</span>
              <span style="font-size: 13px; color: var(--text-muted); margin-left: 4px;">({{ row.indicatorUnit }})</span>
            </template>
          </el-table-column>
          <el-table-column label="计算公式" prop="formula" min-width="220" show-overflow-tooltip>
            <template slot-scope="{ row }">
              <code class="formula-code">{{ row.formula }}</code>
            </template>
          </el-table-column>
          <el-table-column label="输入参数" width="80" align="center">
            <template slot-scope="{ row }">
              <el-badge :value="row.params ? row.params.length : 0" type="primary"></el-badge>
            </template>
          </el-table-column>
          <el-table-column label="来源标准" min-width="180">
            <template slot-scope="{ row }">
              <div v-if="row.standardRefs && row.standardRefs.length" class="std-cell">
                <el-tooltip
                  v-for="ref in row.standardRefs.slice(0, 2)"
                  :key="ref.code"
                  :content="standardTooltip(ref)"
                  placement="top"
                  :open-delay="200"
                >
                  <span class="std-chip" :class="{ 'is-pending': ref.pendingImport }" @click.stop="gotoStandard(ref)">
                    {{ ref.code }}
                    <i v-if="ref.pendingImport" class="el-icon-warning-outline"></i>
                  </span>
                </el-tooltip>
                <el-tooltip v-if="row.standardRefs.length > 2" :content="standardTooltip(row.standardRefs[2])" placement="top">
                  <span class="std-more">+{{ row.standardRefs.length - 2 }}</span>
                </el-tooltip>
              </div>
              <span v-else class="std-empty">未关联</span>
              <span v-if="row.sourceBatch" class="source-batch">{{ row.sourceBatch }}</span>
            </template>
          </el-table-column>
          <el-table-column label="版本" prop="version" width="60" align="center"></el-table-column>
          <el-table-column label="状态" prop="status" width="60" align="center">
            <template slot-scope="{ row }">
              <el-tag size="mini" :type="row.status === '启用' ? 'success' : 'info'">{{ row.status }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" align="center">
            <template slot-scope="{ row }">
              <el-button type="text" size="mini" class="btn-op" @click="viewDetail(row)">查看</el-button>
              <el-button type="text" size="mini" class="btn-op" @click="editFormula(row)">编辑</el-button>
              <el-button type="text" size="mini" class="btn-op btn-danger" @click="deleteFormula(row)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
      <div class="pagination-bar">
        <el-pagination background layout="total, sizes, prev, pager, next, jumper" :total="filteredFormulas.length" :page-sizes="[10, 20, 50]" :page-size="pageSize" :current-page="currentPage" @size-change="handleSizeChange" @current-change="handlePageChange"></el-pagination>
      </div>
    </div>

    <!-- 详情抽屉（版式对齐 EnterpriseFactorLibrary / SkillManagement 的详情抽屉） -->
    <el-drawer :visible.sync="detailVisible" size="520px" append-to-body :show-close="false" custom-class="formula-detail-drawer">
      <div v-if="currentFormula" class="detail-content">
        <button class="detail-close" type="button" aria-label="关闭" @click="detailVisible = false"><i class="el-icon-close"></i></button>

        <!-- 头部信息块 -->
        <div class="detail-hero">
          <div class="detail-hero-top">
            <div class="detail-icon"><i class="el-icon-cpu"></i></div>
            <div class="detail-heading">
              <div class="detail-name">{{ currentFormula.indicator }}</div>
              <div class="detail-code">{{ currentFormula.id }}</div>
            </div>
            <el-tag size="small" effect="dark" :type="currentFormula.status === '启用' ? 'success' : 'info'">{{ currentFormula.status }}</el-tag>
          </div>
          <div class="detail-value-row">
            <code class="detail-formula">{{ currentFormula.formula }}</code>
            <span class="detail-unit">{{ currentFormula.indicatorUnit || '—' }}</span>
          </div>
          <div class="detail-hero-meta">
            <span><i class="el-icon-collection-tag"></i>{{ currentFormula.calcObject }}</span>
            <span v-if="currentFormula.resolveMode === 'engine'"><i class="el-icon-cpu"></i>引擎计算</span>
            <span><i class="el-icon-price-tag"></i>{{ currentFormula.version }}</span>
          </div>
        </div>

        <div v-if="currentFormula.supersededBy" class="detail-note is-expired">
          <i class="el-icon-warning-outline"></i>
          <span>该公式已被 {{ currentFormula.supersededBy }} 取代，仅作历史快照保留，新算例不应再取用。</span>
        </div>

        <!-- 基本信息 -->
        <section class="detail-section">
          <div class="detail-section-title"><i class="el-icon-document"></i>基本信息</div>
          <div class="detail-grid">
            <div class="detail-field"><label>核算指标（输出）</label><span>{{ currentFormula.indicator }}</span></div>
            <div class="detail-field"><label>输出单位</label><span>{{ currentFormula.indicatorUnit || '—' }}</span></div>
            <div class="detail-field is-wide">
              <label>关联标准</label>
              <div v-if="currentFormula.standardRefs && currentFormula.standardRefs.length" class="std-ref-list">
                <div
                  v-for="ref in currentFormula.standardRefs"
                  :key="ref.code"
                  class="std-ref"
                  :class="{ 'is-pending': ref.pendingImport }"
                  :title="ref.pendingImport ? '该标准尚未在政策标准库完成解析入库' : '查看标准详情'"
                  @click="gotoStandard(ref)"
                >
                  <span class="std-ref-code">{{ ref.code }}</span>
                  <span class="std-ref-clause">{{ ref.clause || '条款待补' }}</span>
                  <i v-if="ref.pendingImport" class="el-icon-warning-outline std-ref-flag"></i>
                  <i v-else class="el-icon-arrow-right std-ref-go"></i>
                </div>
              </div>
              <span v-else class="std-empty">未关联标准（视图层派生公式）</span>
            </div>
            <div class="detail-field"><label>版本号</label><span class="mono-value">{{ currentFormula.version }}</span></div>
            <div class="detail-field"><label>最近更新</label><span>{{ currentFormula.updateTime || '—' }}</span></div>
          </div>
        </section>

        <!-- 输入参数 -->
        <section class="detail-section" v-if="currentFormula.params && currentFormula.params.length">
          <div class="detail-section-title"><i class="el-icon-edit-outline"></i>输入参数<span class="detail-count">{{ currentFormula.params.length }}</span></div>
          <div class="param-list">
            <div v-for="p in currentFormula.params" :key="p.symbol" class="param-item">
              <div class="param-head">
                <code class="param-symbol">{{ p.symbol }}</code>
                <span class="param-meaning">{{ p.meaning }}</span>
              </div>
              <div class="param-foot">
                <span class="param-unit">{{ p.unit || '无量纲' }}</span>
                <span class="param-src">
                  <span class="param-src-label">来源</span>
                  <el-tag size="mini" :type="sourceTagType(p.source)" effect="light">{{ p.source || '未标注' }}</el-tag>
                </span>
              </div>
            </div>
          </div>
        </section>

        <!-- 量纲声明（产品类） -->
        <section class="detail-section" v-if="currentFormula.inputs && currentFormula.inputs.length">
          <div class="detail-section-title"><i class="el-icon-set-up"></i>量纲声明<span class="detail-count">{{ currentFormula.inputs.length }}</span></div>
          <div class="param-list">
            <div v-for="inp in currentFormula.inputs" :key="inp.symbol" class="param-item is-compact">
              <div class="param-head">
                <code class="param-symbol">{{ inp.symbol }}</code>
                <span class="param-meaning">{{ inp.dim || '—' }}</span>
              </div>
              <div class="param-foot">
                <span class="param-unit">{{ inp.unit || '无量纲' }}</span>
              </div>
            </div>
          </div>
        </section>

        <!-- 公式说明 -->
        <section class="detail-section" v-if="currentFormula.description">
          <div class="detail-section-title"><i class="el-icon-info"></i>公式说明</div>
          <div class="detail-quote">{{ currentFormula.description }}</div>
        </section>
      </div>
    </el-drawer>

    <!-- 新增/编辑对话框 -->
    <el-dialog :title="editMode ? '编辑公式' : '新增公式'" :visible.sync="editVisible" width="620px" append-to-body :close-on-click-modal="false">
      <el-form :model="editForm" label-width="110px" size="small">
        <el-form-item label="核算对象" required>
          <el-select v-model="editForm.calcObject" placeholder="选择或输入核算对象" filterable allow-create style="width: 100%;" @change="onObjectChange">
            <el-option v-for="o in presetObjects" :key="o" :label="o" :value="o"></el-option>
          </el-select>
          <div class="form-hint">核算对象的层级（流级 / 过程级 / 产品级）与编号段由对象自动确定，无需单独选择。</div>
        </el-form-item>
        <el-form-item label="核算指标" required>
          <el-input v-model="editForm.indicator" placeholder="输出指标名称，如：排放量、碳强度">
            <template slot="append">
              <el-input v-model="editForm.indicatorUnit" placeholder="单位" style="width: 90px;"></el-input>
            </template>
          </el-input>
        </el-form-item>
        <el-form-item label="计算公式" required>
          <el-input type="textarea" v-model="editForm.formula" :rows="2" placeholder="如：E = AD × EF × (1 - 氧化率)"></el-input>
        </el-form-item>
        <el-form-item label="关联标准">
          <el-select
            v-model="editForm.standardCodes"
            multiple
            filterable
            clearable
            allow-create
            default-first-option
            :loading="stdLoading"
            :no-data-text="stdLoadError || '标准库暂无数据，可直接输入标准编号回车创建'"
            placeholder="从政策标准库选择，可多选"
            style="width: 100%;"
          >
            <el-option
              v-for="s in standardOptions"
              :key="s.code"
              :label="s.code"
              :value="s.code"
            >
              <span class="std-opt-code">{{ s.code }}</span>
              <span class="std-opt-name">{{ s.name }}</span>
              <el-tag v-if="s.parseStatus !== 'effective'" size="mini" type="warning" effect="plain">未解析</el-tag>
            </el-option>
          </el-select>
          <div class="std-edit-hint">
            <span>标准来源：政策标准库（{{ standardOptions.length }} 条）{{ stdLoading ? '，加载中…' : '' }}</span>
            <span v-if="editForm.standardCodes.length > 1" class="std-edit-note">
              已选 {{ editForm.standardCodes.length }} 个标准，首个作为主标准（appliedStandard）
            </span>
          </div>
          <div v-if="editForm.standardCodes.length" class="std-edit-refs">
            <div v-for="code in editForm.standardCodes" :key="code" class="std-edit-ref">
              <span class="std-edit-ref-code">{{ code }}</span>
              <el-input
                v-model="editForm.standardClauses[code]"
                size="mini"
                placeholder="引用条款，如 第5.2.2.1条 公式（2）"
                style="flex: 1;"
              ></el-input>
            </div>
          </div>
        </el-form-item>
        <el-form-item label="版本号">
          <el-input v-model="editForm.version" placeholder="如 v1.0" style="width: 120px;"></el-input>
        </el-form-item>
        <el-form-item label="状态">
          <el-radio-group v-model="editForm.status">
            <el-radio label="启用">启用</el-radio>
            <el-radio label="停用">停用</el-radio>
          </el-radio-group>
        </el-form-item>

        <!-- 输入参数编辑 -->
        <el-form-item label="输入参数">
          <div class="params-editor">
            <div class="params-header">
              <span class="params-tip">参数符号 · 含义 · 单位 · 数据来源 · 取数层级</span>
              <el-button type="text" size="mini" icon="el-icon-plus" @click="addParam">添加参数</el-button>
            </div>
            <div class="params-list">
              <div class="param-row" v-for="(p, idx) in editForm.params" :key="idx">
                <el-input v-model="p.symbol" placeholder="符号" size="mini" style="width: 80px;"></el-input>
                <el-input v-model="p.meaning" placeholder="含义" size="mini" style="flex: 1;"></el-input>
                <el-input v-model="p.unit" placeholder="单位" size="mini" style="width: 70px;"></el-input>
                <el-select v-model="p.source" placeholder="来源" size="mini" filterable allow-create style="width: 130px;">
                  <el-option label="数据采集" value="数据采集"></el-option>
                  <el-option label="排放因子库" value="排放因子库"></el-option>
                  <el-option label="电碳因子库" value="电碳因子库"></el-option>
                  <el-option label="标准默认值" value="标准默认值"></el-option>
                  <el-option label="下级汇总" value="下级汇总"></el-option>
                  <el-option label="本对象指标" value="本对象指标"></el-option>
                  <el-option label="统计数据" value="统计数据"></el-option>
                  <el-option label="碳市场行情" value="碳市场行情"></el-option>
                  <el-option label="配额分配" value="配额分配"></el-option>
                  <el-option label="目标设定" value="目标设定"></el-option>
                  <el-option label="产品档案" value="产品档案"></el-option>
                  <el-option label="流级核算结果" value="流级核算结果"></el-option>
                  <el-option label="阶段级分配结果" value="阶段级分配结果"></el-option>
                  <el-option label="边界配置-用户输入" value="边界配置-用户输入"></el-option>
                  <el-option label="核算结果" value="核算结果"></el-option>
                </el-select>
                <el-button type="text" size="mini" icon="el-icon-delete" style="color: #F56C6C;" @click="removeParam(idx)"></el-button>
              </div>
              <div v-if="!editForm.params || editForm.params.length === 0" class="params-empty">
                暂无参数，点击"添加参数"
              </div>
            </div>
          </div>
        </el-form-item>

        <el-form-item label="公式说明">
          <el-input type="textarea" v-model="editForm.description" :rows="2" placeholder="公式用途、适用条件、注意事项等"></el-input>
        </el-form-item>
      </el-form>
      <div slot="footer">
        <el-button size="small" @click="editVisible = false">取消</el-button>
        <el-button type="primary" size="small" @click="saveFormula">保存</el-button>
      </div>
    </el-dialog>
  </div>
</template>

<script>
import { DEFAULT_FORMULAS } from '../data/formulaLibrary'
import { listStandards } from '@/api/standards'

// 已从种子中物理删除的历史公式 id：用于清理用户 localStorage 中的残留。
// 增删规则：只在 DEFAULT_FORMULAS 里删掉某条时，把它的 id 追加到这里；不要删这里的历史条目。
//   - FL-021 单位产品碳足迹（tCO₂e/t）：与 FL-P21 + FL-P22 重复定义，且单位口径（t vs kg）冲突，已删除
const RETIRED_FORMULA_IDS = ['FL-021']

export default {
  name: 'FormulaLibrary',
  data() {
    return {
      formulas: [],
      searchText: '',
      filterObject: '',
      filterStatus: '',
      tableHeight: 0,
      currentPage: 1,
      pageSize: 10,
      headerCellStyle: { background: 'var(--bg-hover, #f8fafc)', color: 'var(--text-primary, #0f172a)', fontWeight: 600, textAlign: 'center' },
      detailVisible: false,
      currentFormula: null,
      editVisible: false,
      editMode: false,
      // 政策标准库（listStandards）拉取的标准目录：关联标准下拉的唯一数据源
      standardOptions: [],
      stdLoading: false,
      stdLoadError: '',
      editForm: {
        id: '', layer: '', calcObject: '', indicator: '', indicatorUnit: '', formula: '',
        appliedStandard: '', standardCodes: [], standardClauses: {},
        version: 'v1.0', status: '启用', description: '',
        params: [], inputs: []
      },
      presetObjects: [
        '燃料燃烧源', '外购电力', '外购热力/蒸汽', '过程排放', '逃逸排放', '生物质燃烧源',
        '锅炉设施', '空压设施', '配电设施',
        '排放单元', '生产线', '后勤区',
        '范围汇总', '组织整体', '园区整体', '配额履约', '通用分析',
        '输入流', '输出流', '运输流', '产品流', '回收抵扣流', '分时分区电力', '单元过程', '产品'
      ]
    }
  },
  computed: {
    objectOptions() {
      return [...new Set(this.formulas.map(f => f.calcObject))]
    },
    filteredFormulas() {
      const rows = this.formulas.filter(f => {
        if (this.searchText && !f.indicator.includes(this.searchText) && !f.id.includes(this.searchText) && !f.calcObject.includes(this.searchText)) return false
        if (this.filterObject && f.calcObject !== this.filterObject) return false
        if (this.filterStatus && f.status !== this.filterStatus) return false
        return true
      })
      return rows
    },
    pagedFormulas() {
      const maxRows = this.maxRows
      let start = (this.currentPage - 1) * this.pageSize
      let end = start + this.pageSize
      if (maxRows > 0 && end > maxRows) {
        end = maxRows
        start = Math.max(0, end - this.pageSize)
      }
      return this.filteredFormulas.slice(start, end)
    },
    // 容器能完整容纳的行数：保证「每页能完整显示，不出现纵向滚动」，
    // 同时按最新一页模板的观感给出候选页长（至少 10 行）。
    maxRows() {
      const h = this.tableHeight
      if (!h) return 0
      const rowPx = 33 // small 尺寸行高
      const headPx = 40 // 表头
      return Math.max(this.pageSize, Math.floor((h - headPx) / rowPx) - 1)
    }
  },
  mounted() {
    this.loadData()
    this.loadStandards()
    this.bindTableAutoHeight()
  },
  activated() {
    this.$nextTick(this.refreshTableHeight)
  },
  beforeDestroy() {
    window.removeEventListener('resize', this.onTableResize)
    if (this._tableRaf) cancelAnimationFrame(this._tableRaf)
    if (this._tableObserver) {
      this._tableObserver.disconnect()
      this._tableObserver = null
    }
  },
  methods: {
    /* ---------------- 表格高度自适应 ----------------
       el-table 只有拿到像素值 max-height 才会让 body-wrapper 变成滚动容器；
       而本页按「每页行数」分页，行数固定时表格不该再出纵向滚动条：这里量出
       table-scroll 的可视高度，交给 max-height 绑定，并把页长收敛到能完整容纳的行数。 */
    bindTableAutoHeight() {
      if (!this._tableResizeBound) {
        this._tableResizeBound = true
        window.addEventListener('resize', this.onTableResize)
      }
      this.$nextTick(() => {
        this.refreshTableHeight()
        const box = this.$refs.formulaTableBox
        if (box && typeof ResizeObserver !== 'undefined' && !this._tableObserver) {
          this._tableObserver = new ResizeObserver(() => this.refreshTableHeight())
          this._tableObserver.observe(box)
        }
      })
    },
    onTableResize() {
      if (this._tableRaf) cancelAnimationFrame(this._tableRaf)
      this._tableRaf = requestAnimationFrame(() => this.refreshTableHeight())
    },
    refreshTableHeight() {
      const box = this.$refs.formulaTableBox
      if (!box) return
      // 减去 table-scroll 的上下 padding（4px + 0）并留 2px 余量，避免出现外层滚动条
      const h = Math.floor(box.clientHeight - 6)
      if (h > 160 && Math.abs(h - this.tableHeight) > 2) {
        this.tableHeight = h
        this.clampPage()
      }
    },
    clampPage() {
      const total = this.filteredFormulas.length
      if (!total) { this.currentPage = 1; return }
      const start = (this.currentPage - 1) * this.pageSize
      if (start >= total) this.currentPage = 1
    },
    loadData() {
      try {
        const saved = localStorage.getItem('cfp_formula_library')
        if (saved) {
          this.formulas = JSON.parse(saved)
        }
        if (!this.formulas || this.formulas.length === 0) {
          this.formulas = this.getDefaultFormulas()
          this.persist()
        } else {
          const defaults = this.getDefaultFormulas()
          // 退役清理：种子中已删除的公式（如 FL-021 被 FL-P22 取代后物理删除）同步从缓存移除。
          // 只删「内置种子里曾有过、当前已不在种子里」的 id，用户自建公式（id 不在退役名单）不受影响。
          const retired = new Set(RETIRED_FORMULA_IDS)
          const before = this.formulas.length
          this.formulas = this.formulas.filter(f => !(f && retired.has(f.id)))
          // 幂等补种：内置新增公式（如能源折标类 GB/T 2589）对已有缓存用户补齐，按 id 判重
          const existing = new Set(this.formulas.map(f => f.id))
          const pending = defaults.filter(f => !existing.has(f.id))
          if (pending.length) {
            this.formulas = this.formulas.concat(pending)
          }
          if (pending.length || this.formulas.length !== before) this.persist()
        }
      } catch (e) { /* ignore */ }
    },
    getDefaultFormulas() {
      return DEFAULT_FORMULAS.map(f => JSON.parse(JSON.stringify(f)))
    },
    persist() {
      try { localStorage.setItem('cfp_formula_library', JSON.stringify(this.formulas)) } catch (e) { /* ignore */ }
    },
    sourceTagType(source) {
      if (source === '下级汇总') return 'warning'
      if (source === '本对象指标') return 'success'
      if (source === '数据采集') return ''
      if (source === '排放因子库' || source === '电碳因子库') return 'info'
      return ''
    },
    // 层级由核算对象唯一确定，不再作为独立字段让用户选：对象 → 层级的唯一映射
    layerOfObject(obj) {
      if (!obj) return ''
      if (['输入流', '输出流', '运输流', '产品流', '回收抵扣流', '分时分区电力'].indexOf(obj) > -1) return 'flow'
      if (['单元过程', '单元过程库', '过程'].indexOf(obj) > -1) return 'process'
      if (['产品', '产品碳足迹', '产品指标'].indexOf(obj) > -1) return 'product'
      return ''
    },
    // 按推导出的层级生成下一个可用编号：流级 FL-P01~P10、过程级 FL-P11~P20、产品级 FL-P21~P29；
    // 非产品类沿用 FL-###。逐号取最小空缺，不复用已占号，也不会被 FL-P 干扰（旧实现 parseInt 会得到 NaN）。
    nextFormulaId(layer) {
      const segStart = { flow: 1, process: 11, product: 21 }
      const isProduct = layer === 'flow' || layer === 'process' || layer === 'product'
      const used = new Set(this.formulas.map(f => f.id))
      let n = isProduct ? segStart[layer] : 1
      for (let guard = 0; guard < 1000; guard += 1) {
        const id = isProduct
          ? 'FL-P' + String(n).padStart(2, '0')
          : 'FL-' + String(n).padStart(3, '0')
        if (!used.has(id)) return id
        n += 1
      }
      return isProduct ? 'FL-P' + String(n).padStart(2, '0') : 'FL-' + String(n).padStart(3, '0')
    },
    /* ---------------- 标准关联 ----------------
       契约：standardRefs 是真实关联（数组式，跨标准复用同一条公式），
       appliedStandard 只是它的展示因子（取首个标准编号）。两者同源于本页，
       不允许再各写各的，否则改一处另一处不同步。 */
    async loadStandards() {
      this.stdLoading = true
      this.stdLoadError = ''
      try {
        const res = await listStandards()
        const list = (res && res.data) || []
        this.standardOptions = list
          .filter(s => s && s.code)
          .map(s => ({
            code: s.code,
            name: s.name || '',
            version: s.version || '',
            parseStatus: s.parseStatus || 'pending'
          }))
          .sort((a, b) => a.code.localeCompare(b.code, 'zh'))
      } catch (e) {
        this.standardOptions = []
        this.stdLoadError = '标准库加载失败，可直接输入标准编号'
      } finally {
        this.stdLoading = false
      }
    },
    // 抽屉里单条标准引用的浮层说明
    standardTooltip(ref) {
      if (!ref) return ''
      if (ref.pendingImport) return ref.clause && ref.clause !== '待入库' ? ref.clause + '（标准待入库）' : '该标准尚未在政策标准库解析入库'
      return ref.clause || '条款待补'
    },
    // 穿透到政策标准库详情页（StandardsDetail 以 query.code + query.version 定位）
    gotoStandard(ref) {
      if (!ref || !ref.code || ref.pendingImport) return
      const hit = this.standardOptions.find(s => s.code === ref.code)
      if (!hit) {
        this.$message.info('「' + ref.code + '」不在当前标准库中，可能是历史引用或别名')
        return
      }
      this.$router.push({
        path: '/agent-center/apps/standards-library/detail',
        query: { code: hit.code, version: hit.version || '' }
      })
    },
    // 编辑表单 ← 行数据：standardRefs 拆成「编号数组 + 编号→条款」映射，供多选与逐条填条款
    applyStandardToForm(row) {
      const refs = (row && Array.isArray(row.standardRefs)) ? row.standardRefs : []
      this.editForm.standardCodes = refs.map(r => r.code).filter(Boolean)
      const clauses = {}
      refs.forEach(r => { if (r && r.code) clauses[r.code] = r.clause || '' })
      this.editForm.standardClauses = clauses
    },
    // 编辑表单 → 行数据：standardRefs 与 appliedStandard 同源重建
    buildStandardRefs(row) {
      const codes = Array.isArray(this.editForm.standardCodes) ? this.editForm.standardCodes : []
      const prevRefs = (row && Array.isArray(row.standardRefs)) ? row.standardRefs : []
      const refs = codes.filter(Boolean).map(code => {
        const prev = prevRefs.find(r => r && r.code === code) || {}
        const clause = this.editForm.standardClauses[code]
        return {
          code,
          clause: clause || prev.clause || '待入库',
          formulaCode: prev.formulaCode || '',
          verified: prev.verified || false,
          ...(prev.pendingImport || (!clause && !prev.clause) ? { pendingImport: true } : {})
        }
      })
      row.standardRefs = refs
      row.appliedStandard = refs.length ? refs[0].code : ''
    },
    viewDetail(row) {
      this.currentFormula = row
      this.detailVisible = true
    },
    openAdd() {
      this.editMode = false
      this.editForm = {
        id: '', calcObject: '', indicator: '', indicatorUnit: '', formula: '',
        appliedStandard: '', standardCodes: [], standardClauses: {},
        version: 'v1.0', status: '启用', description: '',
        params: [], inputs: []
      }
      this.editVisible = true
    },
    editFormula(row) {
      this.editMode = true
      this.editForm = {
        ...row,
        standardCodes: [],
        standardClauses: {},
        params: (row.params || []).map(p => ({ ...p })),
        inputs: (row.inputs || []).map(p => ({ ...p }))
      }
      this.applyStandardToForm(row)
      this.editVisible = true
    },
    addParam() {
      if (!this.editForm.params) this.editForm.params = []
      this.editForm.params.push({ symbol: '', meaning: '', unit: '', source: '' })
    },
    // 选定核算对象后，按对象自动带出层级口径提示（层级本身由对象推导，不落用户输入）
    onObjectChange(obj) {
      if (this.editMode || !obj) return
      const hint = {
        flow: '产品类流级公式：E = AD × EF。EF 分母量纲须与 AD 一致。',
        process: '过程级公式：分配系数分母须为过程内全部产品流（含主产品）。',
        product: '产品级公式：分子为各阶段承担量之和，分母为声明单位数量。'
      }[this.layerOfObject(obj)]
      if (hint && !this.editForm.description) this.editForm.description = hint
    },
    removeParam(idx) {
      this.editForm.params.splice(idx, 1)
    },
    saveFormula() {
      if (!this.editForm.calcObject || !this.editForm.indicator || !this.editForm.formula) {
        this.$message.warning('请填写核算对象、核算指标和计算公式')
        return
      }
      // 层级不落用户输入：保存时按核算对象重新推导，保证两者永不错位
      const derivedLayer = this.layerOfObject(this.editForm.calcObject)
      if (this.editMode) {
        const idx = this.formulas.findIndex(f => f.id === this.editForm.id)
        if (idx > -1) {
          const prev = this.formulas[idx]
          const next = { ...this.editForm }
          if (derivedLayer) next.layer = derivedLayer
          else delete next.layer
          // 标准关联同源重建；快照字段从行上带过来，避免被表单态覆盖
          this.buildStandardRefs(next)
          next.changelog = prev.changelog
          next.sourceBatch = prev.sourceBatch
          next.supersededBy = prev.supersededBy
          next.updateTime = new Date().toISOString().slice(0, 10)
          this.$set(this.formulas, idx, next)
        }
        this.persist()
        this.editVisible = false
        this.$message.success('公式已更新')
        return
      }
      const newId = this.nextFormulaId(derivedLayer)
      const row = {
        ...this.editForm,
        id: newId,
        updateTime: new Date().toISOString().slice(0, 10)
      }
      this.buildStandardRefs(row)
      if (derivedLayer) row.layer = derivedLayer
      this.formulas.push(row)
      this.persist()
      this.editVisible = false
      this.$message.success('公式已新增（编号 ' + newId + '）')
    },
    deleteFormula(row) {
      this.$confirm('确认删除公式「' + row.calcObject + ' · ' + row.indicator + '」？', '删除确认', { type: 'warning' }).then(() => {
        this.formulas = this.formulas.filter(f => f.id !== row.id)
        this.persist()
        this.$message.success('公式已删除')
      }).catch(() => {})
    },
    handleSizeChange(val) { this.pageSize = val; this.currentPage = 1 },
    handlePageChange(val) { this.currentPage = val }
  }
}
</script>

<style scoped>
.formula-library-page {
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
.page-title {
  font-size: 18px;
  font-weight: 600;
  color: var(--text-primary);
  margin: 0;
  display: flex;
  align-items: center;
  gap: 6px;
}
.page-title i { color: var(--primary); }
.page-desc {
  font-size: 13px;
  color: var(--text-muted);
  margin: 4px 0 0;
}
.stats-row {
  display: flex;
  gap: 12px;
  padding: 16px 0;
  flex-shrink: 0;
}
.stat-card {
  flex: 1;
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: 8px;
  padding: 14px 16px;
  display: flex;
  align-items: center;
  gap: 12px;
}
.stat-icon {
  width: 36px;
  height: 36px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
  flex-shrink: 0;
}
.stat-content { flex: 1; }
.stat-num {
  font-size: 20px;
  font-weight: 700;
  color: var(--text-primary);
  line-height: 1.2;
}
.stat-label {
  font-size: 13px;
  color: var(--text-muted);
  margin-top: 2px;
}
.toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  min-height: 32px;
  margin: 0 0 10px;
  padding: 0;
  flex-shrink: 0;
}
.btn-danger { color: var(--danger) !important; }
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
.table-scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 4px 4px 0 4px;
}
/* 表格：纵向滚动交给 el-table 自身（表头固定），max-height 由 JS 量成像素注入，
   这里不能再写 height/max-height:100%，否则与行内样式打架 → 没有滚动条 */
.formula-table {
  flex: 0 0 auto;
  min-height: 0;
}
/* 滚动条：加宽到 10px 并常显，避免 Chromium 默认 6px 细条在白色卡片里看不见 */
.formula-table >>> .el-table__body-wrapper::-webkit-scrollbar {
  width: 10px;
  height: 10px;
}
.formula-table >>> .el-table__body-wrapper::-webkit-scrollbar-track {
  background: #f5f7fa;
  border-radius: 5px;
}
.formula-table >>> .el-table__body-wrapper::-webkit-scrollbar-thumb {
  background: #c8d0dc;
  border-radius: 5px;
  border: 2px solid #f5f7fa;
}
.formula-table >>> .el-table__body-wrapper::-webkit-scrollbar-thumb:hover {
  background: #a8b4c4;
}
.formula-table >>> .el-table__body-wrapper::-webkit-scrollbar-corner {
  background: #f5f7fa;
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
.formula-code {
  font-family: 'Courier New', monospace;
  font-size: 13px;
  background: var(--bg-hover, #f5f7fa);
  padding: 2px 6px;
  border-radius: 3px;
  color: #E6A23C;
}
.source-batch {
  display: block;
  font-size: 13px;
  color: var(--text-muted, #a8abb2);
  margin-top: 2px;
}
/* ===== 关联标准：表格胶囊 + 抽屉引用行 + 编辑框多选 ===== */
.std-cell { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
.std-chip {
  display: inline-flex; align-items: center; gap: 2px;
  max-width: 150px; padding: 1px 7px;
  font-size: 12px; line-height: 18px; color: #0067FE;
  background: #f0f7ff; border: 1px solid #d9e9ff; border-radius: 10px;
  cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  transition: background .15s, border-color .15s;
}
.std-chip:hover { background: #e2f0ff; border-color: #a9d0ff; }
.std-chip.is-pending { color: #b88230; background: #fdf6ec; border-color: #faecd8; cursor: default; }
.std-more {
  display: inline-flex; align-items: center;
  padding: 1px 6px; font-size: 12px; line-height: 18px;
  color: #64748b; background: #f1f5f9; border-radius: 10px; cursor: default;
}
.std-empty { font-size: 13px; color: #c0c4cc; }

.std-ref-list { display: flex; flex-direction: column; gap: 6px; }
.std-ref {
  display: flex; align-items: center; gap: 8px;
  padding: 6px 8px; background: #fff;
  border: 1px solid #e8eef7; border-radius: 6px;
  cursor: pointer; transition: border-color .15s, background .15s;
}
.std-ref:hover { background: #f7fbff; border-color: #b9d8ff; }
.std-ref.is-pending { background: #fffaf0; border-color: #f5e2c0; cursor: default; }
.std-ref.is-pending:hover { background: #fffaf0; border-color: #f5e2c0; }
.std-ref-code {
  flex-shrink: 0; font-family: 'Exo 2', monospace; font-size: 12px;
  color: #0067FE; white-space: nowrap;
}
.std-ref.is-pending .std-ref-code { color: #b88230; }
.std-ref-clause { flex: 1; font-size: 12px; color: #64748b; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.std-ref-go, .std-ref-flag { flex-shrink: 0; font-size: 12px; color: #a8b6c9; }
.std-ref:hover .std-ref-go { color: #0067FE; }
.std-ref-flag { color: #E6A23C; }

.std-edit-hint {
  display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px;
  margin-top: 4px; font-size: 12px; line-height: 18px; color: #94a3b8;
}
.std-edit-note { color: #0067FE; }
.std-edit-refs {
  display: flex; flex-direction: column; gap: 6px;
  margin-top: 6px; padding: 8px; background: #f8fafc; border-radius: 6px;
}
.std-edit-ref { display: flex; align-items: center; gap: 8px; }
.std-edit-ref-code {
  flex-shrink: 0; width: 170px; font-family: 'Exo 2', monospace;
  font-size: 12px; color: #475569; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.std-opt-code { font-family: 'Exo 2', monospace; font-size: 12px; color: #334155; margin-right: 8px; }
.std-opt-name { font-size: 12px; color: #94a3b8; }
/* ===== 详情抽屉：版式对齐 EnterpriseFactorLibrary / SkillManagement ===== */
.formula-detail-drawer >>> .el-drawer__header {
  display: none;
}
.formula-detail-drawer >>> .el-drawer__body {
  height: 100%;
  overflow: auto;
  padding: 0;
}
.detail-content { position: relative; padding: 20px 20px 28px; }
.detail-close { position: absolute; top: 14px; right: 14px; z-index: 3; width: 30px; height: 30px; padding: 0; border: 1px solid #e3eaf3; border-radius: 50%; background: rgba(255,255,255,.92); color: #708198; font-size: 16px; line-height: 28px; text-align: center; cursor: pointer; transition: all .18s ease; box-shadow: 0 2px 6px rgba(15,23,42,.06); }
.detail-close:hover { border-color: #a8c7fa; color: #0067FE; background: #f5f9ff; box-shadow: 0 3px 9px rgba(0,103,254,.12); }
.detail-close:focus { outline: 2px solid rgba(0,103,254,.22); outline-offset: 2px; }
.detail-hero { margin-top: 4px; padding: 18px 48px 18px 18px; border-radius: 10px; background: linear-gradient(135deg, #f0f7ff 0%, #f8fbff 62%, #eef6ff 100%); border: 1px solid #d9e9ff; }
.detail-hero-top { display: flex; align-items: flex-start; gap: 11px; }
.detail-icon { width: 36px; height: 36px; flex: 0 0 36px; display: flex; align-items: center; justify-content: center; border-radius: 9px; background: #fff; color: #0067FE; box-shadow: 0 2px 6px rgba(0,103,254,.12); }
.detail-icon i { font-size: 20px; }
.detail-heading { flex: 1; min-width: 0; }
.detail-name { font-size: 16px; line-height: 1.45; font-weight: 600; color: #1e293b; word-break: break-word; }
.detail-code { margin-top: 3px; font-family: 'Exo 2', monospace; font-size: 12px; color: #7c8ca3; }
.detail-value-row { display: flex; align-items: baseline; gap: 10px; margin-top: 16px; flex-wrap: wrap; }
.detail-formula { font-family: 'Courier New', monospace; font-size: 15px; line-height: 1.5; font-weight: 700; color: #0f172a; letter-spacing: -.2px; word-break: break-word; }
.detail-unit { font-size: 13px; color: #64748b; }
.detail-hero-meta { display: flex; flex-wrap: wrap; gap: 14px; margin-top: 15px; padding-top: 12px; border-top: 1px solid rgba(0,103,254,.1); font-size: 12px; color: #52637a; }
.detail-hero-meta span { display: inline-flex; align-items: center; gap: 5px; }
.detail-hero-meta i { color: #7aa7e8; }
.detail-section { margin-top: 22px; }
.detail-section-title { display: flex; align-items: center; gap: 7px; margin-bottom: 11px; font-size: 14px; font-weight: 600; color: #334155; }
.detail-section-title i { color: #0067FE; }
.detail-count { margin-left: 2px; padding: 0 6px; border-radius: 8px; background: #eef4ff; font-size: 11px; font-weight: 500; color: #0067FE; }
.detail-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1px; overflow: hidden; border: 1px solid #edf1f7; border-radius: 8px; background: #edf1f7; }
.detail-field { min-height: 54px; padding: 10px 12px; background: #fff; }
.detail-field.is-wide { grid-column: 1 / -1; }
.detail-field label { display: block; margin-bottom: 5px; font-size: 11px; color: #94a3b8; }
.detail-field > span { display: block; font-size: 13px; line-height: 1.5; color: #334155; word-break: break-word; }
.detail-field .mono-value { font-family: 'Exo 2', monospace; font-size: 12px; color: #475569; }
.param-list { display: flex; flex-direction: column; gap: 8px; }
.param-item { padding: 10px 12px; border: 1px solid #edf1f7; border-radius: 8px; background: #fbfcfe; }
.param-item.is-compact { padding: 8px 12px; }
.param-head { display: flex; align-items: center; gap: 9px; min-width: 0; }
.param-symbol { flex: 0 0 auto; max-width: 96px; overflow: hidden; text-overflow: ellipsis; padding: 2px 7px; border-radius: 5px; background: #fff; border: 1px solid #dbe5f1; font-family: 'Courier New', monospace; font-size: 13px; font-weight: 700; color: #E6A23C; text-align: center; white-space: nowrap; }
.param-meaning { flex: 1; min-width: 0; font-size: 13px; line-height: 1.5; color: #334155; word-break: break-word; }
.param-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 7px; padding-top: 7px; border-top: 1px dashed #e7edf5; }
.param-unit { font-size: 12px; color: #64748b; font-family: 'Exo 2', monospace; }
.param-src { display: inline-flex; align-items: center; gap: 6px; font-size: 0; }
.param-src-label { font-size: 11px; color: #94a3b8; }
.detail-quote { padding: 11px 12px; border: 1px solid #edf1f7; border-left: 3px solid #a8c7fa; border-radius: 0 7px 7px 0; background: #fbfcfe; font-size: 12px; line-height: 1.7; color: #52637a; }
.detail-note { display: flex; align-items: flex-start; gap: 7px; margin-top: 18px; padding: 11px 12px; border-radius: 7px; font-size: 12px; line-height: 1.6; }
.detail-note.is-expired { color: #c53030; background: #fff2f0; }
.section-title {
  padding: 8px 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary);
  display: flex;
  align-items: center;
  gap: 4px;
  border-bottom: 1px solid var(--border-light);
  margin-bottom: 8px;
}
/* 参数编辑器 */
.params-editor {
  width: 100%;
}
.params-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}
.params-tip {
  font-size: 13px;
  color: var(--text-muted);
}
.params-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.param-row {
  display: flex;
  align-items: center;
  gap: 6px;
}
.params-empty {
  text-align: center;
  padding: 16px;
  font-size: 13px;
  color: var(--text-placeholder);
  background: var(--bg-hover, #f5f7fa);
  border-radius: 4px;
}
.form-hint {
  margin-top: 4px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--text-muted, #909399);
}
/* 操作列不固定：固定列会生成一层盖在表格上的浮层，表体滚动条被压在下面拖不动，窄屏时浮层也易与内容错位 */
.btn-op {
  padding: 0 4px;
  font-size: 12px;
}
</style>
