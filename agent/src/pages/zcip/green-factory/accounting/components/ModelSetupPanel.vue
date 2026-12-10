<template>
  <div class="model-setup-panel">
    <div class="pd-section">
      <div class="pd-title"><i class="el-icon-set-up"></i> 核算模型</div>
      <div class="model-summary">
        <span>按评价指标建立参数模型</span>
        <el-tag size="mini" type="info">{{ modelCount }} 项指标</el-tag>
        <el-tag size="mini" type="info">{{ parameterCount }} 个参数</el-tag>
      </div>
      <div v-for="(m, mi) in models" :key="m.key || m.name" class="model-group">
        <div class="model-group-header">
          <span class="model-dot"></span>
          <span class="model-group-name">{{ m.name }}</span>
          <el-tag size="mini" type="success">{{ m.subModules.length }} 个子模块</el-tag>
        </div>
        <div class="process-table">
          <div class="process-header-row">
            <div class="ph-sub"><span class="col-header-text">子模块</span></div>
            <div class="ph-src"><span class="col-header-text">构成明细 / 数据源</span></div>
          </div>
          <div v-for="(sub, si) in m.subModules" :key="sub.symbol || sub.name" class="submodule-block">
            <div class="submodule-left">
              <div class="node-box">{{ sub.symbol || 'P' }}</div>
              <div class="node-note">{{ sub.name }}</div>
              <div class="node-count">{{ (sub.sources || []).length }} 个参数</div>
            </div>
            <div class="submodule-right">
              <div v-for="(s, ri) in sub.sources" :key="ri" class="source-line">
                <div class="line-src io-item input-item editable-bubble">
                  <el-select :value="s.name" size="mini" class="io-edit-name" placeholder="选择数据源" @change="onSourceChange(mi, si, ri, $event)">
                    <el-option v-for="opt in sub.sourceOptions" :key="opt" :label="opt" :value="opt"></el-option>
                  </el-select>
                  <span class="model-unit">{{ s.unit || '—' }}</span>
                  <i class="el-icon-close io-del-btn" title="删除" @click="removeSource(mi, si, ri)"></i>
                </div>
              </div>
              <div class="io-add-row">
                <el-button type="text" icon="el-icon-plus" size="mini" @click="addSource(mi, si)">添加参数</el-button>
              </div>
            </div>
          </div>
        </div>
      </div>
      <el-empty v-if="!models.length" :image-size="60" description="尚未生成核算模型，请先完成标准适配"></el-empty>
    </div>
  </div>
</template>

<script>
export default {
  name: 'ModelSetupPanel',
  props: { models: { type: Array, default: () => [] } },
  computed: {
    modelCount() { return this.models.length },
    parameterCount() { return this.models.reduce((total, m) => total + (m.subModules || []).reduce((n, s) => n + (s.sources || []).length, 0), 0) }
  },
  methods: {
    emitUpdate(models) { this.$emit('update:models', models) },
    onSourceChange(mi, si, ri, value) { const models = JSON.parse(JSON.stringify(this.models)); models[mi].subModules[si].sources[ri].name = value; this.emitUpdate(models) },
    addSource(mi, si) { const models = JSON.parse(JSON.stringify(this.models)); const sub = models[mi].subModules[si]; sub.sources.push({ name: (sub.sourceOptions || [])[0] || '待补充参数', unit: '', source: '待确认' }); this.emitUpdate(models) },
    removeSource(mi, si, ri) { const models = JSON.parse(JSON.stringify(this.models)); models[mi].subModules[si].sources.splice(ri, 1); this.emitUpdate(models) }
  }
}
</script>

<style scoped>
.model-summary { display:flex; align-items:center; gap:8px; margin-bottom:12px; color:#64748b; font-size:13px; }
.model-group { margin-bottom:16px; border:1px solid #e5eaf2; border-radius:8px; overflow:hidden; }
.model-group-header { display:flex; align-items:center; gap:8px; padding:9px 12px; background:#f7faff; font-weight:600; color:#1e293b; }
.model-dot { width:8px; height:8px; border-radius:50%; background:#0067FE; }
.process-header-row, .submodule-block { display:grid; grid-template-columns:180px 1fr; }
.process-header-row { padding:6px 12px; background:#fbfcfe; color:#94a3b8; font-size:12px; border-bottom:1px solid #eef2f7; }
.submodule-block { border-bottom:1px solid #eef2f7; }
.submodule-block:last-child { border-bottom:none; }
.submodule-left { padding:12px; background:#fcfdff; border-right:1px solid #eef2f7; }
.submodule-right { padding:10px 12px; }
.node-box { display:inline-flex; align-items:center; justify-content:center; min-width:28px; height:24px; padding:0 6px; border-radius:5px; color:#0067FE; background:#eaf3ff; font-weight:600; }
.node-note { margin-top:5px; color:#475569; font-size:13px; }
.node-count { margin-top:5px; color:#94a3b8; font-size:12px; }
.source-line { display:flex; align-items:center; gap:6px; margin-bottom:6px; }
.line-src { flex:1; display:flex; align-items:center; gap:6px; }
.io-edit-name { flex:1; }
.model-unit { flex:none; color:#94a3b8; font-size:12px; }
.io-del-btn { color:#a8b0bc; cursor:pointer; }
.io-del-btn:hover { color:#f56c6c; }
.io-add-row { margin-top:4px; }
</style>
