<template>
  <div class="factor-library-field">
    <div class="factor-library-main">
      <el-select :value="value" multiple filterable size="mini" class="factor-library-select" placeholder="选择排放因子库（可多选）" @input="$emit('input', $event)">
        <el-option v-for="lib in options" :key="lib.id || lib.key" :label="lib.shortName || lib.name" :value="lib.id || lib.key" :disabled="Boolean(lib.required)">
          <div class="factor-library-option">
            <span class="factor-library-name">{{ lib.shortName || lib.name }}</span>
            <span class="factor-library-meta">{{ lib.version || '—' }} · {{ lib.releaseDate || '—' }}</span>
            <el-tag v-if="isTimespace(lib)" size="mini" type="success" effect="plain">时空分辨</el-tag>
            <el-tag v-if="lib.required" size="mini" type="warning" effect="plain">标准必选</el-tag>
          </div>
        </el-option>
      </el-select>
    </div>
    <div class="factor-library-foot">
      <span>已启用 <b>{{ value.length }}</b> 个库</span>
      <span v-if="requiredCount">（含 {{ requiredCount }} 个标准必选）</span>
      <span v-if="standardCode">· 按标准 {{ standardCode }} 推荐</span>
      <el-button type="text" size="mini" @click="$emit('select-all', true)">全选</el-button>
      <el-button type="text" size="mini" @click="$emit('select-all', false)">仅保留必选</el-button>
      <el-button v-if="showQuickAdd" type="text" size="mini" @click="$emit('quick-add')">补充企业因子</el-button>
    </div>
    <div class="factor-library-precision">
      <span class="factor-library-precision-label">电力因子精度</span>
      <el-select :value="elecFactorMode" size="mini" class="factor-library-precision-select" :disabled="!timespaceAvailable" @input="$emit('elec-mode-change', $event)">
        <el-option label="常规（电网平均）" value="regular"></el-option>
        <el-option label="分时分区" value="timespace"></el-option>
      </el-select>
      <el-select v-if="showGranularity && elecFactorMode === 'timespace'" :value="elecFactorGranularity" size="mini" class="factor-library-granularity-select" @input="$emit('elec-granularity-change', $event)">
        <el-option v-for="item in granularityOptions" :key="item.value" :label="item.label" :value="item.value" :disabled="item.disabled"></el-option>
      </el-select>
      <span class="factor-library-precision-hint" :class="{ 'is-warn': elecFactorMode === 'timespace' }">
        <template v-if="!timespaceAvailable">当前区域暂无分时分区电碳因子数据，采用常规电网平均因子</template>
        <template v-else-if="elecFactorMode === 'timespace'">阶段 2 确定粒度后冻结；详情按{{ granularityLabel }}电量与因子展示</template>
        <template v-else>采用所选因子库的区域电网平均因子，仅需电量总量数据</template>
      </span>
    </div>
  </div>
  </div>
</template>
<script>
export default {
  name: 'FactorLibraryField',
  props: {
    value: { type: Array, default: () => [] },
    options: { type: Array, default: () => [] },
    standardCode: { type: String, default: '' },
    elecFactorMode: { type: String, default: 'regular' },
    elecFactorGranularity: { type: String, default: '' },
    showGranularity: { type: Boolean, default: false },
    availableGranularities: { type: Array, default: () => ['month', 'day', 'hour'] },
    timespaceAvailable: { type: Boolean, default: false },
    showQuickAdd: { type: Boolean, default: false }
  },
  computed: {
    requiredCount() { return this.options.filter(lib => lib.required).length },
    granularityOptions() {
      const available = Array.isArray(this.availableGranularities) ? this.availableGranularities : []
      return [
        { value: 'month', label: '月度' },
        { value: 'day', label: '日度' },
        { value: 'hour', label: '小时' }
      ].map(item => ({ ...item, disabled: available.length > 0 && available.indexOf(item.value) === -1 }))
    },
    granularityLabel() {
      const hit = this.granularityOptions.find(item => item.value === this.elecFactorGranularity)
      return hit ? hit.label : '所选'
    }
  },
  methods: {
    isTimespace(lib) { return Boolean(lib && (lib.id === 'elec-ts' || lib.key === 'elec-ts' || lib.timespace === true)) }
  }
}
</script>
<style scoped>
.factor-library-field { width: 100%; min-width: 0; }
.factor-library-main { width: 100%; }
.factor-library-select { width: 100% !important; display: block; }
.factor-library-select >>> .el-input__inner { min-height: 32px; }
.factor-library-select >>> .el-select__tags { flex-wrap: wrap; gap: 4px; }
.factor-library-select >>> .el-select__tags-text { max-width: none; }
.factor-library-select >>> .el-tag { background: #eef6ff; border-color: #b3d8ff; color: #0067fe; }
.factor-library-select >>> .el-tag .el-tag__close { color: #0067fe; }
.factor-library-option { display: flex; align-items: center; gap: 8px; }
.factor-library-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.factor-library-meta { font-size: 12px; color: #94a3b8; flex: none; }
.factor-library-foot { display: flex; align-items: center; gap: 10px; margin-top: 8px; padding-top: 8px; border-top: 1px dashed #e6eefb; font-size: 12px; color: #94a3b8; flex-wrap: wrap; }
.factor-library-foot b { color: #0067fe; }
.factor-library-foot >>> .el-button { padding: 0 2px; }
.factor-library-precision { display: flex; align-items: center; gap: 10px; margin-top: 10px; padding-top: 10px; border-top: 1px solid #f0f3f8; flex-wrap: wrap; }
.factor-library-precision-label { font-size: 13px; color: #606266; flex: none; }
.factor-library-precision-select { width: 180px !important; flex: 0 0 180px; }
.factor-library-granularity-select { width: 120px !important; flex: 0 0 120px; }\n.factor-library-granularity-select { width: 120px !important; flex: 0 0 120px; }
.factor-library-precision-hint { flex: 1; min-width: 220px; font-size: 12px; line-height: 1.5; color: #94a3b8; }
.factor-library-precision-hint.is-warn { color: #b45309; }
</style>