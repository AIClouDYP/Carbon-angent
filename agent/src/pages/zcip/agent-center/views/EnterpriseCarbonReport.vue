<template>
  <div class="resource-library-page carbon-report-page">
    <!-- 页头 -->
    <div class="page-header">
      <div class="header-left">
        <h2 class="page-title"><i class="el-icon-document-checked"></i> 报告与方案库</h2>
      </div>
    </div>

    <!-- 工具栏 -->
    <div class="toolbar">
      <el-input
        placeholder="搜索报告名称、产品/企业、编号..."
        prefix-icon="el-icon-search"
        size="small"
        v-model="searchText"
        clearable
        style="width: 280px;"
      ></el-input>
      <el-select v-model="filterType" placeholder="报告类型" size="small" clearable style="width: 180px; margin-left: 8px;">
        <el-option v-for="t in reportTypes" :key="t.value" :label="t.label" :value="t.value"></el-option>
      </el-select>
      <el-select v-model="filterStatus" placeholder="状态" size="small" clearable style="width: 120px; margin-left: 8px;">
        <el-option label="已完成" value="已完成"></el-option>
        <el-option label="已驳回" value="已驳回"></el-option>
        <el-option label="待审核" value="待审核"></el-option>
      </el-select>
      <el-select v-model="filterYear" placeholder="核算年度" size="small" clearable style="width: 130px; margin-left: 8px;">
        <el-option v-for="y in yearOptions" :key="y" :label="y + '年'" :value="y"></el-option>
      </el-select>
      <el-button size="small" icon="el-icon-refresh" @click="loadReports">刷新</el-button>
    </div>

    <!-- 报告表格 -->
    <div class="table-wrapper">
      <div class="table-title-bar">
        <span class="table-title-text">报告列表</span>
        <span class="table-title-count">共 {{ filteredReports.length }} 份</span>
        <div class="table-title-actions">
          <el-button size="small" icon="el-icon-download" style="margin-left: auto;" @click="batchExport">批量导出</el-button>
        </div>
      </div>
      <div class="table-scroll">
      <el-table
        :data="pagedReports"
        border
        size="small"
        stripe
        style="width: 100%;"
        :header-cell-style="headerCellStyle"
        :row-class-name="rowClass"
        v-loading="loading"
      >
        <el-table-column type="index" label="#" width="50" align="center" fixed="left"></el-table-column>
        <el-table-column prop="reportNo" label="报告编号" width="160" fixed="left">
          <template slot-scope="{ row }">
            <span class="report-no-cell">{{ row.reportNo }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="name" label="报告名称" min-width="260" show-overflow-tooltip>
          <template slot-scope="{ row }">
            <i :class="typeIcon(row.type)" :style="{ color: typeColor(row.type), marginRight: '6px' }"></i>
            <span class="report-name-cell">{{ row.name }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="typeLabel" label="报告类型" width="150"></el-table-column>
        <el-table-column prop="subject" label="核算对象" min-width="180" show-overflow-tooltip></el-table-column>
        <el-table-column prop="standard" label="依据标准" width="160" show-overflow-tooltip></el-table-column>
        <el-table-column prop="period" label="核算周期" width="120" align="center"></el-table-column>
        <el-table-column prop="totalEmission" label="碳排放/足迹总量" width="180" align="right">
          <template slot-scope="{ row }">
            <span v-if="row.totalEmission && row.totalEmission !== '—'" class="emission-val">
              {{ row.totalEmission }}<small> {{ row.emissionUnit || 'kgCO₂e' }}</small>
            </span>
            <span v-else style="color: #C0C4CC;">—</span>
          </template>
        </el-table-column>
        <el-table-column prop="status" label="状态" width="90" align="center">
          <template slot-scope="{ row }">
            <el-tag size="mini" :type="statusType(row.status)">{{ row.status }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="createdAt" label="生成时间" width="160">
          <template slot-scope="{ row }">
            <i class="el-icon-time" style="color:#909399;margin-right:4px;"></i>{{ row.createdAt }}
          </template>
        </el-table-column>
        <el-table-column prop="sourceAgent" label="来源智能体" width="170" show-overflow-tooltip></el-table-column>
        <el-table-column label="操作" width="200" align="center" fixed="right">
          <template slot-scope="{ row }">
            <el-button type="text" size="mini" style="color:#0067FE;" @click="viewReport(row)">
              <i class="el-icon-view"></i> 查看
            </el-button>
            <el-button type="text" size="mini" style="color:#0067fe;" @click="downloadReport(row)">
              <i class="el-icon-download"></i> 下载
            </el-button>
            <el-button v-if="row.status === '已完成'" type="text" size="mini" style="color:#E6A23C;" @click="shareReport(row)">
              <i class="el-icon-share"></i> 分享
            </el-button>
            <el-button type="text" size="mini" style="color:#F56C6C;" @click="deleteReport(row)">
              <i class="el-icon-delete"></i> 删除
            </el-button>
          </template>
        </el-table-column>
      </el-table>
      </div>
      <div class="pagination-bar">
        <el-pagination background layout="total, sizes, prev, pager, next, jumper" :total="filteredReports.length" :page-sizes="[10, 20, 50]" :page-size="pageSize" :current-page="currentPage" @size-change="handleSizeChange" @current-change="handlePageChange"></el-pagination>
      </div>
    </div>

    <!-- 报告详情查看对话框 -->
    <el-dialog
      :title="detailDialog.title"
      :visible.sync="detailDialog.visible"
      width="780px"
      :close-on-click-modal="false"
    >
      <div v-if="detailDialog.report" class="report-detail">
        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="报告编号">{{ detailDialog.report.reportNo }}</el-descriptions-item>
          <el-descriptions-item label="状态">
            <el-tag size="mini" :type="statusType(detailDialog.report.status)">{{ detailDialog.report.status }}</el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="报告名称" :span="2">{{ detailDialog.report.name }}</el-descriptions-item>
          <el-descriptions-item label="报告类型">{{ detailDialog.report.typeLabel }}</el-descriptions-item>
          <el-descriptions-item label="核算对象">{{ detailDialog.report.subject }}</el-descriptions-item>
          <el-descriptions-item label="依据标准">{{ detailDialog.report.standard }}</el-descriptions-item>
          <el-descriptions-item label="核算周期">{{ detailDialog.report.period }}</el-descriptions-item>
          <el-descriptions-item label="碳排放/足迹总量" :span="2">
            <span style="color:#F56C6C;font-size:18px;font-weight:700;">
              {{ detailDialog.report.totalEmission }} {{ detailDialog.report.emissionUnit }}
            </span>
          </el-descriptions-item>
          <el-descriptions-item label="来源智能体" :span="2">{{ detailDialog.report.sourceAgent }}</el-descriptions-item>
          <el-descriptions-item label="生成时间" :span="2">{{ detailDialog.report.createdAt }}</el-descriptions-item>
          <el-descriptions-item label="报告摘要" :span="2">{{ detailDialog.report.summary || '— 暂无摘要 —' }}</el-descriptions-item>
        </el-descriptions>

        <div class="detail-actions">
          <el-button size="small" type="primary" icon="el-icon-download" @click="downloadReport(detailDialog.report)">下载报告</el-button>
          <el-button size="small" icon="el-icon-printer" @click="printReport(detailDialog.report)">打印预览</el-button>
          <el-button size="small" icon="el-icon-share" @click="shareReport(detailDialog.report)">分享链接</el-button>
        </div>
      </div>
    </el-dialog>
  </div>
</template>

<script>
// 报告导出 / 打印复用统一导出服务（CSV 数据表 + PDF 打印视图），
// 避免"演示版未实际生成文件""功能开发中"这类占位提示出现在界面上
import { exportReport } from '@/utils/exportService'
import { listReportArchives, createReportArchive, deleteReportArchive } from '@/api/accounting'

export default {
  name: 'EnterpriseCarbonReport',
  data() {
    return {
      loading: false,
      highlightNo: '',
      searchText: '',
      filterType: '',
      filterStatus: '',
      filterYear: '',
      currentPage: 1,
      pageSize: 10,
      // 表头样式（与各库页统一口径；此前模板绑定了该属性但未定义，渲染期持续告警）
      headerCellStyle: { background: 'var(--bg-hover, #f8fafc)', color: 'var(--text-primary, #0f172a)', fontWeight: 600, textAlign: 'center' },
      detailDialog: {
        visible: false,
        title: '报告详情',
        report: null
      },
      reportTypes: [
        { value: 'product-footprint', label: '产品碳足迹报告' },
        { value: 'org-ghg', label: '组织碳排放报告' },
        { value: 'supply-chain', label: '供应链碳披露报告' },
        { value: 'carbon-label', label: '产品碳标签报告' },
        { value: 'esg', label: 'ESG可持续发展报告' },
        { value: 'industry-benchmark', label: '行业对标分析报告' },
        { value: 'epd', label: 'EPD环境产品声明' },
        { value: 'verification', label: '第三方核查报告' },
        { value: 'zcf-plan', label: '零碳工厂建设方案' },
        { value: 'smart-report', label: '能源报送报告' }
      ],
      yearOptions: ['2026', '2025', '2024', '2023', '2022'],
      reports: []
    }
  },
  computed: {
    filteredReports() {
      let list = this.reports
      if (this.searchText) {
        const kw = this.searchText.toLowerCase()
        list = list.filter(r =>
          (r.name || '').toLowerCase().includes(kw) ||
          (r.subject || '').toLowerCase().includes(kw) ||
          (r.reportNo || '').toLowerCase().includes(kw)
        )
      }
      if (this.filterType) list = list.filter(r => r.type === this.filterType)
      if (this.filterStatus) list = list.filter(r => r.status === this.filterStatus)
      if (this.filterYear) list = list.filter(r => r.period && r.period.startsWith(this.filterYear))
      return list
    },
    pagedReports() {
      const start = (this.currentPage - 1) * this.pageSize
      return this.filteredReports.slice(start, start + this.pageSize)
    }
  },
  mounted() {
    this.loadReports()
    // 跨模块定位：其他智能体（如智慧报告）跳转时携带 focus=报告编号，高亮定位到对应条目
    this.applyFocus(this.$route.query.focus)
  },
  watch: {
    // 组件被 keep-alive 复用时 mounted 不再执行——路由 query 变化也要响应定位
    '$route.query.focus': function (v) { this.applyFocus(v) }
  },
  methods: {
    applyFocus(focus) {
      if (!focus) return
      this.highlightNo = String(focus)
      const idx = this.reports.findIndex(r => r.reportNo === this.highlightNo)
      if (idx >= 0) this.currentPage = Math.floor(idx / this.pageSize) + 1
    },
    rowClass({ row }) {
      return row.reportNo === this.highlightNo ? 'rs-focus-row' : ''
    },
    handleSizeChange(val) { this.pageSize = val; this.currentPage = 1 },
    handlePageChange(val) { this.currentPage = val },
    async loadReports() {
      this.loading = true
      try {
        const res = await listReportArchives()
        this.reports = res.data || []
      } catch (e) {
        this.reports = []
        this.$message.error('报告档案加载失败：' + (e.message || '请检查后端服务'))
      }
      this.loading = false
    },
    persist() {
      try {
        localStorage.setItem('org_carbon_reports_v2', JSON.stringify(this.reports))
      } catch (e) { /* ignore */ }
    },
    async addReport(report) {
      if (!report) return
      try {
        await createReportArchive(report)
        await this.loadReports()
      } catch (e) {
        this.$message.error('报告归档失败：' + (e.message || '请检查后端服务'))
      }
    },
    typeIcon(type) {
      const map = {
        'product-footprint': 'el-icon-goods',
        'org-ghg': 'el-icon-office-building',
        'supply-chain': 'el-icon-share',
        'carbon-label': 'el-icon-collection-tag',
        'esg': 'el-icon-data-analysis',
        'industry-benchmark': 'el-icon-data-line',
        'epd': 'el-icon-document',
        'verification': 'el-icon-circle-check',
        'zcf-plan': 'el-icon-s-opportunity',
        'smart-report': 'el-icon-s-order'
      }
      return map[type] || 'el-icon-document'
    },
    typeColor(type) {
      const map = {
        'product-footprint': '#0067fe',
        'org-ghg': '#0067FE',
        'supply-chain': '#E6A23C',
        'carbon-label': '#F56C6C',
        'esg': '#722ED1',
        'industry-benchmark': '#0EA5E9',
        'epd': '#67C23A',
        'verification': '#909399',
        'zcf-plan': '#00A8A0',
        'smart-report': '#FF7D00'
      }
      return map[type] || '#909399'
    },
    statusType(status) {
      return { '已完成': 'success', '已驳回': 'danger', '待审核': 'info' }[status] || 'info'
    },
    viewReport(row) {
      this.detailDialog.title = row.name
      this.detailDialog.report = row
      this.detailDialog.visible = true
    },
    // 报告档案条目 → 导出载荷（表体 + 摘要），供下载 / 打印 / 批量导出共用
    buildReportPayload(row) {
      const r = row || {}
      const total = (r.totalEmission || '—') + (r.emissionUnit && r.emissionUnit !== '—' ? ' ' + r.emissionUnit : '')
      return {
        title: r.name || '碳报告',
        filename: r.name || '碳报告',
        sections: [
          {
            name: '报告基本信息',
            columns: ['项目', '内容'],
            rows: [
              ['报告编号', r.reportNo || '—'],
              ['报告类型', r.typeLabel || '—'],
              ['核算对象', r.subject || '—'],
              ['依据标准', r.standard || '—'],
              ['核算周期', r.period || '—'],
              ['碳排放 / 足迹总量', total],
              ['生成时间', r.createdAt || '—'],
              ['来源智能体', r.sourceAgent || '—']
            ]
          },
          { name: '报告摘要', narrative: r.summary || '本报告无摘要。' }
        ],
        meta: { org: r.subject || '—', filler: r.sourceAgent || '—', date: r.createdAt || '' }
      }
    },
    // 下载：生成真实数据表文件（CSV，Excel 可直接打开）
    downloadReport(row) {
      exportReport('xlsx', this.buildReportPayload(row)).then(res => {
        this.$message.success(`已导出 ${(res && res.filename) || row.name}`)
      }).catch(e => {
        this.$message.error('导出失败：' + (e && e.message ? e.message : '未知错误'))
      })
    },
    // 打印预览：打开打印视图（版式与打印一致，可另存为 PDF）
    printReport(row) {
      exportReport('pdf', this.buildReportPayload(row)).then(() => {
        this.$message.success('已打开打印视图，可在打印对话框中选择「另存为 PDF」')
      }).catch(e => {
        this.$message.error('打印预览失败：' + (e && e.message ? e.message : '未知错误'))
      })
    },
    // 分享：复制该报告在档案中心的定位链接（打开后自动高亮该条目）
    shareReport(row) {
      const link = location.origin + location.pathname + '#/agent-center/apps/carbon-footprint-report?focus=' + encodeURIComponent(row.reportNo || '')
      const done = () => this.$message.success(`已复制「${row.name}」的分享链接`)
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(link).then(done).catch(done)
        } else {
          done()
        }
      } catch (e) { done() }
    },
    // 批量导出：当前筛选结果合并为一份数据表导出（不逐份弹出多个下载）
    batchExport() {
      const list = this.filteredReports
      if (list.length === 0) {
        this.$message.warning('当前筛选结果为空')
        return
      }
      const payload = {
        title: '企业碳报告清单',
        filename: '企业碳报告清单',
        sections: [{
          name: '报告清单（' + list.length + ' 份）',
          columns: ['报告编号', '报告名称', '报告类型', '核算对象', '核算周期', '总量', '状态', '生成时间'],
          rows: list.map(r => [
            r.reportNo || '—', r.name || '—', r.typeLabel || '—', r.subject || '—', r.period || '—',
            (r.totalEmission || '—') + (r.emissionUnit && r.emissionUnit !== '—' ? ' ' + r.emissionUnit : ''),
            r.status || '—', r.createdAt || '—'
          ])
        }],
        meta: { org: '企业报告资产库', filler: '当前登录用户', date: new Date().toLocaleDateString('zh-CN') }
      }
      exportReport('xlsx', payload).then(res => {
        this.$message.success(`已导出 ${list.length} 份报告清单（${(res && res.filename) || ''}）`)
      }).catch(e => {
        this.$message.error('批量导出失败：' + (e && e.message ? e.message : '未知错误'))
      })
    },
    deleteReport(row) {
      this.$confirm(`确认删除报告「${row.name}」？此操作不可恢复。`, '删除确认', {
        confirmButtonText: '删除', cancelButtonText: '取消', type: 'warning'
      }).then(() => {
        deleteReportArchive(row.id).then(() => this.loadReports()).then(() => {
          this.$message.success('已删除')
        }).catch(e => {
          this.$message.error('报告删除失败：' + (e.message || '请检查后端服务'))
        })
      }).catch(() => {})
    }
  }
}
</script>

<style scoped>
/* 跨模块定位高亮：从智能体工作台跳转携带 focus=报告编号时，目标行闪烁提示 */
::v-deep .rs-focus-row td { background: rgba(0, 103, 254, 0.08) !important; }
::v-deep .rs-focus-row { animation: rs-row-flash 2.4s ease; }
@keyframes rs-row-flash {
  0%, 40% { background: rgba(0, 103, 254, 0.18); }
  100% { background: transparent; }
}
.carbon-report-page {
  height: 100%;
  display: flex;
  flex-direction: column;
  padding: 0;
  overflow: hidden;
}

/* ===== 页头 ===== */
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
.header-left { flex: 1; }
.page-title {
  font-size: 20px; font-weight: 600; color: #303133; margin: 0 0 6px;
  font-family: "PingFang SC", "Microsoft YaHei", sans-serif;
}
.page-title i { color: #0067fe; margin-right: 8px; }
.page-desc { font-size: 13px; color: #909399; margin: 0; line-height: 1.6; }
.header-right { display: flex; gap: 8px; flex-shrink: 0; }

/* ===== 统计卡片 ===== */
.stats-row {
  display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px;
  margin-bottom: 16px; flex-shrink: 0;
}
.stat-card {
  background: linear-gradient(135deg, #ffffff 0%, #f5f7fa 100%);
  border: 1px solid #E4E7ED; border-radius: 8px;
  padding: 18px 20px; transition: all 0.3s;
}
.stat-card:hover { transform: translateY(-2px); box-shadow: 0 6px 16px rgba(0,0,0,0.08); }
.stat-num {
  font-size: 28px; font-weight: 700; color: #303133; line-height: 1.2;
  font-family: "Consolas", "Monaco", monospace;
}
.stat-label { font-size: 13px; color: #909399; margin-top: 4px; }
.stat-green .stat-num { color: #0067fe; }
.stat-orange .stat-num { color: #E6A23C; }
.stat-blue .stat-num { color: #0067FE; }

/* ===== 工具栏 ===== */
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

/* ===== 表格 ===== */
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
.report-no-cell {
  font-family: "Consolas", "Monaco", monospace; color: #0067FE; font-weight: 500;
}
.report-name-cell { color: #303133; font-weight: 500; }
.emission-val {
  color: #F56C6C; font-weight: 600;
  font-family: "Consolas", "Monaco", monospace;
}
.emission-val small { color: #909399; font-weight: normal; font-size: 13px; }

/* ===== 空状态 ===== */
.empty-state {
  text-align: center; padding: 80px 0; color: #C0C4CC;
}
.empty-state i { font-size: 64px; margin-bottom: 16px; }
.empty-state p { margin: 8px 0; font-size: 14px; color: #909399; }
.empty-hint {
  display: inline-block; margin-top: 8px; color: #C0C4CC;
  font-size: 13px;
}

/* ===== 详情弹窗 ===== */
.report-detail { padding: 0 8px; }
.detail-actions {
  margin-top: 20px; text-align: right; padding-top: 16px;
  border-top: 1px solid #E4E7ED;
}
</style>
