<template>
  <el-dialog
    :visible="visible"
    :title="title || '市电分时活动数据'"
    width="820px"
    top="6vh"
    append-to-body
    :close-on-click-modal="false"
    @update:visible="$emit('update:visible', $event)">
    <div class="efd-summary">
      <div><span>核算期</span><b>{{ startDate }} ~ {{ endDate }}</b></div>
      <div><span>区域</span><b>{{ region || '—' }}</b></div>
      <div><span>因子粒度</span><b>{{ granularityLabel }}</b></div>
      <div><span>总电量</span><b>{{ Number(totalKwh || 0).toLocaleString() }} kWh</b></div>
    </div>
    <div class="efd-table-wrap">
      <table class="efd-table">
        <thead>
          <tr>
            <th v-for="column in columns" :key="column">{{ column }}</th>
            <th>数据来源</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(row, index) in rows" :key="index">
            <td>{{ row.period }}</td>
            <td v-if="granularity === 'hour'">{{ hourLabel(row.hour) }}</td>
            <td>{{ Number(row.kwh || 0).toLocaleString() }}</td>
            <td>{{ row.factor == null ? '—' : Number(row.factor).toFixed(4) }}</td>
            <td>{{ row.emission == null ? '—' : Number(row.emission).toLocaleString() }}</td>
            <td>{{ row.dataSource || '电表/电量台账' }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="efd-tip">
      本明细按阶段 2 冻结的 {{ granularityLabel }}粒度展示；不能在此切换粒度。如需调整，请返回阶段 2。
    </div>
    <div slot="footer">
      <el-button size="small" @click="$emit('update:visible', false)">关闭</el-button>
    </div>
  </el-dialog>
</template>
<script>
import { ELECTRICITY_GRANULARITY_LABELS, detailColumnsFor, periodForRecord } from '@/utils/electricityFactorGranularity'
export default {
  name: 'ElectricityFactorDetailDialog',
  props: {
    visible: { type: Boolean, default: false },
    title: { type: String, default: '' },
    granularity: { type: String, default: 'hour' },
    startDate: { type: String, default: '' },
    endDate: { type: String, default: '' },
    region: { type: String, default: '' },
    totalKwh: { type: [Number, String], default: 0 },
    rows: { type: Array, default: () => [] }
  },
  computed: {
    columns() { return detailColumnsFor(this.granularity) },
    granularityLabel() { return ELECTRICITY_GRANULARITY_LABELS[this.granularity] || '小时' }
  },
  methods: {
    hourLabel(hour) { return periodForRecord('hour', this.startDate, hour).split(' ')[1] || '—' }
  }
}
</script>
<style scoped>
.efd-summary { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; margin-bottom: 14px; }
.efd-summary > div { padding: 10px; border: 1px solid #ebeef5; border-radius: 6px; background: #f8fafc; }
.efd-summary span { display: block; color: #909399; font-size: 12px; margin-bottom: 4px; }
.efd-summary b { color: #303133; font-size: 13px; }
.efd-table-wrap { max-height: 480px; overflow: auto; border: 1px solid #ebeef5; }
.efd-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.efd-table th, .efd-table td { padding: 8px 10px; border-bottom: 1px solid #ebeef5; text-align: left; }
.efd-table th { position: sticky; top: 0; z-index: 1; background: #f5f7fa; color: #606266; font-weight: 600; }
.efd-tip { margin-top: 12px; color: #909399; font-size: 12px; line-height: 1.6; }
</style>