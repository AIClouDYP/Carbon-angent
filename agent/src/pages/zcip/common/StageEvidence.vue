<template>
  <div v-if="run" class="stage-evidence">
    <div class="se-line">
      <span class="se-label">阶段驱动</span>
      <span class="se-skill">{{ run.skillName || run.stageName }}</span>
      <span v-if="run.standardCode" class="se-standard">{{ run.standardCode }}</span>
      <span class="se-status">已执行</span>
    </div>
    <div v-if="knowledgeCount" class="se-knowledge">
      <span class="se-label">知识依据</span>
      <span>{{ knowledgeCount }} 个分组 · {{ pointCount }} 条</span>
    </div>
  </div>
</template>

<script>
export default {
  name: 'StageEvidence',
  props: {
    run: { type: Object, default: null }
  },
  computed: {
    knowledgeCount() {
      return ((this.run && this.run.knowledge) || []).length
    },
    pointCount() {
      return ((this.run && this.run.knowledge) || []).reduce((sum, group) => {
        return sum + ((group.points || []).length)
      }, 0)
    }
  }
}
</script>

<style scoped>
.stage-evidence {
  margin: 0 0 10px;
  padding: 8px 12px;
  border: 1px solid #e4ecfa;
  border-radius: 6px;
  background: #f7faff;
  color: #606266;
  font-size: 12px;
  line-height: 1.6;
}
.se-line,
.se-knowledge {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.se-knowledge { margin-top: 3px; }
.se-label { color: #909399; }
.se-skill { color: #303133; font-weight: 600; }
.se-standard {
  padding: 0 6px;
  border-radius: 3px;
  background: #eef4ff;
  color: #0067fe;
}
.se-status { margin-left: auto; color: #67c23a; }
</style>
