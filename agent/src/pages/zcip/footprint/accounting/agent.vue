<template>
  <div class="agent-page">
    <!-- ===== 任务详情页（九阶段核算） ===== -->
    <!-- 说明：任务列表/选品入口属工作台（#/agent-center/apps/carbon-accounting），
         本页面为任务详情页，直接进入九阶段流程；页内原 task-list 模式已回退移除。 -->
    <div class="task-active-mode">

    <div class="agent-body">
      <!-- 左侧：智能体对话框 -->
      <div class="agent-chat-container">
          <div class="chat-header">
          <div class="header-title">
            <AgentIcon icon="ai-core" :size="26" />
            <span class="chat-name-highlight" style="font-weight:600; margin-left: 8px; font-size:16px;">小易</span>
            <span class="product-name-badge" v-if="currentProductName">{{ currentProductName }}</span>
          </div>
          <div class="header-actions">
            <span class="token-counter" v-if="estimatedTokens > 0">
              <i class="el-icon-coin"></i> {{ formattedTokens }}
            </span>
            <span class="back-link-agent" @click="goBackToUpper"><i class="el-icon-back"></i> 返回</span>
            <span class="toolbar-icon-sep" @click="resetSession"><i class="el-icon-refresh-left"></i> 重置</span>
          </div>
        </div>

        <div class="chat-messages" ref="chatMessagesRef">
          <div v-for="msg in messages" :key="msg.id"
            :class="['message-row', `message--${msg.role}`]">
            <div class="msg-avatar">
              <AgentIcon v-if="msg.role === 'assistant'" icon="ai-core" :size="26" />
              <i v-else class="el-icon-user"></i>
            </div>
            <div class="msg-body">
              <div class="msg-text" v-html="renderMarkdown(msg.content)"></div>
              <div v-if="msg.suggestions && msg.suggestions.length" class="msg-suggestions">
                <span v-for="(s, i) in msg.suggestions" :key="i" class="suggestion-btn" :class="{ 'suggestion-disabled': isTyping }" @click="!isTyping && sendSuggestion(s)">{{ s }}</span>
              </div>
              <div class="msg-footer">
                <span class="msg-time">{{ msg.timestamp }}</span>
                <div class="msg-actions" v-if="msg.role === 'assistant'">
                  <span class="msg-action-btn" title="复制内容" @click="copyMessageContent(msg.content)">
                    <i class="el-icon-document-copy"></i>
                  </span>
                  <span class="msg-action-btn" title="重新生成" @click="regenerateMessage(msg.id)">
                    <i class="el-icon-refresh"></i>
                  </span>
                </div>
                <div class="msg-actions" v-else-if="msg.role === 'user'">
                  <span class="msg-action-btn" title="复制内容" @click="copyMessageContent(msg.content)">
                    <i class="el-icon-document-copy"></i>
                  </span>
                </div>
              </div>
            </div>
          </div>

          <!-- 底部占位 -->
          <!-- 打字指示器 -->
          <div v-if="isTyping" class="message-row message--assistant">
            <div class="msg-avatar">
              <AgentIcon icon="ai-core" :size="26" />
            </div>
            <div class="msg-body">
              <div class="typing-indicator">
                <span></span><span></span><span></span>
              </div>
            </div>
          </div>
        </div>

        <div class="chat-input-area">
          <!-- 快捷指令面板 -->
          <div v-if="showCmdPanel" class="cmd-panel">
            <div class="cmd-panel-header">
              <span class="cmd-panel-title"><i class="el-icon-s-opportunity"></i> 快捷指令</span>
              <span class="cmd-panel-close" @click="showCmdPanel = false"><i class="el-icon-close"></i></span>
            </div>
            <div class="cmd-panel-body">
              <div class="cmd-group">
                <div class="cmd-group-title">核算操作</div>
                <div class="cmd-list">
                  <span class="cmd-item" @click="useCmd('开始核算')"><i class="el-icon-video-play"></i> 开始核算</span>
                  <span class="cmd-item" @click="useCmd('下一步')"><i class="el-icon-right"></i> 下一步</span>
                  <span class="cmd-item" @click="useCmd('查看结果')"><i class="el-icon-view"></i> 查看结果</span>
                  <span class="cmd-item" @click="useCmd('重算')"><i class="el-icon-refresh"></i> 重算</span>
                </div>
              </div>
              <div class="cmd-group">
                <div class="cmd-group-title">配置向导</div>
                <div class="cmd-list">
                  <span class="cmd-item cmd-item-highlight" @click="useCmd('配置边界')"><i class="el-icon-set-up"></i> 边界配置向导</span>
                  <span class="cmd-item cmd-item-highlight" @click="useCmd('确认数据来源')"><i class="el-icon-document-checked"></i> 数据确认向导</span>
                </div>
              </div>
              <div class="cmd-group">
                <div class="cmd-group-title">数据查询</div>
                <div class="cmd-list">
                  <span class="cmd-item" @click="useCmd('查询排放因子')"><i class="el-icon-search"></i> 查询排放因子</span>
                  <span class="cmd-item" @click="useCmd('查看核算边界')"><i class="el-icon-set-up"></i> 查看核算边界</span>
                  <span class="cmd-item" @click="useCmd('查看数据校验结果')"><i class="el-icon-circle-check"></i> 校验结果</span>
                </div>
              </div>
              <div class="cmd-group">
                <div class="cmd-group-title">报告导出</div>
                <div class="cmd-list">
                  <span class="cmd-item" @click="useCmd('导出碳足迹报告')"><i class="el-icon-document"></i> 导出报告</span>
                  <span class="cmd-item" @click="useCmd('导出计算数据')"><i class="el-icon-download"></i> 导出数据</span>
                </div>
              </div>
            </div>
          </div>
          <div class="input-box">
            <textarea
              class="input-textarea"
              v-model="inputText"
              placeholder="提问或输入指令（输入 / 呼出快捷指令）…"
              rows="1"
              @keydown.enter.exact="handleSendKey"
              @input="autoResizeTextarea"
              ref="inputTextareaRef"
            ></textarea>
            <div class="input-box-footer">
              <div class="input-toolbar">
                <span class="toolbar-icon" title="快捷指令" @click="showCmdPanel = !showCmdPanel"><i class="el-icon-s-opportunity"></i></span>
                <span class="toolbar-icon" title="语音输入" @click="$message.info('语音输入功能开发中')"><i class="el-icon-microphone"></i></span>
                <span class="toolbar-icon" title="图片上传" @click="$message.info('图片上传功能开发中')"><i class="el-icon-picture"></i></span>
                <span class="toolbar-icon" title="附件上传（Excel 核算清单）" @click="triggerUpload">
                  <i class="el-icon-upload2"></i>
                </span>
                <input ref="inputFileInput" type="file" accept=".xlsx,.xls" style="display:none" @change="handleInputFileChange" />
              </div>
              <button class="send-btn" :disabled="!inputText.trim() || isTyping" @click="handleSend">
                <i class="el-icon-s-promotion"></i>
              </button>
            </div>
          </div>
        </div>
              </div>

      <!-- 右侧：阶段0=标准库+解析内容上下布局，阶段1+=全屏内容 -->
      <aside class="agent-resources-sidebar">
        <!-- 九阶段进度条（单行：圆圈+名称） -->
        <div class="phase-progress-bar">
          <div class="phase-track">
            <div v-for="(phase, idx) in phases" :key="phase.key"
              :class="['phase-track-node', { 'track-active': idx === currentStepIndex, 'track-done': idx < currentStepIndex }]"
              @click="jumpToPhase(idx)">
              <div class="track-dot">
                <i v-if="idx < currentStepIndex" class="el-icon-check"></i>
                <span v-else>{{ idx + 1 }}</span>
              </div>
              <span class="track-label">{{ phase.name }}</span>
              <div v-if="idx < phases.length - 1" :class="['track-line', { 'track-line-done': idx < currentStepIndex || idx === currentStepIndex - 0.5 }]"></div>
            </div>
          </div>
        </div>

        <!-- 阶段1：政策标准（公共组件） -->
        <stage-one-panel v-if="currentStepIndex === 0" v-model="selectedStandard" :standards="standardsWithSelection" :selected-standard-config="selectedStandardConfig" @change="selectStandard"></stage-one-panel>

        <!-- 阶段2及以后：解析内容区；阶段1由 StageOnePanel 统一渲染 -->
        <div v-if="currentStepIndex !== 0" class="sidebar-lower sidebar-lower-full">
          <!-- 条件链锚点：保证后续 v-else-if 分支有合法起点 -->
          <template v-if="false"></template>
          <!-- 阶段 1：核算边界配置 -->
          <div v-else-if="currentStepIndex === 1" class="parsing-section">
            <boundary-stage-panel
              :source-label="boundarySourceLabel"
              :date-range.sync="boundaryDateRange"
              :time-recommendation="stdTimeBoundary"
              :factor-libs.sync="selectedFactorLibs"
              :factor-options="availableFactorLibs()"
              :standard-code="selectedStandard"
              :elec-factor-mode="elecFactorMode"
              :elec-factor-granularity="elecFactorGranularity"`r`n              :show-granularity="true"
              :timespace-available="hasTimespaceFactorForRegion()"
              :show-quick-add="true"
              :show-mc-sample="true"
              :mc-sample-size.sync="boundaryConfig.mcSampleSize"
              @date-change="onDateRangeChange"
              @select-all="selectAllFactorLibs"
              @quick-add="openEnterpriseFactorQuickAdd"
              @elec-mode-change="onElecFactorModeChange"
              @elec-granularity-change="onElecFactorGranularityChange"
            >
              <div v-if="runtimeProfile && runtimeProfile.boundarySchema" class="boundary-edit-row boundary-runtime-schema">
                <span class="boundary-edit-label">运行 Profile</span>
                <div class="boundary-edit-group" style="flex:1;flex-wrap:wrap;">
                  <el-tag size="mini" type="info" effect="plain">{{ runtimeProfile.profileKey }} · {{ runtimeProfile.runtimeVersion }}</el-tag>
                  <template v-for="field in runtimeProfile.boundarySchema">
                    <div v-if="field.key !== 'lifecycleScope' && field.key !== 'unitType' && field.key !== 'allocationRule' && field.key !== 'cutoffItemThreshold' && field.key !== 'cutoffTotalThreshold' && field.key !== 'timeBoundary'" :key="field.key" style="display:flex;align-items:center;gap:6px;margin-top:6px;">
                      <span style="font-size:12px;color:#606266;min-width:96px;">{{ field.label }}</span>
                      <el-input v-if="field.type === 'text' || field.type === 'textarea'" v-model="boundaryConfig[field.key]" size="mini" :disabled="isRuntimeFieldLocked(field.key)" :placeholder="field.help || field.label" style="flex:1;min-width:150px;"></el-input>
                      <el-input-number v-else-if="field.type === 'number'" :value="boundaryConfig[field.key]" size="mini" :disabled="isRuntimeFieldLocked(field.key)" controls-position="right" style="width:150px;" @change="onRuntimeFieldChange(field.key, $event)"></el-input-number>
                      <el-select v-else v-model="boundaryConfig[field.key]" size="mini" :disabled="isRuntimeFieldLocked(field.key)" style="flex:1;min-width:150px;">
                        <el-option v-for="opt in field.options" :key="opt.value" :label="opt.label" :value="opt.value"></el-option>
                      </el-select>
                    </div>
                  </template>
                </div>
              </div>
              <!-- 1. 生命周期范围（只有标准明确给出 scopeFixedValue 时才固定） -->
              <div class="boundary-edit-row">
                <span class="boundary-edit-label">生命周期范围</span>
                <template v-if="isBoundaryLocked('lifecycleScope')">
                  <span class="boundary-locked-value">{{ stdScopeLabel }}</span>
                  <el-tag size="mini" type="info" effect="plain" class="boundary-locked-tag">标准明确系统边界</el-tag>
                </template>
                <el-select v-else v-model="boundaryConfig.lifecycleScope" size="mini" class="boundary-edit-control" @change="onBoundaryEdit('lifecycleScope')">
                  <el-option label="摇篮到坟墓" value="cradle-to-grave"></el-option>
                  <el-option label="摇篮到大门" value="cradle-to-gate"></el-option>
                  <el-option label="大门到大门" value="gate-to-gate"></el-option>
                </el-select>
              </div>
              <!-- 标准固定的阶段清单（只读展示，不等同于生命周期范围锁定） -->
              <div v-if="boundaryIncludedStageNames.length" class="boundary-edit-row boundary-stages-row">
                <span class="boundary-edit-label">纳入阶段</span>
                <span class="boundary-stages-text">{{ boundaryIncludedStageNames.join(' · ') }}</span>
                <el-tag v-if="stdStagesFixed" size="mini" type="info" effect="plain" class="boundary-locked-tag">标准固定</el-tag>
                <el-tag v-else size="mini" type="warning" effect="plain" class="boundary-locked-tag">场景默认</el-tag>
              </div>
              <!-- 2. 量化单位 -->
              <div class="boundary-edit-row">
                <span class="boundary-edit-label">量化单位</span>
                <template v-if="isBoundaryLocked('unitType')">
                  <span class="boundary-locked-value">{{ boundaryUnitTypeLabel }}</span>
                  <el-tag size="mini" type="info" effect="plain" class="boundary-locked-tag">标准固定</el-tag>
                  <span class="boundary-locked-detail">{{ boundaryConfig.unitDetail }}</span>
                </template>
                <div v-else class="boundary-edit-group">
                  <el-select v-model="boundaryConfig.unitType" size="mini" class="boundary-edit-type" @change="onBoundaryEdit('unitType')">
                    <el-option label="声明单位" value="declaration"></el-option>
                    <el-option label="功能单位" value="functional"></el-option>
                  </el-select>
                  <el-input v-model="boundaryConfig.unitDetail" size="mini" class="boundary-edit-detail" :placeholder="boundaryConfig.unitType === 'declaration' ? '如：1台产品' : '如：1kg产品'"></el-input>
                </div>
              </div>
              <!-- 3. 分配规则 -->
              <div class="boundary-edit-row">
                <span class="boundary-edit-label">分配规则</span>
                <template v-if="isBoundaryLocked('allocationRule')">
                  <span class="boundary-locked-value boundary-locked-long">{{ stdAllocationLabel }}</span>
                  <el-tag size="mini" type="info" effect="plain" class="boundary-locked-tag">标准固定</el-tag>
                </template>
                <el-select v-else v-model="boundaryConfig.allocationRule" size="mini" class="boundary-edit-control" @change="onBoundaryEdit('allocationRule')">
                  <el-option label="质量分配" value="mass"></el-option>
                  <el-option label="经济分配" value="economic"></el-option>
                  <el-option label="能源分配" value="energy"></el-option>
                </el-select>
              </div>
              <!-- 4. 取舍规则：单项与累计合并展示，数据仍分别判定 -->
              <div class="boundary-edit-row boundary-cutoff-row">
                <span class="boundary-edit-label">取舍阈值</span>
                <div class="boundary-cutoff-list">
                  <div class="boundary-cutoff-item">
                    <span class="boundary-cutoff-name">单项</span>
                    <template v-if="isBoundaryLocked('cutoffItemThreshold')">
                      <span class="boundary-cutoff-static">≤ {{ stdCutoffItem }}</span>
                      <el-tag size="mini" type="info" effect="plain" class="boundary-locked-tag">标准固定</el-tag>
                    </template>
                    <template v-else>
                      <span class="boundary-edit-prefix">≤</span>
                      <el-input v-model="boundaryConfig.cutoffItemThreshold" size="mini" class="boundary-edit-cutoff"></el-input>
                      <el-tag size="mini" type="warning" effect="plain">建议默认</el-tag>
                    </template>
                  </div>
                  <span class="boundary-cutoff-separator" aria-hidden="true"></span>
                  <div class="boundary-cutoff-item">
                    <span class="boundary-cutoff-name">累计</span>
                    <template v-if="isBoundaryLocked('cutoffTotalThreshold')">
                      <span class="boundary-cutoff-static">≤ {{ stdCutoffTotal }}</span>
                      <el-tag size="mini" type="info" effect="plain" class="boundary-locked-tag">标准固定</el-tag>
                    </template>
                    <template v-else>
                      <span class="boundary-edit-prefix">≤</span>
                      <el-input v-model="boundaryConfig.cutoffTotalThreshold" size="mini" class="boundary-edit-cutoff"></el-input>
                      <el-tag size="mini" type="warning" effect="plain">建议默认</el-tag>
                    </template>
                  </div>
                </div>
              </div>
            </boundary-stage-panel>
          </div>

          <!-- 阶段4/5：智能体自动执行状态与结果；不单独人工确认 -->
          <div v-if="currentStepIndex >= 3 && currentStepIndex <= 4" class="stage456-auto-panel">
            <div class="stage456-auto-head">
              <div>
                <span class="stage456-auto-kicker">智能体自动编排</span>
                <h3>{{ currentStepIndex === 3 ? '阶段四 · 活动数据' : '阶段五 · 核算因子' }}</h3>
                <p>阶段4、5自动执行并汇总结果，统一在阶段6人工确认。</p>
              </div>
              <el-tag size="small" type="warning" effect="plain">无需单独确认</el-tag>
            </div>
            <div class="stage456-auto-steps">
              <div v-for="(step, index) in stage456Orchestration.steps" :key="step.skillId" class="stage456-auto-step" :class="'is-' + step.status">
                <span class="stage456-auto-index">{{ index + 1 }}</span>
                <div class="stage456-auto-main">
                  <strong>{{ step.stage }} · {{ step.name }}</strong>
                  <span>Skill：{{ step.skillName }}<em v-if="step.promptModified" class="stage456-skill-modified">模板已修改</em></span>
                  <small v-if="step.result">{{ step.result }}</small>
                  <small v-else-if="step.status === 'running'" class="is-running-text"><i class="el-icon-loading"></i> 智能体执行中…</small>
                  <small v-else class="is-pending-text">等待前序步骤完成</small>
                </div>
                <el-tag size="mini" :type="step.status === 'done' ? 'success' : (step.status === 'running' ? 'warning' : 'info')" effect="plain">
                  {{ step.status === 'done' ? '已完成' : (step.status === 'running' ? '执行中' : '待执行') }}
                </el-tag>
              </div>
            </div>
            <div class="stage456-auto-footer">
              <i class="el-icon-info"></i>
              阶段4、5的采集与匹配结果将与数据校验事项一起进入阶段6，由用户统一确认。
            </div>
          </div>
          <!-- 阶段四/五/六数据质检（双页签） -->
          <div v-else-if="currentStepIndex === 5 && validationStep >= 1 && validationStep <= 4" class="parsing-section">
            <div class="content-header">
              <div class="content-header-row">
                <i class="el-icon-warning-outline"></i>
                <span class="content-header-title">阶段六 · 数据补数与核对</span>
                <span class="content-header-sub">阶段4自动采集，缺失数据在此批量补充；异常补完后在数据清单完成最终核对</span>
              </div>
            </div>

            <!-- 页签头部：segmented control 风格（仅阶段6显示） -->
            <div v-if="currentStepIndex === 5" class="val-tab-header">
              <div :class="['val-tab-btn', { active: validationActiveTab === 'validation' }]" @click="validationActiveTab = 'validation'">
                <i class="el-icon-warning-outline"></i>
                <span>补数工作台</span>
                <em class="val-tab-badge" v-if="validationItems.filter(v => v.status !== 'resolved' && v.status !== 'skipped').length">{{ validationItems.filter(v => v.status !== 'resolved' && v.status !== 'skipped').length }}</em>
              </div>
              <div :class="['val-tab-btn', { active: validationActiveTab === 'activity' }]" @click="validationActiveTab = 'activity'">
                <i class="el-icon-document-copy"></i>
                <span>数据清单核对</span>
              </div>
            </div>

            <div v-if="currentStepIndex === 5 && validationActiveTab === 'validation'" class="stage6-batch-banner">
              <i class="el-icon-s-data"></i>
              <span>阶段4已由智能体自动采集。本页用于集中补齐缺失数据、批量采纳建议值或上传补充材料；补完后请到「数据清单核对」完成最终确认。</span>
            </div>
            <div v-if="currentStepIndex === 5 && validationActiveTab === 'validation' && validationItems.length === 0" class="val-empty-success">
              <i class="el-icon-circle-check"></i>
              <div>
                <strong>数据校验全部通过</strong>
                <p>智能体已完成活动数据采集、因子匹配与五维数据校验，当前没有待补充或待确认事项。</p>
              </div>
            </div>
            <!-- 页签1：校验项列表（仅阶段6显示）— 上下三段式 -->
            <div v-if="currentStepIndex === 5 && validationActiveTab === 'validation'" class="val-tab-content">
              <div class="stage6-batch-guide">
                <div class="stage6-batch-guide-main">
                  <span class="stage6-batch-guide-kicker">阶段4自动采集补充入口</span>
                  <strong>{{ stage6MissingCount() }} 项缺失，{{ stage6PendingCount() }} 项待确认</strong>
                  <p>先在补数工作台集中补齐缺失数据；少量异常可直接到数据清单核对。</p>
                </div>
                <el-button type="primary" size="mini" plain @click="openStage6Tab('activity')">去数据清单核对</el-button>
              </div>

              <!-- ① 补充/确认清单（全宽，可下载） -->
              <div class="val-section val-checklist-section">
                <div class="val-section-header">
                  <div class="val-section-title">
                    <i class="el-icon-warning-outline"></i>
                    <span>补充 / 确认清单</span>
                    <el-tag size="mini" type="danger" effect="plain" v-if="validationItems.filter(v => v.status === 'missing').length">
                      缺失 {{ validationItems.filter(v => v.status === 'missing').length }}
                    </el-tag>
                    <el-tag size="mini" type="warning" effect="plain" v-if="validationItems.filter(v => v.status === 'pending').length">
                      待确认 {{ validationItems.filter(v => v.status === 'pending').length }}
                    </el-tag>
                  </div>
                  <el-button size="mini" type="text" icon="el-icon-download" @click="downloadMissingChecklist">下载清单</el-button>
                </div>
                <div class="val-checklist-body">
                  <div v-for="item in validationItems.filter(v => v.status !== 'resolved' && v.status !== 'skipped')" :key="'ck-' + item.id" class="checklist-item">
                    <div class="checklist-item-info">
                      <i :class="item.status === 'missing' ? 'el-icon-error' : 'el-icon-question'" :style="{ color: item.status === 'missing' ? '#f56c6c' : '#e6a23c', fontSize: '14px' }"></i>
                      <span class="checklist-item-name">{{ item.ioName }}</span>
                      <el-tag size="mini" :type="item.status === 'missing' ? 'danger' : 'warning'" effect="plain">{{ item.stage }}</el-tag>
                      <el-tag size="mini" type="info" effect="plain">{{ item.statusLabel }}</el-tag>
                    </div>
                    <div class="checklist-item-desc">{{ item.label }}</div>
                    <div class="checklist-item-actions">
                      <el-button type="text" size="mini" @click="focusStage6Issue(item)">在数据清单中定位</el-button>
                    </div>
                    <div class="checklist-item-suggest">
                      <i class="el-icon-paperclip"></i>
                      <span>建议上传：{{ item.supplementHint || '相关数据台账/清单文件' }}</span>
                    </div>
                  </div>
                  <div v-if="validationItems.filter(v => v.status === 'resolved').length > 0" class="checklist-resolved-tip">
                    <i class="el-icon-circle-check" style="color:#67c23a"></i>
                    已处理 {{ validationItems.filter(v => v.status === 'resolved').length }} 项
                  </div>
                </div>
              </div>

              <!-- ② 文件上传（全宽） -->
              <div class="val-section val-upload-section">
                <div class="val-section-header">
                  <div class="val-section-title">
                    <i class="el-icon-upload2"></i>
                    <span>材料上传</span>
                  </div>
                </div>
                <div class="val-upload-body">
                  <el-upload
                    action="#"
                    :auto-upload="false"
                    :show-file-list="false"
                    :on-change="handleSupplementFile"
                    multiple
                    drag
                    accept=".xlsx,.xls,.csv,.pdf,.jpg,.png"
                  >
                    <i class="el-icon-upload"></i>
                    <div class="el-upload__text">将文件拖到此处，或<em>点击上传</em></div>
                    <div class="el-upload__tip" slot="tip">支持 Excel / PDF / 图片格式</div>
                  </el-upload>
                  <div class="supplement-file-list" v-if="supplementFiles.length > 0">
                    <div v-for="(f, i) in supplementFiles" :key="i" class="supplement-file-item">
                      <i :class="getFileIcon(f.name)"></i>
                      <span class="supplement-file-name">{{ f.name }}</span>
                      <span class="supplement-file-status" v-if="f.parsed"><i class="el-icon-circle-check"></i> 已解析</span>
                    </div>
                  </div>
                </div>
              </div>

              <!-- ③ 可编辑列表（全宽，逐项填报/确认） -->
              <div class="val-section val-edit-section">
                <div class="val-section-header">
                  <div class="val-section-title">
                    <i class="el-icon-edit-outline"></i>
                    <span>逐项填报 / 确认</span>
                  </div>
                </div>
                <div class="val-edit-list">
                  <div v-for="item in validationItems" :key="item.id" :data-stage6-issue-id="item.id" class="validation-task-card" :class="[`is-status-${item.status}`, { 'stage6-issue-focus': stage6FocusIssueId === item.id }]">
                    <div class="vtc-header">
                      <div class="vtc-title">
                        <el-tag size="mini" effect="dark" type="info">{{ item.stage }}</el-tag>
                        <i class="el-icon-arrow-right vtc-arrow"></i>
                        <el-tag size="mini" effect="plain" type="success">{{ item.process }}</el-tag>
                        <span class="vtc-problem-desc">
                          <i :class="item.status === 'missing' ? 'el-icon-warning-outline' : 'el-icon-info'" :style="{ color: item.status === 'missing' ? '#f56c6c' : '#e6a23c', marginRight: '4px' }"></i>
                          {{ item.label }}
                        </span>
                      </div>
                      <div class="vtc-status">
                        <el-tag size="small" :type="statusTagType(item.status)">{{ item.statusLabel }}</el-tag>
                      </div>
                    </div>
                    <div class="vtc-body">
                      <div class="vtc-data-field">
                        <span class="vtc-label">{{ item.ioType === 'input' ? '输入项' : '输出项' }}名称：</span>
                        <span class="vtc-value-name">{{ item.ioName }}</span>
                      </div>
                      <div class="vtc-data-field">
                        <span class="vtc-label">{{ item.status === 'missing' ? '待填报数值' : '待确认数值' }}：</span>
                        <div v-if="item.status !== 'resolved' && item.status !== 'skipped'" class="vtc-input-group">
                          <el-input size="small" v-model="item.value" placeholder="请输入..." style="width: 140px;">
                            <template slot="append" v-if="item.unit">{{ item.unit }}</template>
                          </el-input>
                        </div>
                        <div v-else class="vtc-readonly-val">
                           <strong>{{ item.value || '—' }}</strong>
                        </div>
                      </div>
                      <div class="vtc-data-field vtc-recommend-field" v-if="item.recommended !== undefined && item.status !== 'resolved' && item.status !== 'skipped'">
                        <span class="vtc-label">智能体推荐值：</span>
                        <span class="vtc-recommend-val">{{ item.recommended }}{{ item.unit ? ' ' + item.unit : '' }}</span>
                        <span class="vtc-recommend-note">{{ item.recommendNote }}</span>
                        <el-button type="text" size="mini" class="vtc-adopt-btn" @click="adoptRecommended(item)">采纳</el-button>
                      </div>
                      <div class="vtc-actions">
                        <el-button v-if="item.status !== 'resolved' && item.status !== 'skipped'" size="small" :type="item.status === 'missing' ? 'primary' : 'warning'" @click="handleValItemClick(item)">
                          <i class="el-icon-check"></i> {{ item.status === 'missing' ? '提交填报' : '确认数据' }}
                        </el-button>
                        <span v-else-if="item.status === 'resolved'" class="vtc-resolved-mark"><i class="el-icon-circle-check"></i> 已处理</span>
                        <span v-else class="vtc-skipped-mark"><i class="el-icon-remove-outline"></i> 已跳过</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <!-- 全部校验项处理完毕后的下一步入口 -->
              <div class="val-next-bar" v-if="currentStepIndex === 5 && validationAllResolved">
                <el-button type="primary" size="small" @click="finishValidation"><i class="el-icon-right"></i> 确认数据，进入碳足迹计算</el-button>
              </div>

            </div>

            <!-- 页签2：活动数据与因子（阶段4/5始终显示，阶段6按选中状态显示） -->
            <div v-if="currentStepIndex < 5 || validationActiveTab === 'activity'" class="val-tab-content">
              <div v-if="currentStepIndex === 5 && validationItems.some(v => v.status !== 'resolved' && v.status !== 'skipped')" class="stage6-activity-banner">
                <i class="el-icon-info"></i>
                <span>数据清单中带 <em>!</em> 的行存在待处理项。点击该行可在左侧查看确认；如需批量补数，请切回「补数工作台」。</span>
              </div>
              <div v-for="stage in modelStages" :key="stage.key" class="activity-stage-group">
                <div class="activity-stage-header">
                  <span :class="['stage-dot', stage.dotClass]"></span>
                  <strong>{{ stage.title }}</strong>
                  <el-tag size="mini" type="info">{{ stage.processes.length }} 个单元过程</el-tag>
                </div>
                <div v-for="proc in stage.processes" :key="proc.name" class="activity-proc-card">
                  <div class="activity-proc-title">
                    <i class="el-icon-cpu"></i>
                    <span>{{ proc.name }}</span>
                  </div>
                  <div class="activity-io-section">
                    <div class="activity-io-label"><i class="el-icon-bottom"></i> 输入流</div>
                    <div class="aet-table">
                      <div class="aet-header">
                        <span class="aet-col-name" style="background:#f5f7fa">名称</span>
                        <span class="aet-col-status" style="background:#f5f7fa">状态</span>
                        <span class="aet-col-val" style="background:#f5f7fa">活动数据</span>
                        <span class="aet-col-unit" style="background:#f5f7fa">单位</span>
                        <span class="aet-col-factor">排放因子</span>
                      </div>
                      <div v-for="(inp, inputIndex) in proc.inputs" :key="inp.name" :data-stage6-flow-id="stage6FlowId(stage, proc, inp, 'input', inputIndex)" class="aet-row aet-input-row is-clickable" :class="{ 'stage6-row-has-issue': issueForFlow(stage6FlowId(stage, proc, inp, 'input', inputIndex)) }" @click="onActivityRowClick(inp, proc, 'input')">
                        <span class="aet-col-name"><i v-if="inp.verified" class="el-icon-circle-check aet-verified-icon"></i>{{ inp.name }}</span>
                        <span class="aet-col-status"><el-tag v-if="issueForFlow(stage6FlowId(stage, proc, inp, 'input', inputIndex))" size="mini" :type="statusTagType(issueForFlow(stage6FlowId(stage, proc, inp, 'input', inputIndex)).status)" effect="plain">{{ issueForFlow(stage6FlowId(stage, proc, inp, 'input', inputIndex)).statusLabel }}</el-tag><span v-else class="aet-status-ok"><i class="el-icon-circle-check"></i> 正常</span></span>
                        <template v-if="isTsElec(inp, stage)">
                          <span class="aet-col-val">
                            <el-button type="text" size="mini" icon="el-icon-view" class="ts-view-btn" @click.stop="openTsDetail(inp, proc.name)">查看详情</el-button>
                          </span>
                          <span class="aet-col-unit">{{ inp.unit }}</span>
                          <span class="aet-col-factor aet-factor-none">—</span>
                        </template>
                        <template v-else>
                          <span class="aet-col-val">
                            <template v-if="currentStepIndex === 2"><span class="aet-val-hidden">—</span></template>
                            <template v-else><input class="aet-input" v-model="inp.value" /></template>
                          </span>
                          <span class="aet-col-unit">{{ inp.unit }}</span>
                          <span class="aet-col-factor" v-if="inp.factor"><input class="aet-input aet-factor-input" v-model="inp.factor" /><small>{{ inp.factorUnit }}</small></span>
                          <span class="aet-col-factor aet-factor-none" v-else>—</span>
                        </template>
                      </div>
                    </div>
                  </div>
                  <div class="activity-io-section">
                    <div class="activity-io-label"><i class="el-icon-top"></i> 输出流</div>
                    <div class="aet-table">
                      <div class="aet-header">
                        <span class="aet-col-name" style="background:#f5f7fa">名称</span>
                        <span class="aet-col-status" style="background:#f5f7fa">状态</span>
                        <span class="aet-col-val" style="background:#f5f7fa">活动数据</span>
                        <span class="aet-col-unit" style="background:#f5f7fa">单位</span>
                        <span class="aet-col-factor">排放因子</span>
                      </div>
                      <div v-for="(out, outputIndex) in proc.outputs" :key="out.name" :data-stage6-flow-id="stage6FlowId(stage, proc, out, 'output', outputIndex)" class="aet-row aet-output-row is-clickable" :class="{ 'stage6-row-has-issue': issueForFlow(stage6FlowId(stage, proc, out, 'output', outputIndex)) }" @click="onActivityRowClick(out, proc, 'output')">
                        <span class="aet-col-name"><i v-if="out.verified" class="el-icon-circle-check aet-verified-icon"></i>{{ out.name }}</span>
                        <span class="aet-col-status"><el-tag v-if="issueForFlow(stage6FlowId(stage, proc, out, 'output', outputIndex))" size="mini" :type="statusTagType(issueForFlow(stage6FlowId(stage, proc, out, 'output', outputIndex)).status)" effect="plain">{{ issueForFlow(stage6FlowId(stage, proc, out, 'output', outputIndex)).statusLabel }}</el-tag><span v-else class="aet-status-ok"><i class="el-icon-circle-check"></i> 正常</span></span>
                        <span class="aet-col-val"><input class="aet-input" v-model="out.value" /></span>
                        <span class="aet-col-unit">{{ out.unit }}</span>
                        <span class="aet-col-factor" v-if="out.factor"><input class="aet-input aet-factor-input" v-model="out.factor" /><small>{{ out.factorUnit }}</small></span>
                        <span class="aet-col-factor aet-factor-none" v-else>—</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <!-- 阶段八（碳足迹分析）高级选项卡面板 -->
          <div v-else-if="currentStepIndex === 7" class="parsing-section analysis-section">
            <div class="content-header">
              <div class="content-header-row">
                <i class="el-icon-data-line"></i>
                <span class="content-header-title">碳足迹数据分析中心</span>
                <span class="content-header-sub">高级统计学及因子拉动敏感度分析</span>
              </div>
            </div>

            <!-- 分页选项卡头部 -->
            <div class="analysis-tabs-header">
              <div :class="['tab-item', { active: analysisActiveTab === 'routine' }]" @click="analysisActiveTab = 'routine'">常规分析</div>
              <div :class="['tab-item', { active: analysisActiveTab === 'uncertainty' }]" @click="analysisActiveTab = 'uncertainty'">不确定性分析</div>
              <div :class="['tab-item', { active: analysisActiveTab === 'sensitivity' }]" @click="analysisActiveTab = 'sensitivity'">敏感度分析</div>
            </div>

            <!-- 页签内容容器 -->
            <div class="analysis-tab-content">
              <!-- 1. 常规分析 -->
              <div v-if="analysisActiveTab === 'routine'" class="tab-pane">
                <div class="kpi-grid-rich">
                  <div v-for="k in analysisProfile.kpis" :key="k.label" class="kpi-card-rich">
                    <span class="kpi-rich-label">{{ k.label }}</span>
                    <strong :class="['kpi-rich-val', k.cls]">{{ k.value }} <small v-if="k.unit">{{ k.unit }}</small> <small v-if="k.sub">{{ k.sub }}</small></strong>
                  </div>
                </div>

                <h5 class="chart-section-title">{{ analysisProfile.yoyTitle }}</h5>
                <div class="yoy-chart-container">
                  <div v-for="(row, idx) in analysisProfile.yoyRows" :key="idx" class="yoy-row">
                    <div class="yoy-row-header">
                      <span class="yoy-stage-name">{{ row.name }}</span>
                      <span :class="['yoy-stage-rate', row.rateCls]">{{ row.rateText }}</span>
                    </div>
                    <div class="yoy-bar-pair">
                      <div class="yoy-bar-item">
                        <span class="yoy-bar-label">本期</span>
                        <div class="yoy-bar-track"><div class="yoy-bar-fill curr-fill" :style="{ width: row.currWidth }"></div></div>
                        <span class="yoy-bar-val">{{ row.currText }}</span>
                      </div>
                      <div class="yoy-bar-item">
                        <span class="yoy-bar-label">上期</span>
                        <div class="yoy-bar-track"><div class="yoy-bar-fill base-fill" :style="{ width: row.prevWidth }"></div></div>
                        <span class="yoy-bar-val">{{ row.prevText }}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <h5 class="chart-section-title" style="margin-top: 15px;">{{ analysisProfile.momTitle }}</h5>
                <div class="mom-list-container">
                  <div class="mom-table-header">
                    <span class="m-proc">单元过程名称</span>
                    <span class="m-change">环比波动</span>
                  </div>
                  <div v-for="(row, idx) in analysisProfile.momRows" :key="idx" class="mom-table-row">
                    <span class="m-proc">{{ row.proc }}</span>
                    <span :class="['m-change', row.cls]">{{ row.change }}</span>
                  </div>
                </div>

                <div class="analysis-conclusion" style="margin-top: 12px;">
                  <i class="el-icon-info"></i>
                  <span>{{ analysisProfile.conclusionText }}</span>
                </div>

                <!-- 电力因子口径对比（仅启用分时分区时显示）-->
                <div v-if="powerFactorCompare.show" class="ts-compare-card">
                  <div class="ts-cmp-header">
                    <i class="el-icon-s-data"></i>
                    <span>生产阶段电力因子口径对比</span>
                    <el-tag size="mini" type="success" effect="plain" style="margin-left: 8px;">已启用分时分区</el-tag>
                  </div>
                  <div class="ts-cmp-body">
                    <!-- 左右对比 -->
                    <div class="ts-cmp-pair">
                      <div class="ts-cmp-side">
                        <div class="ts-cmp-side-label">常规口径（区域电网年均）</div>
                        <div class="ts-cmp-side-value">{{ powerFactorCompare.normalEmission.toLocaleString() }}<span class="ts-cmp-unit">kgCO₂e</span></div>
                        <div class="ts-cmp-side-sub">占总碳足迹 {{ powerFactorCompare.normalShare }}%</div>
                      </div>
                      <div class="ts-cmp-arrow">
                        <i class="el-icon-right"></i>
                      </div>
                      <div class="ts-cmp-side ts-cmp-side-active">
                        <div class="ts-cmp-side-label">分时分区口径</div>
                        <div class="ts-cmp-side-value">{{ powerFactorCompare.tsEmission.toLocaleString() }}<span class="ts-cmp-unit">kgCO₂e</span></div>
                        <div class="ts-cmp-side-sub">占总碳足迹 {{ powerFactorCompare.tsShare }}%</div>
                      </div>
                    </div>

                    <!-- 差异汇总 -->
                    <div class="ts-cmp-summary">
                      <div class="ts-cmp-sum-item">
                        <span class="ts-cmp-sum-label">电力排放差</span>
                        <span class="ts-cmp-sum-val" :class="powerFactorCompare.emisDiff <= 0 ? 'ts-cmp-down' : 'ts-cmp-up'">
                          {{ powerFactorCompare.emisDiff <= 0 ? '↓' : '↑' }}
                          {{ Math.abs(powerFactorCompare.emisDiff).toLocaleString() }} kgCO₂e
                          （{{ powerFactorCompare.emisDiffPct > 0 ? '+' : '' }}{{ powerFactorCompare.emisDiffPct }}%）
                        </span>
                      </div>
                      <div class="ts-cmp-sum-item">
                        <span class="ts-cmp-sum-label">总碳足迹</span>
                        <span class="ts-cmp-sum-val">
                          {{ powerFactorCompare.normalTotal.toLocaleString() }} → {{ powerFactorCompare.tsTotal.toLocaleString() }}
                          <span :class="powerFactorCompare.totalDiffPct <= 0 ? 'ts-cmp-down' : 'ts-cmp-up'">
                            （{{ powerFactorCompare.totalDiffPct > 0 ? '+' : '' }}{{ powerFactorCompare.totalDiffPct }}%）
                          </span>
                        </span>
                      </div>
                      <div class="ts-cmp-sum-item">
                        <span class="ts-cmp-sum-label">电力排放因子偏差</span>
                        <span class="ts-cmp-sum-val" :class="factorDeltaPct <= 0 ? 'ts-cmp-down' : 'ts-cmp-up'">
                          {{ factorDeltaPct <= 0 ? '↓' : '↑' }} {{ Math.abs(factorDeltaPct).toFixed(1) }}%
                        </span>
                      </div>
                    </div>

                    <!-- 分工序明细 -->
                    <div class="ts-cmp-table" v-if="powerFactorCompare.rows.length">
                      <div class="ts-cmp-tr ts-cmp-th">
                        <span class="ts-cmp-td-name">单元过程</span>
                        <span class="ts-cmp-td-num">常规排放</span>
                        <span class="ts-cmp-td-num">分时排放</span>
                        <span class="ts-cmp-td-num">偏差</span>
                        <span class="ts-cmp-td-num">排放差(kgCO₂e)</span>
                      </div>
                      <div v-for="r in powerFactorCompare.rows" :key="r.proc" class="ts-cmp-tr">
                        <span class="ts-cmp-td-name">{{ r.proc }}</span>
                        <span class="ts-cmp-td-num">{{ r.normalEmission.toLocaleString() }}</span>
                        <span class="ts-cmp-td-num ts-cmp-ts-factor">{{ r.tsEmission.toLocaleString() }}</span>
                        <span class="ts-cmp-td-num" :class="r.diffPct <= 0 ? 'ts-cmp-down' : 'ts-cmp-up'">
                          {{ r.diffPct > 0 ? '+' : '' }}{{ r.diffPct }}%
                        </span>
                        <span class="ts-cmp-td-num" :class="r.diffEmis <= 0 ? 'ts-cmp-down' : 'ts-cmp-up'">
                          {{ r.diffEmis > 0 ? '+' : '' }}{{ r.diffEmis.toLocaleString() }}
                        </span>
                      </div>
                    </div>

                    <div class="ts-cmp-tip">
                      <i class="el-icon-info"></i>
                      分时分区因子按企业所在区域（{{ tsRegion() }}）逐小时取值，并依各工序用电时刻加权；差异主要来自区域电网结构与该区域日内发电波动。
                    </div>
                  </div>
                </div>
              </div>

              <!-- 2. 不确定性分析 -->
              <div v-else-if="analysisActiveTab === 'uncertainty'" class="tab-pane">
                <div class="kpi-grid-rich">
                  <div class="kpi-card-rich">
                    <span class="kpi-rich-label">随机模拟次数 (N)</span>
                    <strong class="kpi-rich-val" style="color: #e6a23c;">{{ uncertaintyParams.sampleSize.toLocaleString() }} <small>次</small></strong>
                  </div>
                  <div class="kpi-card-rich">
                    <span class="kpi-rich-label">不确定度范围</span>
                    <strong class="kpi-rich-val" style="color: #e6a23c;">{{ uncertaintyRangeText }}</strong>
                  </div>
                  <div class="kpi-card-rich">
                    <span class="kpi-rich-label">分布均值 (μ)</span>
                    <strong class="kpi-rich-val" style="color: #e6a23c;">{{ formatEmission(totalCarbonEmission) }} <small>kgCO₂e</small></strong>
                  </div>
                  <div class="kpi-card-rich">
                    <span class="kpi-rich-label">标准差 (σ)</span>
                    <strong class="kpi-rich-val" style="color: #e6a23c;">{{ Math.round(totalCarbonEmission * 0.0594).toLocaleString() }} <small>kgCO₂e</small></strong>
                  </div>
                </div>
                <div class="ci-badge-box">
                  <span class="ci-label">{{ uncertaintyParams.confidenceLevel }}% 置信区间</span>
                  <div class="ci-value">{{ confidenceIntervalText }} <small>kgCO₂e</small></div>
                </div>
                <h5 class="chart-section-title">蒙特卡洛频数分布拟合图 (Monte Carlo Histogram + Normal Fit)</h5>
                <div ref="analysisMonteCarloChart" class="analysis-chart-container"></div>

                <!-- 不确定性来源分解 -->
                <h5 class="chart-section-title" style="margin-top: 12px;">不确定性来源分解 (Uncertainty Sources Breakdown)</h5>
                <div class="unc-src-grid">
                  <div v-for="src in analysisProfile.uncSources" :key="src.name" :class="['unc-src-card', src.cls]">
                    <div class="unc-src-header">
                      <span class="unc-src-name">{{ src.name }}</span>
                      <span class="unc-src-badge" :class="src.cls === 'unc-high' ? 'high' : (src.cls === 'unc-med' ? 'med' : 'low')">{{ src.badge }}</span>
                    </div>
                    <div class="unc-src-body">
                      <span class="unc-src-pct">{{ src.pct }}</span>
                      <span class="unc-src-detail">{{ src.detail }}</span>
                    </div>
                  </div>
                </div>

                <!-- 不确定性分析优化建议 -->
                <div class="analysis-suggestion-box sug-unc">
                  <div class="sug-header">
                    <i class="el-icon-warning-outline"></i>
                    <span>不确定性分析优化建议</span>
                  </div>
                  <div class="sug-body">
                    <div v-for="(sug, idx) in analysisProfile.uncSugs" :key="idx" class="sug-item">
                      <span class="sug-num">{{ idx + 1 }}</span>
                      <div class="sug-content">
                        <strong>{{ sug.title }}</strong>
                        <p>{{ sug.text }}</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <!-- 3. 敏感度分析 -->
              <div v-else-if="analysisActiveTab === 'sensitivity'" class="tab-pane">
                <!-- 变动比例设置区 -->
                <div class="sens-ratio-panel">
                  <span class="sens-ratio-label">因子变动比例：</span>
                  <el-radio-group v-model="sensitivityRatio" size="mini" class="sens-ratio-group">
                    <el-radio-button :label="5">±5%</el-radio-button>
                    <el-radio-button :label="10">±10%</el-radio-button>
                    <el-radio-button :label="20">±20%</el-radio-button>
                    <el-radio-button :label="30">±30%</el-radio-button>
                  </el-radio-group>
                  <div class="sens-ratio-custom">
                    <span class="sens-ratio-custom-label">自定义：</span>
                    <el-input-number v-model="sensitivityRatio" :min="1" :max="50" :step="1" size="mini" controls-position="right" class="sens-ratio-input"></el-input-number>
                    <span class="sens-ratio-unit">%</span>
                  </div>
                </div>

                <h5 class="chart-section-title" style="margin-top: 10px;">关键因子碳足迹敏感度排序 (Tornado) — 变动 ±{{ sensitivityRatio }}%</h5>
                <div class="sensitivity-list">
                  <div v-for="item in sensitivityImpactData" :key="item.name" class="sens-row">
                    <div class="sens-meta">
                      <strong class="sens-name">{{ item.name }}</strong>
                      <span :class="['sens-direction', item.coeff >= 0 ? 'corr-positive' : 'corr-negative']">
                        {{ item.coeff >= 0 ? '正相关 🔴' : '负相关 🟢' }} · 敏感度 {{ item.coeff >= 0 ? '+' : '' }}{{ item.coeff }}
                      </span>
                    </div>
                    <div class="sens-bar-container">
                      <span class="sens-impact-text">{{ item.impactValue >= 0 ? '+' : '' }}{{ formatEmission(item.impactValue) }} kgCO₂e</span>
                      <div v-if="item.coeff >= 0" class="sens-bar-track">
                        <div class="sens-bar-fill fill-pos" :style="{ width: item.barWidth + '%' }"></div>
                      </div>
                      <div v-else class="sens-bar-track-neg">
                        <div class="sens-bar-fill fill-neg" :style="{ width: item.barWidth + '%' }"></div>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- 敏感性分析优化建议 -->
                <div class="analysis-suggestion-box sug-sens">
                  <div class="sug-header">
                    <i class="el-icon-warning-outline"></i>
                    <span>敏感性分析减排优先级与行动建议</span>
                  </div>
                  <div class="sug-body">
                    <div v-for="sug in analysisProfile.sensSugs" :key="sug.pri" :class="['sug-item', sug.cls]">
                      <span :class="['sug-num', sug.numCls]">{{ sug.pri }}</span>
                      <div class="sug-content">
                        <strong>{{ sug.title }}</strong>
                        <p>{{ sug.text }}</p>
                        <div class="sug-kpi-mini">
                          <span v-for="(k, ki) in sug.kpis" :key="ki">{{ k }}</span>
                        </div>
                      </div>
                    </div>
                    <div class="sug-summary-row">
                      <span class="sug-summary-label">综合减排方向总结</span>
                      <span class="sug-summary-val">{{ analysisProfile.sensSummary }}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <!-- 阶段八闭合 end analysis-section -->

          <!-- 阶段九（碳足迹报告生成） -->
          <div v-else-if="currentStepIndex === 8 && reportViewMode === 'report'" class="parsing-section report-section">
            <div class="content-header">
              <div class="content-header-row">
                <i class="el-icon-document"></i>
                <span class="content-header-title">产品碳足迹核算报告</span>
                <span class="content-header-sub">{{ selectedStandard }}</span>
              </div>
            </div>

          <!-- ★ 第一章：评估目的与功能单位声明（封面卡片） -->
          <div class="report-section-card">
            <div class="section-card-header section-ch1">
              <span class="section-num">01</span>
              <div class="section-info">
                <strong>评估目的与功能单位声明</strong>
              </div>
            </div>
            <div class="report-cover">
              <strong class="cover-title">{{ reportProfile.coverTitle }}</strong>
            </div>
            <div class="report-meta-grid">
              <div class="meta-row"><span class="meta-lbl">评估产品</span><span class="meta-val">{{ reportProfile.product }}</span></div>
              <div class="meta-row"><span class="meta-lbl">规格型号</span><span class="meta-val">{{ reportProfile.model }}</span></div>
              <div class="meta-row"><span class="meta-lbl">核算标准</span><span class="meta-val">{{ selectedStandard }}</span></div>
              <div class="meta-row"><span class="meta-lbl">量化单位</span><span class="meta-val">{{ unitTypeLabel }} — {{ boundaryConfig.unitDetail }}</span></div>
              <div class="meta-row"><span class="meta-lbl">时间边界</span><span class="meta-val">{{ boundaryConfig.timeBoundary || '2024-01-01 - 2024-12-31' }}</span></div>
              <div class="meta-row"><span class="meta-lbl">电力因子精度</span><span class="meta-val">{{ elecFactorModeDesc }}</span></div>
            </div>
            <p class="section-desc">{{ reportProfile.lifeDesc }}</p>
          </div>

          <!-- ★ 第二章：系统边界与范围界定 -->
          <div class="report-section-card">
            <div class="section-card-header section-ch2">
              <span class="section-num">02</span>
              <div class="section-info">
                <strong>系统边界与范围界定</strong>
              </div>
            </div>
            <div class="report-meta-grid">
              <div class="meta-row"><span class="meta-lbl">量化边界</span><span class="meta-val">{{ lifecycleScopeLabel }}</span></div>
              <div class="meta-row"><span class="meta-lbl">分配规则</span><span class="meta-val">{{ allocationRuleLabel }}</span></div>
              <div class="meta-row"><span class="meta-lbl">取舍规则</span><span class="meta-val">{{ boundaryConfig.cutoffThreshold }}（单项&lt;{{ boundaryConfig.cutoffItemThreshold }}，累计≤{{ boundaryConfig.cutoffTotalThreshold }}）</span></div>
            </div>
            <p class="section-desc">{{ lifecycleScopeLabel }}，涵盖原材料获取阶段、生产制造阶段、运输分销阶段、产品使用阶段、报废回收阶段五大阶段，所有排放源计入或依取舍规则（单项 &lt; {{ boundaryConfig.cutoffItemThreshold }}、累计 ≤ {{ boundaryConfig.cutoffTotalThreshold }}）取舍。</p>
            <p v-if="elecFactorMode === 'timespace'" class="section-desc">
              生产制造阶段的外购市电排放采用<b>分时分区电碳因子</b>核算：按企业所在区域（{{ tsRegion() }}）逐小时取电网碳强度因子，并依各工序用电时刻加权计算；其余排放源采用常规因子库年均值。
            </p>
          </div>

          <!-- ★ 第三章：全生命周期排放清单 + 饼图+堆叠柱状图 -->
          <div class="report-section-card">
            <div class="section-card-header section-ch3">
              <span class="section-num">03</span>
              <div class="section-info">
                <strong>全生命周期清单排放与汇总</strong>
              </div>
            </div>
            <!-- 碳足迹总量（各阶段构成见下方饼图） -->
            <div class="report-total-card">
              <div class="total-main">
                <div class="total-label">全生命周期碳足迹总量</div>
                <div class="total-value-row">
                  <span class="total-number">{{ primaryMetricValue }}</span>
                  <span class="total-unit">{{ primaryMetricLabel }}</span>
                </div>
              </div>
              <div v-if="isWindTask()" class="total-degree">
                <div class="total-degree-main">{{ reportProfile.degreeText }}</div>
                <div class="total-degree-sub">{{ reportProfile.degreeSubText }}</div>
              </div>
            </div>
            <!-- 饼图 -->
            <h5 class="chart-section-title" style="margin-top: 12px;">各阶段排放占比分布</h5>
            <div class="report-chart-row">
              <div class="report-chart-box">
                <div ref="reportPieChart" class="chart-container chart-container-pie"></div>
              </div>
            </div>
            <!-- 排放明细表 -->
            <div class="report-detail-table">
              <div class="detail-table-header">
                <span class="dt-col dt-stage">阶段</span>
                <span class="dt-col dt-process">单元过程</span>
                <span class="dt-col dt-emission">排放量 (kgCO₂e)</span>
                <span class="dt-col dt-pct">占比</span>
              </div>
              <div class="detail-table-body">
                <div v-for="row in reportDetailRows" :key="row.id" :class="['detail-row', row.rowClass]">
                  <span class="dt-col dt-stage" :title="row.stage">{{ row.stage }}</span>
                  <span class="dt-col dt-process" :title="row.process">{{ row.process }}</span>
                  <span class="dt-col dt-emission" :style="{ color: row.emission < 0 ? '#52c41a' : '#303133', fontWeight: row.isBold ? '700' : '400' }">{{ formatEmission(row.emission) }}</span>
                  <span class="dt-col dt-pct">{{ row.pct }}</span>
                </div>
              </div>
            </div>
          </div>

          <!-- ★ 第四章：排放分配与取舍规则 -->
          <div class="report-section-card">
            <div class="section-card-header section-ch4">
              <span class="section-num">04</span>
              <div class="section-info">
                <strong>排放分配与取舍规则</strong>
              </div>
            </div>
            <div class="allocation-rules-grid">
              <div class="rule-card">
                <div class="rule-icon"><i class="el-icon-share"></i></div>
                <div class="rule-name">分配规则</div>
                <div class="rule-value">{{ allocationRuleLabel }}</div>
                <div class="rule-desc">{{ boundaryConfig.allocationRule === 'mass' ? '按产出质量比例分配多产出工艺的温室气体排放' : boundaryConfig.allocationRule === 'economic' ? '按产品经济价值比例分配' : '按产品含能量比例分配' }}</div>
              </div>
              <div class="rule-card">
                <div class="rule-icon"><i class="el-icon-scissors"></i></div>
                <div class="rule-name">取舍规则</div>
                <div class="rule-value">{{ boundaryConfig.cutoffThreshold }}</div>
                <div class="rule-desc">单项物料/单元过程排放贡献 &lt; 总碳足迹 {{ boundaryConfig.cutoffItemThreshold }} 可舍弃；所有舍弃项累计 ≤ 总排放 {{ boundaryConfig.cutoffTotalThreshold }}</div>
              </div>
              <div class="rule-card">
                <div class="rule-icon"><i class="el-icon-time"></i></div>
                <div class="rule-name">时间边界</div>
                <div class="rule-value">{{ boundaryConfig.timeBoundary || '2024-01-01 - 2024-12-31' }}</div>
                <div class="rule-desc">活动数据采集与排放因子引用的有效时间窗口</div>
              </div>
              <div class="rule-card">
                <div class="rule-icon"><i class="el-icon-location-outline"></i></div>
                <div class="rule-name">地理边界</div>
                <div class="rule-value">{{ tsRegion() }}</div>
                <div class="rule-desc">企业生产地所在省市；排放因子优先选用该省市数据，缺失时按「市级→省级→华北区域→全国」逐级回退并标注地理代表性扣分</div>
              </div>
            </div>
          </div>

          <!-- ★ 第五章：不确定性评价 + 置信区间图 -->
          <div class="report-section-card">
            <div class="section-card-header section-ch5">
              <span class="section-num">05</span>
              <div class="section-info">
                <strong>不确定性评价结论</strong>
              </div>
            </div>
            <h5 class="chart-section-title" style="margin-top: 10px;">蒙特卡洛模拟频数分布（N=10,000）</h5>
            <div ref="reportUncertaintyChart" class="chart-container-wide"></div>
            <div class="uncertainty-summary">
              <div class="us-item"><span class="us-lbl">模拟次数</span><span class="us-val">10,000 次</span></div>
              <div class="us-item"><span class="us-lbl">均值</span><span class="us-val">{{ formatEmission(totalCarbonEmission) }} kgCO₂e</span></div>
              <div class="us-item"><span class="us-lbl">95% CI</span><span class="us-val">{{ confidenceIntervalText }}</span></div>
              <div class="us-item"><span class="us-lbl">标准差</span><span class="us-val">{{ Math.round(totalCarbonEmission * 0.0594).toLocaleString() }} kgCO₂e</span></div>
              <div class="us-item"><span class="us-lbl">变异系数</span><span class="us-val">6.0%</span></div>
            </div>
            <div class="dqr-conclusion-box" style="margin-top: 10px;">
              <i class="el-icon-success" style="color: #52c41a;"></i>
              <span>{{ reportProfile.dqrConclusion }}</span>
            </div>
          </div>

          <!-- ★ 第六章：数据代表性DQR + 雷达图 -->
          <div class="report-section-card">
            <div class="section-card-header section-ch6">
              <span class="section-num">06</span>
              <div class="section-info">
                <strong>数据代表性与DQR评分</strong>
              </div>
            </div>
            <div ref="reportDqrChart" class="chart-container"></div>
            <div class="dqr-detail-table">
              <div class="dqr-detail-header">
                <span class="dqr-col dqr-dim">评价维度</span>
                <span class="dqr-col dqr-score">评分</span>
                <span class="dqr-col dqr-limit">限值</span>
                <span class="dqr-col dqr-status">达标</span>
                <span class="dqr-col dqr-note">说明</span>
              </div>
              <div class="dqr-detail-row">
                <span class="dqr-col dqr-dim">可靠性</span>
                <span class="dqr-col dqr-score" style="color: #52c41a; font-weight: 700;">1.5</span>
                <span class="dqr-col dqr-limit">≤3.0</span>
                <span class="dqr-col dqr-status"><i class="el-icon-success" style="color: #52c41a;"></i></span>
                <span class="dqr-col dqr-note">活动数据来源可靠，主要为实测台账与BOM清单</span>
              </div>
              <div class="dqr-detail-row">
                <span class="dqr-col dqr-dim">完整性</span>
                <span class="dqr-col dqr-score" style="color: #52c41a; font-weight: 700;">2.0</span>
                <span class="dqr-col dqr-limit">≤3.0</span>
                <span class="dqr-col dqr-status"><i class="el-icon-success" style="color: #52c41a;"></i></span>
                <span class="dqr-col dqr-note">排放源覆盖完整，个别辅料数据为估算值</span>
              </div>
              <div class="dqr-detail-row">
                <span class="dqr-col dqr-dim">时间相关性</span>
                <span class="dqr-col dqr-score" style="color: #faad14; font-weight: 700;">2.5</span>
                <span class="dqr-col dqr-limit">≤3.0</span>
                <span class="dqr-col dqr-status"><i class="el-icon-success" style="color: #52c41a;"></i></span>
                <span class="dqr-col dqr-note">部分排放因子引用2023年版本，时效性略有扣分</span>
              </div>
              <div class="dqr-detail-row">
                <span class="dqr-col dqr-dim">地理相关性</span>
                <span class="dqr-col dqr-score" style="color: #52c41a; font-weight: 700;">2.0</span>
                <span class="dqr-col dqr-limit">≤3.0</span>
                <span class="dqr-col dqr-status"><i class="el-icon-success" style="color: #52c41a;"></i></span>
                <span class="dqr-col dqr-note">优先采用中国本土数据库（CPCD），地理代表性良好</span>
              </div>
              <div class="dqr-detail-row">
                <span class="dqr-col dqr-dim">技术相关性</span>
                <span class="dqr-col dqr-score" style="color: #faad14; font-weight: 700;">2.5</span>
                <span class="dqr-col dqr-limit">≤3.0</span>
                <span class="dqr-col dqr-status"><i class="el-icon-success" style="color: #52c41a;"></i></span>
                <span class="dqr-col dqr-note">个别因子为行业平均值，未区分具体工艺路线</span>
              </div>
              <div class="dqr-detail-row dqr-total-row">
                <span class="dqr-col dqr-dim" style="font-weight: 700;">综合DQR</span>
                <span class="dqr-col dqr-score" style="color: #52c41a; font-weight: 700; font-size: 15px;">2.1</span>
                <span class="dqr-col dqr-limit">≤3.0</span>
                <span class="dqr-col dqr-status"><i class="el-icon-success" style="color: #52c41a;"></i></span>
                <span class="dqr-col dqr-note" style="font-weight: 600;">五大维度均优于限值，满足外部审计披露要求</span>
              </div>
            </div>
          </div>

          <!-- ★ 第七章：敏感性分析 + Tornado图 -->
          <div class="report-section-card">
            <div class="section-card-header section-ch7">
              <span class="section-num">07</span>
              <div class="section-info">
                <strong>敏感性分析与减排热点</strong>
              </div>
            </div>
            <div ref="reportTornadoChart" class="chart-container"></div>
            <p class="section-desc">{{ reportProfile.ch7Desc }}</p>
          </div>

          <!-- ★ 第八章：合规声明 -->
          <div class="report-section-card">
            <div class="section-card-header section-ch8">
              <span class="section-num">08</span>
              <div class="section-info">
                <strong>合规声明</strong>
              </div>
            </div>
            <div class="compliance-signature">
              <div class="signature-badge">
                <i class="el-icon-circle-check" style="color: #27ae60; font-size: 18px;"></i>
                <div class="signature-text">
                  <strong>合规声明</strong>
                  <p>{{ reportProfile.complianceText }}</p>
                </div>
              </div>
            </div>
          </div>

          <!-- ★ 免责声明 -->
          <div class="report-section-card disclaimer-card">
            <div class="section-card-header disclaimer-header">
              <i class="el-icon-warning-outline"></i>
              <div class="section-info">
                <strong>免责声明</strong>
              </div>
            </div>
            <div class="disclaimer-body">
              <ol class="disclaimer-list">
                <li><b>数据来源与准确性</b>：本报告所引用的活动数据及排放因子均来源于企业实测记录、行业标准数据库及公开发布的官方统计数据。系统已尽合理努力确保数据的准确性与完整性，但不对数据源的实时更新及潜在偏差承担保证责任。</li>
                <li><b>核算边界限制</b>：本报告遵循 {{ selectedStandard }} 规范设定核算边界，采用 {{ boundaryConfig.cutoffThreshold }} 取舍规则。被取舍的微量排放源（单项 < {{ boundaryConfig.cutoffItemThreshold }}）虽对总结果影响有限，但不代表其对特定环境影响类别无贡献。</li>
                <li><b>排放因子时效性</b>：排放因子数据引用截止日期为 {{ boundaryConfig.timeBoundary || '2024-01-01 - 2024-12-31' }}，因子版本更新可能导致数值差异。建议定期复核因子库版本，及时更新引用。<template v-if="elecFactorMode === 'timespace'">本项目生产制造阶段市电采用<b>分时分区电碳因子库（2025 版，小时级）</b>，因子按省市与时刻动态取值，与常规年度平均因子存在差异。</template></li>
                <li><b>不确定性声明</b>：蒙特卡洛模拟结果表明，在 {{ uncertaintyParams.confidenceLevel }}% 置信水平下，碳足迹总量的不确定度范围为 {{ confidenceIntervalText }} kgCO₂e。实际值可能在此区间内波动，决策时应考虑不确定度影响。</li>
                <li><b>适用范围</b>：本报告仅适用于 {{ boundaryConfig.unitDetail }} 核算单位的产品碳足迹声明，不可直接用于其他产品、其他区域或其他时间周期的碳排放比较。</li>
                <li><b>知识产权</b>：本报告内容受版权保护，未经书面授权不得复制、传播或用于商业用途。报告中的方法论及核算模型归核算方所有。</li>
                <li><b>专家复核</b>：本报告尚未经独立专家复核，若需用于正式披露或法规合规用途，建议委托具备资质的专家进行复核验证。</li>
              </ol>
              <div class="disclaimer-footer">
                <span class="disclaimer-date">报告生成日期：{{ new Date().toLocaleDateString('zh-CN') }}</span>
                <span class="disclaimer-version">核算引擎版本：ZCIP-CFP-Agent v1.0</span>
              </div>
            </div>
            <div class="report-actions-panel">
              <el-button type="success" size="small" :icon="isReportArchived ? 'el-icon-check' : 'el-icon-folder-checked'" @click="handleArchiveReport" :disabled="isReportArchived">
                {{ isReportArchived ? '已归档至企业碳资产库' : '报告存档' }}
              </el-button>
              <el-dropdown @command="handleExportReport" style="margin-left: 8px;">
                <el-button type="primary" size="small" icon="el-icon-download">
                  报告导出<i class="el-icon-arrow-down el-icon--right"></i>
                </el-button>
                <el-dropdown-menu slot="dropdown">
                  <el-dropdown-item command="pdf"><i class="el-icon-document"></i> PDF</el-dropdown-item>
                  <el-dropdown-item command="word"><i class="el-icon-document-add"></i> Word</el-dropdown-item>
                </el-dropdown-menu>
              </el-dropdown>
              <el-button size="small" icon="el-icon-s-check" plain @click="handleShareReport">专家复核</el-button>
              <el-button size="small" icon="el-icon-magic-wand" type="warning" plain @click="publishAsSOP" :disabled="isSopPublished">
                {{ isSopPublished ? '已发布为SOP' : '发布为SOP' }}
              </el-button>
            </div>
          </div>
        </div>

        <!-- 阶段9：数据溯源视图 -->
        <div v-else-if="currentStepIndex === 8 && reportViewMode === 'traceability'" class="parsing-section">
          <div class="content-header">
            <div class="content-header-row">
              <i class="el-icon-link"></i>
              <span class="content-header-title">数据溯源记录</span>
              <span class="content-header-sub">来源·版本·可信度追溯</span>
            </div>
          </div>
          <div class="trace-table-container">
            <div class="trace-table-header">
              <span class="trace-col trace-col-name">数据项</span>
              <span class="trace-col trace-col-stage">所属阶段</span>
              <span class="trace-col trace-col-source">数据来源</span>
              <span class="trace-col trace-col-version">版本/日期</span>
              <span class="trace-col trace-col-conf">可信度</span>
            </div>
            <div v-for="item in activeTraceabilityData" :key="item.id" class="trace-row">
              <span class="trace-col trace-col-name"><i :class="item.icon"></i> {{ item.name }}</span>
              <span class="trace-col trace-col-stage"><span class="trace-stage-tag">{{ item.stage }}</span></span>
              <span class="trace-col trace-col-source">{{ item.source }}</span>
              <span class="trace-col trace-col-version">{{ item.version }}</span>
              <span class="trace-col trace-col-conf"><span :class="['trace-conf-tag', 'conf-' + item.confLevel]">{{ item.confLabel }}</span><el-tooltip :content="item.confReason" placement="top" effect="dark"><i class="el-icon-question trace-conf-info"></i></el-tooltip></span>
            </div>
          </div>
          <div class="trace-summary-box">
            <i class="el-icon-info"></i>
            <span>数据溯源覆盖率 100%，高可信度数据占 85%，中等可信度占 15%。所有数据均可追溯到原始来源。</span>
          </div>
          <div style="text-align:center;margin-top:12px;">
            <el-button size="small" type="primary" plain @click="switchBackToReport"><i class="el-icon-back"></i> 返回报告</el-button>
          </div>
        </div>

        <!-- 阶段9：核查推荐视图 -->
        <div v-else-if="currentStepIndex === 8 && reportViewMode === 'verification'" class="parsing-section">
          <div class="content-header">
            <div class="content-header-row">
              <i class="el-icon-circle-check"></i>
              <span class="content-header-title">核查机构推荐</span>
              <span class="content-header-sub">第三方验证</span>
            </div>
          </div>
          <div class="verify-cards-grid">
            <div v-for="org in verificationOrgs" :key="org.id" class="verify-card">
              <div class="verify-card-header">
                <div class="verify-org-logo" :style="{ background: org.logoBg }">
                  <i :class="org.logoIcon" :style="{ color: org.logoColor }"></i>
                </div>
                <div class="verify-org-info">
                  <div class="verify-org-name">{{ org.name }}</div>
                  <div class="verify-org-eng">{{ org.engName }}</div>
                </div>
              </div>
              <div class="verify-card-body">
                <div class="verify-meta-row">
                  <span class="verify-meta-label"><i class="el-icon-location-outline"></i> 总部</span>
                  <span class="verify-meta-val">{{ org.location }}</span>
                </div>
                <div class="verify-meta-row">
                  <span class="verify-meta-label"><i class="el-icon-medal"></i> 认证资质</span>
                  <span class="verify-meta-val">{{ org.qualifications }}</span>
                </div>
                <div class="verify-meta-row">
                  <span class="verify-meta-label"><i class="el-icon-document-checked"></i> 核查范围</span>
                  <span class="verify-meta-val">{{ org.scope }}</span>
                </div>
                <div class="verify-meta-row">
                  <span class="verify-meta-label"><i class="el-icon-phone-outline"></i> 联系方式</span>
                  <span class="verify-meta-val">{{ org.contact }}</span>
                </div>
                <div class="verify-meta-row">
                  <span class="verify-meta-label"><i class="el-icon-star-off"></i> 行业口碑</span>
                  <span class="verify-meta-val">{{ org.rating }}</span>
                </div>
              </div>
              <div class="verify-card-footer">
                <el-tag size="mini" :type="org.accredited ? 'success' : 'warning'" effect="dark">{{ org.accredited ? 'ISO 认证机构' : '行业推荐' }}</el-tag>
                <span class="verify-price">参考费用：{{ org.priceRange }}</span>
              </div>
            </div>
          </div>
          <div class="verify-tip-box">
            <i class="el-icon-warning-outline"></i>
            <span>建议优先选择具备 ISO 14065 认证资质的核查机构，确保核查声明被国际认可。核查周期通常为 2-4 周，费用取决于产品复杂度与数据量。</span>
          </div>
          <div style="text-align:center;margin-top:12px;">
            <el-button size="small" type="primary" plain @click="switchBackToReport"><i class="el-icon-back"></i> 返回报告</el-button>
          </div>
        </div>

          <!-- 阶段 0：标准库未返回可解析配置时给出明确空态，避免落入模型分支 -->
          <div v-else-if="currentStepIndex === 0 && selectedStandard && !selectedStandardConfig" class="lower-empty">
            <i class="el-icon-warning-outline"></i>
            <p>当前标准配置暂不可用</p>
            <p class="model-empty-sub">标准已自动匹配，但未读取到结构化解析内容。请检查标准库中的标准解析状态。</p>
          </div>

          <!-- 阶段 2+：展示工艺模型与因子绑定 -->
          <div v-else-if="currentStepIndex >= 2 && modelStages.length" class="parsing-section">
            <div class="content-header" v-if="currentStepIndex !== 6">
              <div class="content-header-row">
                <i :class="phases[currentStepIndex] ? phases[currentStepIndex].icon : 'el-icon-s-grid'"></i>
                <span class="content-header-title">{{ phases[currentStepIndex] ? phases[currentStepIndex].name : '碳足迹核算模型' }}</span>
                <span class="content-header-sub" v-if="currentStepIndex >= 2 && isModelBuilt">已生成，可直接编辑</span>
                <span v-if="currentStepIndex === 2 && modelSourceType && modelSourceType !== 'manual'" class="model-source-badge">来源：{{ stage3SourceLabel() }}</span>
              </div>
            </div>



            <!-- 阶段三：已构建的模型拓扑图（自动初始化） -->
            <div class="model-stage-groups">
              <!-- 阶段7：树形表格+最终计算结果 -->
              <template v-if="currentStepIndex === 6">
                <div class="parsing-section result-section" style="margin-bottom: 16px;">
                  <div class="content-header">
                    <div class="content-header-row">
                      <i class="el-icon-finished"></i>
                      <span class="content-header-title">碳足迹计算结果</span>
                      <span class="content-header-sub">全生命周期排放汇总</span>
                    </div>
                  </div>
                <div class="result-banner" style="margin-bottom: 12px;">
                  <span class="result-label">最终碳足迹计算结果</span>
                  <strong class="result-val">{{ formatEmission(totalCarbonEmission) }} <small>kgCO₂e</small></strong>
                  <el-button type="primary" size="mini" icon="el-icon-download" class="export-btn" @click="exportCalculationData">导出核算数据</el-button>
                </div>
                
                <!-- 树形表格 -->
                <div class="emission-tree-table">
                  <div class="tree-table-header">
                    <span class="col-name">名称</span>
                    <span class="col-activity">活动数据</span>
                    <span class="col-factor">排放因子</span>
                    <span class="col-val">排放量 (kgCO₂e)</span>
                  </div>
                  <div class="tree-table-body">
                    <div v-for="stage in emissionTreeData" :key="stage.id" class="tree-row stage-row" @click="toggleNode(stage.id)">
                      <div class="row-content">
                        <span class="row-arrow" :class="{ 'is-expanded': isNodeExpanded(stage.id) }">▶</span>
                        <span class="row-name"><i class="el-icon-folder"></i> {{ stage.name }}</span>
                        <span class="row-activity">—</span>
                        <span class="row-factor">—</span>
                        <span class="row-val">{{ formatEmission(stage.emission) }}</span>
                      </div>
                      
                      <el-collapse-transition>
                        <div v-show="isNodeExpanded(stage.id)" class="tree-children">
                          <div v-for="proc in stage.children" :key="proc.id" class="tree-row proc-row" @click.stop="toggleNode(proc.id)">
                            <div class="row-content">
                              <span class="row-arrow" :class="{ 'is-expanded': isNodeExpanded(proc.id) }">▶</span>
                              <span class="row-name"><i class="el-icon-cpu"></i> {{ proc.name }}</span>
                              <span class="row-activity">—</span>
                              <span class="row-factor">—</span>
                              <span class="row-val">{{ formatEmission(proc.emission) }}</span>
                            </div>
                            
                            <el-collapse-transition>
                              <div v-show="isNodeExpanded(proc.id)" class="tree-children">
                                <div v-for="item in proc.children" :key="item.id" class="tree-row item-row">
                                  <div class="row-content">
                                    <span class="row-indent"></span>
                                    <span class="row-name"><i class="el-icon-document-copy"></i> {{ item.name }}</span>
                                    <span class="row-activity">{{ item.activityData }}</span>
                                    <span :class="['row-factor', item.factor === '—' ? 'row-factor-none' : '']">
                                      {{ item.factor }}
                                      <el-tag v-if="item.factorTs" size="mini" type="success" effect="plain" class="ts-factor-tag">分时</el-tag>
                                    </span>
                                    <span class="row-val">{{ formatEmission(item.emission) }}</span>
                                  </div>
                                  <div class="item-percent-bar" :style="{ width: getItemPercentWidth(item.emission), backgroundColor: item.emission < 0 ? '#52c41a' : '#0067FE' }"></div>
                                </div>
                              </div>
                            </el-collapse-transition>
                          </div>
                        </div>
                      </el-collapse-transition>
                    </div>
                  </div>
                </div>
                </div>
              </template>
              <!-- 阶段3：模型清单编辑 -->
              <template v-else-if="currentStepIndex === 2">
                <div v-for="(group, gi) in modelStages" :key="group.key" class="model-group">
                  <div class="model-group-header">
                    <span :class="['stage-dot', group.dotClass]"></span>
                    <span class="model-group-name">{{ group.title }}</span>
                    <el-tag size="mini" type="success">{{ group.processes.length }} 个单元过程</el-tag>
                  </div>
                  <div class="process-table editable">
                    <div class="process-row process-header-row">
                      <div class="process-col input-col"><span class="col-header-text">输入流</span></div>
                      <div class="process-col center-col"><span class="col-header-text">单元过程</span></div>
                      <div class="process-col output-col"><span class="col-header-text">输出流</span></div>
                    </div>
                    <div v-for="(proc, pi) in group.processes" :key="proc.processCode || (proc.name + '-' + pi)" class="process-row editable-row" :class="{ 'proc-highlight': highlightProc && highlightProc.gi === gi && highlightProc.pi === pi }">
                      <div class="process-col input-col">
                        <div v-for="(inp, ii) in proc.inputs" :key="inp.flowId || ii" class="io-item input-item">
                          <div class="io-bubble editable-bubble model-flow-bubble">
                            <div class="model-flow-row model-flow-head-row">
                              <el-select v-model="inp.listType" size="mini" class="io-edit-listtype" @change="onModelFlowTypeChange(inp, 'inputs')">
                                <el-option v-for="opt in inputTypeOptions" :key="opt.value" :label="opt.label" :value="opt.value"></el-option>
                              </el-select>
                              <span class="model-flow-code" :title="inp.flowCode || modelFlowShortCode(inp, 'inputs', ii)">{{ inp.flowCode || modelFlowShortCode(inp, 'inputs', ii) }}</span>
                            </div>
                            <div class="model-flow-row model-flow-name-row">
                              <el-input v-if="inp.linkMode !== 'reference'" v-model="inp.name" size="mini" class="io-edit-name" placeholder="输入内容" @input="invalidateModelValidation"></el-input>
                              <el-select v-else v-model="inp.sourceFlowRef" size="mini" class="io-edit-name" filterable placeholder="选择上游输出流" @change="onModelFlowRefChange(inp)">
                                <el-option v-for="ref in upstreamOutputFlowOptions(gi, pi)" :key="ref.value" :label="ref.label" :value="ref.value"></el-option>
                              </el-select>
                              <el-tooltip content="手工输入 / 引用其他单元过程的输出流" placement="top">
                                <i :class="['el-icon-connection', 'model-flow-link-toggle', { active: inp.linkMode === 'reference' }]" title="切换来源方式" @click="toggleModelFlowLink(inp, 'inputs')"></i>
                              </el-tooltip>
                              <i class="el-icon-setting model-flow-settings" title="流属性" @click="openModelFlowDrawer(gi, pi, 'inputs', ii)"></i>
                              <i class="el-icon-close io-del-btn" title="删除输入流" @click="removeIO(proc, 'inputs', ii)"></i>
                            </div>
                            <div v-if="inp.linkMode === 'reference'" class="model-flow-ref-hint">
                              <i class="el-icon-link"></i> {{ referencedFlowLabel(inp) || '请选择上游单元过程的输出流' }}
                            </div>
                          </div>
                        </div>
                        <div class="io-add-row">
                          <el-button size="mini" type="text" icon="el-icon-plus" @click="addIO(proc, 'inputs')">添加输入</el-button>
                        </div>
                      </div>
                      <div class="process-col center-col">
                        <div class="proc-card">
                          <div class="proc-card-arrow left">→</div>
                          <div class="proc-card-body" :class="{ 'proc-card-deviated': proc.allocation && proc.allocation !== 'mass' }">
                            <div class="model-proc-main">
                              <div class="model-proc-heading">
                                <span class="model-proc-code">{{ processDisplayCode(gi, pi, proc) }}</span>
                                <span class="model-proc-actions">
                                  <i class="el-icon-setting model-proc-settings" title="单元过程属性" @click="openModelProcessDrawer(gi, pi)"></i>
                                  <i class="el-icon-close model-proc-del" title="删除单元过程" @click="removeProcess(gi, pi)"></i>
                                </span>
                              </div>
                              <el-input v-model="proc.name" size="mini" class="proc-name-edit" placeholder="过程名称" @input="invalidateModelValidation"></el-input>
                            </div>
                          </div>
                          <div class="proc-card-arrow right">→</div>
                        </div>
                      </div>
                      <div class="process-col output-col">
                        <div v-for="(out, oi) in proc.outputs" :key="out.flowId || oi" class="io-item output-item">
                          <div class="io-bubble editable-bubble model-flow-bubble">
                            <div class="model-flow-row model-flow-head-row">
                              <el-select v-model="out.listType" size="mini" class="io-edit-listtype" @change="onModelFlowTypeChange(out, 'outputs')">
                                <el-option v-for="opt in outputTypeOptions" :key="opt.value" :label="opt.label" :value="opt.value"></el-option>
                              </el-select>
                              <span class="model-flow-code" :title="out.flowCode || modelFlowShortCode(out, 'outputs', oi)">{{ out.flowCode || modelFlowShortCode(out, 'outputs', oi) }}</span>
                            </div>
                            <div class="model-flow-row model-flow-name-row">
                              <el-input v-model="out.name" size="mini" class="io-edit-name" placeholder="输出内容" @input="invalidateModelValidation"></el-input>
                              <i class="el-icon-setting model-flow-settings" title="流属性" @click="openModelFlowDrawer(gi, pi, 'outputs', oi)"></i>
                              <i class="el-icon-close io-del-btn" title="删除输出流" @click="removeIO(proc, 'outputs', oi)"></i>
                            </div>
                          </div>
                        </div>
                        <div class="io-add-row">
                          <el-button size="mini" type="text" icon="el-icon-plus" @click="addIO(proc, 'outputs')">添加输出</el-button>
                        </div>
                      </div>
                    </div>
                    <div class="proc-add-row">
                      <el-tooltip :content="`在「${group.title}」下新增一个单元过程`" placement="top" effect="dark">
                        <button type="button" class="proc-add-btn" @click="addProcess(gi)">
                          <i class="el-icon-plus"></i>
                          <span>新增单元过程</span>
                        </button>
                      </el-tooltip>
                    </div>
                  </div>
                </div>
              </template>
              <!-- 其他阶段：只读展示模式 -->
              <template v-else>
                <div v-for="group in modelStages" :key="group.key" class="model-group">
                  <div class="model-group-header">
                    <span :class="['stage-dot', group.dotClass]"></span>
                    <span class="model-group-name">{{ group.title }}</span>
                    <el-tag size="mini" type="success">{{ group.processes.length }} 个单元过程</el-tag>
                  </div>
                  <div class="process-table">
                    <div class="process-row process-header-row">
                      <div class="process-col input-col"><span class="col-header-text">输入物质/能源</span></div>
                      <div class="process-col center-col"><span class="col-header-text">单元过程</span></div>
                      <div class="process-col output-col"><span class="col-header-text">输出物质/能源</span></div>
                    </div>
                    <!-- 循环单元过程 -->
                    <div v-for="proc in group.processes" :key="proc.name" class="process-row">
                      <!-- 左列：输入 -->
                      <div class="process-col input-col">
                        <div v-for="inp in proc.inputs" :key="inp.name" class="io-item input-item">
                          <div :class="['io-bubble', { 'emission-bubble': currentStepIndex === 6, 'product-flow-bubble': inp.flowType === 'product', 'byproduct-bubble': inp.productSubType === 'by_product', 'ts-bubble': currentStepIndex >= 3 && currentStepIndex <= 5 && isTsElec(inp, group) }]" :title="currentStepIndex >= 3 ? (currentStepIndex === 6 ? `${inp.name}: ${getEmissionValue(proc.name, inp.name, true)} kgCO₂e` : `${inp.name}: ${inp.value}${inp.unit}`) : inp.name">
                            <span class="io-name">{{ inp.name }}</span>
                            <span class="io-type-tag" v-if="inp.listType" :style="{ color: getListTypeColor(inp.listType), borderColor: getListTypeColor(inp.listType) }">{{ getListTypeLabel(inp.listType) }}</span>
                            <span class="io-val" v-if="currentStepIndex >= 3">
                              <!-- 分时分区模式：市电查看详情按钮（阶段4/5/6）-->
                              <template v-if="currentStepIndex >= 3 && currentStepIndex <= 5 && isTsElec(inp, group)">
                                <el-button type="text" size="mini" icon="el-icon-view" class="ts-view-btn" @click.stop="openTsDetail(inp, proc.name)">查看详情</el-button>
                              </template>
                              <span v-else-if="currentStepIndex === 6">{{ getEmissionValue(proc.name, inp.name, true) }}<small> kgCO₂e</small></span>
                              <span v-else-if="currentStepIndex === 2">{{ inp.unit ? '（' + inp.unit + '）' : '' }}</span>
                              <span v-else>{{ inp.value }}<small>{{ inp.unit }}</small></span>
                            </span>
                          </div>
                        </div>
                      </div>
                      <!-- 中列：单元过程 -->
                      <div class="process-col center-col">
                        <div class="proc-card">
                          <div class="proc-card-arrow left">→</div>
                          <div class="proc-card-body readonly">
                            <div class="node-box" :title="proc.name">{{ proc.name }}</div>
                            <div class="node-allocation-tag">
                              <i class="el-icon-share"></i> {{ getAllocationLabel(proc.allocation) }}
                            </div>
                            <!-- 非质量分配的备注说明 -->
                            <div v-if="proc.allocationRemark" class="node-allocation-remark" :title="proc.allocationRemark">
                              <i class="el-icon-warning-outline"></i> {{ proc.allocationRemark }}
                            </div>
                            <!-- 阶段四及以后显示已绑定因子 -->
                            <div class="node-factor-tag" v-if="currentStepIndex >= 3 && countProcFactors(proc) > 0">
                              <i class="el-icon-link"></i> {{ countProcFactors(proc) }}个因子
                            </div>
                          </div>
                          <div class="proc-card-arrow right">→</div>
                        </div>
                      </div>
                      <!-- 右列：输出 -->
                      <div class="process-col output-col">
                        <div v-for="out in proc.outputs" :key="out.name" class="io-item output-item">
                          <div :class="['io-bubble', { 'emission-bubble': currentStepIndex === 6, 'product-flow-bubble': out.flowType === 'product', 'byproduct-bubble': out.productSubType === 'by_product' }]" :title="currentStepIndex >= 3 ? (currentStepIndex === 6 ? `${out.name}: ${getEmissionValue(proc.name, out.name, false)} kgCO₂e` : `${out.name}: ${out.value}${out.unit}`) : out.name">
                            <span class="io-name">{{ out.name }}</span>
                            <span class="io-type-tag" v-if="out.listType" :style="{ color: getListTypeColor(out.listType), borderColor: getListTypeColor(out.listType) }">{{ getListTypeLabel(out.listType) }}</span>
                            <span class="io-val" v-if="currentStepIndex >= 3">
                              <span v-if="currentStepIndex === 6">{{ getEmissionValue(proc.name, out.name, false) }}<small> kgCO₂e</small></span>
                              <span v-else>{{ out.value }}<small>{{ out.unit }}</small></span>
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </template>
            </div>
          </div>

        </div>
        <!-- sidebar-lower闭合 -->
        <div v-if="stageConfirmConfig" class="stage-confirm-bar">
          <span class="stage-confirm-hint"><i class="el-icon-info"></i> {{ stageConfirmConfig.hint }}</span>
          <el-button type="primary" size="small" :icon="stageConfirmConfig.icon" :disabled="isTyping || stageConfirmConfig.disabled" @click="stageConfirmConfig.action">{{ stageConfirmConfig.label }}</el-button>
        </div>
      </aside>
    </div>
    </div><!-- task-active-mode 闭合 -->

    <!-- 因子库选择对话框 -->
    <el-dialog title="补充企业因子" :visible.sync="showEnterpriseFactorQuickAdd" width="620px" append-to-body>
      <el-alert title="事实字段来自检测报告或凭证；活动标识和匹配关键词由因子标注辅助生成，确认后写入企业因子库。" type="info" :closable="false" style="margin-bottom: 14px;"></el-alert>
      <el-form :model="quickFactorForm" label-width="100px" size="small">
        <el-form-item label="因子名称" required><el-input v-model="quickFactorForm.name"></el-input></el-form-item>
        <el-form-item label="实测值 / 单位" required><div style="display:flex;gap:8px;"><el-input v-model="quickFactorForm.value" placeholder="实测值" style="flex:1;"></el-input><el-input v-model="quickFactorForm.unit" placeholder="因子单位" style="flex:1;"></el-input></div></el-form-item>
        <el-form-item label="活动数据单位" required><el-input v-model="quickFactorForm.activityUnit" placeholder="如 kWh / m³ / kg"></el-input></el-form-item>
        <el-form-item label="凭证编号"><el-input v-model="quickFactorForm.reportNo" placeholder="佐证材料库材料编号"></el-input></el-form-item>
        <el-form-item label="活动标识"><div style="display:flex;gap:6px;"><el-input v-model="quickFactorActivityId"></el-input><el-button icon="el-icon-magic-stick" @click="annotateQuickFactor">智能标注</el-button></div></el-form-item>
        <el-form-item label="匹配关键词"><el-input v-model="quickFactorTags"></el-input></el-form-item>
      </el-form>
      <div slot="footer"><el-button size="small" @click="showEnterpriseFactorQuickAdd = false">取消</el-button><el-button size="small" type="primary" @click="saveQuickEnterpriseFactor">确认并保存到企业因子库</el-button></div>
    </el-dialog>

    <electricity-factor-granularity-dialog :visible.sync="showElecGranularityDialog" :value="pendingElecGranularity" @input="pendingElecGranularity = $event" @confirm="confirmElecGranularityEnable" @cancel="cancelElecGranularityEnable"></electricity-factor-granularity-dialog>
    <!-- 分时分区市电活动数据详情弹窗 -->
    <!-- 说明：powerFactorCompare 由 computed 提供 -->
    <el-dialog
      :title="`市电分时活动数据 · ${tsDetailProc}`"
      :visible.sync="tsDetailVisible"
      width="820px"
      top="6vh"
      :close-on-click-modal="false"
      custom-class="ts-dialog">
      <div v-if="tsDetailData" class="ts-dlg">
        <!-- 顶部概要 -->
        <div class="ts-dlg-summary">
          <div class="ts-dlg-sum-item">
            <div class="ts-dlg-sum-label">核算期</div>
            <div class="ts-dlg-sum-val ts-dlg-sm">{{ tsPeriod().start }} ~ {{ tsPeriod().end }}</div>
          </div>
          <div class="ts-dlg-sum-item">
            <div class="ts-dlg-sum-label">核算期总电量</div>
            <div class="ts-dlg-sum-val">{{ (Number(tsDetailItem.value) || 0).toLocaleString() }}<span class="ts-dlg-unit">kWh</span></div>
          </div>
          <div class="ts-dlg-sum-item">
            <div class="ts-dlg-sum-label">区域</div>
            <div class="ts-dlg-sum-val ts-dlg-sm">{{ tsRegion() }}</div>
          </div>
          <div class="ts-dlg-sum-item">
            <div class="ts-dlg-sum-label">核算期天数</div>
            <div class="ts-dlg-sum-val">{{ tsDaysCount() }}<span class="ts-dlg-unit">天</span></div>
          </div>
        </div>

        <div v-if="elecFactorGranularity === 'hour'" class="ts-dlg-datebar">
          <span class="ts-dlg-datebar-label">选择日期</span>
          <el-button size="mini" icon="el-icon-arrow-left" @click="tsPrevDay">前一天</el-button>
          <el-date-picker v-model="tsDetailDate" type="date" size="mini" value-format="yyyy-MM-dd" style="width: 150px;" @change="onTsDateChange"></el-date-picker>
          <el-button size="mini" @click="tsNextDay">后一天<i class="el-icon-arrow-right el-icon--right"></i></el-button>
          <span class="ts-dlg-weekday">{{ weekdayOf(tsDetailDate) }}</span>
          <span class="ts-dlg-daybar-kwh">当日用电 <b>{{ (tsDetailData.dayKwh || 0).toLocaleString() }}</b> kWh</span>
        </div>

        <div v-if="elecFactorGranularity === 'hour'" class="ts-dlg-table-wrap">
          <table class="ts-dlg-table">
            <thead><tr><th style="width: 140px;">时段</th><th style="width: 140px;">用电量(kWh)</th><th style="width: 160px;">排放因子(kgCO₂e/kWh)</th><th>数据来源</th></tr></thead>
            <tbody>
              <tr v-for="r in tsDetailData.rows" :key="r.hour" :class="{ 'ts-dlg-row-stopped': r.stopped }">
                <td class="ts-dlg-td-hour">{{ r.hourLabel }}</td>
                <td class="ts-dlg-td-num"><el-input size="mini" class="ts-dlg-kwh-input" :value="r.kwh" @change="onTsHourKwhChange(r, $event)"></el-input></td>
                <td class="ts-dlg-td-num">{{ r.factor ? r.factor.toFixed(4) : '—' }}</td>
                <td class="ts-dlg-td-src">{{ r.dataSource }}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div v-else class="ts-dlg-table-wrap">
          <table class="ts-dlg-table">
            <thead><tr><th style="width: 150px;">{{ elecFactorGranularity === 'month' ? '月份' : '日期' }}</th><th style="width: 150px;">用电量(kWh)</th><th style="width: 170px;">排放因子(kgCO₂e/kWh)</th><th style="width: 150px;">排放量(kgCO₂e)</th><th>数据来源</th></tr></thead>
            <tbody>
              <tr v-for="r in tsDetailData.rows" :key="r.period">
                <td class="ts-dlg-td-hour">{{ r.period }}</td>
                <td class="ts-dlg-td-num">{{ (r.kwh || 0).toLocaleString() }}</td>
                <td class="ts-dlg-td-num">{{ r.factor ? r.factor.toFixed(4) : '—' }}</td>
                <td class="ts-dlg-td-num">{{ (r.emission || 0).toLocaleString() }}</td>
                <td class="ts-dlg-td-src">{{ r.dataSource }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <!-- 佐证材料 -->
        <div class="ts-dlg-evidence">
          <div class="ts-ev-header">
            <span class="ts-ev-title">
              <i class="el-icon-paperclip"></i> 佐证材料
              <span class="ts-ev-count">（{{ tsEvidenceOf(tsDetailProc).length }}）</span>
            </span>
            <el-button size="mini" type="primary" plain icon="el-icon-upload2" @click="uploadTsEvidence">上传佐证材料</el-button>
          </div>
          <div v-if="tsEvidenceOf(tsDetailProc).length" class="ts-ev-list">
            <div v-for="(ev, i) in tsEvidenceOf(tsDetailProc)" :key="i" class="ts-ev-item ts-ev-item-block">
              <div class="ts-ev-row-main">
                <i class="ts-ev-icon" :class="ev.icon || 'el-icon-document'"></i>
                <div class="ts-ev-info">
                  <div class="ts-ev-name" :title="ev.name">{{ ev.name }}</div>
                  <div class="ts-ev-meta">{{ ev.desc }}</div>
                </div>
                <el-tag size="mini" :type="ev.status === 'verified' ? 'success' : 'warning'" effect="plain">
                  {{ ev.status === 'verified' ? '已验证' : '待审核' }}
                </el-tag>
                <el-button type="text" size="mini" @click="viewTsEvidence(ev)">查看</el-button>
                <el-button type="text" size="mini" class="ts-ev-del" @click="removeTsEvidence(i)">删除</el-button>
              </div>
              <!-- 证据材料仅登记：不展示模拟 OCR 摘要 -->
              <div class="ts-ev-review">
                <el-tag size="mini" type="warning" effect="plain"><i class="el-icon-warning-outline"></i> 待人工审核</el-tag>
                <span class="ts-ev-review-text">已登记文件，未执行 OCR；请人工核对原始材料后录入或确认数据。</span>
                <el-button type="text" size="mini" @click="requestEvidenceReview(ev)">查看审核提示</el-button>
              </div>
            </div>
          </div>
          <div v-else class="ts-ev-empty">
            <i class="el-icon-folder-opened"></i>
            暂无佐证材料。建议上传电表读数记录、电力交易账单等，以证明分时电量数据来源。
          </div>
        </div>

        <!-- 修改记录 -->
        <div class="ts-dlg-audit">
          <div class="ts-audit-header" @click="tsAuditExpanded = !tsAuditExpanded">
            <span class="ts-audit-title">
              <i class="el-icon-time"></i> 修改记录
              <span class="ts-audit-count">（{{ tsAuditLogOf(tsDetailProc).length }}）</span>
            </span>
            <i :class="tsAuditExpanded ? 'el-icon-arrow-up' : 'el-icon-arrow-down'" class="ts-audit-toggle"></i>
          </div>
          <div v-if="tsAuditExpanded" class="ts-audit-body">
            <div v-if="!tsAuditLogOf(tsDetailProc).length" class="ts-audit-empty">
              <i class="el-icon-info"></i> 暂无修改记录
            </div>
            <div v-else class="ts-audit-list">
              <div v-for="(log, i) in tsAuditLogOf(tsDetailProc)" :key="i" class="ts-audit-item">
                <span class="ts-audit-dot"></span>
                <div class="ts-audit-main">
                  <div class="ts-audit-line">
                    <b>{{ log.time }}</b>
                    <span class="ts-audit-user">{{ log.user }}</span>
                    <span class="ts-audit-hour">{{ log.hourLabel }}</span>
                  </div>
                  <div class="ts-audit-detail">
                    用电量 <span class="ts-audit-old">{{ log.oldVal }}</span>
                    <i class="el-icon-right"></i>
                    <span class="ts-audit-new">{{ log.newVal }}</span> kWh
                    <span v-if="log.reason" class="ts-audit-reason">· {{ log.reason }}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="ts-dlg-foot-tip">
          <i class="el-icon-info"></i>
          电碳因子按企业所在区域（{{ tsRegion() }}）从分时分区电碳因子库按{{ elecFactorGranularity === 'month' ? '月度' : (elecFactorGranularity === 'day' ? '日度' : '小时') }}取值；
          停产时段电量为 0 但仍保留记录。
        </div>
      </div>

      <div slot="footer" class="dialog-footer">
        <el-button size="small" @click="tsDetailVisible = false">关闭</el-button>
      </div>
    </el-dialog>
    <!-- 阶段6 参数详情抽屉 -->
    <el-drawer :visible.sync="paramDrawerVisible" direction="rtl" size="520px" append-to-body custom-class="param-detail-drawer" :with-header="false">
      <div v-if="paramDrawerRow" class="pdd-shell">
        <header class="pdd-topbar">
          <div>
            <span class="pdd-kicker">阶段 6 · 数据校验</span>
            <span class="pdd-title">参数详情</span>
          </div>
          <button type="button" class="pdd-close" aria-label="关闭参数详情" @click="closeParamDrawer"><i class="el-icon-close"></i></button>
        </header>

        <div class="pdd-head">
          <div class="pdd-head-icon"><i :class="paramDrawerRow.dir === 'input' ? 'el-icon-bottom' : 'el-icon-top'"></i></div>
          <div>
            <div class="pdd-name">{{ paramDrawerRow.item.name }}</div>
            <div class="pdd-sub">{{ paramDrawerRow.stageTitle }} · {{ paramDrawerRow.proc.name }} · {{ paramDrawerRow.dir === 'input' ? '输入流' : '输出流' }}</div>
          </div>
        </div>

        <section class="pdd-card">
          <div class="pdd-card-title"><i class="el-icon-data-line"></i> 参数信息</div>
          <div class="pdd-kv">
            <span class="pdd-k">活动数据</span>
            <span class="pdd-v pdd-v-em">{{ paramDrawerRow.item.value || '未填写' }}<small v-if="paramDrawerRow.item.unit"> {{ paramDrawerRow.item.unit }}</small></span>
          </div>
          <div class="pdd-kv">
            <span class="pdd-k">流向</span>
            <span class="pdd-v">{{ paramDrawerRow.dir === 'input' ? '输入流' : '输出流' }}</span>
          </div>
        </section>

        <section class="pdd-card">
          <div class="pdd-card-title"><i class="el-icon-odometer"></i> 排放因子</div>
          <template v-if="(selectedImpactCategories || []).length">
            <div class="pdd-kv" v-for="cat in selectedImpactCategories" :key="cat.id">
              <span class="pdd-k">{{ cat.abbr || cat.name }}</span>
              <span class="pdd-v">{{ catFactor(paramDrawerRow.item, cat.id) }}<small> {{ paramDrawerRow.item.factorUnit || '' }}</small></span>
            </div>
          </template>
          <div v-else class="pdd-kv">
            <span class="pdd-k">主因子</span>
            <span class="pdd-v">{{ paramDrawerRow.item.factor || '—' }}<small v-if="paramDrawerRow.item.factorUnit"> {{ paramDrawerRow.item.factorUnit }}</small></span>
          </div>
        </section>

        <section class="pdd-card">
          <div class="pdd-card-title"><i class="el-icon-link"></i> 数据来源</div>
          <div class="pdd-kv">
            <span class="pdd-k">来源类型</span>
            <span class="pdd-v">
              <el-tag size="mini" :type="paramDrawerRow.item.sourceType === 'platform' ? '' : 'warning'" effect="plain">{{ paramDrawerRow.item.sourceType === 'platform' ? '底座' : '材料' }}</el-tag>
            </span>
          </div>
          <div class="pdd-kv">
            <span class="pdd-k">来源</span>
            <span class="pdd-v">{{ paramDrawerRow.item.source || '未关联' }}</span>
          </div>
        </section>

        <section class="pdd-card">
          <div class="pdd-card-title"><i class="el-icon-warning-outline"></i> 校验关联</div>
          <div v-if="paramDrawerRow.issue" class="pdd-issue">
            <el-tag size="mini" :type="statusTagType(paramDrawerRow.issue.status)" effect="plain">{{ paramDrawerRow.issue.statusLabel }}</el-tag>
            <span>{{ paramDrawerRow.issue.label || '存在待处理项' }}</span>
          </div>
          <div v-else class="pdd-ok"><i class="el-icon-circle-check"></i> 校验通过，无待处理项</div>
        </section>

        <footer class="pdd-footer">
          <el-tag size="mini" :type="paramDrawerRow.item.verified ? 'success' : 'info'" effect="plain">{{ paramDrawerRow.item.verified ? '已核对' : '待确认' }}</el-tag>
          <el-button size="small" type="primary" :disabled="!!paramDrawerRow.item.verified" @click="confirmParamDrawer">确认无误</el-button>
        </footer>
      </div>
    </el-drawer>

    <el-drawer title="单元过程属性" :visible.sync="modelProcessDrawerVisible" direction="rtl" size="min(92vw, 520px)" custom-class="model-attr-drawer" :with-header="false" append-to-body @opened="focusModelProcessDrawer" @closed="discardModelProcessDrawerDraft">
      <div v-if="modelProcessDrawerDraft" class="model-attr-shell">
        <header class="model-attr-topbar">
          <div><span class="model-attr-kicker">阶段 3 · 核算模型</span><span class="model-attr-topbar-title">单元过程属性</span></div>
          <button type="button" class="model-attr-close" aria-label="关闭单元过程属性" @click="closeModelProcessDrawer"><i class="el-icon-close"></i></button>
        </header>
        <div class="model-attr-identity">
          <span class="model-attr-identity-icon"><i class="el-icon-cpu"></i></span>
          <div class="model-attr-identity-copy">
            <div class="model-attr-identity-meta"><span class="model-attr-code">{{ processDisplayCode(modelProcessDrawerStageIndex, modelProcessDrawerProcessIndex, modelProcessDrawerProcess) }}</span><span v-if="modelProcessDrawerStage" class="model-attr-stage">{{ modelProcessDrawerStage.title }}</span></div>
            <h2 :title="modelProcessDrawerDraft.name">{{ modelProcessDrawerDraft.name || '未命名单元过程' }}</h2>
            <p><span>{{ (modelProcessDrawerDraft.inputs || []).length }} 项输入</span><span>{{ (modelProcessDrawerDraft.outputs || []).length }} 项输出</span></p>
          </div>
        </div>
        <div class="model-attr-scroll">
          <el-form label-position="top" size="small" class="model-attr-fields">
            <section class="model-attr-section">
              <div class="model-attr-section-head"><h3><span>01</span>基础信息</h3><small>过程识别与工艺类型</small></div>
              <el-form-item label="过程名称" required><el-input ref="modelProcessNameInput" v-model="modelProcessDrawerDraft.name" maxlength="80" show-word-limit placeholder="请输入单元过程名称"></el-input></el-form-item>
              <el-form-item label="过程类型"><el-select v-model="modelProcessDrawerDraft.processType" class="model-attr-control"><el-option v-for="item in processTypeOptions" :key="item.value" :label="item.label" :value="item.value"></el-option></el-select></el-form-item>
              <el-form-item label="分配规则"><el-select v-model="modelProcessDrawerDraft.allocation" class="model-attr-control" @change="onProcAllocationChange(modelProcessDrawerDraft)"><el-option label="质量分配" value="mass"></el-option><el-option label="经济分配" value="economic"></el-option><el-option label="能源分配" value="energy"></el-option><el-option label="物理分配" value="physical"></el-option><el-option label="不适用" value="none"></el-option></el-select></el-form-item>
              <el-form-item v-if="modelProcessDrawerDraft.allocation && modelProcessDrawerDraft.allocation !== 'mass'" label="分配说明"><el-input v-model="modelProcessDrawerDraft.allocationRemark" type="textarea" :rows="2" maxlength="240" show-word-limit></el-input></el-form-item>
            </section>
            <section class="model-attr-section">
              <div class="model-attr-section-head"><h3><span>02</span>结构关联</h3><small>工艺拓扑位置</small></div>
              <el-form-item label="上游单元过程"><el-select v-model="modelProcessDrawerDraft.upstreamProcessCode" class="model-attr-control" clearable filterable placeholder="无上游过程，可作为链路起点"><el-option v-for="item in upstreamProcessOptions(modelProcessDrawerStageIndex, modelProcessDrawerProcessIndex)" :key="item.value" :label="item.label" :value="item.value"></el-option></el-select><div class="model-attr-field-help">仅建立过程级关系；具体物料或能源流向请在「流属性」中维护。</div></el-form-item>
              <div class="model-attr-relation-card" :class="{ 'is-empty': !modelProcessDrawerDraft.upstreamProcessCode }"><i :class="modelProcessDrawerDraft.upstreamProcessCode ? 'el-icon-link' : 'el-icon-minus'"></i><div><span>当前上游</span><strong>{{ modelProcessUpstreamLabel || '未设置上游过程' }}</strong></div></div>
            </section>
            <section class="model-attr-section">
              <div class="model-attr-section-head"><h3><span>03</span>补充说明</h3><small>边界判定或工艺说明</small></div>
              <el-form-item label="过程备注"><el-input v-model="modelProcessDrawerDraft.note" type="textarea" :rows="3" maxlength="500" show-word-limit placeholder="补充该过程的工艺口径或模型说明"></el-input></el-form-item>
            </section>
          </el-form>
          <div class="model-attr-tip"><i class="el-icon-info"></i> 保存后更新模型并使已有校核结果失效；活动数据与排放因子分别在阶段 4、阶段 5 录入。</div>
        </div>
        <footer class="model-attr-footer"><span><i class="el-icon-warning-outline"></i> 取消将放弃本次修改</span><div><el-button size="small" @click="closeModelProcessDrawer">取消</el-button><el-button size="small" type="primary" @click="saveModelProcessDrawer">保存属性</el-button></div></footer>
      </div>
    </el-drawer>
    <el-drawer title="流属性" :visible.sync="modelFlowDrawerVisible" direction="rtl" size="min(92vw, 520px)" custom-class="model-attr-drawer" :with-header="false" append-to-body @opened="focusModelFlowDrawer" @closed="discardModelFlowDrawerDraft">
      <div v-if="modelFlowDrawerDraft" class="model-attr-shell">
        <header class="model-attr-topbar">
          <div><span class="model-attr-kicker">阶段 3 · 核算模型</span><span class="model-attr-topbar-title">流属性</span></div>
          <button type="button" class="model-attr-close" aria-label="关闭流属性" @click="closeModelFlowDrawer"><i class="el-icon-close"></i></button>
        </header>
        <div class="model-attr-identity" :class="modelFlowDrawerType === 'inputs' ? 'is-input' : 'is-output'">
          <span class="model-attr-identity-icon"><i :class="modelFlowDrawerType === 'inputs' ? 'el-icon-bottom' : 'el-icon-top'"></i></span>
          <div class="model-attr-identity-copy">
            <div class="model-attr-identity-meta"><span class="model-attr-code">{{ modelFlowDrawerDraft.flowCode || (modelFlowDrawerType === 'inputs' ? '输入流' : '输出流') }}</span><span class="model-attr-direction-tag" :class="modelFlowDrawerType === 'inputs' ? 'is-input' : 'is-output'">{{ modelFlowDrawerType === 'inputs' ? '输入流' : '输出流' }}</span><span class="model-attr-stage">{{ getListTypeLabel(modelFlowDrawerDraft.listType) || '未分类' }}</span></div>
            <h2 :title="modelFlowDrawerDraft.name">{{ modelFlowDrawerDraft.name || '未命名流' }}</h2>
            <p v-if="modelFlowDrawerProcess"><span>{{ processDisplayCode(modelFlowDrawerStageIndex, modelFlowDrawerProcessIndex, modelFlowDrawerProcess) }}</span><span>/</span><span>{{ modelFlowDrawerProcess.name }}</span></p>
          </div>
        </div>
        <div class="model-attr-scroll">
          <el-form label-position="top" size="small" class="model-attr-fields">
            <section class="model-attr-section">
              <div class="model-attr-section-head"><h3><span>01</span>基础信息</h3><small>名称、分类与计量口径</small></div>
              <el-form-item label="流名称" required><el-input ref="modelFlowNameInput" v-model="modelFlowDrawerDraft.name" maxlength="80" show-word-limit placeholder="请输入流名称"></el-input></el-form-item>
              <el-form-item label="流类型"><el-select v-model="modelFlowDrawerDraft.listType" class="model-attr-control" @change="onModelFlowDrawerTypeChange"><el-option v-for="item in (modelFlowDrawerType === 'inputs' ? inputTypeOptions : outputTypeOptions)" :key="item.value" :label="item.label" :value="item.value"></el-option></el-select></el-form-item>
              <el-form-item label="计量单位"><el-select v-model="modelFlowDrawerDraft.unit" class="model-attr-control" filterable allow-create default-first-option clearable placeholder="选择或输入单位"><el-option v-for="unit in modelUnitOptions" :key="unit" :label="unit" :value="unit"></el-option></el-select></el-form-item>
            </section>
            <section class="model-attr-section">
              <div class="model-attr-section-head"><h3><span>02</span>{{ modelFlowDrawerType === 'inputs' ? '来源关联' : '去向关联' }}</h3><small>{{ modelFlowDrawerType === 'inputs' ? '手工录入或引用上游' : '可指定下游承接过程' }}</small></div>
              <template v-if="modelFlowDrawerType === 'inputs'">
                <el-form-item label="来源方式"><el-radio-group v-model="modelFlowDrawerDraft.linkMode" class="model-attr-radio-group" @change="onModelFlowDrawerLinkModeChange"><el-radio-button label="manual">手工输入</el-radio-button><el-radio-button label="reference">关联上游输出</el-radio-button></el-radio-group></el-form-item>
                <el-form-item v-if="modelFlowDrawerDraft.linkMode === 'reference'" label="上游输出流" required><el-select v-model="modelFlowDrawerDraft.sourceFlowRef" class="model-attr-control" clearable filterable placeholder="选择上游单元过程的输出流" @change="onModelFlowDrawerRefChange"><el-option v-for="item in upstreamOutputFlowOptions(modelFlowDrawerStageIndex, modelFlowDrawerProcessIndex)" :key="item.value" :label="item.label" :value="item.value"></el-option></el-select><div class="model-attr-field-help">选择后同步上游流名称与单位，并在模型清单中显示关联关系。</div></el-form-item>
                <div class="model-attr-relation-card" :class="{ 'is-empty': modelFlowDrawerDraft.linkMode !== 'reference' || !modelFlowDrawerDraft.sourceFlowRef }"><i :class="modelFlowDrawerDraft.sourceFlowRef ? 'el-icon-link' : 'el-icon-edit-outline'"></i><div><span>{{ modelFlowDrawerDraft.sourceFlowRef ? '已关联上游输出' : '当前为手工输入' }}</span><strong>{{ modelFlowDrawerDraft.sourceFlowRef ? (referencedFlowLabel(modelFlowDrawerDraft) || modelFlowDrawerDraft.sourceFlowRef) : '后续直接录入活动数据，无需绑定上游流' }}</strong></div></div>
              </template>
              <template v-else>
                <el-form-item label="下游去向"><el-select v-model="modelFlowDrawerDraft.targetFlowRef" class="model-attr-control" clearable filterable placeholder="可留空，后续阶段再关联"><el-option v-for="item in downstreamProcessOptions(modelFlowDrawerStageIndex, modelFlowDrawerProcessIndex)" :key="item.value" :label="item.label" :value="item.value"></el-option></el-select><div class="model-attr-field-help">用于表达输出流的下游承接过程；留空不影响本阶段保存。</div></el-form-item>
                <div class="model-attr-relation-card" :class="{ 'is-empty': !modelFlowDrawerDraft.targetFlowRef }"><i :class="modelFlowDrawerDraft.targetFlowRef ? 'el-icon-right' : 'el-icon-minus'"></i><div><span>当前下游</span><strong>{{ modelFlowTargetLabel || '尚未指定下游过程' }}</strong></div></div>
              </template>
            </section>
            <section class="model-attr-section">
              <div class="model-attr-section-head"><h3><span>03</span>补充说明</h3><small>计量口径、来源或待确认事项</small></div>
              <el-form-item label="流备注"><el-input v-model="modelFlowDrawerDraft.note" type="textarea" :rows="3" maxlength="500" show-word-limit placeholder="补充该流的计量口径、凭证来源或关联说明"></el-input></el-form-item>
            </section>
          </el-form>
          <div class="model-attr-tip"><i class="el-icon-info"></i> 本阶段只固化流的结构属性；数量与排放因子分别在阶段 4、阶段 5 录入。</div>
        </div>
        <footer class="model-attr-footer"><span><i class="el-icon-warning-outline"></i> 取消将放弃本次修改</span><div><el-button size="small" @click="closeModelFlowDrawer">取消</el-button><el-button size="small" type="primary" @click="saveModelFlowDrawer">保存属性</el-button></div></footer>
      </div>
    </el-drawer>
  </div>
</template>

<script>
import AgentIcon from '@/pages/zcip/common/AgentIcon.vue'
import StandardKnowledge from '@/pages/zcip/common/StandardKnowledge.vue'
import StageOnePanel from '@/pages/zcip/common/StageOnePanel.vue'
import BoundaryStagePanel from '@/pages/zcip/common/BoundaryStagePanel.vue'
import FactorLibraryField from '@/pages/zcip/common/FactorLibraryField.vue'
import ElectricityFactorGranularityDialog from '@/pages/zcip/common/ElectricityFactorGranularityDialog.vue'
import agentCoreMixin from './agentCoreMixin'
import agentChatMixin from './agentChatMixin'
import { isTimespaceElec, buildDayDetail, buildDayPeriodDetail, buildMonthPeriodDetail, daysBetween, calcPeriodWeightedFactor } from '@/utils/timespaceElec'
import { normalizeRegion } from '@/utils/regionDict'

export default {
  name: 'CarbonFootprintAgent',
  components: { AgentIcon, StandardKnowledge, StageOnePanel, BoundaryStagePanel, FactorLibraryField, ElectricityFactorGranularityDialog },
  mixins: [agentCoreMixin, agentChatMixin],
  data() {
    return {
      // 任务列表/选品入口由工作台承载，本页只保留任务详情状态
      activeActivityRow: null,  // 数据清单当前选中行（对话联动）
      paramDrawerVisible: false, // 参数详情抽屉
      paramDrawerRow: null,      // 抽屉当前展示的参数行
      selectedFactorLibs: [],
      // 分时分区：市电活动数据详情弹窗
      tsDetailVisible: false,
      tsDetailProc: '',
      tsDetailItem: null,
      tsDetailDate: '',
      tsDetailData: null,
      // 分时加权因子缓存（避免重复计算）
      tsWeightedCache: {},
      // 分时电量佐证材料（按工序名索引）
      tsEvidenceMap: {},
      // 分时电量修改记录（按工序名索引）
      tsAuditMap: {},
      // 修改记录面板展开态
      tsAuditExpanded: false,
      showElecGranularityDialog: false,
      pendingElecGranularity: ''
    }
  },
  created() {
    this.initSelectedFactorLibs()
    this.ensureStandardValid()
  },
  computed: {
    /** 阶段8：电力因子口径对比 */
    powerFactorCompare() {
      return this.buildPowerFactorCompare()
    },
    /** 阶段9：电力因子精度描述（报告元信息） */
    elecFactorModeDesc() {
      if (this.elecFactorMode === 'timespace') {
        return `分时分区（${this.tsRegion()} × 小时级）`
      }
      return '常规（区域电网年均）'
    },
    /** 阶段8：电力排放因子偏差比例（分时 vs 常规，仅显示百分比不显示因子值） */
    factorDeltaPct() {
      const c = this.powerFactorCompare
      if (!c || !c.show) return 0
      const nf = parseFloat(c.normalFactor) || 0
      const tf = parseFloat(c.tsFactor) || 0
      if (nf <= 0) return 0
      return Math.round(((tf - nf) / nf) * 1000) / 10
    }
  },
  methods: {
    /** 解析表格型知识分组的列名 */
    splitColumns(text) {
      return String(text || '').split(/[,，]/).map(s => s.trim()).filter(Boolean)
    },
    // ===== 分时分区电碳因子（仅生产阶段市电）=====
    /** 该输入流是否适用分时分区因子 */
    isTsElec(inp, stage) {
      return this.elecFactorMode === 'timespace' && isTimespaceElec(inp, stage)
    },
    /** 核算期起止日期 */
    tsPeriod() {
      const tb = this.boundaryConfig && this.boundaryConfig.timeBoundary
      if (tb) {
        const parts = tb.split(' - ')
        if (parts.length === 2) return { start: parts[0], end: parts[1] }
      }
      return { start: '2024-01-01', end: '2024-12-31' }
    },
    /** 核算期天数 */
    tsDaysCount() {
      const p = this.tsPeriod()
      return daysBetween(p.start, p.end)
    },
    /** 任务区域（企业所在省市） */
    tsRegion() {
      return (this.boundaryConfig && this.boundaryConfig.region) || '北京'
    },
    /**
     * 分时分区库是否覆盖企业所在省市
     * 逻辑：读取因子库 localStorage → 找到分时分区库 → 判断其 records 中是否有该区域的因子
     * 有 → 显示「电力因子精度」选项；无 → 不显示
     */
    hasTimespaceFactorForRegion() {
      const regionName = this.tsRegion()
      if (!regionName) return false
      try {
        const raw = localStorage.getItem('cfp_factor_databases_v5')
        if (!raw) {
          // 无持久化数据时，按默认演示数据判断（仅北京有）
          return normalizeRegion(regionName) !== null && this.defaultTsRegionHasData(regionName)
        }
        const dbs = JSON.parse(raw)
        const tsDb = (dbs || []).find(d => d && d.id === 'elec-ts')
        if (!tsDb || !Array.isArray(tsDb.records) || !tsDb.records.length) {
          return this.defaultTsRegionHasData(regionName)
        }
        const region = normalizeRegion(regionName)
        if (!region) return false
        // 直接命中该区域
        if (tsDb.records.some(r => r.regionCode === region.code)) return true
        // 市级 → 回退其父级省级
        if (region.level === 'city' && region.parentCode) {
          if (tsDb.records.some(r => r.regionCode === region.parentCode)) return true
        }
        return false
      } catch (e) {
        return this.defaultTsRegionHasData(regionName)
      }
    },
    /**
     * 阶段8：电力因子口径对比数据
     */
    buildPowerFactorCompare() {
      const empty = {
        show: false, rows: [],
        normalEmission: 0, tsEmission: 0,
        normalShare: 0, tsShare: 0,
        emisDiff: 0, emisDiffPct: 0,
        normalTotal: 0, tsTotal: 0, totalDiffPct: 0,
        normalFactor: 0, tsFactor: 0
      }
      if (this.elecFactorMode !== 'timespace') return empty

      const rows = []
      let normalEmission = 0
      let tsEmission = 0

      ;(this.modelStages || []).forEach(stage => {
        (stage.processes || []).forEach(proc => {
          const elec = (proc.inputs || []).filter(i => this.isTsElecItem(i, stage))
          if (!elec.length) return
          let procNormal = 0
          let procTs = 0
          elec.forEach(i => {
            const val = parseFloat(i.value) || 0
            const nf = parseFloat(i.factor) || 0
            const tf = this.tsWeightedFactorOf(proc.name) || nf
            procNormal += val * nf
            procTs += val * tf
          })
          normalEmission += procNormal
          tsEmission += procTs
          const nfAvg = elec.length === 1 ? (parseFloat(elec[0].factor) || 0) : 0
          const tfAvg = this.tsWeightedFactorOf(proc.name) || nfAvg
          rows.push({
            proc: proc.name,
            normalEmission: Math.round(procNormal),
            tsEmission: Math.round(procTs),
            diffPct: nfAvg > 0 ? Math.round(((tfAvg - nfAvg) / nfAvg) * 10000) / 100 : 0,
            diffEmis: Math.round(procTs - procNormal)
          })
        })
      })

      if (!rows.length) return empty

      const total = this.totalCarbonEmission || 0
      const otherEmis = Math.max(0, total - tsEmission)
      const normalTotal = otherEmis + normalEmission
      const tsTotal = otherEmis + tsEmission
      const emisDiff = tsEmission - normalEmission
      // 加权平均因子（总电量加权）
      let totalKwh = 0
      let wfSum = 0
      ;(this.modelStages || []).forEach(stage => {
        (stage.processes || []).forEach(proc => {
          const elec = (proc.inputs || []).filter(i => this.isTsElecItem(i, stage))
          elec.forEach(i => {
            const val = parseFloat(i.value) || 0
            totalKwh += val
            wfSum += val * (this.tsWeightedFactorOf(proc.name) || 0)
          })
        })
      })
      const tsFactor = totalKwh > 0 ? Math.round((wfSum / totalKwh) * 10000) / 10000 : 0
      // 常规加权平均因子：按同一电量权重加权（与分时口径可比）
      let nfSum = 0
      ;(this.modelStages || []).forEach(stage => {
        (stage.processes || []).forEach(proc => {
          const elec = (proc.inputs || []).filter(i => this.isTsElecItem(i, stage))
          elec.forEach(i => {
            const val = parseFloat(i.value) || 0
            nfSum += val * (parseFloat(i.factor) || 0)
          })
        })
      })
      const normalFactor = totalKwh > 0 ? nfSum / totalKwh : 0

      return {
        show: true,
        rows,
        normalEmission: Math.round(normalEmission),
        tsEmission: Math.round(tsEmission),
        normalShare: normalTotal > 0 ? Math.round((normalEmission / normalTotal) * 1000) / 10 : 0,
        tsShare: tsTotal > 0 ? Math.round((tsEmission / tsTotal) * 1000) / 10 : 0,
        emisDiff: Math.round(emisDiff),
        emisDiffPct: normalEmission > 0 ? Math.round((emisDiff / normalEmission) * 10000) / 100 : 0,
        normalTotal: Math.round(normalTotal),
        tsTotal: Math.round(tsTotal),
        totalDiffPct: normalTotal > 0 ? Math.round(((tsTotal - normalTotal) / normalTotal) * 10000) / 100 : 0,
        normalFactor: normalFactor.toFixed(4),
        tsFactor: tsFactor.toFixed(4)
      }
    },
    /**
     * 取某工序市电的分时加权平均因子（供阶段7计算与表格展示）
     * 带缓存，避免重复计算
     */
    tsWeightedFactorOf(procName) {
      if (!this.tsWeightedCache) this.$set(this, 'tsWeightedCache', {})
      const key = procName + '|' + this.tsRegion() + '|' + (this.boundaryConfig.timeBoundary || '')
      if (this.tsWeightedCache[key] !== undefined) return this.tsWeightedCache[key]
      const p = this.tsPeriod()
      const r = calcPeriodWeightedFactor({
        procName,
        startDate: p.start,
        endDate: p.end,
        region: this.tsRegion()
      })
      this.$set(this.tsWeightedCache, key, r.avgFactor)
      return r.avgFactor
    },
    /**
     * 阶段7：判断某工序的市电是否走分时加权因子
     */
    isTsElecInStage(procName) {
      if (this.elecFactorMode !== 'timespace') return false
      // 找到该工序所属阶段
      for (const stage of this.modelStages || []) {
        const proc = (stage.processes || []).find(p => p.name === procName)
        if (proc) {
          const elec = (proc.inputs || []).find(i => isTimespaceElec(i, stage))
          return !!elec
        }
      }
      return false
    },
    /**
     * 无持久化数据时的默认判断：演示数据仅覆盖「北京」
     * 支持市级回退到省级（如「北京市区」→ 北京）
     */
    defaultTsRegionHasData(regionName) {
      const region = normalizeRegion(regionName)
      if (!region) return false
      const DEFAULT_COVERED = ['11'] // 北京行政区划代码
      if (DEFAULT_COVERED.indexOf(region.code) > -1) return true
      if (region.level === 'city' && region.parentCode) {
        return DEFAULT_COVERED.indexOf(region.parentCode) > -1
      }
      return false
    },
    /** 获取某工序的分时电量佐证材料列表 */
    tsEvidenceOf(procName) {
      return this.tsEvidenceMap[procName] || []
    },
    /** 上传佐证材料 */
    uploadTsEvidence() {
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = '.pdf,.xlsx,.xls,.csv,.jpg,.jpeg,.png,.doc,.docx'
      input.onchange = (e) => {
        const files = Array.from(e.target.files || [])
        if (!files.length) return
        const proc = this.tsDetailProc
        if (!this.tsEvidenceMap[proc]) this.$set(this.tsEvidenceMap, proc, [])
        files.forEach(f => {
          const ext = (f.name.split('.').pop() || '').toLowerCase()
          const iconMap = {
            pdf: 'el-icon-document',
            xlsx: 'el-icon-s-grid',
            xls: 'el-icon-s-grid',
            csv: 'el-icon-s-grid',
            doc: 'el-icon-document',
            docx: 'el-icon-document',
            jpg: 'el-icon-picture-outline',
            jpeg: 'el-icon-picture-outline',
            png: 'el-icon-picture-outline'
          }
          const sizeKb = f.size / 1024
          const sizeText = sizeKb > 1024 ? (sizeKb / 1024).toFixed(1) + ' MB' : sizeKb.toFixed(0) + ' KB'
          const item = {
            name: f.name,
            desc: `${sizeText} · ${new Date().toLocaleDateString('zh-CN')} 上传`,
            status: 'pending',
            icon: iconMap[ext] || 'el-icon-document',
            size: f.size,
            review: { status: 'pending', note: '仅登记文件，未执行 OCR；请人工审核原始材料后录入或确认数据' }
          }
        })
        this.$message.success(`已登记 ${files.length} 个佐证材料，请人工审核`)}
      input.click()
    },

    /** 证据材料仅登记：不执行 OCR，不写入或覆盖任何活动数据 */
    requestEvidenceReview(ev) {
      this.$message.info('已登记《' + ev.name + '》，请人工审核原始材料后录入或确认数据')
    },

    /** 重算当日用电合计（排放量不在此阶段展示） */
    recalcTsDaySummary() {
      if (!this.tsDetailData) return
      const rows = this.tsDetailData.rows || []
      this.tsDetailData.dayKwh = Math.round(rows.reduce((s, r) => s + (r.kwh || 0), 0) * 100) / 100
    },

    /** ===== 电量手动调整 ===== */
    onTsHourKwhChange(row, val) {
      const oldVal = row.kwh || 0
      const newVal = Math.max(0, parseFloat(val) || 0)
      if (Math.abs(newVal - oldVal) < 0.0001) return
      row.kwh = newVal
      this.recalcTsDaySummary()
      this.pushTsAuditLog({
        hourLabel: row.hourLabel,
        oldVal: oldVal.toFixed(2),
        newVal: newVal.toFixed(2),
        reason: '手动调整'
      })
      // 偏差提示
      const orig = this.tsDetailData.origDayKwh
      if (orig > 0) {
        const diffPct = Math.abs((this.tsDetailData.dayKwh - orig) / orig) * 100
        if (diffPct > 5 && !this._tsDevWarned) {
          this._tsDevWarned = true
          this.$message.warning(`当日用电合计较原始值偏差 ${diffPct.toFixed(1)}%，请确认数据来源`)
        }
      }
    },

    /** ===== 修改记录 ===== */
    tsAuditLogOf(procName) {
      return this.tsAuditMap[procName] || []
    },
    pushTsAuditLog(entry) {
      const proc = this.tsDetailProc
      if (!proc) return
      if (!this.tsAuditMap[proc]) this.$set(this.tsAuditMap, proc, [])
      this.tsAuditMap[proc].unshift({
        time: new Date().toLocaleString('zh-CN', { hour12: false }),
        user: 'admin001',
        hourLabel: entry.hourLabel,
        oldVal: entry.oldVal,
        newVal: entry.newVal,
        reason: entry.reason || ''
      })
    },
    /** 查看佐证材料 */
    viewTsEvidence(ev) {
      this.$alert(
        `<div style="line-height:2;font-size:13px">
          <div><b>文件名：</b>${ev.name}</div>
          <div><b>说明：</b>${ev.desc}</div>
          <div><b>状态：</b>${ev.status === 'verified' ? '已验证' : '待审核'}</div>
        </div>`,
        '佐证材料详情',
        { dangerouslyUseHTMLString: true, confirmButtonText: '知道了' }
      )
    },
    /** 删除佐证材料 */
    removeTsEvidence(idx) {
      const proc = this.tsDetailProc
      const list = this.tsEvidenceMap[proc]
      if (!list || !list[idx]) return
      this.$confirm(`确认删除「${list[idx].name}」？`, '删除佐证材料', {
        confirmButtonText: '删除',
        cancelButtonText: '取消',
        type: 'warning'
      }).then(() => {
        list.splice(idx, 1)
        this.$message.success('已删除')
      }).catch(() => {})
    },
    /** 打开市电分时详情弹窗（按当前阶段决定内容） */
    openTsDetail(inp, procName) {
      this.tsDetailProc = procName
      this.tsDetailItem = inp
      this.tsDetailDate = this.tsPeriod().start
      this.tsDetailVisible = true
      this.refreshTsDayDetail()
    },
    /** 刷新当前任务冻结粒度的电力明细。 */
    refreshTsDayDetail() {
      if (!this.tsDetailItem) return
      const num = Number(this.tsDetailItem.value)
      const totalKwh = Number.isFinite(num) && num > 0 ? num : 0
      const p = this.tsPeriod()
      const level = this.elecFactorGranularity || 'hour'
      if (level === 'month') {
        const detail = buildMonthPeriodDetail({ procName: this.tsDetailProc, startDate: p.start, endDate: p.end, totalKwh, region: this.tsRegion() })
        this.tsDetailData = { ...detail, rows: detail.rows.map(row => ({ ...row, period: row.period })) }
      } else if (level === 'day') {
        const detail = buildDayPeriodDetail({ procName: this.tsDetailProc, startDate: p.start, endDate: p.end, totalKwh, region: this.tsRegion() })
        this.tsDetailData = { ...detail, rows: detail.rows.map(row => ({ ...row, period: row.period })) }
      } else {
        if (!this.tsDetailDate) this.tsDetailDate = p.start
        this.tsDetailData = buildDayDetail({
          procName: this.tsDetailProc,
          date: this.tsDetailDate,
          totalKwh,
          days: this.tsDaysCount(),
          region: this.tsRegion()
        })
        if (this.tsDetailData) this.tsDetailData.origDayKwh = this.tsDetailData.dayKwh
      }
      this._tsDevWarned = false
    },
    /** 日期变更 */
    onTsDateChange() {
      this.refreshTsDayDetail()
    },
    /** 前一天 */
    tsPrevDay() {
      const d = new Date(this.tsDetailDate + 'T00:00:00')
      d.setDate(d.getDate() - 1)
      const s = this.fmtDate(d)
      if (s < this.tsPeriod().start) {
        this.$message.info('已到核算期起始日')
        return
      }
      this.tsDetailDate = s
      this.refreshTsDayDetail()
    },
    /** 后一天 */
    tsNextDay() {
      const d = new Date(this.tsDetailDate + 'T00:00:00')
      d.setDate(d.getDate() + 1)
      const s = this.fmtDate(d)
      if (s > this.tsPeriod().end) {
        this.$message.info('已到核算期结束日')
        return
      }
      this.tsDetailDate = s
      this.refreshTsDayDetail()
    },
    /** 日期格式化 */
    fmtDate(d) {
      const y = d.getFullYear()
      const m = String(d.getMonth() + 1).padStart(2, '0')
      const dd = String(d.getDate()).padStart(2, '0')
      return `${y}-${m}-${dd}`
    },
    /** 星期几 */
    weekdayOf(date) {
      if (!date) return ''
      const d = new Date(date + 'T00:00:00')
      if (isNaN(d.getTime())) return ''
      return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()]
    },
    // 数据清单行点击：把该行数据读入对话，引导确认/修改
    onActivityRowClick(item, proc, dir) {
      this.activeActivityRow = { item, proc, dir }
      this.openParamDrawer(item, proc, dir)
      const stage = (this.modelStages || []).find(st => (st.processes || []).includes(proc))
      const index = dir === 'input' ? (proc.inputs || []).indexOf(item) : (proc.outputs || []).indexOf(item)
      const flowId = stage ? this.stage6FlowId(stage, proc, item, dir, index) : ''
      const issue = this.issueForFlow(flowId)
      if (issue) {
        this.stage6FocusFlowId = flowId
        this.stage6FocusIssueId = issue.id || issue.issueId || ''
      }
      const cats = (this.selectedImpactCategories || []).map(c => {
        const v = this.catFactor ? this.catFactor(item, c.id) : (item.factor || '—')
        return `${c.abbr || c.name} ${v}`
      }).join(' / ')
      const lines = [
        `**【${item.name}】**（${proc.name} · ${dir === 'input' ? '输入流' : '输出流'}）`,
        '',
        `* 活动数据：**${item.value || '—'} ${item.unit || ''}**`,
        cats ? `* 因子：${cats}` : `* 因子：${item.factor || '—'} ${item.factorUnit || ''}`
      ]
      this.messages.push({
        id: 'MSG-' + Date.now(),
        role: 'assistant',
        content: lines.join('\n') + (issue
          ? `\n\n**待处理项**：${issue.label || issue.statusLabel}。\n可直接修改数值、采纳建议值，或返回补数工作台处理。`
          : '\n\n请确认，或直接告诉我要调整的值（如「活动数据改为 90000」）。'),
        timestamp: new Date().toLocaleTimeString('zh-CN'),
        suggestions: issue ? ['返回补数工作台', '确认无误', '查看因子来源'] : ['确认无误', '修改活动数据', '查看因子来源']
      })
      this.$nextTick(() => this.scrollToBottom && this.scrollToBottom())
    },
    // 参数详情抽屉：打开 / 关闭 / 确认
    openParamDrawer(item, proc, dir) {
      const stage = (this.modelStages || []).find(st => (st.processes || []).includes(proc))
      const index = dir === 'input' ? (proc.inputs || []).indexOf(item) : (proc.outputs || []).indexOf(item)
      const flowId = stage ? this.stage6FlowId(stage, proc, item, dir, index) : ''
      this.paramDrawerRow = {
        item,
        proc,
        dir,
        flowId,
        issue: this.issueForFlow(flowId),
        stageTitle: stage ? stage.title : ''
      }
      this.paramDrawerVisible = true
    },
    closeParamDrawer() {
      this.paramDrawerVisible = false
    },
    confirmParamDrawer() {
      if (!this.paramDrawerRow) return
      this.$set(this.paramDrawerRow.item, 'verified', true)
      this.$message.success('已核对：' + this.paramDrawerRow.item.name)
    },
    // 标记该行已核对
    confirmActivityRow() {
      const row = this.activeActivityRow
      if (!row) return
      this.$set(row.item, 'verified', true)
      this.messages.push({
        id: 'MSG-' + Date.now(),
        role: 'assistant',
        content: `已标记 **${row.item.name}** 为「已核对」。\n\n可继续点击其他行核对，或点击底部「全篇校验」。`,
        timestamp: new Date().toLocaleTimeString('zh-CN'),
        suggestions: ['继续核对其他行', '全篇校验']
      })
    },
    // 展示该行因子的来源与凭证
    showFactorSource() {
      const row = this.activeActivityRow
      if (!row) return
      const libs = (this.factorDatabases || []).filter(l => l.selected).map(l => `${l.shortName || l.name} ${l.version || ''}`)
      const cats = (this.selectedImpactCategories || []).map(c =>
        `* ${c.name}：${this.catFactor ? this.catFactor(row.item, c.id) : (row.item.factor || '—')} ${c.unit || ''}`
      ).join('\n')
      this.messages.push({
        id: 'MSG-' + Date.now(),
        role: 'assistant',
        content: `**【${row.item.name}】因子来源**\n\n* 匹配方式：按物料名称 + 工艺路线自动匹配\n* 启用因子库：${libs.join(' / ') || '—'}\n* 因子版本：${(this.factorDatabases || []).filter(l => l.selected).map(l => l.releaseDate || '').filter(Boolean).join(' / ') || '—'}\n* 凭证：已关联采购/结算凭证（可在佐证材料库查看）\n\n**各类别因子值**：\n${cats || '* 主因子：' + (row.item.factor || '—') + ' ' + (row.item.factorUnit || '')}`,
        timestamp: new Date().toLocaleTimeString('zh-CN'),
        suggestions: ['确认无误', '修改因子值']
      })
    },
    // 从对话指令中解析并应用数值修改（如「活动数据改为 90000」）
    applyActivityEdit(text) {
      const row = this.activeActivityRow
      if (!row) return false
      const m = String(text).match(/(?:改为|调整到|改成|设为)\s*([\d.]+)/)
      if (!m) return false
      const val = m[1]
      const isFactor = /因子/.test(text) && !/活动数据/.test(text)
      if (isFactor) {
        this.$set(row.item, 'factor', val)
        this.messages.push({
          id: 'MSG-' + Date.now(),
          role: 'assistant',
          content: `已将 **${row.item.name}** 的因子更新为 **${val} ${row.item.factorUnit || ''}**。右侧数据清单已同步。`,
          timestamp: new Date().toLocaleTimeString('zh-CN'),
          suggestions: ['确认无误', '查看因子来源']
        })
        return true
      }
      this.$set(row.item, 'value', val)
      this.messages.push({
        id: 'MSG-' + Date.now(),
        role: 'assistant',
        content: `已将 **${row.item.name}** 的活动数据更新为 **${val} ${row.item.unit || ''}**。右侧数据清单已同步。`,
        timestamp: new Date().toLocaleTimeString('zh-CN'),
        suggestions: ['继续核对其他行', '全篇校验']
      })
      return true
    },
    // 校正当前标准：任务里存的 code 若不在本场景标准集内，回落到第一项（PEF 优先 EU PEF）
    ensureStandardValid() {
      const list = this.standards || []
      if (!list.length) return
      if (!list.some(s => s.code === this.selectedStandard)) {
        this.selectedStandard = list[0].code
      }
    },
    // 从底层因子库 selected 派生已选列表
    initSelectedFactorLibs() {
      this.selectedFactorLibs = (this.factorDatabases || []).filter(l => l.selected).map(l => l.id)
    },
    // 企业因子库权限校验入口：当前默认放行，接入权限服务后在此返回真实可用性
    isFactorLibraryPermitted(lib) {
      if (!lib) return false
      if (lib.id === 'elec-ts' || lib.required) return true
      if (typeof lib.permitted === 'boolean') return lib.permitted
      return true
    },
    // 当前标准下可用且通过企业权限校验的因子库（数据源：底层 factorDatabases）
    availableFactorLibs() {
      const cfg = this.selectedStandardConfig || {}
      const txt = (cfg.code || '') + ' ' + (cfg.name || '')
      const all = (this.factorDatabases || []).filter(l => !l.hidden && this.isFactorLibraryPermitted(l))
      const list = all.filter(l => !l.standards || l.standards.some(t => txt.indexOf(t) > -1))
      return list.length ? list : all
    },
    // 切换电力因子精度（选分时分区时提示电量数据要求）
    onElecFactorModeChange(val) {
      if (val === 'timespace') {
        if (!this.hasTimespaceFactorForRegion) {
          this.$message.warning(`分时分区电碳因子库暂无「${this.tsRegion()}」的因子数据，无法启用分时分区模式`)
          this.elecFactorMode = 'regular'
          this.$set(this.boundaryConfig, 'elecFactorMode', 'regular')
          return
        }
        this.pendingElecGranularity = this.elecFactorGranularity || ''
        this.showElecGranularityDialog = true
        return
      }
      this.elecFactorMode = 'regular'
      this.$set(this.boundaryConfig, 'elecFactorMode', 'regular')
      this.elecFactorGranularity = ''
      this.$set(this.boundaryConfig, 'elecFactorGranularity', '')
      this.elecFactorSelection = null
      this.$set(this.boundaryConfig, 'elecFactorSelection', null)
      const lib = (this.factorDatabases || []).find(l => l.id === 'elec-ts')
      if (lib) lib.selected = false
      const i = this.selectedFactorLibs.indexOf('elec-ts')
      if (i > -1) this.selectedFactorLibs.splice(i, 1)
    },
    confirmElecGranularityEnable(granularity) {
      if (['month', 'day', 'hour'].indexOf(granularity) === -1) {
        this.$message.warning('请选择月度、日度或小时粒度')
        return
      }
      this.elecFactorMode = 'timespace'
      this.elecFactorGranularity = granularity
      this.$set(this.boundaryConfig, 'elecFactorMode', 'timespace')
      this.$set(this.boundaryConfig, 'elecFactorGranularity', granularity)
      this.elecFactorSelection = { mode: 'timespace', granularity, region: this.tsRegion(), sourceLibraryId: 'ELEC-TS', frozen: true }
      this.$set(this.boundaryConfig, 'elecFactorSelection', JSON.parse(JSON.stringify(this.elecFactorSelection)))
      const lib = (this.factorDatabases || []).find(l => l.id === 'elec-ts')
      if (lib) lib.selected = true
      if (this.selectedFactorLibs.indexOf('elec-ts') === -1) this.selectedFactorLibs.push('elec-ts')
      this.tsWeightedCache = {}
      this.showElecGranularityDialog = false
      this.$message.success('已冻结分时分区粒度：' + ({ month: '月度', day: '日度', hour: '小时' }[granularity]))
    },
    cancelElecGranularityEnable() {
      this.elecFactorMode = 'regular'
      this.$set(this.boundaryConfig, 'elecFactorMode', 'regular')
      this.elecFactorGranularity = ''
      this.$set(this.boundaryConfig, 'elecFactorGranularity', '')
      this.elecFactorSelection = null
      this.$set(this.boundaryConfig, 'elecFactorSelection', null)
      const lib = (this.factorDatabases || []).find(l => l.id === 'elec-ts')
      if (lib) lib.selected = false
      const i = this.selectedFactorLibs.indexOf('elec-ts')
      if (i > -1) this.selectedFactorLibs.splice(i, 1)
      this.showElecGranularityDialog = false
    },    /** 阶段 2：选择分时分区电碳因子粒度并冻结到任务配置。 */
    onElecFactorGranularityChange(val) {
      if (this.elecFactorMode !== 'timespace') {
        this.$message.warning('请先将电力因子精度切换为分时分区')
        return
      }
      if (['month', 'day', 'hour'].indexOf(val) === -1) {
        this.$message.warning('请选择月度、日度或小时粒度')
        return
      }
      this.elecFactorGranularity = val
      this.$set(this.boundaryConfig, 'elecFactorGranularity', val)
      this.elecFactorSelection = {
        mode: 'timespace',
        granularity: val,
        region: this.tsRegion(),
        sourceLibraryId: 'ELEC-TS',
        frozen: true
      }
      this.$set(this.boundaryConfig, 'elecFactorSelection', JSON.parse(JSON.stringify(this.elecFactorSelection)))
      this.tsWeightedCache = {}
    },
    requiredFactorLibs() {
      return this.availableFactorLibs().filter(l => l.required).map(l => l.key)
    },
    // 因子库多选切换（标准强制项不可取消）
    toggleFactorLib(lib) {
      if (lib.required) {
        this.$message.info(lib.name + ' 为当前标准强制要求，不可取消')
        return
      }
      const i = this.selectedFactorLibs.indexOf(lib.key)
      if (i > -1) this.selectedFactorLibs.splice(i, 1)
      else this.selectedFactorLibs.push(lib.key)
    },
    selectAllFactorLibs(on) {
      if (on) this.selectedFactorLibs = this.availableFactorLibs().map(l => l.key)
      else this.selectedFactorLibs = this.requiredFactorLibs().slice()
    },
    goBackHome() {
      this.$router.push('/agent-center/apps/carbon-accounting').catch(() => {})
    },
    // 新建对话：脱离当前会话，回到欢迎态
    newConversation() {
      this.saveConversation()
      this.messages = []
      this.currentConversationId = null
      this.$message.success('已开启新对话')
    }
  }
}
</script>

<style src="./agent-global.css"></style>

<style scoped src="./agent-scoped.css"></style>
<style src="@/pages/zcip/common/boundary-stage.css"></style>
<style scoped src="./agent-scoped.css"></style>
