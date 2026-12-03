<template>
  <div class="resource-library-page enterprise-factor-library-page">
    <!-- 页头 -->
    <div class="page-header">
      <div class="header-left">
        <h2 class="page-title"><i class="el-icon-odometer"></i> 企业因子库</h2>
      </div>
    </div>

    <!-- 搜索栏 -->
    <div class="toolbar">
      <el-input placeholder="搜索因子名称、编号..." prefix-icon="el-icon-search" size="small" v-model="searchText" clearable style="width: 240px;"></el-input>
      <el-select v-model="filterScope" placeholder="适用边界" size="small" clearable style="width: 170px; margin-left: 8px;">
        <el-option v-for="s in scopeOptions" :key="s" :label="s" :value="s"></el-option>
      </el-select>
      <el-select v-model="filterStatus" placeholder="有效性" size="small" clearable style="width: 120px; margin-left: 8px;">
        <el-option label="有效" value="有效"></el-option>
        <el-option label="待更新" value="待更新"></el-option>
        <el-option label="已过期" value="已过期"></el-option>
      </el-select>
    </div>

    <!-- 因子列表 -->
    <div class="table-wrapper">
      <div class="table-title-bar">
        <span class="table-title-text">实测因子清单</span>
        <span class="table-title-count">共 {{ filteredFactors.length }} 条（有效 {{ countByStatus('有效') }} · 待更新 {{ countByStatus('待更新') }} · 已过期 {{ countByStatus('已过期') }}）</span>
        <div class="table-title-actions">
          <el-button size="small" icon="el-icon-plus" style="margin-left: auto;" @click="openAdd">录入实测因子</el-button>
          <el-button size="small" type="primary" icon="el-icon-upload2" style="margin-left: 8px;" @click="importVisible = true">上传材料解析</el-button>
        </div>
      </div>
      <el-table :data="pagedFactors" border stripe size="small" style="width: 100%;">
        <el-table-column type="index" label="序号" width="60" align="center"></el-table-column>
        <el-table-column label="因子编号" prop="code" width="110" align="center">
          <template slot-scope="{ row }"><span class="code-font">{{ row.code }}</span></template>
        </el-table-column>
        <el-table-column label="因子名称" prop="name" min-width="200" show-overflow-tooltip></el-table-column>
        <el-table-column label="匹配关键词" prop="keyword" width="110" align="center">
          <template slot-scope="{ row }"><el-tag size="mini" effect="plain">{{ row.keyword }}</el-tag></template>
        </el-table-column>
        <el-table-column label="实测值 / 单位" width="150" align="center">
          <template slot-scope="{ row }"><span class="code-font">{{ row.value }} {{ row.unit }}</span></template>
        </el-table-column>
        <el-table-column label="适用边界" prop="scope" min-width="160" show-overflow-tooltip></el-table-column>
        <el-table-column label="检测机构 / 凭证" min-width="180">
          <template slot-scope="{ row }">
            <span class="lab-font">{{ row.lab }}</span>
            <el-tag size="mini" type="success" effect="plain" style="margin-left:4px;" :title="'佐证材料库凭证：' + row.reportNo">{{ row.reportNo }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="有效期至" prop="expireDate" width="105" align="center"></el-table-column>
        <el-table-column label="状态" width="90" align="center">
          <template slot-scope="{ row }">
            <el-tag size="mini" :type="row.status === '有效' ? 'success' : row.status === '待更新' ? 'warning' : 'danger'">{{ row.status }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="被引用" min-width="170">
          <template slot-scope="{ row }">
            <el-tag v-for="(ref, refIndex) in row.references" :key="referenceLabel(ref) + refIndex" size="mini" type="info" effect="plain" style="margin:1px;">{{ referenceLabel(ref) }}</el-tag>
            <span v-if="!row.references || !row.references.length" style="color:#c0c4cc;">未被引用</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="130" align="center" fixed="right">
          <template slot-scope="{ row }">
            <el-button type="text" size="mini" @click="previewFactor(row)">详情</el-button>
            <el-button type="text" size="mini" class="btn-danger" @click="deleteFactor(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
      <div class="pagination-bar">
        <el-pagination background layout="total, sizes, prev, pager, next, jumper" :total="filteredFactors.length" :page-sizes="[10, 20, 50]" :page-size="pageSize" :current-page="currentPage" @size-change="handleSizeChange" @current-change="handlePageChange"></el-pagination>
      </div>
    </div>

    <!-- 详情抽屉 -->
    <el-drawer :visible.sync="previewVisible" size="520px" append-to-body :show-close="false" custom-class="factor-detail-drawer">
      <div v-if="current" class="detail-content">
        <button class="detail-close" type="button" aria-label="关闭" @click="previewVisible = false"><i class="el-icon-close"></i></button>
        <div class="detail-hero">
          <div class="detail-hero-top">
            <div class="detail-icon"><i class="el-icon-odometer"></i></div>
            <div class="detail-heading">
              <div class="detail-name">{{ current.name }}</div>
              <div class="detail-code">{{ current.code }}</div>
            </div>
            <el-tag size="small" effect="dark" :type="statusTagType(current.status)">{{ current.status }}</el-tag>
          </div>
          <div class="detail-value-row"><span class="detail-value">{{ current.value || '—' }}</span><span class="detail-unit">{{ current.unit || '未设置单位' }}</span></div>
          <div class="detail-hero-meta"><span><i class="el-icon-collection-tag"></i>{{ factorKindText(current.factorKind) }}</span><span><i class="el-icon-location-outline"></i>{{ current.scope || '未设置适用边界' }}</span></div>
        </div>
        <section class="detail-section">
          <div class="detail-section-title"><i class="el-icon-connection"></i>匹配信息</div>
          <div class="detail-grid">
            <div class="detail-field is-wide"><label>活动标识</label><span class="mono-value">{{ current.activityId || '—' }}</span></div>
            <div class="detail-field is-wide"><label>匹配关键词</label><div class="tag-list"><el-tag v-for="tag in factorTags(current)" :key="tag" size="mini" effect="plain">{{ tag }}</el-tag><span v-if="!factorTags(current).length" class="empty-value">未设置</span></div></div>
            <div class="detail-field"><label>因子类型</label><span>{{ factorKindText(current.factorKind) }}</span></div>
            <div class="detail-field"><label>系统边界</label><span>{{ boundaryText(current.systemBoundary) }}</span></div>
            <div class="detail-field"><label>活动数据单位</label><span>{{ current.activityUnit || '—' }}</span></div>
            <div class="detail-field"><label>适用边界</label><span>{{ current.scope || '—' }}</span></div>
          </div>
        </section>
        <section class="detail-section">
          <div class="detail-section-title"><i class="el-icon-document-checked"></i>凭证与有效期</div>
          <div class="detail-grid">
            <div class="detail-field"><label>检测机构</label><span>{{ current.lab || '—' }}</span></div>
            <div class="detail-field"><label>溯源凭证</label><span class="evidence-link">{{ current.reportNo || '—' }}<em v-if="current.reportNo && current.reportNo !== '—'">佐证材料库</em></span></div>
            <div class="detail-field"><label>检测日期</label><span>{{ current.testDate || '—' }}</span></div>
            <div class="detail-field"><label>有效期至</label><span>{{ current.expireDate || '—' }}</span></div>
          </div>
        </section>
        <section class="detail-section">
          <div class="detail-section-title"><i class="el-icon-link"></i>引用情况</div>
          <div v-if="(current.references || []).length" class="reference-list"><div v-for="ref in current.references" :key="ref" class="reference-item"><i class="el-icon-document"></i><span>{{ ref }}</span></div></div>
          <div v-else class="detail-empty">尚未被核算任务或匹配记录引用</div>
        </section>
        <div class="detail-note" :class="'is-' + statusTone(current.status)"><i :class="current.status === '有效' ? 'el-icon-success' : 'el-icon-warning-outline'"></i><span>{{ statusDescription(current.status) }}</span></div>
      </div>
    </el-drawer>

    <el-dialog title="录入实测因子" :visible.sync="editVisible" width="560px" append-to-body>
      <el-alert title="只需填写报告中的事实字段；活动标识、匹配关键词、系统边界由因子标注辅助生成。" type="info" :closable="false" style="margin-bottom:14px;"></el-alert>
      <el-form :model="editForm" label-width="100px" size="small">
        <el-form-item label="因子名称" required><el-input v-model="editForm.name"></el-input></el-form-item>
        <el-form-item label="实测值 / 单位" required>
          <div style="display:flex;gap:8px;"><el-input v-model="editForm.value" placeholder="实测值" style="flex:1;"></el-input><el-input v-model="editForm.unit" placeholder="因子单位" style="flex:1;"></el-input></div>
        </el-form-item>
        <el-form-item label="活动数据单位" required><el-input v-model="editForm.activityUnit" placeholder="如 kWh / m³ / kg"></el-input></el-form-item>
        <el-form-item label="匹配关键词">
          <div style="display:flex;gap:6px;"><el-input v-model="editForm.keyword" placeholder="可由因子标注生成"></el-input><el-button icon="el-icon-magic-stick" @click="annotateEditForm">智能标注</el-button></div>
        </el-form-item>
        <el-form-item label="活动标识"><el-input v-model="editForm.activityId" placeholder="由因子标注生成"></el-input></el-form-item>
        <el-form-item label="适用边界"><el-input v-model="editForm.scope" placeholder="如：厂区 · 锅炉与工艺用气"></el-input></el-form-item>
        <el-form-item label="检测机构"><el-input v-model="editForm.lab" placeholder="如：华测检测 CMA"></el-input></el-form-item>
        <el-form-item label="溯源凭证号"><el-input v-model="editForm.reportNo" placeholder="佐证材料库材料编号"></el-input></el-form-item>
        <el-form-item label="有效期至"><el-date-picker v-model="editForm.expireDate" type="date" value-format="yyyy-MM-dd" style="width:100%;"></el-date-picker></el-form-item>
      </el-form>
      <div slot="footer"><el-button size="small" @click="editVisible = false">取消</el-button><el-button size="small" type="primary" @click="submitAdd">保存入库</el-button></div>
    </el-dialog>

    <enterprise-factor-import-dialog v-model="importVisible" @saved="reloadFactors"></enterprise-factor-import-dialog>
  </div>
</template>

<script>
import EnterpriseFactorImportDialog from './components/EnterpriseFactorImportDialog.vue'
import { annotateFactor } from '@/utils/factorAnnotationService'
import { listEnterpriseFactors, createEnterpriseFactor, deleteEnterpriseFactor } from '@/api/assets'
import { REFERENCE_TYPES, upsertAssetReference, removeAssetReference, referenceLabel } from '@/utils/assetReferenceContract'
import { registerAssetReference, releaseAssetReference } from '@/utils/assetReferenceStore'

export default {
  name: 'EnterpriseFactorLibrary',
  components: { EnterpriseFactorImportDialog },
  data() {
    return {
      currentPage: 1,
      pageSize: 10,
      searchText: '',
      filterScope: '',
      filterStatus: '',
      previewVisible: false,
      editVisible: false,
      importVisible: false,
      current: null,
      editForm: { name: '', keyword: '', activityId: '', value: '', unit: '', activityUnit: '', scope: '', systemBoundary: '', lab: '', reportNo: '', expireDate: '' },
      scopeOptions: ['厂区 · 全厂', '厂区 · 锅炉与工艺用气', '厂区 · 厂内运输车辆', '工序 · 涂布', '设备 · 光伏并网'],
      factors: [],
    }
  },
  computed: {
    pagedFactors() {
      const start = (this.currentPage - 1) * this.pageSize
      return this.filteredFactors.slice(start, start + this.pageSize)
    },
    filteredFactors() {
      return this.factors.filter(f =>
        (!this.searchText || f.name.includes(this.searchText) || f.code.includes(this.searchText)) &&
        (!this.filterScope || f.scope === this.filterScope) &&
        (!this.filterStatus || f.status === this.filterStatus)
      )
    }
  },
  async mounted() {
    await this.reloadFactors()
  },
  methods: {
    handleSizeChange(val) { this.pageSize = val; this.currentPage = 1 },
    handlePageChange(val) { this.currentPage = val },
    async reloadFactors() {
      try {
        const res = await listEnterpriseFactors()
        this.factors = (res.data || []).map(item => ({ ...item, code: item.id, factorId: item.id }))
        localStorage.setItem('enterprise_measured_factors', JSON.stringify(this.factors))
      } catch (e) {
        this.factors = loadEnterpriseFactors()
      }
    },
    countByStatus(s) { return this.factors.filter(f => f.status === s).length },
    previewFactor(row) { this.current = row; this.previewVisible = true },
    statusTagType(status) { return status === '有效' ? 'success' : status === '待更新' ? 'warning' : 'danger' },
    statusTone(status) { return status === '有效' ? 'active' : status === '待更新' ? 'pending' : 'expired' },
    factorKindText(kind) { return { emission_factor: '排放因子', energy_conversion: '能源折标', process_parameter: '工艺参数', gwp: 'GWP 参数' }[kind] || '排放因子' },
    factorTags(row) { return row.tags && row.tags.length ? row.tags : String(row.keyword || '').split(/[,，]/).filter(Boolean) },
    boundaryText(value) { return { 'cradle-to-gate': '摇篮到大门', 'cradle-to-grave': '摇篮到坟墓', 'gate-to-gate': '大门到大门', 'direct-combustion': '直接燃烧', consumption: '消费侧' }[value] || '未设置' },
    statusDescription(status) { return status === '有效' ? '凭证有效，可在企业因子匹配中优先命中。' : status === '待更新' ? '凭证待更新，当前不参与正式因子匹配。' : '凭证已过期，当前不参与因子匹配。' },
    annotateEditForm() {
      if (!this.editForm.name) { this.$message.warning('请先填写因子名称'); return }
      const annotated = annotateFactor({
        name: this.editForm.name,
        value: this.editForm.value,
        factorUnit: this.editForm.unit,
        activityUnit: this.editForm.activityUnit,
        region: '全国',
        scope: this.editForm.scope,
        lab: this.editForm.lab,
        reportNo: this.editForm.reportNo,
        expireDate: this.editForm.expireDate,
        status: '有效'
      })
      this.editForm.activityId = annotated.activityId || this.editForm.activityId
      this.editForm.keyword = (annotated.tags || []).join(',')
      this.editForm.activityUnit = this.editForm.activityUnit || annotated.activityUnit
      this.editForm.systemBoundary = annotated.systemBoundary || this.editForm.systemBoundary
      this.$message.success('因子标注已完成，请核对生成结果')
    },
    openAdd() {
      this.editForm = { name: '', keyword: '', activityId: '', value: '', unit: '', activityUnit: '', scope: '', systemBoundary: '', lab: '', reportNo: '', expireDate: '' }
      this.editVisible = true
    },
    async submitAdd() {
      const form = this.editForm
      if (!form.name || !form.value || !form.unit || !form.activityUnit) {
        this.$message.warning('请填写因子名称、实测值、因子单位与活动数据单位')
        return
      }
      const annotated = annotateFactor({
        name: form.name,
        value: form.value,
        factorUnit: form.unit,
        activityUnit: form.activityUnit,
        activityId: form.activityId,
        tags: form.keyword,
        region: '全国',
        scope: form.scope,
        systemBoundary: form.systemBoundary,
        lab: form.lab,
        reportNo: form.reportNo,
        expireDate: form.expireDate,
        status: '有效'
      })
      const factorId = 'ENT-' + Date.now().toString().slice(-8)
      const factor = {
        ...annotated,
        code: factorId,
        factorId,
        keyword: (annotated.tags || []).join(','),
        unit: annotated.factorUnit,
        scope: annotated.scope || '厂区 · 全厂',
        lab: annotated.lab || '—',
        reportNo: annotated.reportNo || '—',
        testDate: annotated.testDate || new Date().toISOString().slice(0, 10),
        expireDate: annotated.validTo || annotated.expireDate || '—',
        status: '有效',
        approvalStatus: 'approved',
        references: []
      }
      try {
        await createEnterpriseFactor(factor)
        await this.reloadFactors()
      } catch (e) {
        this.$message.error('因子入库失败：' + (e.message || '请检查后端服务'))
        return
      }
      this.linkEvidenceReference(this.factors[0])
      this.editVisible = false
      this.$message.success('实测因子已入库，凭证引用已登记')
    },
    linkEvidenceReference(factor) {
      if (!factor || !factor.reportNo || factor.reportNo === '—') return
      try {
        const key = 'cfp_enterprise_evidence_materials'
        const saved = localStorage.getItem(key)
        if (!saved) return
        const materials = JSON.parse(saved)
        const material = materials.find(item => item.code === factor.reportNo)
        if (!material) return
        const label = '企业因子：' + (factor.name || factor.factorId)
        material.references = upsertAssetReference(material.references, {
          referenceType: REFERENCE_TYPES.ENTERPRISE_FACTOR,
          referenceId: factor.factorId || factor.code,
          label,
          referenceName: factor.name || factor.factorId,
          sourceTaskId: factor.sourceTaskId || '',
          fieldPath: 'enterpriseFactor.reportNo',
          operator: '当前用户'
        })
        localStorage.setItem(key, JSON.stringify(materials))
        registerAssetReference(factor.reportNo, {
          referenceType: REFERENCE_TYPES.ENTERPRISE_FACTOR,
          referenceId: factor.factorId || factor.code,
          label,
          referenceName: factor.name || factor.factorId,
          sourceTaskId: factor.sourceTaskId || '',
          fieldPath: 'enterpriseFactor.reportNo',
          operator: '当前用户'
        })
      } catch (e) { /* ignore */ }
    },
    unlinkEvidenceReference(factor) {
      if (!factor || !factor.reportNo || factor.reportNo === '—') return
      try {
        const key = 'cfp_enterprise_evidence_materials'
        const saved = localStorage.getItem(key)
        if (!saved) return
        const materials = JSON.parse(saved)
        const material = materials.find(item => item.code === factor.reportNo)
        if (!material) return
        material.references = removeAssetReference(material.references, { referenceId: factor.factorId || factor.code })
        localStorage.setItem(key, JSON.stringify(materials))
        releaseAssetReference(factor.reportNo, { referenceId: factor.factorId || factor.code })
      } catch (e) { /* ignore */ }
    },
    deleteFactor(row) {
      if (row.references && row.references.length) {
        this.$message.warning('因子被 ' + row.references.length + ' 条核算/命中记录引用，请先解除引用关系')
        return
      }
      this.$confirm('确认删除因子「' + row.name + '」？', '删除确认', { type: 'warning' }).then(async () => {
        this.unlinkEvidenceReference(row)
        try { await deleteEnterpriseFactor(row.id || row.factorId || row.code) } catch (e) { /* ignore */ }
        await this.reloadFactors()
        this.$message.success('因子已删除')
      }).catch(() => {})
    }
  }
}
</script>

<style scoped>
.enterprise-factor-library-page {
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
.chain-note { display: flex; align-items: center; gap: 6px; font-size: 13px; color: #0067FE; background: #f0f7ff; border: 1px solid #cfe3ff; border-radius: 6px; padding: 8px 12px; margin-bottom: 14px; }
.chain-note b { color: #0052CC; }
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
.lab-font { font-size: 13px; color: #475569; }
.btn-danger { color: #f56c6c; }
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
.detail-value-row { display: flex; align-items: baseline; gap: 8px; margin-top: 18px; }
.detail-value { font-size: 30px; line-height: 1; font-weight: 700; color: #0f172a; letter-spacing: -.4px; }
.detail-unit { font-size: 13px; color: #64748b; }
.detail-hero-meta { display: flex; flex-wrap: wrap; gap: 14px; margin-top: 15px; padding-top: 12px; border-top: 1px solid rgba(0,103,254,.1); font-size: 12px; color: #52637a; }
.detail-hero-meta span { display: inline-flex; align-items: center; gap: 5px; }
.detail-hero-meta i { color: #7aa7e8; }
.detail-section { margin-top: 22px; }
.detail-section-title { display: flex; align-items: center; gap: 7px; margin-bottom: 11px; font-size: 14px; font-weight: 600; color: #334155; }
.detail-section-title i { color: #0067FE; }
.detail-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1px; overflow: hidden; border: 1px solid #edf1f7; border-radius: 8px; background: #edf1f7; }
.detail-field { min-height: 54px; padding: 10px 12px; background: #fff; }
.detail-field.is-wide { grid-column: 1 / -1; }
.detail-field label { display: block; margin-bottom: 5px; font-size: 11px; color: #94a3b8; }
.detail-field > span { display: block; font-size: 13px; line-height: 1.5; color: #334155; word-break: break-word; }
.detail-field .mono-value { font-family: 'Exo 2', monospace; font-size: 12px; color: #475569; }
.detail-field .evidence-link { color: #0067FE; }
.detail-field .evidence-link em { margin-left: 6px; font-size: 10px; font-style: normal; color: #94a3b8; }
.detail-field .empty-value { color: #b4bfce; font-size: 12px; }
.tag-list { display: flex; flex-wrap: wrap; gap: 5px; }
.reference-list { display: flex; flex-direction: column; gap: 7px; }
.reference-item { display: flex; align-items: flex-start; gap: 8px; padding: 9px 11px; border: 1px solid #edf1f7; border-radius: 7px; background: #fbfcfe; font-size: 12px; line-height: 1.5; color: #52637a; }
.reference-item i { margin-top: 2px; color: #94a3b8; }
.detail-empty { padding: 18px 12px; text-align: center; border-radius: 7px; background: #fafbfc; font-size: 12px; color: #a0acbd; }
.detail-note { display: flex; align-items: flex-start; gap: 7px; margin-top: 22px; padding: 11px 12px; border-radius: 7px; font-size: 12px; line-height: 1.6; }
.detail-note.is-active { color: #2f855a; background: #f0f9f4; }
.detail-note.is-pending { color: #9a6700; background: #fff8e6; }
.detail-note.is-expired { color: #c53030; background: #fff2f0; }
</style>
