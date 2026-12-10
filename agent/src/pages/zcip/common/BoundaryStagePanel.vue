<template>
  <div class="boundary-stage">
    <div class="content-header">
      <div class="content-header-row">
        <i class="el-icon-set-up"></i>
        <span class="content-header-title">核算边界配置</span>
        <div class="boundary-source-bar">
          <i class="el-icon-connection"></i>
          <span>{{ sourceLabel }}</span>
        </div>
      </div>
    </div>
    <div class="boundary-edit-list">
      <div class="boundary-subgroup-title"><i class="el-icon-guide"></i><span>场景特有边界</span><small>由标准知识 + 场景 Skill 驱动</small></div>
      <slot></slot>
      <div class="boundary-subgroup-title"><i class="el-icon-connection"></i><span>公共配置</span><small>时间边界与可用因子库范围</small></div>
      <div class="boundary-edit-row boundary-time-row">
        <span class="boundary-edit-label boundary-time-label">时间边界</span>
        <div class="boundary-time-stack">
          <div class="boundary-time-select-row">
            <el-date-picker :value="dateRange" type="daterange" size="mini" class="boundary-edit-control" range-separator="至" start-placeholder="开始日期" end-placeholder="结束日期" value-format="yyyy-MM-dd" :clearable="false" :picker-options="pickerOptions" @input="$emit('update:dateRange', $event)" @change="$emit('date-change', $event)"></el-date-picker>
          </div>
          <div v-if="timeRecommendation" class="boundary-recommend-hint">
            <div class="boundary-recommend-head"><el-tag size="mini" type="warning" effect="plain">标准推荐</el-tag></div>
            <div class="boundary-recommend-text">{{ timeRecommendation }}</div>
          </div>
        </div>
      </div>
      <slot name="after-time"></slot>
      <div v-if="showMcSample" class="boundary-edit-row">
        <span class="boundary-edit-label boundary-mc-label">蒙特卡洛模拟次数</span>
        <el-select :value="mcSampleSize" size="mini" class="boundary-edit-control boundary-mc-select" @input="$emit('update:mcSampleSize', $event)">
          <el-option :value="1000" label="1,000 次"></el-option>
          <el-option :value="5000" label="5,000 次"></el-option>
          <el-option :value="10000" label="10,000 次"></el-option>
          <el-option :value="50000" label="50,000 次"></el-option>
        </el-select>
      </div>
      <div class="boundary-edit-row boundary-factor-row">
        <span class="boundary-edit-label">排放因子库</span>
        <factor-library-field :value="factorLibs" :options="factorOptions" :standard-code="standardCode" :elec-factor-mode="elecFactorMode" :elec-factor-granularity="elecFactorGranularity" :show-granularity="showGranularity" :available-granularities="availableGranularities" :timespace-available="timespaceAvailable" :show-quick-add="showQuickAdd" @input="$emit('update:factorLibs', $event)" @select-all="$emit('select-all', $event)" @elec-mode-change="$emit('elec-mode-change', $event)" @elec-granularity-change="$emit('elec-granularity-change', $event)" @quick-add="$emit('quick-add')"></factor-library-field>
      </div>
    </div>
  </div>
</template>
<script>
import FactorLibraryField from './FactorLibraryField.vue'
export default {
  name: 'BoundaryStagePanel',
  components: { FactorLibraryField },
  props: {
    sourceLabel: { type: String, default: '工作台兜底' },
    dateRange: { type: Array, default: () => [] },
    timeRecommendation: { type: String, default: '' },
    pickerOptions: { type: Object, default: () => ({}) },
    factorLibs: { type: Array, default: () => [] },
    factorOptions: { type: Array, default: () => [] },
    standardCode: { type: String, default: '' },
    elecFactorMode: { type: String, default: 'regular' },
    elecFactorGranularity: { type: String, default: '' },
    showGranularity: { type: Boolean, default: false },
    availableGranularities: { type: Array, default: () => ['month', 'day', 'hour'] },
    timespaceAvailable: { type: Boolean, default: false },
    showQuickAdd: { type: Boolean, default: false },
    showMcSample: { type: Boolean, default: false },
    mcSampleSize: { type: Number, default: 10000 }
  }
}
</script>
<style src="./boundary-stage.css"></style>
<style scoped>
.boundary-stage { display: flex; flex-direction: column; gap: 10px; min-height: 0; }
.boundary-stage > .content-header { margin-bottom: 0; }
.boundary-stage .content-header-row { display: flex; align-items: center; gap: 6px; min-width: 0; }
.boundary-stage .content-header-row > i { color: #0067fe; font-size: 14px; flex: none; }
.boundary-stage .content-header-title { font-size: 15px; font-weight: 600; color: #303133; white-space: nowrap; }
.boundary-stage .boundary-source-bar { display: inline-flex; align-items: center; gap: 6px; min-width: 0; max-width: 100%; padding: 2px 8px; border: 1px solid #e2e8f0; border-radius: 999px; background: #f8fafc; color: #475569; font-size: 13px; line-height: 1.4; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.boundary-stage .boundary-source-bar i { color: #0067fe; font-size: 13px; flex: none; }
.boundary-stage .boundary-edit-list { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.boundary-stage .boundary-subgroup-title { display: flex; align-items: center; gap: 6px; margin-top: 4px; padding: 2px 2px 0; color: #475569; font-size: 12px; font-weight: 600; }
.boundary-stage .boundary-subgroup-title:first-child { margin-top: 0; }
.boundary-stage .boundary-subgroup-title i { color: #0067fe; }
.boundary-stage .boundary-subgroup-title small { color: #94a3b8; font-size: 11px; font-weight: 400; }
.boundary-stage .boundary-edit-row { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 8px 10px; border: 1px solid #ebeef5; border-radius: 6px; background: #fff; transition: border-color .2s; }
.boundary-stage .boundary-edit-row:hover { border-color: #c0e3ff; }
.boundary-stage .boundary-edit-label { flex: 0 0 80px; width: 80px; min-width: 80px; color: #303133; font-size: 13px; font-weight: 600; white-space: nowrap; }
.boundary-stage .boundary-edit-control { flex: 1 !important; min-width: 0 !important; }
.boundary-stage .boundary-edit-control .el-input__inner { height: 28px !important; line-height: 28px !important; font-size: 13px !important; }
.boundary-stage .boundary-time-row { align-items: flex-start; padding-top: 10px; padding-bottom: 10px; }
.boundary-stage .boundary-time-label { padding-top: 7px; }
.boundary-stage .boundary-time-stack { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: 6px; }
.boundary-stage .boundary-time-select-row .boundary-edit-control { width: 340px !important; max-width: 100%; }
.boundary-stage .boundary-recommend-hint { display: flex; flex-direction: column; gap: 3px; padding: 7px 9px; border: 1px solid #faecd8; border-radius: 5px; background: #fffaf0; color: #7a5b2c; font-size: 13px; line-height: 1.5; }
.boundary-stage .boundary-recommend-head { display: flex; align-items: center; gap: 6px; color: #a07b3e; }
.boundary-stage .boundary-recommend-text { color: #606266; }
.boundary-stage .boundary-factor-row { align-items: stretch !important; }
.boundary-stage .boundary-factor-row > .factor-library-field { flex: 1; min-width: 0; }
.boundary-stage .boundary-mc-label { flex-basis: 120px; width: 120px; min-width: 120px; }
.boundary-stage .boundary-mc-select { flex: 0 1 180px !important; max-width: 180px; }
</style>
