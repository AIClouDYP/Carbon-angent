<template>
  <el-dialog
    :visible="visible"
    title="启用分时分区电碳因子"
    width="620px"
    append-to-body
    :close-on-click-modal="false"
    @update:visible="$emit('update:visible', $event)">
    <div class="efg-intro">
      启用后，本任务的电力因子精度将在阶段 2 冻结。后续活动数据与排放因子必须使用同一时间粒度。
    </div>
    <div class="efg-choice-label">电碳因子粒度 <span>必选</span></div>
    <el-radio-group :value="value" class="efg-radio-group" @input="$emit('input', $event)">
      <el-radio-button label="month">月度</el-radio-button>
      <el-radio-button label="day">日度</el-radio-button>
      <el-radio-button label="hour">小时</el-radio-button>
    </el-radio-group>
    <div class="efg-requirements">
      <div><b>月度</b>：按月份提供电量，匹配月度电碳因子。</div>
      <div><b>日度</b>：按日期提供电量，匹配日度电碳因子。</div>
      <div><b>小时</b>：按日期和小时提供电量，匹配小时电碳因子。</div>
    </div>
    <div class="efg-warning">
      分时分区因子要求电量按具体生产工序记录。若数据不足，请保持常规电网平均因子。
    </div>
    <div slot="footer">
      <el-button size="small" @click="$emit('cancel')">暂不启用</el-button>
      <el-button size="small" type="primary" :disabled="!value" @click="$emit('confirm', value)">确认启用</el-button>
    </div>
  </el-dialog>
</template>
<script>
export default {
  name: 'ElectricityFactorGranularityDialog',
  props: {
    visible: { type: Boolean, default: false },
    value: { type: String, default: '' }
  }
}
</script>
<style scoped>
.efg-intro { color: #475569; font-size: 13px; line-height: 1.7; margin-bottom: 16px; }
.efg-choice-label { color: #303133; font-size: 13px; font-weight: 600; margin-bottom: 10px; }
.efg-choice-label span { color: #f56c6c; font-weight: 400; margin-left: 4px; }
.efg-radio-group { display: flex; }
.efg-radio-group >>> .el-radio-button { flex: 1; }
.efg-radio-group >>> .el-radio-button__inner { width: 100%; }
.efg-requirements { display: grid; gap: 6px; margin-top: 16px; padding: 12px; border-radius: 6px; background: #f8fafc; color: #606266; font-size: 13px; line-height: 1.6; }
.efg-warning { margin-top: 14px; padding: 10px 12px; border-left: 3px solid #e6a23c; background: #fffaf0; color: #8a6326; font-size: 13px; line-height: 1.6; }
</style>