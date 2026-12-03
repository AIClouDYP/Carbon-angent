<template>
  <div class="standard-knowledge">
    <div class="sk-header">
      <div class="sk-title-row">
        <i class="el-icon-document"></i>
        <span class="sk-title">标准知识</span>
        <span class="sk-meta">{{ groups.length }} 个分组 · {{ itemCount }} 条</span>
      </div>
      <div v-if="standard" class="sk-source">{{ standard.code }} · {{ standard.name }}</div>
    </div>

    <div v-if="groups.length" class="sk-cards">
      <div v-for="(dim, di) in groups" :key="dim.key || di" class="sk-card">
        <div class="sk-card-header">
          <span class="sk-dot"></span>
          <span class="sk-card-title">{{ dim.name || dim.key }}</span>
          <span class="sk-count">
            {{ dim.type === 'table' ? (dim.rows || []).length + ' 项' : (dim.points || []).length + ' 条' }}
          </span>
        </div>
        <div class="sk-card-body">
          <template v-if="dim.type !== 'table'">
            <div v-for="(pt, pi) in (dim.points || [])" :key="pi" class="sk-item">
              <div class="sk-text">{{ pt.text }}</div>
              <div v-if="(pt.clauseRefs || []).length" class="sk-refs">
                <span v-for="(ref, ri) in pt.clauseRefs" :key="ri" class="sk-ref">{{ ref }}</span>
              </div>
            </div>
          </template>
          <template v-else>
            <table class="sk-table">
              <thead>
                <tr>
                  <th v-for="(col, ci) in splitColumns(dim.columnsText)" :key="ci">{{ col }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(row, ri) in (dim.rows || [])" :key="ri">
                  <td v-for="(cell, ci) in row" :key="ci">{{ cell }}</td>
                </tr>
              </tbody>
            </table>
          </template>
        </div>
      </div>
    </div>

    <div v-else class="sk-empty">
      <i class="el-icon-document"></i>
      <span>该标准暂未提供结构化知识分组</span>
    </div>
  </div>
</template>

<script>
export default {
  name: 'StandardKnowledge',
  props: {
    standard: { type: Object, default: null }
  },
  computed: {
    groups() {
      const arr = (this.standard && this.standard.dimensions) || []
      return Array.isArray(arr) ? arr : []
    },
    itemCount() {
      return this.groups.reduce((sum, dim) => {
        return sum + (dim.type === 'table' ? (dim.rows || []).length : (dim.points || []).length)
      }, 0)
    }
  },
  methods: {
    splitColumns(text) {
      return String(text || '').split(/[,，]/).map(s => s.trim()).filter(Boolean)
    }
  }
}
</script>

<style scoped>
.standard-knowledge {
  display: flex;
  flex-direction: column;
  min-height: 0;
  flex: 1;
}
.sk-header {
  flex-shrink: 0;
  padding: 12px 16px 10px;
}.sk-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  color: #303133;
}
.sk-title-row i { color: #0067fe; font-size: 16px; }
.sk-title { font-size: 15px; font-weight: 600; }
.sk-meta {
  margin-left: auto;
  font-size: 12px;
  color: #909399;
}
.sk-source {
  margin-top: 4px;
  font-size: 12px;
  color: #909399;
}
.sk-cards {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 12px 16px;
}.sk-card {
  border: 1px solid #ebeef5;
  border-radius: 6px;
  overflow: hidden;
}
.sk-card-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  background: #f5f7fa;
  border-bottom: 1px solid #ebeef5;
}
.sk-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #0067fe;
}
.sk-card-title {
  font-size: 13px;
  font-weight: 600;
  color: #303133;
}
.sk-count {
  margin-left: auto;
  font-size: 12px;
  color: #909399;
}
.sk-card-body {
  padding: 10px 12px;
  font-size: 13px;
  color: #606266;
  line-height: 1.65;
}
.sk-item {
  padding: 7px 0;
  border-bottom: 1px dashed #ebeef5;
}
.sk-item:first-child { padding-top: 0; }
.sk-item:last-child { padding-bottom: 0; border-bottom: 0; }
.sk-text {
  color: #303133;
  word-break: break-word;
}
.sk-refs {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 5px;
}
.sk-ref {
  padding: 0 6px;
  border-radius: 3px;
  background: #eef4ff;
  color: #0067fe;
  font-size: 12px;
  line-height: 18px;
}
.sk-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}
.sk-table th {
  text-align: left;
  padding: 5px 6px;
  background: #fafbfc;
  color: #606266;
  border-bottom: 1px solid #ebeef5;
}
.sk-table td {
  padding: 5px 6px;
  color: #303133;
  border-bottom: 1px solid #f2f6fc;
  word-break: break-all;
}
.sk-table tr:last-child td { border-bottom: 0; }
.sk-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 28px 12px;
  color: #909399;
  font-size: 13px;
}
</style>

