<template>
  <div class="stage-one-panel">
    <div class="stage-one-selector">
      <div class="content-header upper-header">
        <div class="content-header-row">
          <i class="el-icon-reading"></i>
          <span class="content-header-title">政策标准</span>
        </div>
      </div>
      <el-select :value="value" size="small" class="std-select" placeholder="请选择核算标准" @input="$emit('input', $event)" @change="$emit('change', $event)">
        <el-option v-for="std in standards" :key="std.code" :label="std.code" :value="std.code">
          <div class="std-option">
            <span class="std-option-code">{{ std.code }}</span>
            <span class="std-option-name">{{ std.name }}</span>
          </div>
        </el-option>
      </el-select>
    </div>
    <div class="stage-one-divider"></div>
    <div class="stage-one-knowledge">
      <standard-knowledge v-if="selectedStandardConfig" :standard="selectedStandardConfig"></standard-knowledge>
      <div v-else class="stage-one-empty">
        <i class="el-icon-document"></i>
        <p>请选择核算标准<br>选择后可查看标准解析内容</p>
      </div>
    </div>
  </div>
</template>
<script>
import StandardKnowledge from './StandardKnowledge.vue'
export default {
  name: 'StageOnePanel',
  components: { StandardKnowledge },
  props: {
    value: { type: String, default: '' },
    standards: { type: Array, default: () => [] },
    selectedStandardConfig: { type: Object, default: null }
  }
}
</script>
<style scoped>
.stage-one-panel { display: flex; flex-direction: column; min-height: 0; flex: 1; }
.stage-one-selector { padding: 12px 16px 10px; flex: none; }
.stage-one-selector .upper-header { margin-bottom: 8px; padding: 0 0 8px; border-bottom: 1px solid #f0f0f0; }
.stage-one-selector .content-header-row { display: flex; align-items: center; gap: 6px; }
.stage-one-selector .content-header-row i { color: #0067fe; font-size: 14px; }
.stage-one-selector .content-header-title { color: #303133; font-size: 15px; font-weight: 600; }
.stage-one-selector .std-select { width: 100%; }
.stage-one-divider { height: 1px; margin: 4px 16px 0; flex: none; background: linear-gradient(90deg, transparent, #dcdfe6, transparent); }
.stage-one-knowledge { flex: 1; min-height: 0; overflow: hidden; display: flex; flex-direction: column; }
.stage-one-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; min-height: 180px; color: #909399; font-size: 13px; text-align: center; }
.stage-one-empty i { margin-bottom: 10px; color: #c0c4cc; font-size: 28px; }
.stage-one-empty p { margin: 0; line-height: 1.8; }
.std-option { display: flex; align-items: center; gap: 10px; min-width: 0; }
.std-option-code { flex: none; font-weight: 600; color: #0067fe; }
.std-option-name { overflow: hidden; color: #606266; text-overflow: ellipsis; white-space: nowrap; }
</style>
