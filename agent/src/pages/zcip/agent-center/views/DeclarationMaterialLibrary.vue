<template>
  <div class="resource-library-page declaration-material-library-page">
    <!-- 页头 -->
    <div class="page-header">
      <div class="header-left">
        <h2 class="page-title"><i class="el-icon-folder-opened"></i> 佐证材料库</h2>
      </div>
    </div>

    <!-- 搜索栏 -->
    <div class="toolbar">
      <el-input placeholder="搜索材料名称、编号..." prefix-icon="el-icon-search" size="small" v-model="searchText" clearable style="width: 240px;"></el-input>
      <el-select v-model="filterType" placeholder="材料类型" size="small" clearable style="width: 150px; margin-left: 8px;">
        <el-option v-for="t in typeOptions" :key="t" :label="t" :value="t"></el-option>
      </el-select>
      <el-select v-model="filterStatus" placeholder="有效性" size="small" clearable style="width: 120px; margin-left: 8px;">
        <el-option label="有效" value="有效"></el-option>
        <el-option label="待更新" value="待更新"></el-option>
        <el-option label="已过期" value="已过期"></el-option>
      </el-select>
    </div>

    <!-- 材料列表 -->
    <div class="table-wrapper">
      <div class="table-title-bar">
        <span class="table-title-text">材料清单</span>
        <span class="table-title-count">共 {{ filteredMaterials.length }} 份</span>
        <div class="table-title-actions">
          <el-button size="small" type="primary" icon="el-icon-plus" style="margin-left: auto;" @click="openAdd">上传材料</el-button>
        </div>
      </div>
      <el-table :data="pagedMaterials" border stripe size="small" style="width: 100%;">
        <el-table-column type="index" label="序号" width="60" align="center"></el-table-column>
        <el-table-column label="材料编号" prop="code" width="140" align="center">
          <template slot-scope="{ row }"><span class="code-font">{{ row.code }}</span></template>
        </el-table-column>
        <el-table-column label="材料名称" prop="name" min-width="220" show-overflow-tooltip></el-table-column>
        <el-table-column label="类型" prop="type" width="110" align="center">
          <template slot-scope="{ row }"><el-tag size="mini" effect="plain">{{ row.type }}</el-tag></template>
        </el-table-column>
        <el-table-column label="申报主体" prop="subject" min-width="160" show-overflow-tooltip></el-table-column>
        <el-table-column label="有效期至" prop="expireDate" width="110" align="center"></el-table-column>
        <el-table-column label="有效性" width="90" align="center">
          <template slot-scope="{ row }">
            <el-tag size="mini" :type="row.status === '有效' ? 'success' : row.status === '待更新' ? 'warning' : 'danger'">{{ row.status }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="被引用" min-width="200">
          <template slot-scope="{ row }">
            <el-tag v-for="(ref, refIndex) in row.references" :key="referenceLabel(ref) + refIndex" size="mini" type="info" effect="plain" style="margin:1px;">{{ referenceLabel(ref) }}</el-tag>
            <span v-if="!row.references || !row.references.length" style="color:#c0c4cc;">未被引用</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="140" align="center" fixed="right">
          <template slot-scope="{ row }">
            <el-button type="text" size="mini" @click="previewMaterial(row)">预览</el-button>
            <el-button type="text" size="mini" class="btn-danger" @click="deleteMaterial(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
      <div class="pagination-bar">
        <el-pagination background layout="total, sizes, prev, pager, next, jumper" :total="filteredMaterials.length" :page-sizes="[10, 20, 50]" :page-size="pageSize" :current-page="currentPage" @size-change="handleSizeChange" @current-change="handlePageChange"></el-pagination>
      </div>
    </div>

    <!-- 预览抽屉 -->
    <el-drawer title="材料详情" :visible.sync="previewVisible" size="460px" append-to-body>
      <div v-if="current" class="detail-content">
        <el-descriptions :column="1" border size="small">
          <el-descriptions-item label="材料编号">{{ current.code }}</el-descriptions-item>
          <el-descriptions-item label="材料名称">{{ current.name }}</el-descriptions-item>
          <el-descriptions-item label="类型">{{ current.type }}</el-descriptions-item>
          <el-descriptions-item label="申报主体">{{ current.subject }}</el-descriptions-item>
          <el-descriptions-item label="上传时间">{{ current.uploadTime }}</el-descriptions-item>
          <el-descriptions-item label="有效期至">{{ current.expireDate }}</el-descriptions-item>
          <el-descriptions-item label="有效性"><el-tag size="mini" :type="current.status === '有效' ? 'success' : 'warning'">{{ current.status }}</el-tag></el-descriptions-item>
          <el-descriptions-item label="被引用条件">{{ currentReferencesText }}</el-descriptions-item>
        </el-descriptions>
        <div class="audit-section">
          <div class="audit-title"><i class="el-icon-time"></i>引用审计</div>
          <div v-if="current.referenceHistory && current.referenceHistory.length" class="audit-list">
            <div v-for="(entry, idx) in current.referenceHistory" :key="idx" class="audit-item">
              <el-tag size="mini" :type="entry.action === 'register' ? 'success' : 'info'">{{ entry.action === 'register' ? '登记' : '释放' }}</el-tag>
              <div class="audit-main">
                <span class="audit-label">{{ referenceLabel(entry.reference) }}</span>
                <span class="audit-meta">任务 {{ entry.reference.sourceTaskId || '—' }} · 字段 {{ entry.reference.fieldPath || '—' }} · 操作人 {{ entry.reference.operator || '—' }}</span>
              </div>
              <span class="audit-time">{{ formatAuditTime(entry.time) }}</span>
            </div>
          </div>
          <div v-else class="audit-empty">暂无结构化引用审计记录</div>
        </div>
      </div>
    </el-drawer>
    <!-- 上传对话框 -->

    <el-dialog title="上传申报材料" :visible.sync="editVisible" width="520px" append-to-body>
      <el-form :model="editForm" label-width="100px" size="small">
        <el-form-item label="材料名称" required>
          <el-input v-model="editForm.name" placeholder="如：法定代表人零碳工厂申报承诺书"></el-input>
        </el-form-item>
        <el-form-item label="材料类型" required>
          <el-select v-model="editForm.type" style="width: 100%;">
            <el-option v-for="t in typeOptions" :key="t" :label="t" :value="t"></el-option>
          </el-select>
        </el-form-item>
        <el-form-item label="申报主体" required>
          <el-input v-model="editForm.subject" placeholder="如：绿算智算中心"></el-input>
        </el-form-item>
        <el-form-item label="有效期至">
          <el-date-picker v-model="editForm.expireDate" type="date" value-format="yyyy-MM-dd" style="width: 100%;"></el-date-picker>
        </el-form-item>
      </el-form>
      <div slot="footer">
        <el-button size="small" @click="editVisible = false">取消</el-button>
        <el-button size="small" type="primary" @click="submitAdd">保存入库</el-button>
      </div>
    </el-dialog>
  </div>
</template>

<script>
import { normalizeAssetReferences, referenceLabel } from '@/utils/assetReferenceContract'
import { getAssetReferences, getAssetReferenceHistory } from '@/utils/assetReferenceStore'
import { listEvidenceMaterials, createEvidenceMaterial, deleteEvidenceMaterial } from '@/api/resources'
export default {
  name: 'DeclarationMaterialLibrary',
  data() {
    return {
      currentPage: 1,
      pageSize: 10,
      searchText: '',
      filterType: '',
      filterStatus: '',
      typeOptions: ['承诺书', '资格证明', '检测报告', '凭证', '证书', '图纸文件'],
      previewVisible: false,
      editVisible: false,
      current: null,
      editForm: { name: '', type: '', subject: '', expireDate: '' },
      materials: []
    }
  },
  computed: {
    pagedMaterials() {
      const start = (this.currentPage - 1) * this.pageSize
      return this.filteredMaterials.slice(start, start + this.pageSize)
    },
    currentReferencesText() {
      const list = normalizeAssetReferences(this.current && this.current.references)
      return list.map(referenceLabel).filter(Boolean).join('；') || '—'
    },
    filteredMaterials() {
      return this.materials.filter(m =>
        (!this.searchText || m.name.includes(this.searchText) || m.code.includes(this.searchText)) &&
        (!this.filterType || m.type === this.filterType) &&
        (!this.filterStatus || m.status === this.filterStatus)
      )
    }
  },
  async mounted() {
    await this.loadMaterials()
  },
  methods: {
    handleSizeChange(val) { this.pageSize = val; this.currentPage = 1 },
    handlePageChange(val) { this.currentPage = val },
    async loadMaterials() {
      try {
        const res = await listEvidenceMaterials()
        this.materials = res.data || []
        this.syncMaterialCache()
      } catch (e) {
        this.materials = []
        this.$message.error('佐证材料加载失败：' + (e.message || '请检查后端服务'))
      }
    },
    syncMaterialCache() {
      try { localStorage.setItem('cfp_enterprise_evidence_materials', JSON.stringify(this.materials)) } catch (e) { /* ignore */ }
    },
    previewMaterial(row) {
      const legacy = normalizeAssetReferences(row.references)
      this.current = { ...row, references: legacy, referenceHistory: getAssetReferenceHistory(row.code) }
      this.previewVisible = true
      this.$nextTick(() => this.mergeIndexedReferences(row.code))
    },
    mergeIndexedReferences(assetId) {
      const indexed = getAssetReferences(assetId)
      const legacy = normalizeAssetReferences(this.current && this.current.references)
      const merged = [...legacy]
      indexed.forEach(ref => {
        const key = ref.referenceId || ref.assetId || ref.label
        if (!merged.some(item => (item.referenceId || item.assetId || item.label) === key)) merged.push(ref)
      })
      this.current = { ...this.current, references: merged }
    },
    referenceLabel,
    formatAuditTime(value) {
      if (!value) return ''
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return value
      return date.toLocaleString('zh-CN', { hour12: false })
    },
    openAdd() {
      this.editForm = { name: '', type: '', subject: '', expireDate: '' }
      this.editVisible = true
    },
    async submitAdd() {
      if (!this.editForm.name || !this.editForm.type || !this.editForm.subject) {
        this.$message.warning('请填写材料名称、类型与申报主体')
        return
      }
      try {
        await createEvidenceMaterial({
          name: this.editForm.name,
          type: this.editForm.type,
          subject: this.editForm.subject,
          expireDate: this.editForm.expireDate || '—',
          status: '有效',
          source: 'manual',
          references: []
        })
        await this.loadMaterials()
        this.editVisible = false
        this.$message.success('材料已入库')
      } catch (e) {
        this.$message.error('材料入库失败：' + (e.message || '请检查后端服务'))
      }
    },
    deleteMaterial(row) {
      if (row.references && row.references.length) {
        this.$message.warning('材料被 ' + row.references.length + ' 个申报条件引用，请先解除引用关系')
        return
      }
      this.$confirm('确认删除材料"' + row.name + '"？', '删除确认', { type: 'warning' }).then(() => {
        deleteEvidenceMaterial(row.code).then(() => this.loadMaterials()).then(() => {
          this.$message.success('材料已删除')
        }).catch(e => {
          this.$message.error('材料删除失败：' + (e.message || '请检查后端服务'))
        })
      }).catch(() => {})
    }
  }
}
</script>

<style scoped>
.declaration-material-library-page {
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-sizing: border-box;
  background: transparent;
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
.page-title { font-size: 20px; color: #1e293b; margin: 0 0 6px; display: flex; align-items: center; gap: 8px; }
.page-desc { font-size: 13px; color: #64748b; margin: 0; }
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
.table-title-bar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 0; }
.table-title-text { font-size: 14px; font-weight: 700; color: #1e293b; }
.table-title-count { font-size: 13px; color: #909399; }
.code-font { font-family: 'Exo 2', monospace; font-size: 13px; color: #475569; }
.btn-danger { color: #f56c6c; }
.detail-content { padding-bottom: 24px; }
.audit-section { margin-top: 20px; }
.audit-title { display: flex; align-items: center; gap: 6px; margin-bottom: 9px; font-size: 13px; font-weight: 600; color: #334155; }
.audit-title i { color: #0067FE; }
.audit-list { display: flex; flex-direction: column; gap: 6px; }
.audit-item { display: flex; align-items: center; gap: 7px; padding: 8px 10px; border: 1px solid #edf1f7; border-radius: 7px; background: #fbfcfe; font-size: 12px; }
.audit-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.audit-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #52637a; }
.audit-meta { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #94a3b8; font-size: 10px; }
.audit-time { flex: 0 0 auto; color: #94a3b8; font-size: 11px; }
.audit-empty { padding: 16px 12px; text-align: center; border-radius: 7px; background: #fafbfc; color: #a0acbd; font-size: 12px; }
</style>
