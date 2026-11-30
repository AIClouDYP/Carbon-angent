<template>
  <el-dialog title="上传材料解析" :visible.sync="visible" width="960px" append-to-body @close="reset">
    <div v-if="step === 1" class="upload-zone" @click="$refs.fileInput.click()">
      <input ref="fileInput" type="file" accept=".csv,.xlsx,.xls" style="display:none" @change="handleFile">
      <i class="el-icon-upload"></i>
      <div class="upload-title">选择因子清单</div>
      <div class="upload-hint">支持 CSV / Excel，解析后先预览确认再入库</div>
    </div>
    <template v-else>
      <el-alert type="info" :closable="false" style="margin-bottom:12px;">
        <template slot="title">{{ fileName }}：候选因子 {{ rows.length }} 条，待修正 {{ errors.length }} 条</template>
      </el-alert>
      <el-table :data="rows" border size="mini" max-height="430">
        <el-table-column label="因子名称" min-width="170"><template slot-scope="{ row }"><el-input v-model="row.name" size="mini"></el-input></template></el-table-column>
        <el-table-column label="活动标识" min-width="210"><template slot-scope="{ row }"><el-input v-model="row.activityId" size="mini"></el-input></template></el-table-column>
        <el-table-column label="因子类型" width="120"><template slot-scope="{ row }"><el-select v-model="row.factorKind" size="mini"><el-option label="排放因子" value="emission_factor"></el-option><el-option label="能源折标" value="energy_conversion"></el-option><el-option label="工艺参数" value="process_parameter"></el-option></el-select></template></el-table-column>
        <el-table-column label="因子值" width="90"><template slot-scope="{ row }"><el-input v-model="row.factorValue" size="mini"></el-input></template></el-table-column>
        <el-table-column label="因子单位" width="120"><template slot-scope="{ row }"><el-input v-model="row.factorUnit" size="mini"></el-input></template></el-table-column>
        <el-table-column label="活动单位" width="90"><template slot-scope="{ row }"><el-input v-model="row.activityUnit" size="mini"></el-input></template></el-table-column>
        <el-table-column label="匹配关键词" min-width="140"><template slot-scope="{ row }"><el-input v-model="row.tagsText" size="mini"></el-input></template></el-table-column>
        <el-table-column label="凭证" width="100"><template slot-scope="{ row }"><el-input v-model="row.reportNo" size="mini"></el-input></template></el-table-column>
      </el-table>
      <div v-if="errors.length" class="error-list"><div v-for="item in errors.slice(0, 5)" :key="item.rowNo">第 {{ item.rowNo }} 行：{{ item.reason }}</div></div>
    </template>
    <div slot="footer">
      <el-button v-if="step === 2" size="small" @click="reset">重新上传</el-button>
      <el-button size="small" @click="visible = false">取消</el-button>
      <el-button v-if="step === 2" size="small" type="primary" :disabled="!rows.length" @click="confirm">确认并保存 {{ rows.length }} 条</el-button>
    </div>
  </el-dialog>
</template>

<script>
import * as XLSX from 'xlsx'
import { annotateFactor, parseCsvRows, rowsToFactorCandidates } from '@/utils/factorAnnotationService'
import { createEnterpriseFactor } from '@/api/assets'
import { saveEnterpriseFactors } from '@/utils/factorDataContract'

export default {
  name: 'EnterpriseFactorImportDialog',
  props: { value: Boolean },
  data() { return { step: 1, fileName: '', rows: [], errors: [] } },
  computed: { visible: { get() { return this.value }, set(value) { this.$emit('input', value) } } },
  methods: {
    reset() {
      this.step = 1
      this.fileName = ''
      this.rows = []
      this.errors = []
    },
    handleFile(event) {
      const file = event.target.files && event.target.files[0]
      if (!file) return
      this.fileName = file.name
      const isCsv = /\.csv$/i.test(file.name)
      const isExcel = /\.(xlsx|xls)$/i.test(file.name)
      if (!isCsv && !isExcel) {
        this.errors = [{ rowNo: '-', reason: '仅支持 CSV / Excel' }]
        this.step = 2
        return
      }
      const reader = new FileReader()
      reader.onload = ev => {
        try {
          let candidates = []
          if (isCsv) {
            candidates = rowsToFactorCandidates(parseCsvRows(ev.target.result))
          } else {
            const workbook = XLSX.read(new Uint8Array(ev.target.result), { type: 'array' })
            const sheet = workbook.Sheets[workbook.SheetNames[0]]
            const rawRows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' })
            candidates = rowsToFactorCandidates(rawRows)
          }
          const errors = []
          this.rows = candidates.map((item, index) => {
            const annotated = annotateFactor({
              name: item.name,
              value: item.value,
              factorUnit: item.unit,
              activityUnit: item.activityUnit,
              region: item.region || '全国',
              scope: item.scope,
              lab: item.lab,
              reportNo: item.reportNo,
              testDate: item.testDate,
              expireDate: item.expireDate,
              status: '有效'
            })
            if (!annotated.name || !annotated.factorValue || !annotated.factorUnit || !annotated.activityUnit) {
              errors.push({ rowNo: index + 2, reason: '缺少名称、因子值、因子单位或活动单位' })
            }
            return {
              ...annotated,
              tagsText: (annotated.tags || []).join(',')
            }
          }).filter(row => row.name && row.factorValue && row.factorUnit && row.activityUnit)
          this.errors = errors
          this.step = 2
        } catch (error) {
          this.errors = [{ rowNo: '-', reason: '解析失败：' + error.message }]
          this.step = 2
        }
      }
      if (isCsv) reader.readAsText(file, 'UTF-8')
      else reader.readAsArrayBuffer(file)
    },
    async confirm() {
      const stamp = Date.now().toString().slice(-8)
      const factors = this.rows.map((row, index) => {
        const annotated = annotateFactor({ ...row, tags: row.tagsText, status: '有效' })
        return {
          ...annotated,
          code: 'EF-' + stamp + '-' + (index + 1),
          factorId: 'ENT-' + stamp + '-' + (index + 1),
          keyword: (annotated.tags || []).join(','),
          unit: annotated.factorUnit,
          testDate: annotated.testDate || new Date().toISOString().slice(0, 10),
          expireDate: annotated.validTo || annotated.expireDate || '—',
          approvalStatus: 'approved',
          references: []
        }
      })
      try {
        for (const factor of factors) await createEnterpriseFactor(factor)
        saveEnterpriseFactors(factors)
      } catch (e) {
        this.$message.error('企业因子保存失败：' + (e.message || '请检查后端服务'))
        return
      }
      this.$message.success('已保存 ' + factors.length + ' 条企业因子')
      this.visible = false
    }
  }
}
</script>

<style scoped>
.upload-zone { padding: 42px 20px; text-align: center; border: 1px dashed #a8c7fa; border-radius: 8px; background: #f7fbff; cursor: pointer; }
.upload-zone i { font-size: 34px; color: #409EFF; }
.upload-title { margin-top: 10px; font-size: 15px; font-weight: 600; }
.upload-hint { margin-top: 6px; font-size: 12px; color: #909399; }
.error-list { margin-top: 10px; color: #F56C6C; font-size: 12px; }
</style>
