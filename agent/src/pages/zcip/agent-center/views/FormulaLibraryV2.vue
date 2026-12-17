<template>
  <div class="resource-library-page formula-library-v2-page">
    <!-- 页头 -->
    <div class="page-header">
      <div class="header-left">
        <h2 class="page-title"><i class="el-icon-s-operation"></i> 核算公式库</h2>
        <div class="page-desc">
          碳核算规则中心 —— 统一管理计算口径、变量契约和版本：由计算引擎执行，由任务快照保证结果可复现。
        </div>
      </div>
    </div>

    <!-- 顶部概览：数字同时是待处理快速入口 -->
    <div class="overview-bar">
      <div class="overview-items">
      <div class="ov-item">
        <div class="ov-num">{{ families.length }}</div>
        <div class="ov-label">公式族</div>
      </div>
      <div class="ov-item">
        <div class="ov-num">{{ versions.length }}</div>
        <div class="ov-label">公式版本</div>
      </div>
      <button type="button" class="ov-item is-ok" :class="{ 'is-clickable': true, 'is-active': processingFilter === 'published' }" @click="setProcessingFilter('published')">
        <div class="ov-num">{{ statusCount.published }}</div>
        <div class="ov-label">已发布版本</div>
      </button>
      <button type="button" class="ov-item is-warn" :class="{ 'is-clickable': true, 'is-active': processingFilter === 'draft' }" @click="setProcessingFilter('draft')">
        <div class="ov-num">{{ statusCount.draft }}</div>
        <div class="ov-label">待发草稿</div>
      </button>
      <button type="button" class="ov-item is-warn" :class="{ 'is-clickable': true, 'is-active': processingFilter === 'unverified' }" @click="setProcessingFilter('unverified')">
        <div class="ov-num">{{ unverifiedCount }}</div>
        <div class="ov-label">待核对</div>
      </button>
      <button type="button" class="ov-item is-muted" :class="{ 'is-clickable': true, 'is-active': processingFilter === 'retired' }" @click="setProcessingFilter('retired')">
        <div class="ov-num">{{ statusCount.retired }}</div>
        <div class="ov-label">已停用</div>
      </button>
      <div class="ov-divider"></div>
      <button type="button" class="ov-item is-danger" :class="{ 'is-clickable': true, 'is-active': processingFilter === 'blocked' }" @click="setProcessingFilter('blocked')">
        <div class="ov-num">{{ gateBlockedCount }}</div>
        <div class="ov-label">被闸门拦住</div>
      </button>
      <button type="button" class="ov-item is-danger" :class="{ 'is-clickable': true, 'is-active': processingFilter === 'gap' }" @click="setProcessingFilter('gap')">
        <div class="ov-num">{{ coverage.summary.gap }}</div>
        <div class="ov-label">公式缺口</div>
      </button>
      </div>
    </div>

    <div v-if="processingFilter !== 'all'" class="processing-bar">
      <span class="processing-title"><i class="el-icon-s-operation"></i> 正在处理：{{ processingMeta.label }}（{{ processingFamilyCount }} 个指标）</span>
      <span class="processing-hint">{{ processingMeta.hint }}</span>
      <el-button type="text" size="mini" icon="el-icon-close" @click="setProcessingFilter('all')">清除筛选</el-button>
    </div>

    <!-- 单工作区：目录 + 公式族与版本 -->
    <div class="view-body catalog-body">
      <div class="catalog-left">
        <div class="pane-title">
          <i class="el-icon-guide"></i>
          <span>公式目录</span>
        </div>
        <el-input
          v-model="catalogSearch"
          placeholder="搜索指标 / 族编码 / 标准编号"
          prefix-icon="el-icon-search"
          size="mini"
          clearable
          class="catalog-search"
        ></el-input>
        <div class="tree-scroll">
          <el-tree
            ref="catalogTree"
            :data="catalogTree"
            node-key="id"
            highlight-current
            :props="treeProps"
            :filter-node-method="filterCatalogNode"
            :expand-on-click-node="false"
            :default-expanded-keys="defaultExpanded"
            @node-click="onCatalogNodeClick"
          >
            <span class="tree-node" slot-scope="{ node, data }">
              <i :class="data.icon || treeLevelIcon(data.level)" class="tree-icon"></i>
              <span class="tree-label" :class="{ 'is-indicator': data.level === 'indicator' }">{{ node.label }}</span>
              <el-button
                v-if="data.level === 'scenario' && data.canAddObjectType"
                class="tree-add-object"
                type="text"
                size="mini"
                icon="el-icon-plus"
                title="新增计算对象类型"
                @click.stop="openObjectTypeEditorFor(data)"
              ></el-button>
              <span v-for="tag in (data.statusTags || [])" :key="tag" class="tree-status" :class="'is-' + statusTagType(tag)">{{ tag }}</span>
              <span class="tree-tag" v-if="data.level === 'object'">{{ data.count }}</span>
              <span
                v-if="data.level === 'indicator'"
                class="tree-unit"
              >{{ data.unit }}</span>
            </span>
          </el-tree>
        </div>
      </div>

      <div class="catalog-right">
        <!-- 场景工作区：计算对象类型列表 -->
        <div v-if="selectedScenarioCode && !selectedObjectType && !selectedFamily && !selectedObjectNode" class="object-type-panel">
          <div class="obj-hero">
            <div class="obj-hero-main">
              <div class="obj-icon"><i class="el-icon-office-building"></i></div>
              <div>
                <div class="obj-name">{{ selectedScenarioLabel || scenarioName(selectedScenarioCode) }}</div>
                <div class="obj-code">场景 · 计算对象类型 {{ scenarioObjectTypes.length }} 个</div>
              </div>
            </div>
            <div class="obj-hero-ops">
              <el-button size="mini" type="primary" icon="el-icon-plus" @click="openObjectTypeEditor">新增计算对象类型</el-button>
            </div>
          </div>
          <div class="panel-section">
            <div class="panel-section-title"><i class="el-icon-folder-opened"></i> 计算对象类型 <span class="panel-section-hint">点击左侧对象类型节点，管理其具体排放源、参数和指标</span></div>
            <el-table :data="scenarioObjectTypes" size="mini" border :header-cell-style="headerCellStyle" empty-text="还没有计算对象类型，请先新增" @row-click="openObjectTypeFromRow" class="is-clickable-rows">
              <el-table-column label="对象类型" min-width="210"><template slot-scope="{ row }"><span class="obj-table-main">{{ row.name }}</span><code class="obj-table-code">{{ row.objectTypeCode }}</code></template></el-table-column>
              <el-table-column label="指标数" width="100"><template slot-scope="{ row }">{{ families.filter(f => f.scenario === row.scenario && f.object === row.objectCode && !f.reuseOf).length }}</template></el-table-column>
              <el-table-column label="状态" width="100"><template slot-scope="{ row }"><el-tag size="mini" type="success" effect="plain">{{ row.status === 'active' ? '启用' : row.status }}</el-tag></template></el-table-column>
            </el-table>
          </div>
        </div>

        <!-- 对象类型工作区：具体排放源、计算参数、计算指标分组展示 -->
        <div v-if="selectedObjectType" class="object-type-panel">
          <div class="obj-hero">
            <div class="obj-hero-main">
              <div class="obj-icon"><i class="el-icon-collection-tag"></i></div>
              <div>
                <div class="obj-name">{{ selectedObjectType.name }}</div>
                <div class="obj-code">{{ selectedObjectType.objectTypeCode }} · {{ objectName(selectedObjectType.objectCode) }}</div>
                <el-tag v-if="selectedObjectType.groupCode" size="mini" type="info" effect="plain">{{ groupNameOf(selectedObjectType.groupCode) }}</el-tag>
              </div>
            </div>
            <div class="obj-hero-ops">
              <el-tag size="mini" :type="objectTypeStatusTagType" effect="plain">{{ selectedObjectType.isReuseGroup ? '引用通用口径' : objectTypeStatusName }}</el-tag>
              <template v-if="!selectedObjectType.isReuseGroup">
                <el-button size="mini" icon="el-icon-edit-outline" @click="openObjectTypeEdit(selectedObjectType)">编辑</el-button>
                <el-button size="mini" :type="selectedObjectType.status === 'retired' ? 'success' : 'warning'" plain @click="toggleObjectTypeStatus(selectedObjectType)">{{ selectedObjectType.status === 'retired' ? '启用' : '停用' }}</el-button>
                <el-button size="mini" type="danger" plain icon="el-icon-delete" @click="deleteObjectType(selectedObjectType)">删除</el-button>
              </template>
            </div>
          </div>
          <div class="obj-stat-grid">
            <div class="obj-stat" :class="{ 'is-active': objActiveTab === 'params' }" @click="objActiveTab = 'params'"><b>{{ objectTypeParamGroups.length }}</b><span>公共参数</span></div>
            <div class="obj-stat" :class="{ 'is-active': objActiveTab === 'families' }" @click="objActiveTab = 'families'"><b>{{ objectTypeFamilies.length }}</b><span>计算指标</span></div>
            <div v-if="!selectedTypeIsAggregate" class="obj-stat" :class="{ 'is-active': objActiveTab === 'sources' }" @click="objActiveTab = 'sources'"><b>{{ objectTypeSources.length }}</b><span>具体排放源</span></div>
          </div>

          <el-tabs v-model="objActiveTab" class="obj-tabs">
            <el-tab-pane label="公共参数" name="params">
              <div class="panel-section obj-section" id="objsec-params">
                <div class="panel-section-title">
                  <i class="el-icon-set-up"></i> 公共参数
                  <span class="panel-section-hint">本对象类型下可复用的参数口径；指标版本引用后按此取值与单位</span>
                  <el-button size="mini" type="primary" plain icon="el-icon-plus" @click="openParamGroupEditor()">新增参数</el-button>
                </div>
                <el-table :data="objectTypeParamGroups" size="mini" border :header-cell-style="headerCellStyle" empty-text="暂无公共参数">
                  <el-table-column label="参数" min-width="190"><template slot-scope="{ row }"><span class="obj-table-main">{{ row.name }}</span><code class="obj-table-code">{{ row.paramGroupCode }}@{{ row.version }}</code></template></el-table-column>
                  <el-table-column label="说明" width="120" prop="dimension"></el-table-column>
                  <el-table-column label="包含参数" min-width="260"><template slot-scope="{ row }"><span v-for="f in row.fields" :key="f.symbol" class="obj-field-chip"><code>{{ f.symbol }}</code> {{ f.unit }}</span><span v-if="row.calcExpr" class="calc-chip" :title="row.calcExpr">= {{ row.calcExpr }}</span></template></el-table-column>
                  <el-table-column label="状态" width="90"><template slot-scope="{ row }"><el-tag size="mini" :type="row.status === 'published' ? 'success' : row.status === 'retired' ? 'danger' : 'info'" effect="plain">{{ row.status }}</el-tag></template></el-table-column>
                  <el-table-column label="操作" width="150">
                    <template slot-scope="{ row }">
                      <el-button v-if="row.status === 'draft'" type="text" size="mini" @click.stop="editParamGroup(row)">编辑</el-button>
                      <el-button v-if="row.status === 'draft'" type="text" size="mini" @click.stop="publishParamGroup(row)">发布</el-button>
                      <el-button v-if="row.status === 'published'" type="text" size="mini" @click.stop="viewParamGroup(row)">查看</el-button>
                      <el-button v-if="row.status === 'published'" type="text" size="mini" class="is-warn" @click.stop="retireParamGroup(row)">停用</el-button>
                      <el-button v-if="row.status === 'retired'" type="text" size="mini" @click.stop="restoreParamGroup(row)">恢复</el-button>
                      <el-button v-if="row.status !== 'published'" type="text" size="mini" class="is-danger" @click.stop="removeParamGroup(row)">删除</el-button>
                    </template>
                  </el-table-column>
                </el-table>
              </div>
            </el-tab-pane>
            <el-tab-pane label="计算指标" name="families">
              <div class="panel-section obj-section" id="objsec-families">
                <div class="panel-section-title">
                  <i class="el-icon-data-line"></i> 计算指标
                  <span class="panel-section-hint">按对象直接归属展示；独立参数在各指标版本 inputs 里维护</span>
                  <el-button v-if="!selectedObjectType.isReuseGroup" size="mini" type="primary" plain icon="el-icon-plus" @click="openFamilyEditorForObjectType">新增计算指标</el-button>
                </div>
                <el-table :data="objectTypeFamilies" size="mini" border :header-cell-style="headerCellStyle" empty-text="暂无计算指标——从目录「缺口」或右上角「新增计算指标」创建">
                  <el-table-column label="指标" min-width="190"><template slot-scope="{ row }"><span class="obj-table-main">{{ row.indicator }}</span><code class="obj-table-code">{{ row.indicatorCode || '—' }}</code></template></el-table-column>
                  <el-table-column label="计算指标 / 公式族" min-width="230"><template slot-scope="{ row }"><span>{{ row.name }}</span><code class="obj-table-code">{{ row.familyCode }}</code></template></el-table-column>
                  <el-table-column label="方法" width="120"><template slot-scope="{ row }">{{ methodName(row.method) }}</template></el-table-column>
                  <el-table-column label="单位" width="120" prop="unit"></el-table-column>
                  <el-table-column label="状态" width="90"><template slot-scope="{ row }"><el-tag size="mini" :type="familyStatusType(row.familyStatus)" effect="plain">{{ row.familyStatus }}</el-tag></template></el-table-column>
                </el-table>
                <div class="obj-section-foot">计算指标节点已同步到左侧对象类型下；请在左侧点击指标节点编辑公式。</div>
              </div>
            </el-tab-pane>
            <el-tab-pane v-if="!selectedTypeIsAggregate" label="具体排放源" name="sources">
              <div class="panel-section obj-section" id="objsec-sources">
                <div class="panel-section-title">
                  <i class="el-icon-collection"></i> 具体排放源
                  <span class="panel-section-hint">只保存实例参数与绑定，不复制公式</span>
                  <el-button size="mini" type="primary" plain icon="el-icon-plus" @click="openSourceObjectEditor(selectedObjectType)">新增排放源</el-button>
                </div>
                <el-table :data="objectTypeSources" size="mini" border :header-cell-style="headerCellStyle" empty-text="还没有具体排放源——在该对象类型下点「新增排放源」创建实例；指标本身不依赖排放源">
                  <el-table-column label="对象" min-width="210"><template slot-scope="{ row }"><span class="obj-table-main">{{ row.name }}</span><code class="obj-table-code">{{ row.sourceObjectCode }}</code><el-tag v-if="row.groupCode" size="mini" type="info">{{ groupNameOf(row.groupCode) }}</el-tag><span v-if="unitOverridesOf(row)" class="uo-chip" :title="unitOverridesText(row)">{{ unitOverridesText(row) }}</span></template></el-table-column>
                  <el-table-column label="绑定计算指标" min-width="210"><template slot-scope="{ row }"><code>{{ bindingOfSource(row.sourceObjectCode).familyCode || '未绑定' }}</code></template></el-table-column>
                  <el-table-column label="参数集版本" width="150"><template slot-scope="{ row }"><span>{{ bindingOfSource(row.sourceObjectCode).paramGroupVersion || '—' }}</span></template></el-table-column>
                  <el-table-column label="操作" width="120">
                    <template slot-scope="{ row }">
                      <el-button type="text" size="mini" @click.stop="editSourceObject(row)">编辑</el-button>
                      <el-button type="text" size="mini" class="is-danger" @click.stop="removeSourceObject(row)">删除</el-button>
                    </template>
                  </el-table-column>
                </el-table>
              </div>
            </el-tab-pane>
          </el-tabs>
        </div>

        <!-- 目录中间节点：对象类型组 / 计算对象 -->
        <div v-else-if="selectedObjectNode" class="object-type-panel">
          <div class="obj-hero">
            <div class="obj-hero-main">
              <div class="obj-icon"><i :class="selectedObjectNode.level === 'objectTypeGroup' ? 'el-icon-collection-tag' : 'el-icon-folder-opened'"></i></div>
              <div>
                <div class="obj-name">{{ selectedObjectNode.label }}</div>
                <div class="obj-code">{{ selectedObjectNode.level === 'objectTypeGroup' ? '对象类型分组' : '计算对象' }} · {{ selectedObjectNode.children.length }} 个下级节点</div>
              </div>
            </div>
            <div class="obj-hero-ops"><el-tag size="mini" type="info" effect="plain">目录节点</el-tag></div>
          </div>
          <div class="panel-section">
            <div class="panel-section-title"><i class="el-icon-guide"></i> 下级节点 <span class="panel-section-hint">点击左侧下级节点查看详情</span></div>
            <div class="obj-node-list">
              <div v-for="item in selectedObjectNode.children" :key="item.id" class="obj-node-item">
                <i :class="item.icon || treeLevelIcon(item.level)"></i>
                <span>{{ item.label }}</span>
                <el-tag v-if="item.level === 'indicator'" size="mini" type="info" effect="plain">计算指标</el-tag>
                <el-tag v-else size="mini" type="info" effect="plain">计算对象</el-tag>
              </div>
            </div>
          </div>
        </div>

        <!-- 未选中 -->
        <div v-else-if="loadError" class="empty-state is-error">
          <i class="el-icon-warning-outline"></i>
          <p>公式库加载失败</p>
          <span>{{ loadError }}</span>
          <el-button size="mini" type="primary" icon="el-icon-refresh" @click="load">重新加载</el-button>
        </div>
        <div v-else-if="!selectedFamily" class="empty-state">
          <i class="el-icon-guide"></i>
          <p>请选择左侧树节点</p>
          <span>选择场景下的计算对象类型或计算指标，右侧将显示对应工作区</span>
        </div>

        <!-- 虚位：需求有、公式还没有 -->
        <div v-else-if="selectedFamily.isPlaceholder" class="placeholder-panel">
          <div class="ph-head">
            <el-tag size="mini" type="danger" effect="plain">需求缺口</el-tag>
            <span class="ph-title">{{ selectedFamily.demand.indicatorName }}</span>
            <span class="ph-unit">{{ selectedFamily.demand.indicatorUnit }}</span>
          </div>
          <div class="ph-grid">
            <div class="ph-field"><label>场景</label><span>{{ scenarioName(selectedFamily.demand.scenario) }}</span></div>
            <div class="ph-field"><label>边界</label><span>{{ boundaryName(selectedFamily.demand.boundary) }}</span></div>
            <div class="ph-field"><label>对象</label><span>{{ objectName(selectedFamily.demand.object) }}</span></div>
            <div class="ph-field"><label>方法</label><span>{{ methodName(selectedFamily.demand.method) }}</span></div>
            <div class="ph-field is-wide"><label>标准版本</label><span>{{ selectedFamily.demand.standardVersion }}</span></div>
            <div class="ph-field is-wide"><label>计算键</label><code class="mono">{{ selectedFamily.demand.key }}</code></div>
          </div>
          <div class="ph-note">
            <i class="el-icon-warning-outline"></i>
            这条需求在库里没有对应公式族：目录里保留虚位而不是隐藏，是为了让「标准里有、系统里没有」一眼可见。
          </div>
          <div class="ph-actions">
            <el-button type="primary" size="small" icon="el-icon-plus" @click="createFamilyForDemand">① 基于此需求新建公式族</el-button>
            <span class="ph-actions-tip">建族之后回到这里，用「② 新建版本」写出公式，校验通过再发布</span>
          </div>
        </div>

        <!-- 公式族详情 -->
        <div v-else class="family-panel">
          <div class="fam-hero">
            <div class="fam-hero-top">
              <div class="fam-icon"><i class="el-icon-s-operation"></i></div>
              <div class="fam-heading">
                <div class="fam-name">{{ selectedFamily.name }}</div>
                <div class="fam-code">{{ selectedFamily.familyCode }}</div>
              </div>
              <div class="fam-hero-tags">
                <el-tag size="mini" :type="familyStatusType(selectedFamily.familyStatus)" effect="plain">{{ selectedFamily.familyStatus }}</el-tag>
                <el-tag size="mini" :style="{ color: metricTypeColor(familyMetricType), borderColor: metricTypeColor(familyMetricType) }" effect="plain">
                  {{ metricTypeName(familyMetricType) }}
                </el-tag>
              </div>
              <div class="fam-hero-ops">
                <el-button v-if="selectedFamily.reuseOf" size="mini" type="primary" icon="el-icon-connection" @click="openReuseTarget(selectedFamily)">
                  查看通用口径
                </el-button>
                <el-button v-else size="mini" type="primary" icon="el-icon-plus" @click="openVersionCreate(selectedFamily)">
                  {{ familyVersions.length ? '新建版本草稿' : '② 新建首个版本' }}
                </el-button>
                <el-button size="mini" icon="el-icon-edit-outline" @click="openFamilyEditor(selectedFamily)">编辑族元数据</el-button>
              </div>
            </div>
            <div class="fam-meaning">{{ selectedFamily.meaning }}</div>
            <div class="fam-meta-row">
              <span><i class="el-icon-office-building"></i> {{ scenarioName(selectedFamily.scenario) }}</span>
              <span><i class="el-icon-crop"></i> {{ objectName(selectedFamily.object) }}</span>
              <span><i class="el-icon-data-line"></i> {{ selectedFamily.indicator }}（{{ selectedFamily.unit }}）</span>
              <span><i class="el-icon-user"></i> {{ selectedFamily.owner }}</span>
              <span v-if="selectedFamily.reuseOf" class="fam-reuse"><i class="el-icon-connection"></i> 复用通用口径 <code>{{ selectedFamily.reuseOf }}</code></span>
              <span v-if="selectedFamily.scenario === 'UTIL'" class="fam-reuse"><i class="el-icon-link"></i> 被引用 {{ reusedByScenarios(selectedFamily) }}</span>
            </div>
          </div>

          <div v-if="selectedFamily.reuseOf" class="panel-section reuse-panel">
            <div class="panel-section-title">
              <i class="el-icon-connection"></i> 通用口径引用
              <span class="panel-section-hint">场景专属版本不重复维护通用公式</span>
            </div>
            <div class="reuse-card">
              <div class="reuse-card-main">
                <code class="ref-code">{{ selectedFamily.reuseOf }}</code>
                <span class="ref-note">{{ reuseTargetName(selectedFamily.reuseOf) }}</span>
                <el-tag size="mini" type="success" effect="plain">已建立引用</el-tag>
              </div>
              <div class="reuse-card-note">本场景只保留边界、标准版本和指标组合；通用公式的版本、变量契约和因子依赖在“通用口径”中维护。</div>
              <el-button size="mini" type="primary" plain icon="el-icon-right" @click="openReuseTarget(selectedFamily)">打开通用公式</el-button>
            </div>
          </div>
          <!-- 版本时间轴 -->
          <div v-if="!selectedFamily.reuseOf" class="panel-section">
            <div class="panel-section-title">
              <i class="el-icon-time"></i> 版本时序
              <span class="panel-section-hint">发布后不可变 · 生效区间左闭右开</span>
            </div>
            <div class="timeline">
              <div v-if="!familyVersions.length" class="tl-empty">
                <i class="el-icon-document-add"></i>
                <span>这个公式族还没有任何版本，点击右上角「新建首个版本」写下第一条公式</span>
              </div>
              <div
                v-for="(v, idx) in familyVersions"
                :key="v.versionCode"
                class="tl-item"
                :class="[`is-${v.status}`, { 'is-active': currentVersion && currentVersion.versionCode === v.versionCode }]"
                @click="selectVersion(v)"
              >
                <div class="tl-dot"></div>
                <div class="tl-body">
                  <div class="tl-head">
                    <span class="tl-ver">{{ v.version }}</span>
                    <el-tag size="mini" :type="V2_STATUS[v.status] ? V2_STATUS[v.status].type : 'info'" effect="plain">
                      {{ V2_STATUS[v.status] ? V2_STATUS[v.status].name : v.status }}
                    </el-tag>
                    <span class="tl-grain">{{ v.grain }}</span>
                    <span v-if="v.status === 'retired'" class="tl-lock"><i class="el-icon-lock"></i> 只读</span>
                  </div>
                  <code v-if="v.display" class="tl-formula">{{ v.display }}</code>
                  <div class="tl-range">
                    <i class="el-icon-date"></i>
                    {{ v.effectiveFrom || '未生效' }} ~ {{ v.effectiveTo || '至今' }}
                    <span v-if="v.publishedAt" class="tl-sep">·</span>
                    <span v-if="v.publishedAt">发布于 {{ v.publishedAt }}</span>
                    <span v-if="v.supersededBy" class="tl-sep">·</span>
                    <span v-if="v.supersededBy">被 {{ shortVer(v.supersededBy) }} 替代</span>
                    <span class="tl-ops">
                      <el-button
                        v-if="v.status === 'draft'"
                        type="text" size="mini" class="tl-op"
                        @click.stop="openVersionEdit(v)"
                      >编辑草稿</el-button>
                      <el-button
                        v-if="v.status === 'draft'"
                        type="text" size="mini" class="tl-op is-primary"
                        @click.stop="publishVersion(v)"
                      >发布</el-button>
                      <el-button
                        v-if="v.status === 'published'"
                        type="text" size="mini" class="tl-op"
                        @click.stop="openVersionFrom(v)"
                      >基于此版本新建草稿</el-button>
                      <el-button
                        v-if="v.status === 'published'"
                        type="text" size="mini" class="tl-op is-danger"
                        @click.stop="retireVersion(v)"
                      >停用</el-button>
                      <el-button
                        v-if="v.status === 'retired'"
                        type="text" size="mini" class="tl-op is-primary"
                        @click.stop="restoreVersion(v)"
                      >恢复发布</el-button>
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- 版本详情 -->
          <div v-if="currentVersion && !selectedFamily.reuseOf" class="panel-section">
            <div class="panel-section-title">
              <i class="el-icon-document"></i> 变量契约
              <span class="pv-ver">{{ currentVersion.version }}</span>
              <span class="panel-section-hint">自动从参数库带出名称与单位 —— 公式库只管引用，数据源由场景任务侧对接</span>
            </div>

            <el-table
              :data="currentVersion && currentVersion.inputs ? currentVersion.inputs : []"
              size="mini"
              border
              class="contract-table"
              :header-cell-style="headerCellStyle"
              empty-text="该版本无数据字段输入（全部来自引用指标）"
            >
              <el-table-column label="符号" width="110">
                <template slot-scope="{ row }"><code class="sym">{{ row.symbol }}</code></template>
              </el-table-column>
              <el-table-column label="含义" min-width="140" prop="name"></el-table-column>
              <el-table-column label="单位" width="120">
                <template slot-scope="{ row }"><span class="unit-text">{{ row.unit }}</span></template>
              </el-table-column>
              <el-table-column label="取值方式" width="110">
                <template slot-scope="{ row }"><el-tag size="mini" effect="plain" :type="row.calcExpr ? 'success' : 'info'">{{ row.calcExpr ? '计算生成' : '任务取值' }}</el-tag></template>
              </el-table-column>
              <el-table-column label="语义角色" min-width="150">
                <template slot-scope="{ row }"><code class="src">{{ row.calcExpr ? 'calc-chain' : inputSourceRole(row) }}</code></template>
              </el-table-column>
              <el-table-column label="必填" width="70" align="center">
                <template slot-scope="{ row }">
                  <span v-if="row.required" class="req">必填</span>
                  <span v-else class="opt" :title="'缺省值 ' + row.defaultValue">可选</span>
                </template>
              </el-table-column>
            </el-table>

            <!-- 通用口径引用 -->
            <div v-if="selectedFamily.reuseOf" class="ref-block reuse-block">
              <div class="ref-block-title"><i class="el-icon-connection"></i> 复用通用口径</div>
              <div class="ref-item">
                <code class="ref-code">{{ selectedFamily.reuseOf }}</code>
                <span class="ref-note">{{ reuseTargetName(selectedFamily.reuseOf) }}</span>
                <el-tag size="mini" type="success" effect="plain">场景引用</el-tag>
              </div>
              <div class="ref-block-note">通用口径由通用口径维护；本场景只补边界、标准和指标组合，不重复维护同一基础公式。</div>
            </div>

            <!-- 引用指标（derived/ratio 的核） -->
            <div v-if="currentVersion && currentVersion.inputMetrics && currentVersion.inputMetrics.length" class="ref-block">
              <div class="ref-block-title"><i class="el-icon-connection"></i> 引用指标 inputMetrics</div>
              <div
                v-for="(m, i) in ((currentVersion && currentVersion.inputMetrics) || [])"
                :key="i"
                class="ref-item"
                :class="{ 'is-missing': m.missing }"
              >
                <code class="ref-code">{{ m.ref }}</code>
                <span class="ref-note">{{ m.note }}</span>
                <el-tag v-if="m.missing" size="mini" type="warning" effect="plain">未登记</el-tag>
                <el-tag v-else size="mini" type="success" effect="plain">已登记</el-tag>
              </div>
              <div class="ref-block-note">
                derived / ratio 类型必须显式声明 inputMetrics —— 否则「派生」只是一个说不清的表达式，引擎无法自动解析依赖顺序。
              </div>
            </div>

            <!-- 因子类参数需求：只声明需求，匹配由独立 Skill + 大模型完成 -->
            <div v-if="factorParameterRequirements.length" class="ref-block">
              <div class="ref-block-title"><i class="el-icon-coin"></i> 因子类参数需求</div>
              <div v-for="p in factorParameterRequirements" :key="p.symbol" class="factor-item">
                <code class="ref-code">{{ p.symbol }}</code>
                <span class="ref-note">{{ p.name }} · {{ p.unit }} · {{ p.sourceRole }}</span>
                <el-tag size="mini" type="info" effect="plain">由因子匹配 Skill 选择</el-tag>
              </div>
              <div class="ref-block-note">公式库只声明需要什么因子参数和单位约束；实际因子编码、版本及候选选择由独立因子匹配 Skill + 大模型完成，并进入场景任务快照。</div>
            </div>

            <!-- 汇总规则：只定义规则，实际参与对象由场景模型提供 -->
            <div v-if="currentModelContract && currentModelContract.aggregation" class="ref-block">
              <div class="ref-block-title"><i class="el-icon-sort"></i> 汇总规则</div>
              <div class="ref-item">
                <code class="ref-code">{{ currentModelContract.aggregation.operator }}</code>
                <span class="ref-note">参与指标：{{ (currentModelContract.aggregation.inputs || []).join('、') || '未登记' }}</span>
                <el-tag size="mini" type="warning" effect="plain">实际范围由场景模型决定</el-tag>
              </div>
            </div>

            <!-- 标准条款 -->
            <div class="ref-block" v-if="currentVersion && currentVersion.standardRefs && currentVersion.standardRefs.length">
              <div class="ref-block-title"><i class="el-icon-reading"></i> 标准条款溯源</div>
              <div
                v-for="(r, i) in ((currentVersion && currentVersion.standardRefs) || [])"
                :key="i"
                class="std-item"
                :class="{ 'is-unverified': !r.verified }"
              >
                <span class="std-code">{{ standardCodeOf(r) }}</span>
                <span class="std-version">{{ standardVersionOf(r) || '版本待补' }}</span>
                <span class="std-clause">{{ r.clause }}</span>
                <code class="std-formula-code">{{ standardFormulaCodeOf(r) }}</code>
                <el-tag size="mini" :type="r.verified ? 'success' : 'warning'" effect="plain">
                  {{ r.verified ? '已逐字核对' : '待核对（阻断发布）' }}
                </el-tag>
              </div>
            </div>

            <!-- 校验问题 -->
            <div class="ref-block">
              <div class="ref-block-title"><i class="el-icon-circle-check"></i> 计算前校验</div>
              <div v-if="!versionIssues.length" class="check-ok">
                <i class="el-icon-success"></i> 单位闭合、契约完整、算子已登记 —— 可以进入计算
              </div>
              <div v-else class="check-issues">
                <div v-for="(it, i) in versionIssues" :key="i" class="check-issue" :class="'is-' + it.level">
                  <i :class="it.level === 'error' ? 'el-icon-circle-close' : 'el-icon-warning-outline'"></i>
                  {{ it.msg }}
                </div>
              </div>
            </div>

            <!-- 样例试算：代入样例值验证公式，设计版校验演示，不作为生产计算 -->
            <div class="ref-block" v-if="currentVersion && currentVersion.execMode === 'expression'">
              <div class="ref-block-title">
                <i class="el-icon-cpu"></i> 样例试算
                <span class="ref-block-hint">代入样例值验证表达式与变量契约；结果仅用于设计校验，不进入任务快照</span>
              </div>
              <div class="trial-grid">
                <!-- 只要求输入初级参数（无 calcExpr）；次级参数由计算式自动算出 -->
                <div v-for="inp in ((currentVersion && currentVersion.inputs) || []).filter(i => !i.calcExpr)" :key="inp.symbol" class="trial-row">
                  <span class="trial-symbol">{{ inp.symbol }}</span>
                  <span class="trial-name">{{ inp.name }}</span>
                  <el-input size="mini" class="trial-input" v-model="trialValues[inp.symbol]"
                    :placeholder="inp.defaultValue !== undefined && inp.defaultValue !== '' ? String(inp.defaultValue) : '样例值'"></el-input>
                  <span class="trial-unit">{{ inp.unit || '' }}</span>
                </div>
                <div v-for="inp in ((currentVersion && currentVersion.inputs) || []).filter(i => i.calcExpr)" :key="'d' + inp.symbol" class="trial-row is-derived">
                  <span class="trial-symbol">{{ inp.symbol }}</span>
                  <span class="trial-name">{{ inp.name }}</span>
                  <span class="trial-derived"><i class="el-icon-magic-stick"></i> 计算生成：{{ inp.calcExpr }}</span>
                  <span class="trial-unit">{{ inp.unit || '' }}</span>
                </div>
                <div v-if="!((currentVersion && currentVersion.inputs) || []).filter(i => !i.calcExpr).length" class="trial-empty">没有需要输入的初级参数。</div>
              </div>
              <div class="trial-actions">
                <el-button size="mini" type="primary" plain icon="el-icon-cpu" :disabled="!((currentVersion && currentVersion.inputs) || []).filter(i => !i.calcExpr).length" @click="runTrialCalc">试算</el-button>
                <el-button size="mini" icon="el-icon-refresh" @click="resetTrialValues">清空</el-button>
                <span v-if="trialResult" class="trial-result" :class="trialResult.ok ? 'is-ok' : 'is-error'">
                  <template v-if="trialResult.ok">
                    <i class="el-icon-success"></i> 结果：<strong>{{ trialResult.value }}</strong>
                    <small v-if="currentVersion.unitOut"> {{ currentVersion.unitOut }}</small>
                  </template>
                  <template v-else>
                    <i class="el-icon-circle-close"></i> {{ trialResult.error }}
                  </template>
                </span>
              </div>
            </div>

            <!-- 原地改描述域（已发布版本唯一放行的修改入口） -->
            <div class="ref-block edit-zone" v-if="currentVersion && (currentVersion.status === 'published' || currentVersion.status === 'retired')">
              <div class="ref-block-title">
                <i class="el-icon-edit-outline"></i> 原地修改（仅描述域）
                <span class="ref-block-hint">改错别字 / 补条款出处不用建新版本；碰计算域必须建新草稿</span>
              </div>
              <div class="zone-hint">
                <span class="zone-chip is-ok"><i class="el-icon-check"></i> 可改：描述域</span>
                <span v-for="f in describeFields" :key="f" class="zone-field">{{ f.label }}</span>
              </div>
              <div class="zone-hint is-locked">
                <span class="zone-chip is-lock"><i class="el-icon-lock"></i> 锁死：计算域</span>
                <span v-for="f in contentFields" :key="f.code" class="zone-field">{{ f.label }}</span>
              </div>
              <div class="zone-actions">
                <el-button size="small" icon="el-icon-edit" @click="openMetaEdit(currentVersion)">编辑描述域</el-button>
                <span class="zone-tip">保存后自动追加一条变更记录，版本号与指纹不变</span>
              </div>
            </div>

            <!-- 变更记录 -->
            <div class="ref-block" v-if="currentVersion && currentVersion.changelog && currentVersion.changelog.length">
              <div class="ref-block-title"><i class="el-icon-notebook-2"></i> 变更记录</div>
              <div v-for="(c, i) in ((currentVersion && currentVersion.changelog) || [])" :key="i" class="log-item">
                <span class="log-ver">{{ c.version }}</span>
                <span class="log-date">{{ c.date }}</span>
                <span class="log-note">{{ c.note }}</span>
              </div>
            </div>

            <!-- 快照指纹 -->
            <div class="digest-bar" v-if="currentVersion">
              <i class="el-icon-key"></i>
              <span class="digest-label">版本指纹</span>
              <code class="digest-val">{{ currentVersion.digest }}</code>
              <span class="digest-hint">任务运行时把指纹写进快照，日后可校验「算的是不是同一版」</span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 停用前的影响分析 -->
    <el-dialog :visible.sync="impactDialogVisible" :title="'停用影响分析 · ' + impactTargetVersion" width="620px" append-to-body>
      <div class="impact-dialog-body">
        <el-alert type="warning" :closable="false" show-icon title="停用不删除版本，历史任务仍按快照复现；新任务将不再解析该版本。"></el-alert>
        <div class="impact-stat"><span class="impact-num">{{ impactSnapshots.length }}</span><span class="impact-label">个任务快照引用</span></div>
        <div v-if="impactSnapshots.length" class="impact-list">
          <div v-for="s in impactSnapshots" :key="s.taskId" class="impact-item">
            <div class="impact-item-head"><code>{{ s.taskId }}</code><el-tag size="mini" :type="s.status === '已完成' ? 'success' : 'warning'" effect="plain">{{ s.status }}</el-tag></div>
            <div class="impact-item-meta">{{ s.period }} · 引擎 {{ s.engineVersion }} · {{ s.resultPreview }}</div>
          </div>
        </div>
        <div v-else class="impact-empty">暂无任务快照引用</div>
      </div>
      <span slot="footer">
        <el-button size="small" @click="impactDialogVisible = false">取消</el-button>
        <el-button size="small" type="danger" @click="confirmRetire">确认停用</el-button>
      </span>
    </el-dialog>

    <!-- 新增计算对象类型 -->
    <el-dialog :visible.sync="objectTypeEditorVisible" :title="objectTypeEditorMode === 'edit' ? '编辑计算对象类型' : '新增计算对象类型'" width="520px" append-to-body>
      <div class="object-inherit-tip">
        <i class="el-icon-guide"></i>
        <span>所属场景：{{ selectedScenarioLabel || scenarioName(objectTypeForm.scenario) }}。新增后显示为该场景下的对象类型节点。</span>
      </div>
      <el-form :model="objectTypeForm" label-width="108px" size="small" style="margin-top: 14px;">
        <el-form-item label="对象类型名称" required>
          <el-input v-model="objectTypeForm.name" placeholder="如：燃料燃烧" @blur="autoFillObjectTypeCode"></el-input>
        </el-form-item>
        <el-form-item label="类型形态">
          <el-checkbox v-model="objectTypeForm.aggregate" :disabled="objectTypeEditorMode === 'edit'">聚合型（园区整体/组织整体等——指标直接挂在类型下，无具体排放源）</el-checkbox>
        </el-form-item>
        <el-form-item label="分组标签">
          <el-select v-model="objectTypeForm.groupCode" clearable filterable allow-create default-first-option style="width: 100%;" placeholder="选择或输入分组标签，如：工业生产过程" @change="syncObjectTypeGroupName">
            <el-option v-for="g in sourceGroups" :key="g.groupCode" :label="g.name" :value="g.groupCode"></el-option>
          </el-select>
          <div class="bind-hint">标签用于归类、筛选和展示，不改变对象类型层级，也不影响公式绑定。</div>
        </el-form-item>
        <el-form-item label="对象类型编码">
          <el-input v-model="objectTypeForm.objectTypeCode" disabled><template slot="append">自动生成</template></el-input>
        </el-form-item>
      </el-form>
      <span slot="footer">
        <el-button size="small" @click="objectTypeEditorVisible = false">取消</el-button>
        <el-button size="small" type="primary" @click="saveObjectType">{{ objectTypeEditorMode === 'edit' ? '保存修改' : '保存对象类型' }}</el-button>
      </span>
    </el-dialog>

    <!-- 新增具体排放源对象：默认只填名称和编码，绑定继承当前对象类型 -->
    <el-dialog :visible.sync="objectFormVisible" :title="sourceEditorMode ? '编辑具体排放源' : '新增具体排放源对象'" width="560px" append-to-body>
      <div class="object-inherit-tip">
        <i class="el-icon-connection"></i>
        <span>继承自「{{ objectTypeDisplayName }}」；计算指标、公共参数和因子策略沿用该对象类型，不复制公式。</span>
      </div>
      <el-form :model="objectForm" label-width="96px" size="small" style="margin-top: 14px;">
        <el-form-item label="对象名称" required>
          <el-input v-model="objectForm.name" placeholder="如：天然气、水泥熟料煅烧" maxlength="40" show-word-limit @blur="autoFillSourceCode"></el-input>
        </el-form-item>
        <el-form-item label="分组标签">
          <el-select v-model="objectForm.groupCode" clearable filterable allow-create default-first-option style="width: 100%;" placeholder="选择或输入分组标签，如：工业生产过程">
            <el-option v-for="g in sourceGroups" :key="g.groupCode" :label="g.name" :value="g.groupCode"></el-option>
          </el-select>
          <div class="bind-hint">分组标签用于归类、筛选和展示；末级对象直接绑定公式，不再建立过程子类层级。</div>
        </el-form-item>
        <el-form-item label="对象编码">
          <el-input v-model="objectForm.sourceObjectCode" disabled><template slot="append">自动生成</template></el-input>
        </el-form-item>
        <el-form-item v-if="sourceEditorMode" label="绑定指标">
          <el-select v-model="objectForm.familyCode" size="small" clearable filterable style="width: 100%;" placeholder="选择该排放源使用的计算指标（公式族）">
            <el-option v-for="f in objectTypeFamilies" :key="f.familyCode" :label="f.name + '（' + (f.familyStatus || '') + '）'" :value="f.familyCode"></el-option>
          </el-select>
          <div class="bind-hint">绑定后该排放源的任务按所选公式族的已发布版本计算；留空 = 仅登记实例</div>
        </el-form-item>
        <el-form-item v-if="sourceEditorMode" label="计算变体">
          <div style="width:100%;">
            <el-button size="mini" type="primary" plain icon="el-icon-plus" @click="addVariantForForm">新增计算变体</el-button>
            <div v-for="v in variantsOfSource(objectForm.sourceObjectCode)" :key="v.variantCode" class="variant-bind-row" style="margin-top:8px;padding:8px;border:1px solid #ebeef5;border-radius:4px;">
              <div style="margin-bottom:6px;"><b>{{ v.name }}</b> <code class="obj-table-code">{{ v.variantCode }}</code></div>
              <el-select v-model="v._familyCode" size="mini" clearable filterable style="width:220px;" placeholder="选择公式族">
                <el-option v-for="f in objectTypeFamilies" :key="f.familyCode" :label="f.name + '（' + (f.familyStatus || '') + '）'" :value="f.familyCode"></el-option>
              </el-select>
              <el-select v-model="v._paramGroupCode" size="mini" clearable filterable style="width:190px;margin-left:6px;" placeholder="选择参数组">
                <el-option v-for="g in paramGroups" :key="g.paramGroupCode + '@' + g.version" :label="g.name + ' · ' + g.version" :value="g.paramGroupCode"></el-option>
              </el-select>
              <el-button size="mini" type="primary" @click="saveVariantBinding(v)">保存绑定</el-button>
              <span v-if="variantBindingOfVariant(v.variantCode).bindingCode" class="bind-hint" style="margin-left:8px;">已绑定 {{ variantBindingOfVariant(v.variantCode).familyCode }} / {{ variantBindingOfVariant(v.variantCode).paramGroupVersion }}</span>
            </div>
            <div v-if="!variantsOfSource(objectForm.sourceObjectCode).length" class="bind-hint">暂无计算变体。先新增变体，再为每个变体选择公式族和参数组。</div>
          </div>
        </el-form-item>
        <div v-if="sourceEditorMode && unitOverrideRows.length" class="unit-override-block" style="margin: 0 0 8px;">
            <div class="uo-title">单位覆盖（源级口径）</div>
            <div class="uo-hint">同一公式族服务多个排放源时，可为该源覆盖参数单位（如燃气 AD 用 Nm³）。留空 = 用版本声明单位。</div>
            <div v-for="r in unitOverrideRows" :key="r.symbol" class="uo-row">
              <code class="uo-symbol">{{ r.symbol }}</code>
              <span class="uo-name">{{ r.name }}</span>
              <span class="uo-declared">声明：{{ r.declaredUnit || '—' }}</span>
              <el-input v-model="r.unit" size="mini" style="width: 120px;" placeholder="单位"></el-input>
              <el-checkbox v-model="r.overridden" size="mini">覆盖</el-checkbox>
            </div>
        </div>
      </el-form>
      <span slot="footer">
        <el-button size="small" @click="objectFormVisible = false">取消</el-button>
        <el-button size="small" type="primary" @click="saveSourceObject">保存</el-button>
      </span>
    </el-dialog>

    <!-- 公共参数新建/编辑 -->
    <el-dialog :visible.sync="paramGroupEditorVisible" :title="paramGroupEditorMode ? '编辑公共参数' : '新增公共参数'" width="640px" append-to-body>
      <el-form :model="paramGroupForm" label-width="96px" size="small">
        <el-form-item label="参数名称" required>
          <el-input v-model="paramGroupForm.name" placeholder="如：低位发热量" @blur="autoFillParamGroupCode"></el-input>
        </el-form-item>
        <el-form-item label="参数编码">
          <el-input v-model="paramGroupForm.paramGroupCode" disabled><template slot="append">自动生成</template></el-input>
        </el-form-item>
        <el-form-item label="单位" required>
          <el-input v-model="unitOfFirstField" placeholder="如：t / Nm³ / kWh"></el-input>
        </el-form-item>
        <el-form-item label="符号">
          <el-input v-model="symbolOfFirstField" placeholder="表达式变量符号，如 NCV"></el-input>
        </el-form-item>
        <el-form-item label="计算式">
          <el-input ref="calcExprInput" v-model="paramGroupForm.calcExpr" placeholder="留空 = 初级参数（值来自采集/因子）；填计算式 = 次级参数（值由计算式求出）"></el-input>
          <div class="expr-helper">
            <div class="eh-row">
              <span class="eh-label">参数</span>
              <span v-for="g in availableParamSymbols" :key="g.symbol" class="eh-chip" :title="g.name + '（' + (g.unit || '无单位') + '）'" @click="exprInsert('calcExprInput', g.symbol, 'paramGroupForm.calcExpr')"><code>{{ g.symbol }}</code></span>
              <span v-if="!availableParamSymbols.length" class="eh-empty">同类型下暂无其他参数</span>
            </div>
            <div class="eh-row">
              <span class="eh-label">运算</span>
              <span v-for="op in [' + ', ' - ', ' * ', ' / ', '( ', ' )']" :key="op" class="eh-chip eh-op" @click="exprInsert('calcExprInput', op, 'paramGroupForm.calcExpr')">{{ op.trim() }}</span>
            </div>
            <div v-if="paramGroupForm.calcExpr" class="eh-check" :class="paramCalcCheck().missing.length ? 'is-bad' : 'is-ok'">
              <template v-if="paramCalcCheck().missing.length">未登记符号：{{ paramCalcCheck().missing.join('、') }}（保存将被拦截）</template>
              <template v-else-if="paramCalcCheck().hit.length">引用已登记：{{ paramCalcCheck().hit.join('、') }}</template>
            </div>
          </div>
        </el-form-item>
        <el-form-item label="说明">
          <el-input type="textarea" :rows="2" v-model="paramGroupForm.dimension" placeholder="口径与来源说明（可选）"></el-input>
        </el-form-item>
      </el-form>
      <span slot="footer">
        <el-button size="small" @click="paramGroupEditorVisible = false">取消</el-button>
        <el-button size="small" type="primary" @click="saveParamGroup">保存</el-button>
      </span>
    </el-dialog>
    <!-- 公式族新建/编辑 -->
    <el-dialog :visible.sync="familyEditorVisible" :title="familyEditorMode ? '编辑公式族（元数据）' : '新建公式族'" width="560px" append-to-body>
      <el-form :model="familyForm" label-width="96px" size="small">
        <el-form-item label="公式族编码">
          <el-input v-model="familyForm.familyCode" disabled><template slot="append">{{ familyEditorMode ? '系统分配' : '自动生成' }}</template></el-input>
        </el-form-item>
        <el-form-item label="名称">
          <el-input v-model="familyForm.name"></el-input>
        </el-form-item>
        <el-form-item label="场景">
          <el-select v-model="familyForm.scenario" style="width: 100%;" :disabled="familyEditorMode || familyContextLocked">
            <el-option v-for="s in V2_SCENARIOS" :key="s.code" :label="s.name" :value="s.code"></el-option>
          </el-select>
        </el-form-item>
        <el-form-item label="核算对象">
          <el-select v-model="familyForm.object" style="width: 100%;" filterable :disabled="familyEditorMode || familyContextLocked">
            <el-option-group v-for="g in V2_OBJECTS" :key="g.code" :label="g.name">
              <el-option :label="g.name" :value="g.code"></el-option>
              <el-option v-for="c in (g.children || [])" :key="c.code" :label="'  ' + c.name" :value="c.code"></el-option>
            </el-option-group>
          </el-select>
        </el-form-item>
        <el-form-item label="核算指标">
          <el-input v-model="familyForm.indicator" style="width: 62%; margin-right: 6px;" @blur="autoFillFamilyCode"></el-input>
          <el-input v-model="familyForm.unit" style="width: 34%;" placeholder="单位"></el-input>
        </el-form-item>
        <el-form-item label="业务含义">
          <el-input type="textarea" :rows="3" v-model="familyForm.meaning"></el-input>
        </el-form-item>
        <el-alert
          type="info"
          :closable="false"
          show-icon
          title="公式族只承载业务语义（场景 / 对象 / 指标 / 含义），不承载表达式"
          description="表达式、变量契约、舍入规则一律放在公式版本里，版本发布后不可修改。"
        ></el-alert>
      </el-form>
      <span slot="footer">
        <el-button size="small" @click="familyEditorVisible = false">取消</el-button>
        <el-button size="small" type="primary" @click="saveFamily">保存</el-button>
      </span>
    </el-dialog>

    <!-- 原地修改描述域 -->
    <el-dialog :visible.sync="metaEditVisible" title="原地修改描述域" width="600px" append-to-body>
      <div class="meta-edit-head" v-if="metaEditTarget">
        <code class="code-strong">{{ metaEditTarget.versionCode }}</code>
        <el-tag size="mini" type="success" effect="plain">版本号不变</el-tag>
        <el-tag size="mini" type="info" effect="plain">指纹不变</el-tag>
      </div>
      <el-form :model="metaEditForm" label-width="96px" size="small" style="margin-top: 12px;">
        <el-form-item label="备注">
          <el-input v-model="metaEditForm.note" type="textarea" :rows="2" maxlength="200" show-word-limit placeholder="写清楚改了哪里、为什么改"></el-input>
        </el-form-item>
        <el-form-item label="标准条款">
          <div class="meta-ref-list">
            <div v-for="(r, i) in metaEditForm.standardRefs" :key="i" class="meta-ref-item">
              <el-input v-model="r.code" size="mini" style="width: 150px;" placeholder="标准号"></el-input>
              <el-input v-model="r.clause" size="mini" style="width: 130px; margin-left: 6px;" placeholder="条款"></el-input>
              <el-input v-model="r.formulaCode" size="mini" style="width: 130px; margin-left: 6px;" placeholder="公式编号"></el-input>
              <el-checkbox v-model="r.verified" style="margin-left: 8px;">已逐字核对</el-checkbox>
            </div>
            <el-button size="mini" type="text" icon="el-icon-plus" @click="metaEditForm.standardRefs.push({ code: '', clause: '', formulaCode: '', verified: false })">新增条款</el-button>
          </div>
        </el-form-item>
        <el-form-item label="修改原因">
          <el-input v-model="metaEditForm.reason" placeholder="必填，会写进变更记录"></el-input>
        </el-form-item>
      </el-form>
      <div class="meta-edit-lock">
        <i class="el-icon-lock"></i>
        计算域字段（公式、单位、变量、因子等 {{ contentFields.length }} 项）在这张表单里不可编辑；
        要改它们请「创建新草稿」，旧版本继续服务历史任务。
      </div>
      <span slot="footer">
        <el-button size="small" @click="metaEditVisible = false">取消</el-button>
        <el-button size="small" type="primary" @click="saveMetaEdit">保存并留痕</el-button>
      </span>
    </el-dialog>

    <!-- 新建 / 编辑公式版本 -->
    <el-dialog
      :visible.sync="verEditorVisible"
      :title="verEditorMode === 'edit' ? '编辑草稿版本' : '新建公式版本草稿'"
      width="920px"
      append-to-body
      top="5vh"
    >
      <div class="ver-editor" v-if="verFamily">
        <div class="ve-head">
          <div class="ve-head-main">
            <span class="ve-fam">{{ verFamily.name }}</span>
            <code class="ve-code">{{ verFamily.familyCode }}</code>
          </div>
          <div class="ve-head-meta">
            <span v-if="verBaseline" class="ve-base">
              <i class="el-icon-document-copy"></i> 继承自 {{ verBaseline.version }}
            </span>
            <span v-else class="ve-base is-fresh"><i class="el-icon-magic-stick"></i> 从空白开始</span>
            <span class="ve-status">保存后为草稿，不会影响正在跑的任务</span>
          </div>
        </div>

        <div class="ve-grid">
          <div class="ve-main">
            <div class="ve-block">
              <div class="ve-block-title">
                <i class="el-icon-edit-outline"></i> 公式
                <span class="ve-hint">变量名直接用符号（AR、NCV、EF），只支持 + - * / ^ 与括号</span>
              </div>
              <el-form label-width="82px" size="small">
                <el-form-item label="版本号">
                  <el-input v-model="verForm.version" style="width: 150px;" placeholder="v1.0.0"></el-input>
                  <span class="ve-inline-hint">同一公式族内不可重复</span>
                </el-form-item>
                <el-form-item label="表达式">
                  <el-input
                    ref="verExprInput"
                    v-model="verForm.expr"
                    type="textarea"
                    :rows="2"
                    class="ve-expr-input"
                    placeholder="例如 AR * NCV * EF  或  E_NET / (P * H)"
                  ></el-input>
                  <div class="expr-helper">
                    <div class="eh-row">
                      <span class="eh-label">参数</span>
                      <span v-for="g in availableParamSymbols" :key="g.symbol" class="eh-chip" :title="g.name + '（' + (g.unit || '无单位') + '）'" @click="exprInsert('verExprInput', g.symbol, 'verForm.expr')"><code>{{ g.symbol }}</code></span>
                      <span v-if="!availableParamSymbols.length" class="eh-empty">暂无可引用参数</span>
                    </div>
                    <div class="eh-row">
                      <span class="eh-label">运算</span>
                      <span v-for="op in [' + ', ' - ', ' * ', ' / ', '( ', ' )']" :key="op" class="eh-chip eh-op" @click="exprInsert('verExprInput', op, 'verForm.expr')">{{ op.trim() }}</span>

                    </div>
                  </div>
                  <el-input
                    v-model="verForm.display"
                    size="mini"
                    style="margin-top: 6px;"
                    placeholder="展示式（可选，显示在时间轴上，如：活动数据 × 排放因子）"
                  ></el-input>
                </el-form-item>
                <el-form-item label="输出单位">
                  <el-input v-model="verForm.unitOut" style="width: 160px;" :placeholder="verFamily.unit"></el-input>
                  <span class="ve-inline-hint">留空则取公式族的单位 {{ verFamily.unit }}</span>
                </el-form-item>
                <el-form-item label="指标类型">
                  <el-select v-model="verForm.metricType" style="width: 160px;">
                    <el-option v-for="t in V2_METRIC_TYPES" :key="t.code" :label="t.name" :value="t.code"></el-option>
                  </el-select>
                  <span class="ve-inline-hint">派生类（derived）还要登记下钻指标</span>
                </el-form-item>
                <el-form-item label="执行方式">
                  <el-select v-model="verForm.execMode" style="width: 160px;">
                    <el-option v-for="m in V2_EXEC_MODES" :key="m.code" :label="m.name" :value="m.code"></el-option>
                  </el-select>
                  <el-select v-if="verForm.execMode === 'engine'" v-model="verForm.engineOp" style="width: 200px; margin-left: 8px;">
                    <el-option v-for="o in V2_ENGINE_OPS" :key="o.code" :label="o.name" :value="o.code"></el-option>
                  </el-select>
                </el-form-item>
                <el-form-item label="舍入">
                  <el-input-number v-model="verForm.round.decimals" :min="0" :max="6" size="mini" style="width: 90px;"></el-input-number>
                  <span class="ve-inline-hint">位小数 · {{ verForm.round.mode }}</span>
                </el-form-item>
                <el-form-item label="生效起始">
                  <el-input v-model="verForm.effectiveFrom" style="width: 160px;" placeholder="YYYY-MM-DD"></el-input>
                </el-form-item>
              </el-form>
            </div>

            <div class="ve-block">
              <div class="ve-block-title">
                <i class="el-icon-connection"></i> 引用参数
                <span class="ve-hint">由表达式自动关联参数库——保存时自动生成，无需手填</span>
              </div>
              <div v-if="!(verForm && verForm.inputs ? verForm.inputs : []).length" class="ve-empty">表达式暂无引用参数</div>
              <div v-for="inp in (verForm && verForm.inputs ? verForm.inputs : [])" :key="inp.symbol" class="ve-ref-readonly">
                <code class="ref-code">{{ inp.symbol }}</code>
                <span class="ref-note">{{ inp.name }}</span>
                <span class="ref-unit">{{ inp.unit }}</span>
              </div>
            </div>

            <div class="ve-block">
              <div class="ve-block-title">
                <i class="el-icon-document-checked"></i> 方法依据
                <span class="ve-hint">绑定公式所依据的标准与条款；标准内无公式编号可留空（如 GB/T 32150 只给缺省因子表）</span>
                <el-button type="text" size="mini" icon="el-icon-plus" @click="addStdRef">新增依据</el-button>
              </div>
              <div v-if="!verForm.standardRefs.length" class="ve-empty">尚未登记方法依据——从政策标准库选择标准号，填依据条款（公式编号可选）</div>
              <div v-for="(r, i) in verForm.standardRefs" :key="i" class="ve-ref-row">
                <el-select v-model="r.code" size="mini" filterable allow-create default-first-option style="width: 260px;" placeholder="从标准库选择标准号" @change="onStdRefPick(r, $event)">
                  <el-option v-for="st in standardsList" :key="st.code + (st.version || '')" :label="st.code + ' ' + (st.name || '')" :value="st.code"></el-option>
                </el-select>
                <span v-if="stdNameOf(r.code)" class="std-picked-name">{{ stdNameOf(r.code) }}</span>
                <el-input v-model="r.clause" size="mini" style="width: 130px; margin-left: 6px;" placeholder="条款号"></el-input>
                <el-input v-model="r.formulaCode" size="mini" style="width: 150px; margin-left: 6px;" placeholder="公式编号（可空）"></el-input>
                <el-checkbox v-model="r.verified" size="mini" style="margin-left: 10px;">已逐字核对</el-checkbox>
                <el-button type="text" size="mini" icon="el-icon-delete" @click="verForm.standardRefs.splice(i, 1)"></el-button>
              </div>
            </div>
          </div>

          <div class="ve-side">
            <div class="ve-block ve-check">
              <div class="ve-block-title"><i class="el-icon-s-check"></i> 实时体检</div>
              <div v-if="!verLintErrors.length && !verLintWarns.length" class="check-ok">
                <i class="el-icon-circle-check"></i> 全部通过，可以保存为草稿并发布
              </div>
              <div v-else class="check-issues">
                <div v-for="(it, i) in verLintErrors" :key="'e' + i" class="check-issue is-error">
                  <span class="ci-badge">阻断</span>
                  <span><b>{{ it.group }}</b> {{ it.msg }}</span>
                </div>
                <div v-for="(it, i) in verLintWarns" :key="'w' + i" class="check-issue is-warn">
                  <span class="ci-badge">提示</span>
                  <span><b>{{ it.group }}</b> {{ it.msg }}</span>
                </div>
              </div>
            </div>

            <div class="ve-block">
              <div class="ve-block-title"><i class="el-icon-key"></i> 内容指纹</div>
              <div class="ve-digest">
                <code>{{ verPreviewDigest }}</code>
                <span v-if="verBaseline" class="ve-digest-cmp" :class="verDigestChanged ? 'is-changed' : 'is-same'">
                  {{ verDigestChanged ? '相对基线有计算域变更' : '与基线一致（仅描述差异）' }}
                </span>
              </div>
              <div v-if="verBaseline" class="ve-diff">
                <div class="ve-diff-title">相对 {{ verBaseline.version }} 的改动</div>
                <div v-if="!verDiff.length" class="ve-diff-none">计算域无改动</div>
                <div v-else class="ve-diff-chips">
                  <span v-for="k in verDiff" :key="k" class="ve-diff-chip">{{ FIELD_LABELS[k] || k }}</span>
                </div>
              </div>
            </div>

            <div class="ve-block">
              <div class="ve-block-title"><i class="el-icon-info"></i> 写完之后</div>
              <ol class="ve-steps">
                <li>点「保存草稿」——只生成草稿，不影响线上任务</li>
                <li>在草稿版本详情看体检是否全绿</li>
                <li>点「发布」——发布后不可改，要改再新建草稿</li>
              </ol>
            </div>
          </div>
        </div>
      </div>
      <span slot="footer">
        <el-button size="small" @click="verEditorVisible = false">取消</el-button>
        <el-button size="small" type="primary" :disabled="!verForm.expr" @click="saveVersion">保存草稿</el-button>
      </span>
    </el-dialog>
  </div>
</template>

<script>
import {
  V2_SCENARIOS, V2_BOUNDARIES, V2_OBJECTS, V2_METHODS, V2_METRIC_TYPES, V2_EXEC_MODES,
  V2_ENGINE_OPS, V2_STATUS, V2_TRANSITIONS, FIELD_ZONES, FIELD_LABELS, V2_KINDS, V2_SOURCE_TYPES,
  V2_DEMANDS,
  validateUnits, runGate, buildCoverage, planMetadataEdit,
  buildDigest, lintVersion, attachVersion, tidyVersion, familySeedFromDemand,
  draftFromFamily, nextDraft, detectContentChanges,
  matchesFamilySearch, matchesProductLayer, createSourceObject, buildModelContract,
  objectName, scenarioName, boundaryName, methodName, metricTypeName, metricTypeColor
} from '../data/formulaLibraryV2'
import { evaluateExpression } from '../data/formulaEvaluate'
import { getFormulaCatalog, createFormulaObjectType, updateFormulaObjectType, deleteFormulaObjectType, createFormulaSourceObject, createFormulaFamily, updateFormulaFamily, deleteFormulaFamily, createFormulaVersion, updateFormulaVersion, publishFormulaVersion, retireFormulaVersion, restoreFormulaVersion, getCoverageGap, updateFormulaSourceObject, deleteFormulaSourceObject, createFormulaParamGroup, updateFormulaParamGroup, deleteFormulaParamGroup, retireFormulaParamGroup, restoreFormulaParamGroup, createFormulaBinding, updateFormulaBinding, createFormulaVariant, createFormulaSourceGroup } from '@/api/formulas'
import { listStandards } from '@/api/standards'


function clone(o) {
  return JSON.parse(JSON.stringify(o))
}
const PROCESSING_FILTERS = {
  all: { label: '全部公式族', hint: '显示完整计算目录' },
  draft: { label: '待发草稿', hint: '只显示含草稿版本的指标，并定位最新草稿' },
  unverified: { label: '待核对', hint: '只显示存在未核对标准条款的指标' },
  blocked: { label: '闸门阻断', hint: '只显示发布闸门未通过的草稿指标' },
  published: { label: '已发布版本', hint: '只显示含已发布版本的指标' },
  retired: { label: '已停用', hint: '只显示含已停用版本的指标' },
  gap: { label: '公式缺口', hint: '只显示有业务需求但还没有公式族的指标' }
}

function hasUnverifiedRef(version) {
  return (version.standardRefs || []).some(ref => !ref.verified)
}

function buildProcessingTree(families, versions, demands, filter, layer, objectTypes, sourceObjects, serverGaps) {
  const mode = filter || 'all'
  const tree = []
  const orderedScenarios = V2_SCENARIOS
    .filter(s => s.code !== 'RPT')
    .sort((a, b) => (a.code === 'UTIL' ? -1 : b.code === 'UTIL' ? 1 : 0))

  orderedScenarios.forEach(s => {
    const fams = families.filter(f => f.scenario === s.code)
    const reusedFams = fams.filter(f => f.reuseOf)
    const ownFams = fams.filter(f => !f.reuseOf)
    const familyHit = (f) => {
      if (!matchesProductLayer(f, layer)) return false
      if (mode === 'all') return true
      const familyVersionList = versions.filter(v => v.familyCode === f.familyCode)
      const needsDraft = mode === 'draft' && familyVersionList.some(v => v.status === 'draft')
      const needsUnverified = mode === 'unverified' && familyVersionList.some(hasUnverifiedRef)
      const needsBlocked = mode === 'blocked' && familyVersionList.some(v => v.status === 'draft' && runGate(v, families, versions).blockers.length > 0)
      const needsPublished = mode === 'published' && familyVersionList.some(v => v.status === 'published')
      const needsRetired = mode === 'retired' && familyVersionList.some(v => v.status === 'retired')
      return !!(needsDraft || needsUnverified || needsBlocked || needsPublished || needsRetired)
    }

    const typeMap = new Map()
    ;(objectTypes || []).filter(type => type.scenario === s.code).forEach(type => typeMap.set(type.objectCode, type))
    ownFams.filter(familyHit).forEach(f => {
      if (!typeMap.has(f.object)) {
        typeMap.set(f.object, {
          objectTypeCode: 'OT-' + String(f.object || '').replace(/^O-/, ''),
          objectCode: f.object,
          name: objectName(f.object),
          owner: f.owner,
          status: 'active',
          scenario: s.code
        })
      }
    })

    const typeNodes = Array.from(typeMap.values())
      .filter(type => type.scenario === s.code)
      .map(type => {
        const indicators = ownFams.filter(f => f.object === type.objectCode && familyHit(f))
        return {
          id: 'obj-' + s.code + '-' + type.objectTypeCode,
          label: type.name,
          level: 'object',
          objectType: type,
          count: indicators.length,
          statusTags: type.status === 'retired' ? ['已停用'] : [],
          children: indicators.map(f => {
            const vs = versions.filter(v => v.familyCode === f.familyCode)
            const tags = []
            if (vs.some(v => v.status === 'draft')) tags.push('草稿')
            if (vs.some(hasUnverifiedRef)) tags.push('待核对')
            if (vs.some(v => v.status === 'draft' && runGate(v, families, versions).blockers.length)) tags.push('阻断')
            return {
              id: 'ind-' + s.code + '-' + f.familyCode,
              label: f.indicator,
              level: 'indicator',
              unit: f.unit,
              families: [f],
              statusTags: tags
            }
          })
        }
      })
    const reusedHit = reusedFams.filter(familyHit)
    if (reusedHit.length) {
      typeNodes.unshift({
        id: 'obj-' + s.code + '-__REUSED__',
        label: '引用通用口径',
        level: 'object',
        isReuseGroup: true,
        count: reusedHit.length,
        children: reusedHit.map(f => ({
          id: 'ind-' + s.code + '-__REUSED__-' + f.familyCode,
          label: f.name,
          level: 'indicator',
          unit: f.unit,
          families: [f],
          isReuseIndicator: true,
          statusTags: []
        }))
      })
    }

    const shouldShowScenario = typeNodes.length || (mode === 'all' && layer === 'all')
    if (shouldShowScenario) {
      tree.push({
        id: 'scn-' + s.code,
        label: s.name,
        level: 'scenario',
        icon: s.icon,
        children: typeNodes,
        canAddObjectType: s.code !== 'GAP'
      })
    }
  })

  const gaps = buildCoverage(demands, families, versions).rows.filter(r => r.state === 'gap')
  const serverGapNodes = (serverGaps || []).map(g => ({
    key: 'SV:' + g.formulaCode,
    indicatorName: g.name || g.formulaCode,
    indicatorUnit: g.resultUnit || '',
    scenario: '',
    _serverGap: true,
    standardCode: g.standardCode,
    standardName: g.standardName,
    expression: g.expression,
    clause: g.clause,
    formulaCode: g.formulaCode
  }))
  if (gaps.length && (mode === 'all' || mode === 'gap')) {
    tree.push({
      id: 'scn-GAP',
      label: '需求缺口（有需求无公式）',
      level: 'scenario',
      icon: 'el-icon-warning-outline',
      children: gaps.concat(serverGapNodes).map(d => ({
        id: 'gap-' + d.key,
        label: d.indicatorName,
        level: 'indicator',
        isGap: true,
        unit: d.indicatorUnit,
        statusTags: ['未实现'],
        demand: d
      }))
    })
  }
  return tree
}

export default {
  name: 'FormulaLibraryV2',
  data() {
    return {
      V2_SCENARIOS, V2_BOUNDARIES, V2_OBJECTS, V2_METHODS, V2_METRIC_TYPES, V2_EXEC_MODES, V2_ENGINE_OPS, V2_STATUS, FIELD_LABELS,
      standardsList: [],
      V2_TRANSITIONS, V2_KINDS,
      loading: false,
      loadError: '',
      families: [],
      versions: [],
      serverGaps: [],
      serverGapSummary: null,
      objActiveTab: 'families',
      familyContextLocked: false,
      sourceEditorMode: false,
      unitOverrideRows: [],
      _unitOverrideOriginal: null,
      paramGroupEditorVisible: false,
      paramGroupEditorMode: false,
      paramGroupForm: { paramGroupCode: '', version: '', name: '', dimension: '', fields: [] },
      snapshots: [],
      objectTypes: [],
      sourceObjects: [],
      sourceGroups: [],
      variants: [],
      paramGroups: [],
      objectBindings: [],
      // 目录
      catalogSearch: '',
      processingFilter: 'all',
      treeProps: { label: 'label', children: 'children' },
      defaultExpanded: ['scn-UTIL'],
      selectedScenarioCode: '',
      selectedScenarioLabel: '',
      selectedFamily: null,
      selectedObjectType: null,
      selectedObjectNode: null,
      currentVersion: null,
      // 样例试算（设计版校验演示）
      trialValues: {},
      trialResult: null,
      // 停用影响分析
      impactDialogVisible: false,
      impactTargetVersion: '',
      impactTargetCode: '',
      // 编辑
      familyEditorVisible: false,
      familyEditorMode: false,
      objectTypeEditorVisible: false,
      objectTypeEditorMode: 'create',
      objectTypeForm: { name: '', objectTypeCode: '', objectCode: '', scenario: '', owner: '' },
      familyForm: { familyCode: '', name: '', scenario: '', object: '', indicator: '', unit: '', meaning: '', owner: '' },
      // 具体排放源对象
      objectFormVisible: false,
      objectForm: this.emptyObjectForm(),
      // 原地修改（仅描述域）
      metaEditVisible: false,
      metaEditTarget: null,
      metaEditForm: { note: '', reason: '', standardRefs: [] },
      // 新建 / 编辑公式版本
      verEditorVisible: false,
      verEditorMode: 'create',
      verFamily: null,
      verForm: this.emptyVerForm(),
      verBaseline: null,
      headerCellStyle: { background: 'var(--bg-hover, #f8fafc)', color: 'var(--text-primary, #0f172a)', fontWeight: 600, textAlign: 'center' }
    }
  },
  computed: {
    /** 版本弹窗的实时体检：每敲一个字都重算，别等到点发布才报错 */
    verLint() {
      const base = this.verFamily || {}
      const fake = {
        ...this.verForm,
        familyCode: base.familyCode || '',
        status: 'draft',
        unitOut: this.verForm.unitOut || base.unit || '',
        inputs: this.verForm.inputs || [],
        standardRefs: this.verForm.standardRefs || [],
        factors: this.verForm.factors || [],
        inputMetrics: this.verForm.inputMetrics || []
      }
      if (!this.verForm.digest && fake.expr && fake.unitOut) fake.digest = buildDigest(tidyVersion(fake))
      return lintVersion(fake, this.families, this.versions)
    },
    verLintErrors() {
      return this.verLint.filter(i => i.level === 'error')
    },
    verLintWarns() {
      return this.verLint.filter(i => i.level === 'warn')
    },
    /** 新草稿相对基线版本改了哪些计算域字段 */
    verDiff() {
      if (!this.verBaseline) return []
      return detectContentChanges(tidyVersion(this.verForm), this.verBaseline)
    },
    verPreviewDigest() {
      const base = this.verFamily || {}
      const fake = { ...this.verForm, familyCode: base.familyCode || '' }
      if (!fake.expr || !fake.unitOut) return '—'
      return buildDigest(tidyVersion(fake))
    },
    verIsDirty() {
      if (!this.verBaseline) return true
      const a = JSON.stringify(tidyVersion(this.verForm))
      const b = JSON.stringify(tidyVersion(this.verBaseline))
      return a !== b
    },
    /** 只比人工关注的部分，指纹里包含了 familyCode 等 */
    verDigestChanged() {
      if (!this.verBaseline || !this.verForm.expr) return true
      return this.verPreviewDigest !== this.verBaseline.digest
    },
    /** 描述域：可原地改 */
    describeFields() {
      return FIELD_ZONES.describe.fields
        .filter(k => k !== 'changelog' && k !== 'note')
        .map(k => ({ label: FIELD_LABELS[k] || k }))
    },
    /** 计算域：一旦碰就得建新版本 */
    contentFields() {
      return FIELD_ZONES.content.fields.map(k => ({ code: k, label: FIELD_LABELS[k] || k }))
    },
    statusCount() {
      const c = { draft: 0, published: 0, retired: 0 }
      this.versions.forEach(v => { if (c[v.status] !== undefined) c[v.status] += 1 })
      return c
    },
    unverifiedCount() {
      return this.versions.filter(hasUnverifiedRef).length
    },
    gateBlockedVersions() {
      return this.versions.filter(v => v.status === 'draft' && runGate(v, this.families, this.versions).blockers.length > 0)
    },
    /** 草稿版本里被 block 级闸门拦住的条数——这才是「真正要动手的事」 */
    gateBlockedCount() {
      return this.gateBlockedVersions.length
    },
    processingMeta() {
      return PROCESSING_FILTERS[this.processingFilter] || PROCESSING_FILTERS.all
    },
    processingFamilyCount() {
      return (this.processingCatalogTree || []).reduce((sum, scenario) => {
        const objects = Array.isArray(scenario.children) ? scenario.children : []
        return sum + objects.reduce((n, object) => n + (Array.isArray(object.children) ? object.children.length : 0), 0)
      }, 0)
    },
    coverage() {
      return buildCoverage(V2_DEMANDS, this.families, this.versions)
    },
    processingCatalogTree() {
      return buildProcessingTree(this.families, this.versions, V2_DEMANDS, this.processingFilter, 'all', this.objectTypes, this.sourceObjects, this.serverGaps)
    },
    catalogTree() {
      return this.processingCatalogTree
    },
    objectTypeStatusName() {
      return this.selectedObjectType && this.selectedObjectType.status === 'retired' ? '已停用' : '启用'
    },
    objectTypeStatusTagType() {
      return this.selectedObjectType && this.selectedObjectType.status === 'retired' ? 'info' : 'success'
    },
    scenarioObjectTypes() {
      if (!this.selectedScenarioCode) return []
      return this.objectTypes.filter(t => t.scenario === this.selectedScenarioCode)
    },
    objectTypeDisplayName() {
      const type = this.selectedObjectType
      if (!type) return '当前对象类型'
      const source = this.objectTypes.find(t => t.objectTypeCode === type.objectTypeCode)
      return (source && source.name) || type.name || '当前对象类型'
    },
    /** 可引用参数符号列表（全部已登记参数，排除当前编辑中参数自身） */
    availableParamSymbols() {
      const selfCode = this.paramGroupForm.paramGroupCode
      return this.paramGroups
        .filter(g => g.paramGroupCode !== selfCode && g.fields && g.fields[0] && g.fields[0].symbol)
        .map(g => ({ symbol: g.fields[0].symbol, name: g.fields[0].name || g.name, unit: g.fields[0].unit }))
    },
    /** 公共参数单条视图：fields[0] 的单位（新增/编辑表单直接读写） */
    unitOfFirstField: {
      get() { return (this.paramGroupForm.fields && this.paramGroupForm.fields[0] && this.paramGroupForm.fields[0].unit) || '' },
      set(v) { if (this.paramGroupForm.fields && this.paramGroupForm.fields[0]) this.paramGroupForm.fields[0].unit = v }
    },
    symbolOfFirstField: {
      get() { return (this.paramGroupForm.fields && this.paramGroupForm.fields[0] && this.paramGroupForm.fields[0].symbol) || '' },
      set(v) { if (this.paramGroupForm.fields && this.paramGroupForm.fields[0]) this.paramGroupForm.fields[0].symbol = v }
    },
    /** 聚合型对象类型：指标直接挂在类型下，无排放源实例语义（园区整体/组织整体/工厂整体/排放类别） */
    selectedTypeIsAggregate() {
      const t = this.selectedObjectType
      return !!(t && t.aggregate)
    },
    /** 计算指标：与目录树同一口径——按公式族 object 字段匹配，不依赖绑定表 */
    objectTypeFamilies() {
      if (!this.selectedObjectType) return []
      if (this.selectedObjectType.isReuseGroup) {
        return (this.selectedObjectType.children || []).flatMap(c => c.families || [])
      }
      return this.families.filter(f => f.object === this.selectedObjectType.objectCode && !f.reuseOf)
    },
    objectTypeSources() {
      if (!this.selectedObjectType || this.selectedObjectType.isReuseGroup) return []
      return this.sourceObjects.filter(o => o.objectTypeCode === this.selectedObjectType.objectTypeCode)
    },
    groupNameOf(code) { const g = this.sourceGroups.find(x => x.groupCode === code); return g ? g.name : code },
    sourceGroupLabel(code) { return this.groupNameOf(code) },
    objectTypeBindings() {
      if (!this.selectedObjectType || this.selectedObjectType.isReuseGroup) return []
      return this.objectBindings.filter(b => b.objectTypeCode === this.selectedObjectType.objectTypeCode)
    },
    /**
     * 公共参数组：本对象类型下可复用的字段契约。
     * 口径：① 被本类型下公式族显式引用（paramGroupRef）的参数组；② 已有绑定引用的参数组；
     * ③ 场景内未被专属类型占用的其余参数组（公共资产默认可见）。独立参数在指标版本 inputs 维护，不在此列。
     */
    objectTypeParamGroups() {
      if (!this.selectedObjectType || this.selectedObjectType.isReuseGroup) return []
      const type = this.selectedObjectType
      const famCodes = this.objectTypeFamilies.map(f => f.familyCode)
      const famsOf = this.families.filter(f => famCodes.indexOf(f.familyCode) > -1)
      const referenced = new Set()
      famsOf.forEach(f => {
        (this.versions || []).filter(v => v.familyCode === f.familyCode).forEach(v => {
          const ref = v.paramGroupRef || (v.inputs && v.inputs.paramGroupRef) || ''
          if (ref) referenced.add(ref)
        })
      })
      this.objectTypeBindings.forEach(b => {
        if (b.paramGroupCode) referenced.add(b.paramGroupCode + '@' + b.paramGroupVersion)
      })
      // 只展示本对象类型显式引用或已绑定的参数组；不能把场景内无主参数组默认复制到新类型。
      const visible = this.paramGroups.filter(g => referenced.has(g.paramGroupCode + '@' + g.version))
      const seen = new Set()
      return visible.filter(g => {
        const key = g.paramGroupCode + '@' + g.version
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
    },
    currentModelContract() {
      if (!this.selectedFamily || !this.currentVersion) return null
      return buildModelContract(this.selectedFamily, this.currentVersion, this.families, this.versions)
    },
    factorParameterRequirements() {
      return this.currentModelContract ? this.currentModelContract.parameters.filter(p => p.sourceType === 'factorLibrary') : []
    },
    familyVersions() {
      const fc = this.selectedFamily && !this.selectedFamily.isPlaceholder ? this.selectedFamily.familyCode : ''
      if (!fc) return []
      return this.versions
        .filter(v => v.familyCode === fc)
        .sort((a, b) => (b.effectiveFrom || b.publishedAt || '').localeCompare(a.effectiveFrom || a.publishedAt || ''))
    },
    familyMetricType() {
      if (!this.selectedFamily) return 'simple'
      const vs = this.familyVersions
      return vs.length ? vs[0].metricType : 'simple'
    },
    versionIssues() {
      return this.currentVersion ? validateUnits(this.currentVersion) : []
    },
    impactSnapshots() {
      if (!this.impactTargetCode) return []
      return this.snapshots.filter(s => s.versions.some(v => v.versionCode === this.impactTargetCode))
    }
  },
  watch: {
    catalogSearch(val) {
      this.$refs.catalogTree && this.$refs.catalogTree.filter(val)
    },
    currentVersion() {
      this.resetTrialValues()
    }
  },
  mounted() {
    this.load()
    this.loadStandardsList()
  },
  methods: {
  /** 标准条款：标准库联动 */
  stdNameOf(code) {
    const st = this.standardsList.find(x => x.code === code)
    return st ? (st.name || '') : ''
  },
  onStdRefPick(row, code) {
    if (!code) return
    if (!row.clause) row.clause = ''
  },
  async loadStandardsList() {
    try {
      const r = await listStandards()
      this.standardsList = r.data || []
    } catch (e) { this.standardsList = [] }
  },
    /** 表达式辅助：向目标输入框插入符号/运算符（refName 为 el-input ref；target 为点路径如 paramGroupForm.calcExpr） */
    exprInsert(refName, text, target) {
      const segs = target.split('.')
      const readCur = () => segs.reduce((o, k) => (o == null ? o : o[k]), this) || ''
      const writeCur = (v) => {
        const last = segs[segs.length - 1]
        const parent = segs.slice(0, -1).reduce((o, k) => (o == null ? o : o[k]), this)
        if (parent) this.$set ? this.$set(parent, last, v) : (parent[last] = v)
        else this[target] = v
      }
      const el = this.$refs[refName]
      const comp = Array.isArray(el) ? el[0] : el
      const input = comp && comp.$el && (comp.$el.querySelector('textarea') || comp.$el.querySelector('input'))
      if (!input) {
        // 兜底：直接追加
        writeCur(readCur() + text)
        return
      }
      const start = input.selectionStart != null ? input.selectionStart : readCur().length
      const end = input.selectionEnd != null ? input.selectionEnd : start
      const cur = readCur()
      writeCur(cur.slice(0, start) + text + cur.slice(end))
      this.$nextTick(() => { input.focus(); input.setSelectionRange(start + text.length, start + text.length) })
      // 版本编辑器目标：插入的是已登记参数时自动补契约行（带名称/单位）
      if (target === 'verForm.expr' && /^[A-Za-z_\u4e00-\u9fa5][A-Za-z0-9_\u4e00-\u9fa5]*$/.test(text.trim())) {
        const sym = text.trim()
        const declared = (this.verForm.inputs || []).some(i => i.symbol === sym)
        if (!declared) {
          const hit = this.paramGroups.find(g => g.fields && g.fields[0] && g.fields[0].symbol === sym)
          if (hit) {
            const f0 = hit.fields[0]
            this.verForm.inputs.push({ symbol: sym, name: f0.name || hit.name || '', unit: f0.unit || '', source: '', required: f0.required !== false, defaultValue: f0.defaultValue || '' })
          }
        }
      }
    },
    /** 表达式引用即时校验：返回 {missing:[], known:[]}（known 为本类型已登记参数符号） */
    exprCheck(expr, scopeSymbols) {
      const used = Array.from(new Set(String(expr || '').match(/[A-Za-z_\u4e00-\u9fa5][A-Za-z0-9_\u4e00-\u9fa5]*/g) || []))
      const known = new Set(scopeSymbols || [])
      const missing = used.filter(sym => !known.has(sym))
      const hit = used.filter(sym => known.has(sym))
      return { used, missing, hit }
    },
    /** 参数弹窗的计算式校验提示（computed 不可传参，用方法） */
    paramCalcCheck() {
      const symbols = this.paramGroups.filter(g => g.fields && g.fields[0] && g.fields[0].symbol).map(g => g.fields[0].symbol)
      const self = this.paramGroupForm.fields && this.paramGroupForm.fields[0] && this.paramGroupForm.fields[0].symbol
      if (self) { const i = symbols.indexOf(self); if (i > -1) symbols.splice(i, 1) }
      return this.exprCheck(this.paramGroupForm.calcExpr, symbols)
    },
    variantsOfSource(code) { return this.variants.filter(v => v.objectCode === code) },
    variantBindingOf(code) { return this.objectBindings.find(b => b.variantCode && this.variants.some(v => v.variantCode === b.variantCode && v.objectCode === code)) || {} },
    variantBindingOfVariant(code) { return this.objectBindings.find(b => b.variantCode === code) || {} },
    objectName, scenarioName, boundaryName, methodName, metricTypeName, metricTypeColor,
    /* ---------------- 数据 ---------------- */
    async load() {
      this.loading = true
      this.loadError = ''
      try {
        const server = await getFormulaCatalog()
        // 空库是合法状态（人工重建场景）：接口正常返回即加载成功，空态由目录树/工作区引导
        if (!server || !Array.isArray(server.families)) {
          throw new Error('公式库接口响应异常，请检查后端服务')
        }
        this.families = server.families
        this.versions = server.versions || []
        this.objectTypes = server.objectTypes || []
        this.sourceObjects = server.sourceObjects || []
        this.sourceGroups = server.sourceGroups || []
        this.variants = server.variants || []
        this.paramGroups = server.paramGroups || []
        this.objectBindings = server.bindings || []
        this.snapshots = []
        try {
          const gapResp = await getCoverageGap()
          this.serverGaps = (gapResp && gapResp.gaps) || []
          this.serverGapSummary = (gapResp && gapResp.summary) || null
        } catch (gapErr) {
          this.serverGaps = []
          this.serverGapSummary = null
        }
        this.normalizeDigests()
        this.selectedFamily = null
        this.selectedObjectType = null
        this.selectedObjectNode = null
        this.currentVersion = null
        this.selectedScenarioCode = ''
        this.selectedScenarioLabel = ''
      } catch (e) {
        this.loadError = e.message || '公式库加载失败'
        this.families = []
        this.versions = []
        this.objectTypes = []
        this.sourceObjects = []
        this.paramGroups = []
        this.objectBindings = []
        this.$message.error(this.loadError)
      } finally {
        this.loading = false
      }
    },
    persist() {
      // 公式库运行时只使用后端数据库；保留此方法作为现有调用点的兼容空实现。
    },
    /** 统一内容指纹口径：种子占位 digest 在加载 / 重置时按当前计算域重算，保证「相对基线 diff」可信 */
    normalizeDigests() {
      (this.versions || []).forEach(v => {
        v.digest = buildDigest(v)
      })
    },
    /** 试算输入重置：预填变量契约的 defaultValue */
    resetTrialValues() {
      const vals = {}
      const ver = this.currentVersion
      ;((ver && ver.inputs) || []).forEach(inp => {
        vals[inp.symbol] = (inp.defaultValue !== undefined && inp.defaultValue !== '') ? String(inp.defaultValue) : ''
      })
      this.trialValues = vals
      this.trialResult = null
    },
    /** 样例试算：代入样例值验证表达式；设计版校验演示，不进入任务快照 */
    runTrialCalc() {
      const ver = this.currentVersion
      if (!ver) return
      const vars = {}
      const missing = []
      ;(ver.inputs || []).forEach(inp => {
        const raw = String(this.trialValues[inp.symbol] === undefined ? '' : this.trialValues[inp.symbol]).trim()
        if (raw === '') {
          missing.push(inp.symbol)
          vars[inp.symbol] = 0
          return
        }
        const n = parseFloat(raw)
        vars[inp.symbol] = isNaN(n) ? 0 : n
      })
      if (missing.length) {
        this.trialResult = { ok: false, value: null, error: '未填样例值：' + missing.join('、') }
        return
      }
      this.trialResult = evaluateExpression(ver.expr, vars)
    },
    resetSeed() {
      this.$confirm('前端已不再保存公式库副本。如需恢复数据库种子，请执行后端 db:reset。', '重置说明', { type: 'info', showCancelButton: false, confirmButtonText: '知道了' }).catch(() => {})
    },
    /* ---------------- 目录 ---------------- */
    openReuseTarget(family) {
      if (!family || !family.reuseOf) return
      const target = this.families.find(f => f.familyCode === family.reuseOf)
      if (target) this.openFamily(target)
    },
    reuseTargetName(code) {
      const target = this.families.find(f => f.familyCode === code)
      return target ? target.name : '通用口径未登记'
    },
    reusedByScenarios(family) {
      const users = this.families.filter(f => f.reuseOf === family.familyCode)
      return users.length ? users.map(f => scenarioName(f.scenario)).join('、') : '暂无场景引用'
    },
    treeLevelIcon(level) {
      return { object: 'el-icon-folder-opened', indicator: 'el-icon-data-line' }[level] || 'el-icon-folder'
    },
    filterCatalogNode(value, data) {
      if (!value) return true
      if (data.level === 'indicator' && data.families) {
        return data.families.some(f => matchesFamilySearch(f, this.versions, value))
      }
      if (data.level === 'objectType') {
        return String(data.label || '').indexOf(value) > -1 || String(data.objectType && data.objectType.objectTypeCode || '').indexOf(value) > -1
      }
      return (data.label || '').indexOf(value) > -1
    },
    statusTagType(tag) {
      return { '草稿': 'warn', '待核对': 'warn', '阻断': 'danger', '未实现': 'danger', '已停用': 'info' }[tag] || 'info'
    },
    setProcessingFilter(mode) {
      this.processingFilter = this.processingFilter === mode ? 'all' : mode
      this.catalogSearch = ''
      this.$nextTick(() => {
        const tree = this.$refs.catalogTree
        if (tree) {
          ;(this.processingCatalogTree || []).forEach(scenario => {
            const node = tree.getNode(scenario.id)
            if (node) node.expanded = true
            ;(Array.isArray(scenario.children) ? scenario.children : []).forEach(object => {
              const objectNode = tree.getNode(object.id)
              if (objectNode) objectNode.expanded = true
            })
          })
        }
        const first = this.firstProcessingTarget()
      })
    },
    firstProcessingTarget() {
      for (const scenario of (this.processingCatalogTree || [])) {
        for (const object of (Array.isArray(scenario.children) ? scenario.children : [])) {
          for (const indicator of (Array.isArray(object.children) ? object.children : [])) {
            if (indicator.demand) return { demand: indicator.demand }
            if (indicator.families && indicator.families.length) return { family: indicator.families[0] }
          }
        }
      }
      return null
    },
    openProcessingTarget(target) {
      if (target.demand) {
        this.selectedFamily = { isPlaceholder: true, demand: target.demand }
        this.currentVersion = null
        return
      }
      if (target.family) this.openFamily(target.family, true)
    },
    /** 场景视图对象类型行点击 → 直接进入对象类型工作区（与树节点点击等价） */
    openObjectTypeFromRow(row) {
      const type = this.objectTypes.find(t => t.objectTypeCode === row.objectTypeCode)
      if (!type) return
      this.selectedFamily = null
      this.selectedObjectNode = null
      this.selectedObjectType = type
      this.currentVersion = null
      this.objActiveTab = this.objectTypeFamilies.length ? 'families' : (this.objectTypeParamGroups.length ? 'params' : 'families')
    },
    onCatalogNodeClick(data) {
      // 场景是顶层导航：记录新增上下文，但不切换右侧工作区
      if (!data) return
      if (data.level === 'scenario') {
        this.selectedScenarioCode = String(data.id || '').replace(/^scn-/, '')
        this.selectedScenarioLabel = data.label || ''
        // 回到场景层：清掉对象类型/指标选中态，右侧切回场景工作区（对象类型列表）
        this.selectedObjectType = null
        this.selectedFamily = null
        this.selectedObjectNode = null
        this.currentVersion = null
        return
      }
      if (data.level === 'object') {
        this.openObjectNode(data)
        return
      }
      if (data.level === 'indicator' && data.demand) {
        this.openDemand(data.demand)
        return
      }
      if (data.level === 'indicator' && data.families && data.families.length) {
        this.openFamily(data.families[0], true)
      }
    },
    openDemand(demand) {
      if (!demand) return
      this.selectedScenarioCode = demand.scenario || ''
      this.selectedScenarioLabel = scenarioName(demand.scenario)
      this.selectedObjectType = null
      this.selectedFamily = { isPlaceholder: true, demand }
      this.currentVersion = null
    },
    openObjectTypeGroup(data) {
      this.selectedFamily = null
      this.selectedObjectType = null
      this.selectedObjectNode = {
        level: 'objectTypeGroup',
        label: data.label || '对象类型',
        children: data.children || []
      }
      this.currentVersion = null
    },
    openObjectNode(data) {
      this.selectedFamily = null
      this.selectedObjectNode = null
      if (data.isReuseGroup) {
        this.selectedObjectType = {
          objectTypeCode: data.id,
          name: data.label,
          objectCode: '',
          owner: '',
          status: 'active',
          isReuseGroup: true,
          scenario: data.id.split('-')[1],
          children: data.children || []
        }
      } else {
        this.selectedObjectType = data.objectType || {
          objectTypeCode: data.id,
          name: data.label,
          objectCode: '',
          owner: '',
          status: 'active'
        }
      }
      // 智能选签：有指标选指标，其次参数，空类型也落在指标（引导创建）
      this.objActiveTab = this.objectTypeFamilies.length ? 'families' : (this.objectTypeParamGroups.length ? 'params' : 'families')
      this.currentVersion = null
    },
    openObjectType(objectType) {
      if (!objectType) return
      this.selectedScenarioCode = objectType.scenario || this.selectedScenarioCode
      this.selectedScenarioLabel = objectType.scenario ? scenarioName(objectType.scenario) : this.selectedScenarioLabel
      this.selectedObjectType = objectType
      this.selectedFamily = null
      this.selectedObjectNode = null
      this.currentVersion = null
    },
    openFamily(family, preferProcessingVersion) {
      if (!family) return
      this.selectedScenarioCode = family.scenario || this.selectedScenarioCode
      this.selectedScenarioLabel = family.scenario ? scenarioName(family.scenario) : this.selectedScenarioLabel
      this.selectedObjectType = null
      this.selectedObjectNode = null
      this.selectedFamily = family
      const vs = this.versions
        .filter(v => v.familyCode === family.familyCode)
        .sort((a, b) => (b.effectiveFrom || b.publishedAt || '').localeCompare(a.effectiveFrom || a.publishedAt || ''))
      const published = vs.find(v => v.status === 'published')
      const processVersion = preferProcessingVersion ? this.pickProcessingVersion(vs) : null
      this.currentVersion = processVersion || published || vs[0] || null
      this.$nextTick(() => {
        const tree = this.$refs.catalogTree
        if (tree) {
          const scnId = 'scn-' + family.scenario
          if (!tree.getNode(scnId)) return
          tree.setCurrentKey(null)
          const node = tree.getNode('ind-' + family.scenario + '-' + family.object + '-' + family.indicator)
          if (node) tree.setCurrentKey(node.data.id)
        }
      })
    },
    pickProcessingVersion(versions) {
      const list = versions || []
      if (this.processingFilter === 'draft') return list.find(v => v.status === 'draft') || null
      if (this.processingFilter === 'unverified') return list.find(hasUnverifiedRef) || null
      if (this.processingFilter === 'blocked') return list.find(v => v.status === 'draft' && runGate(v, this.families, this.versions).blockers.length > 0) || null
      return null
    },
    selectVersion(v) {
      this.currentVersion = v
    },
    selectVersionByCode(code) {
      const v = this.versions.find(x => x.versionCode === code)
      if (!v) return
      const fam = this.families.find(f => f.familyCode === v.familyCode)
      if (fam) {
        this.selectedFamily = fam
        this.currentVersion = v
      }
    },

    /* ---------------- 编码自动生成 ---------------- */
    /** 名称 → 拼音首字母缩写（覆盖库内常用词，未命中回退时间戳段） */
    pinyinAbbr(name) {
      const pairs = [
        ['天然气', 'TRQ'], ['柴油', 'CY'], ['汽油', 'QY'],
        ['燃料', 'RL'], ['燃烧', 'RS'], ['电力', 'DL'],
        ['蒸汽', 'ZQ'], ['热力', 'RL'], ['工业过程', 'GYGC'],
        ['排放', 'PF'], ['园区', 'YQ'], ['组织', 'ZZ'],
        ['工厂', 'GC'], ['类别', 'LB'], ['产品', 'CP'],
        ['能源', 'NY'], ['碳', 'T'], ['煤', 'M'],
        ['参数', 'CS'], ['指标', 'ZB']
      ]
      let text = String(name || '')
      let out = ''
      pairs.forEach(kv => {
        if (text.indexOf(kv[0]) > -1) { out += kv[1]; text = text.split(kv[0]).join('') }
      })
      // 剩余 ASCII 字符直接保留（英文名场景）
      const ascii = text.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
      return (out + ascii).slice(0, 12)
    },
    /** 对象类型编码：OT-场景-拼音缩写，冲突时加序号 */
    genObjectTypeCode(name, scenario) {
      const base = 'OT-' + (scenario || 'X') + '-' + (this.pinyinAbbr(name) || Date.now().toString(36).toUpperCase().slice(-5))
      let code = base; let i = 2
      while (this.objectTypes.some(t => t.objectTypeCode === code)) { code = base + i; i++ }
      return code
    },
    /** 排放源编码：SRC-拼音缩写，冲突时加序号 */
    genSourceObjectCode(name) {
      const base = 'SRC-' + (this.pinyinAbbr(name) || Date.now().toString(36).toUpperCase().slice(-5))
      let code = base; let i = 2
      while (this.sourceObjects.some(o => o.sourceObjectCode === code)) { code = base + i; i++ }
      return code
    },
    /** 公共参数组编码：PG-拼音缩写，冲突时加序号 */
    genParamGroupCode(name) {
      const base = 'PG-' + (this.pinyinAbbr(name) || Date.now().toString(36).toUpperCase().slice(-5))
      let code = base; let i = 2
      while (this.paramGroups.some(g => g.paramGroupCode === code)) { code = base + i; i++ }
      return code
    },
    autoFillObjectTypeCode() {
      const f = this.objectTypeForm
      if (this.objectTypeEditorMode === 'edit') return
      if (!f.name || f.objectTypeCode) return
      f.objectTypeCode = this.genObjectTypeCode(f.name, f.scenario)
    },
    autoFillSourceCode() {
      if (this.sourceEditorMode) return
      const f = this.objectForm
      if (!f.name || f.sourceObjectCode) return
      f.sourceObjectCode = this.genSourceObjectCode(f.name)
    },
    autoFillParamGroupCode() {
      if (this.paramGroupEditorMode) return
      const f = this.paramGroupForm
      if (!f.name || f.paramGroupCode) return
      f.paramGroupCode = this.genParamGroupCode(f.name)
    },
    autoFillFamilyCode() {
      if (this.familyEditorMode) return
      const f = this.familyForm
      if (!f.name || !f.indicator) return
      f.familyCode = this.genFamilyCode(f.indicator || f.name, f.scenario, f.object)
    },
    /** 公式族编码：CALC-场景-对象尾段-指标缩写，冲突时加序号（与服务端唯一性校验双保险） */
    genFamilyCode(name, scenario, objectCode) {
      const objTail = String(objectCode || '').replace(/^O-/, '') || 'X'
      const base = 'CALC-' + (scenario || 'X') + '-' + objTail + '-' + (this.pinyinAbbr(name) || Date.now().toString(36).toUpperCase().slice(-5))
      let code = base; let i = 2
      while (this.families.some(f => f.familyCode === code)) { code = base + i; i++ }
      return code
    },
    /* ---------------- 展示辅助 ---------------- */
    familyStatusType(s) {
      return { 已发布: 'success', 草稿: 'warning', 已停用: 'info' }[s] || 'info'
    },
    rowCurrentVersion(row) {
      const vs = this.versions
        .filter(v => v.familyCode === row.familyCode)
        .sort((a, b) => (b.effectiveFrom || b.publishedAt || '').localeCompare(a.effectiveFrom || a.publishedAt || ''))
      return vs.find(v => v.status === 'published') || vs[0] || null
    },
    rowMetricType(row) {
      const v = this.rowCurrentVersion(row)
      return v ? v.metricType : 'simple'
    },
    execModeOf(v) {
      return V2_EXEC_MODES.find(m => m.code === v.execMode) || { code: v.execMode, name: v.execMode, color: '#909399' }
    },
    engineOpName(code) {
      const op = V2_ENGINE_OPS.find(o => o.code === code)
      return op ? op.name : code
    },
    engineOpVersion(code) {
      const op = V2_ENGINE_OPS.find(o => o.code === code)
      return op ? op.engineVersion : ''
    },
    shortVer(code) {
      return code ? code.split('@')[1] : ''
    },
    /* ---------------- 编辑 ---------------- */
    emptyObjectForm() {
      return { sourceObjectCode: '', objectTypeCode: '', name: '', groupCode: '', groupName: '', activityBasis: '', factorMatch: '', standardCodes: '', familyCode: '', paramGroupCode: '', paramGroupVersion: '', variantCode: '' }
    },
    async ensureSourceGroup(form) {
      if (!form.groupCode || this.sourceGroups.some(g => g.groupCode === form.groupCode)) return
      const g = await createFormulaSourceGroup({ groupCode: form.groupCode, name: form.groupName || form.groupCode })
      this.sourceGroups.push(g)
    },
    async saveVariantBinding(v) {
      const family = this.objectTypeFamilies.find(f => f.familyCode === v._familyCode)
      const pg = this.paramGroups.find(g => g.paramGroupCode === v._paramGroupCode)
      if (!family) { this.$message.warning('请选择变体绑定的公式族'); return }
      if (!pg) { this.$message.warning('请选择变体绑定的参数组版本'); return }
      const existing = this.variantBindingOfVariant(v.variantCode)
      const src = this.sourceObjects.find(o => o.sourceObjectCode === v.objectCode) || {}
      if (existing.bindingCode) {
        const updated = await updateFormulaBinding(existing.bindingCode, { familyCode: family.familyCode, paramGroupCode: pg.paramGroupCode, paramGroupVersion: pg.version })
        const i = this.objectBindings.findIndex(b => b.bindingCode === existing.bindingCode); if (i > -1) this.$set(this.objectBindings, i, updated)
        this.$message.success('变体绑定已更新')
      } else {
        const created = await createFormulaBinding({ objectTypeCode: src.objectTypeCode, sourceObjectCode: v.objectCode, variantCode: v.variantCode, familyCode: family.familyCode, paramGroupCode: pg.paramGroupCode, paramGroupVersion: pg.version })
        this.objectBindings.push(created); this.$message.success('变体绑定已创建')
      }
    },
    async addVariantForForm() {
      if (!this.objectForm.sourceObjectCode) { this.$message.warning('请先保存对象，再新增计算变体'); return }
      const name = this.$prompt('输入计算口径名称，例如：按熟料产量计算', '新增计算变体', { inputValidator: v => !!String(v || '').trim() || '请输入名称' }).then(async ({ value }) => {
        const code = 'VAR-' + Date.now().toString(36).toUpperCase()
        const v = await createFormulaVariant({ variantCode: code, objectCode: this.objectForm.sourceObjectCode, name: value.trim() })
        v._familyCode = ''; v._paramGroupCode = ''; this.variants.push(v); this.$message.success('已新增计算变体')
      }).catch(() => {})
    },
    openSourceObjectEditor(objectType) {
      this.sourceEditorMode = false
      const type = objectType || this.selectedObjectType
      if (!type || type.isReuseGroup) return
      this.openObjectType(type)
      const binding = this.objectBindings.find(b => b.objectTypeCode === type.objectTypeCode && !b.sourceObjectCode) ||
        this.objectBindings.find(b => b.objectTypeCode === type.objectTypeCode)
      this.objectForm = {
        sourceObjectCode: '',
        groupCode: '',
        groupName: '',
        variantCode: '',
        objectTypeCode: type.objectTypeCode,
        name: '',
        activityBasis: '',
        factorMatch: '',
        standardCodes: '',
        familyCode: binding ? binding.familyCode : '',
        paramGroupCode: binding ? binding.paramGroupCode : '',
        paramGroupVersion: binding ? binding.paramGroupVersion : ''
      }
      this.objectFormVisible = true
    },
    async saveSourceObject() {
      if (this.sourceEditorMode) { return this.saveSourceObjectEdit() }
      const form = this.objectForm
      if (!form.name) { this.$message.warning('对象名称为必填'); return }
      if (!form.sourceObjectCode) { form.sourceObjectCode = this.genSourceObjectCode(form.name) }
      if (this.sourceObjects.some(o => o.sourceObjectCode === form.sourceObjectCode)) {
        this.$message.error('具体排放源对象编码已存在')
        return
      }
      if (form.groupCode && !this.sourceGroups.some(g => g.groupCode === form.groupCode)) {
        try { const g = await createFormulaSourceGroup({ groupCode: form.groupCode, name: form.groupName || form.groupCode }); this.sourceGroups.push(g) } catch (e) { this.$message.error(e.message || '创建分组失败'); return }
      }
      if (form.variantCode) {
        const variant = this.variants.find(v => v.variantCode === form.variantCode)
        if (!variant) { this.$message.error('计算变体不存在'); return }
      }
      try { await this.ensureSourceGroup(form) } catch (e) { this.$message.error(e.message || '创建分组失败'); return }
      const result = createSourceObject(form, this.families, this.paramGroups, this.objectBindings)
      if (!result.ok) {
        this.$message.error(result.reason)
        return
      }
      try {
        const saved = await createFormulaSourceObject(result.sourceObject)
        if (saved && saved.binding) result.binding = saved.binding
      } catch (e) {
        this.$message.error(e.message)
        return
      }
      this.sourceObjects.push(result.sourceObject)
      if (result.binding) this.objectBindings.push(result.binding)
      this.persist()
      this.objectFormVisible = false
      this.$message.success('已新增具体排放源对象，并复用现有公式族')
    },
    /** 编辑具体排放源：编码与对象类型锁定，名称/口径/因子匹配可改 */
    editSourceObject(row) {
      this.sourceEditorMode = true
      // 从绑定读源级单位覆盖，按所选公式族版本 inputs 预填可编辑行
      this.unitOverrideRows = []
      this._unitOverrideOriginal = null
      const bind = this.objectBindings.find(b => b.sourceObjectCode === row.sourceObjectCode)
      if (bind) this._unitOverrideOriginal = bind.unitOverrides || null
      const famCode = (bind && bind.familyCode) || this.bindingOfSource(row.sourceObjectCode).familyCode || ''
      const ver = this.versions.filter(v => v.familyCode === famCode && v.status === 'published')[0] || this.versions.filter(v => v.familyCode === famCode)[0]
      ;((ver && ver.inputs) || []).forEach(inp => {
        const overridden = this._unitOverrideOriginal && this._unitOverrideOriginal[inp.symbol]
        this.unitOverrideRows.push({ symbol: inp.symbol, name: inp.name, declaredUnit: inp.unit || '', unit: overridden || inp.unit || '', overridden: !!overridden })
      })
      this.objectForm = {
        sourceObjectCode: row.sourceObjectCode,
        name: row.name,
        groupCode: row.groupCode || '',
        groupName: row.groupName || '',
        variantCode: this.variantBindingOf(row.sourceObjectCode).variantCode || '',
        activityBasis: row.activityBasis || '',
        factorMatch: row.factorMatch || '',
        standardCodes: row.standardCodes || '',
        familyCode: (bind && bind.familyCode) || '',
        paramGroupCode: (bind && bind.paramGroupCode) || '',
        paramGroupVersion: (bind && bind.paramGroupVersion) || '',
      }
      this.variants.forEach(v => { const b = this.variantBindingOfVariant(v.variantCode); v._familyCode = b.familyCode || ''; v._paramGroupCode = b.paramGroupCode || '' })
      this.objectFormVisible = true
    },
    async saveSourceObjectEdit() {
      const form = this.objectForm
      try { await this.ensureSourceGroup(form) } catch (e) { this.$message.error(e.message || '创建分组失败'); return }
      // 绑定同步：无→有（创建绑定），有→改（更新族）
      const existingBind = this.objectBindings.find(b => b.variantCode === form.variantCode) || this.objectBindings.find(b => b.sourceObjectCode === form.sourceObjectCode && !b.variantCode)
      if (!existingBind && form.familyCode) {
        const pg = (this.paramGroups || []).find(g => g.familyCode === form.familyCode) || (this.paramGroups || [])[0]
        if (!pg) { this.$message.error('没有可绑定的参数组版本，请先建参数'); return }
        const src = this.sourceObjects.find(o => o.sourceObjectCode === form.sourceObjectCode) || {}
        const created = await createFormulaBinding({
          objectTypeCode: src.objectTypeCode || (this.selectedObjectType || {}).objectTypeCode,
          sourceObjectCode: form.sourceObjectCode,
          variantCode: form.variantCode || '',
          familyCode: form.familyCode,
          paramGroupCode: pg.paramGroupCode,
          paramGroupVersion: pg.version
        })
        this.objectBindings.push(created)
      } else if (existingBind && form.familyCode && form.familyCode !== existingBind.familyCode) {
        await updateFormulaBinding(existingBind.bindingCode, { familyCode: form.familyCode })
        existingBind.familyCode = form.familyCode
      }
      // 单位覆盖：只提交相对声明单位有变化的项
      try {
        const overrides = {}
        let hasOverride = false
        this.unitOverrideRows.forEach(r => {
          if (r.overridden && r.unit && r.unit !== r.declaredUnit) { overrides[r.symbol] = r.unit; hasOverride = true }
        })
        const bind = this.objectBindings.find(b => b.variantCode === form.variantCode) || this.objectBindings.find(b => b.sourceObjectCode === form.sourceObjectCode && !b.variantCode)
        if (bind && hasOverride !== !!(this._unitOverrideOriginal && Object.keys(this._unitOverrideOriginal).length)) {
          await updateFormulaBinding(bind.bindingCode, { unitOverrides: hasOverride ? overrides : null })
        } else if (bind && hasOverride) {
          await updateFormulaBinding(bind.bindingCode, { unitOverrides: overrides })
        } else if (bind && !hasOverride && this._unitOverrideOriginal) {
          await updateFormulaBinding(bind.bindingCode, { unitOverrides: null })
        }
        if (bind) {
          const nb = this.objectBindings.find(b => b.bindingCode === bind.bindingCode)
          if (nb) {
            if (hasOverride) this.$set(nb, 'unitOverrides', overrides)
            else this.$delete(nb, 'unitOverrides')
          }
        }
        const next = await updateFormulaSourceObject(form.sourceObjectCode, {
          name: form.name,
          activityBasis: form.activityBasis,
          factorMatch: form.factorMatch,
          standardCodes: form.standardCodes,
          groupCode: form.groupCode || '',
          groupName: form.groupName || ''
        })
        const idx = this.sourceObjects.findIndex(o => o.sourceObjectCode === form.sourceObjectCode)
        if (idx > -1) this.$set(this.sourceObjects, idx, { ...this.sourceObjects[idx], ...next })
        this.objectFormVisible = false
        this.$message.success('排放源已更新')
      } catch (e) {
        const msg = (e && e.response && e.response.data && e.response.data.message) || e.message || '更新失败'
        this.$message.error(msg)
      }
    },
    async removeSourceObject(row) {
      try {
        await this.$confirm(`删除「${row.name}」将同时解除其绑定关系。确认删除？`, '删除排放源', { type: 'warning', confirmButtonText: '删除' })
      } catch (e) { return }
      try {
        await deleteFormulaSourceObject(row.sourceObjectCode)
        this.sourceObjects = this.sourceObjects.filter(o => o.sourceObjectCode !== row.sourceObjectCode)
        this.objectBindings = this.objectBindings.filter(b => b.sourceObjectCode !== row.sourceObjectCode)
        this.$message.success(row.sourceObjectCode + ' 已删除')
      } catch (e) {
        const msg = (e && e.response && e.response.data && e.response.data.message) || e.message || '删除失败'
        this.$message.error(msg)
      }
    },
    /** 编辑公共参数（openParamGroupEditor 的别名入口） */
    editParamGroup(row) {
      this.openParamGroupEditor(row)
    },
    /** 新增/编辑参数组（已发布不可原地改，由服务端拦截） */
    openParamGroupEditor(group) {
      if (group) {
        this.paramGroupEditorMode = true
        this.paramGroupForm = JSON.parse(JSON.stringify(group))
      } else {
        this.paramGroupEditorMode = false
        // 一个公共参数 = 一条 fields 记录；name 复用参数名
        this.paramGroupForm = { paramGroupCode: '', version: 'v0.1.0', name: '', dimension: '', fields: [{ symbol: '', name: '', unit: '', dimension: '', required: true }] }
      }
      this.paramGroupEditorVisible = true
    },
    addParamField() {
      this.paramGroupForm.fields.push({ symbol: '', name: '', unit: '', dimension: '', required: true })
    },
    removeParamField(i) {
      this.paramGroupForm.fields.splice(i, 1)
    },
    async saveParamGroup() {
      const f = this.paramGroupForm
      if (!f.version || !f.name) {
        this.$message.warning('版本、名称必填')
        return
      }
      // 名称即参数名，同步进字段记录（存储结构不变）
      if (f.fields && f.fields[0]) f.fields[0].name = f.name
      if (this.paramGroupEditorMode !== true && !f.paramGroupCode) {
        f.paramGroupCode = this.genParamGroupCode(f.name)
      }
      try {
        if (this.paramGroupEditorMode) {
          const next = await updateFormulaParamGroup(f.paramGroupCode, f.version, {
            name: f.name, dimension: f.dimension, fields: f.fields, calcExpr: f.calcExpr || ''
          })
          const idx = this.paramGroups.findIndex(g => g.paramGroupCode === f.paramGroupCode && g.version === f.version)
          if (idx > -1) this.$set(this.paramGroups, idx, { ...this.paramGroups[idx], ...next })
          this.$message.success('公共参数草稿已保存')
        } else {
          const created = await createFormulaParamGroup(f)
          this.paramGroups.push(created)
          this.$message.success('公共参数已创建（草稿）')
        }
        this.paramGroupEditorVisible = false
      } catch (e) {
        const msg = (e && e.response && e.response.data && e.response.data.message) || e.message || '保存失败'
        this.$message.error(msg)
      }
    },
    /** 停用已发布公共参数 */
    async retireParamGroup(row) {
      try {
        await this.$confirm('停用后引用该参数的计算将取不到值。确认停用 ' + row.name + '？', '停用公共参数', { type: 'warning' })
      } catch (e) { return }
      try {
        const next = await retireFormulaParamGroup(row.paramGroupCode, row.version)
        const idx = this.paramGroups.findIndex(g => g.paramGroupCode === row.paramGroupCode && g.version === row.version)
        if (idx > -1) this.$set(this.paramGroups, idx, next)
        this.$message.success('公共参数已停用')
      } catch (e) {
        const msg = (e && e.response && e.response.data && e.response.data.message) || e.message || '停用失败'
        this.$message.error(msg)
      }
    },
    /** 恢复停用的公共参数 */
    async restoreParamGroup(row) {
      try {
        const next = await restoreFormulaParamGroup(row.paramGroupCode, row.version)
        const idx = this.paramGroups.findIndex(g => g.paramGroupCode === row.paramGroupCode && g.version === row.version)
        if (idx > -1) this.$set(this.paramGroups, idx, next)
        this.$message.success('公共参数已恢复发布')
      } catch (e) {
        const msg = (e && e.response && e.response.data && e.response.data.message) || e.message || '恢复失败'
        this.$message.error(msg)
      }
    },
    /** 删除公共参数草稿（published 由服务端拦截） */
    async removeParamGroup(row) {
      try {
        await this.$confirm('删除后不可恢复。确认删除 ' + row.paramGroupCode + '@' + row.version + ' ？', '删除公共参数', { type: 'warning' })
      } catch (e) { return }
      try {
        await deleteFormulaParamGroup(row.paramGroupCode, row.version)
        const idx = this.paramGroups.findIndex(g => g.paramGroupCode === row.paramGroupCode && g.version === row.version)
        if (idx > -1) this.paramGroups.splice(idx, 1)
        this.$message.success('公共参数已删除')
      } catch (e) {
        const msg = (e && e.response && e.response.data && e.response.data.message) || e.message || '删除失败'
        this.$message.error(msg)
      }
    },
    /** 已发布参数只读查看 */
    viewParamGroup(row) {
      this.paramGroupEditorMode = true
      this.paramGroupForm = JSON.parse(JSON.stringify(row))
      this.paramGroupEditorVisible = true
    },
    async publishParamGroup(row) {
      try {
        await this.$confirm(`发布后公共参数版本不可原地修改。确认发布 ${row.paramGroupCode}@${row.version}？`, '发布公共参数', { type: 'warning' })
      } catch (e) { return }
      try {
        const next = await updateFormulaParamGroup(row.paramGroupCode, row.version, { status: 'published' })
        const idx = this.paramGroups.findIndex(g => g.paramGroupCode === row.paramGroupCode && g.version === row.version)
        if (idx > -1) this.$set(this.paramGroups, idx, { ...this.paramGroups[idx], ...next })
        this.$message.success('公共参数已发布')
      } catch (e) {
        const msg = (e && e.response && e.response.data && e.response.data.message) || e.message || '发布失败'
        this.$message.error(msg)
      }
    },
    /** 统计卡点击 → 滚动到对应区块 */
    /** 源级单位覆盖读取（从绑定取） */
    unitOverridesOf(row) {
      const bind = this.objectBindings.find(b => b.sourceObjectCode === row.sourceObjectCode)
      return (bind && bind.unitOverrides) || null
    },
    unitOverridesText(row) {
      const ov = this.unitOverridesOf(row)
      if (!ov) return ''
      return Object.keys(ov).map(function(k) { return k + '=' + ov[k] }).join(' ')
    },
    scrollToPanelSection(key) {
      const el = document.getElementById('objsec-' + key)
      if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start', behavior: 'smooth' })
    },
    bindingOfSource(code) {
      return this.objectBindings.find(b => b.sourceObjectCode === code) || {}
    },
    sourceObjectName(code) {
      const source = this.sourceObjects.find(o => o.sourceObjectCode === code)
      return source ? source.name : code
    },
    syncParamGroupVersion(code) {
      const group = this.objectTypeParamGroups.find(g => g.paramGroupCode === code)
      if (group) this.objectForm.paramGroupVersion = group.version
    },
    sourceTypeName(code) {
      const item = V2_SOURCE_TYPES.find(t => t.code === code)
      return item ? item.name : code
    },
    inputSourceType(row) {
      const raw = String(row && row.source || '')
      if (raw.startsWith('collectModel') || raw.startsWith('meterSeries')) return 'collectModel'
      if (raw.startsWith('factorLibrary') || raw.startsWith('factorService')) return 'factorLibrary'
      if (raw.startsWith('metric:')) return 'metric'
      if (raw === 'standardDefault') return 'standardDefault'
      if (raw.startsWith('engine:')) return 'engine'
      if (raw.startsWith('policyRule')) return 'standardDefault'
      return 'manual'
    },
    inputSourceRole(row) {
      if (row.sourceRole) return row.sourceRole
      if (/因子/.test(row.name || '')) return 'factor'
      if (/折标|折算/.test(row.name || '')) return 'conversion-factor'
      if (/活动|消耗|购入|投入|产出|人数|产值/.test(row.name || '')) return 'activity-data'
      return 'calculation-parameter'
    },
    standardCodeOf(ref) {
      return ref.standardCode || ref.code || ''
    },
    standardVersionOf(ref) {
      if (ref.standardVersion || ref.version) return ref.standardVersion || ref.version
      const match = String(ref.standardCode || ref.code || '').match(/:([0-9]{4})$/)
      return match ? match[1] : ''
    },
    standardFormulaCodeOf(ref) {
      return ref.standardFormulaCode || ref.formulaCode || ''
    },
    kindName(code) {
      const kind = V2_KINDS.find(k => k.code === code)
      return kind ? kind.name : code
    },
    openObjectTypeEdit(type) {
      if (!type || type.isReuseGroup) return
      this.objectTypeEditorMode = 'edit'
      this.objectTypeForm = { name: type.name, objectTypeCode: type.objectTypeCode, objectCode: type.objectCode, scenario: type.scenario, aggregate: !!type.aggregate, owner: type.owner }
      this.objectTypeEditorVisible = true
    },
    toggleObjectTypeStatus(type) {
      if (!type || type.isReuseGroup) return
      const next = type.status === 'retired' ? 'active' : 'retired'
      const action = next === 'retired' ? '停用' : '启用'
      const message = next === 'retired' ? '停用后保留目录和历史引用，但新任务不再选用；确认停用？' : '启用后重新参与新任务选择；确认启用？'
      this.$confirm(message, action + '计算对象类型', { type: 'warning', confirmButtonText: '确认' + action }).then(async () => {
        try {
          await updateFormulaObjectType(type.objectTypeCode, { name: type.name, owner: type.owner, status: next })
        } catch (e) {
          this.$message.error(e.message)
          return
        }
        this.$set(type, 'status', next)
        this.persist()
        this.$message.success('计算对象类型已' + action)
      }).catch(() => {})
    },
    deleteObjectType(type) {
      if (!type || type.isReuseGroup) return
      const familyCount = this.families.filter(f => f.scenario === type.scenario && f.object === type.objectCode && !f.reuseOf).length
      const sourceCount = this.sourceObjects.filter(o => o.objectTypeCode === type.objectTypeCode).length
      const bindingCount = this.objectBindings.filter(b => b.objectTypeCode === type.objectTypeCode).length
      if (familyCount || sourceCount || bindingCount) {
        this.$message.error('仍有 ' + familyCount + ' 个指标、' + sourceCount + ' 个具体排放源、' + bindingCount + ' 条绑定，不能删除；可先停用。')
        return
      }
      this.$confirm('该对象类型暂无依赖，确认删除？', '删除计算对象类型', { type: 'warning', confirmButtonText: '确认删除' }).then(async () => {
        try {
          await deleteFormulaObjectType(type.objectTypeCode)
        } catch (e) {
          this.$message.error(e.message)
          return
        }
        const idx = this.objectTypes.findIndex(t => t.objectTypeCode === type.objectTypeCode)
        if (idx > -1) this.objectTypes.splice(idx, 1)
        this.selectedObjectType = null
        this.persist()
        this.$message.success('计算对象类型已删除')
      }).catch(() => {})
    },
    syncObjectTypeGroupName(code) { const g = this.sourceGroups.find(x => x.groupCode === code); this.objectTypeForm.groupName = g ? g.name : code || '' },
    async ensureObjectTypeGroup(form) {
      if (!form.groupCode || this.sourceGroups.some(g => g.groupCode === form.groupCode)) return
      const g = await createFormulaSourceGroup({ groupCode: form.groupCode, name: form.groupName || form.groupCode })
      this.sourceGroups.push(g)
    },
    openObjectTypeEditorFor(data) {
      const code = String(data && data.id || '').replace(/^scn-/, '')
      if (!code || code === 'GAP') return
      this.selectedScenarioCode = code
      this.selectedScenarioLabel = data.label || scenarioName(code)
      this.openObjectTypeEditor()
    },
    openObjectTypeEditor() {
      const scenario = this.selectedScenarioCode
      if (!scenario || scenario === 'GAP') {
        this.$message.warning('请先在左侧选择一个场景，再新增计算对象类型')
        return
      }
      this.objectTypeEditorMode = 'create'
      this.objectTypeForm = {
        name: '',
        groupCode: '',
        objectTypeCode: '',
        objectCode: 'O-' + String(scenario) + '-' + Date.now().toString().slice(-6),
        scenario,
        aggregate: false,
        owner: '碳核算规则组',
        groupCode: ''
      }
      this.objectTypeEditorVisible = true
    },
    async saveObjectType() {
      const form = this.objectTypeForm
      if (!form.name.trim()) {
        this.$message.warning('对象类型名称为必填')
        return
      }
      try { await this.ensureObjectTypeGroup(form) } catch (e) { this.$message.error(e.message || '创建分组失败'); return }
      if (this.objectTypeEditorMode !== 'edit' && !form.objectTypeCode) {
        form.objectTypeCode = this.genObjectTypeCode(form.name, form.scenario)
      }
      if (this.objectTypeEditorMode === 'edit') {
        const current = this.objectTypes.find(t => t.objectTypeCode === form.objectTypeCode)
        if (!current) return
        this.$set(current, 'name', form.name.trim())
        this.$set(current, 'aggregate', !!form.aggregate)
        this.$set(current, 'owner', current.owner)
        this.$set(current, 'groupCode', form.groupCode || '')
        if (this.selectedObjectType && this.selectedObjectType.objectTypeCode === current.objectTypeCode) {
          this.$set(this.selectedObjectType, 'name', current.name)
          this.$set(this.selectedObjectType, 'owner', current.owner)
          this.$set(this.selectedObjectType, 'groupCode', current.groupCode || '')
        }
        try {
          await updateFormulaObjectType(current.objectTypeCode, { name: current.name, owner: current.owner, status: current.status, groupCode: current.groupCode || '' })
        } catch (e) {
          this.$message.error(e.message)
          return
        }
        this.persist()
        this.objectTypeEditorVisible = false
        this.$message.success('计算对象类型已更新')
        return
      }
      if (this.objectTypes.some(t => t.objectTypeCode === form.objectTypeCode)) {
        this.$message.error('计算对象类型编码已存在')
        return
      }
      const item = {
        objectTypeCode: form.objectTypeCode.trim(),
        scenario: form.scenario,
        name: form.name.trim(),
        objectCode: form.objectCode,
        aggregate: !!form.aggregate,
        status: 'active',
        owner: form.owner || '碳核算规则组',
        groupCode: form.groupCode || ''
      }
      try {
        await createFormulaObjectType(item)
      } catch (e) {
        this.$message.error(e.message)
        return
      }
      this.objectTypes.push(item)
      this.persist()
      this.objectTypeEditorVisible = false
      this.$message.success('计算对象类型已新增到当前场景')
    },
    openFamilyEditorForObjectType() {
      if (!this.selectedObjectType) return
      this.familyEditorMode = false
      this.familyContextLocked = true
      this.familyForm = {
        familyCode: '',
        name: '',
        scenario: this.selectedObjectType.scenario || 'UTIL',
        object: this.selectedObjectType.objectCode || '',
        indicator: '',
        unit: '',
        meaning: '',
        owner: this.selectedObjectType.owner || ''
      }
      this.familyEditorVisible = true
    },
    createFamilyForDemand(demand) {
      const d = demand || (this.selectedFamily && this.selectedFamily.demand)
      if (!d) return
      this.familyEditorMode = false
      this.familyContextLocked = true
      this.familyForm = familySeedFromDemand(d)
      this.familyEditorVisible = true
    },
    openFamilyEditor(family) {
      this.familyContextLocked = true
      if (family) {
        this.familyEditorMode = true
        this.familyForm = {
          familyCode: family.familyCode,
          name: family.name,
          scenario: family.scenario,
          object: family.object,
          indicator: family.indicator,
          unit: family.unit,
          meaning: family.meaning,
          owner: family.owner
        }
      } else {
        this.familyEditorMode = false
        this.familyForm = { familyCode: '', name: '', scenario: '', object: '', indicator: '', unit: '', meaning: '', owner: '' }
      }
      this.familyEditorVisible = true
    },
    async saveFamily() {
      const f = this.familyForm
      if (!f.name || !f.scenario || !f.object || !f.indicator) {
        this.$message.warning('名称、场景、对象、指标为必填')
        return
      }
      if (this.familyEditorMode !== true && !f.familyCode) {
        f.familyCode = this.genFamilyCode(f.indicator || f.name, f.scenario, f.object)
      }
      try {
        if (this.familyEditorMode) {
          const next = await updateFormulaFamily(f.familyCode, { name: f.name, indicator: f.indicator, unit: f.unit, meaning: f.meaning, owner: f.owner })
          const idx = this.families.findIndex(x => x.familyCode === f.familyCode)
          if (idx > -1) this.$set(this.families, idx, { ...this.families[idx], ...next })
          this.$message.success('公式族已更新（元数据）')
        } else {
          const created = await createFormulaFamily(f)
          this.families.unshift({ ...created, metricType: created.metricType || 'simple', familyStatus: '草稿', versionCodes: [] })
          this.$message.success('公式族已创建（草稿，尚无版本）')
        }
      } catch (e) {
        const msg = (e && e.response && e.response.data && e.response.data.message) || e.message || '保存失败'
        this.$message.error(msg)
        return
      }
      this.familyEditorVisible = false
    },

    /* ---------------- 公式版本：新建草稿 / 编辑草稿 ---------------- */
    emptyVerForm() {      const today = new Date().toISOString().slice(0, 10)
      return {
        version: 'v1.0.0',
        expr: '',
        display: '',
        unitOut: '',
        unitIn: {},
        inputs: [{ symbol: '', name: '', unit: '', source: '', required: true, defaultValue: '' }],
        metricType: 'simple',
        execMode: 'expression',
        engineOp: '',
        agg: 'sum',
        grain: '',
        round: { decimals: 2, mode: '四舍五入', stage: '每次计算' },
        effectiveFrom: today,
        standardRefs: [],
        factors: [],
        inputMetrics: [],
        note: '',
        digest: ''
      }
    },
    /** 对某个公式族新建版本草稿：继承基线版本的全部计算域 */
    openVersionCreate(family) {
      const fam = family || this.selectedFamily
      if (!fam || fam.isPlaceholder) return
      const draft = draftFromFamily(fam, this.versions)
      if (!draft) return
      this.verFamily = fam
      this.verBaseline = (this.versions.find(v => v.familyCode === fam.familyCode && v.status === 'published')) || null
      draft.versionCode = ''
      this.verForm = draft
      this.verEditorMode = 'create'
      this.verEditorVisible = true
    },
    /** 基于某个已发布版本创建新草稿（改计算域的唯一入口） */
    openVersionFrom(base) {
      const draft = nextDraft(this.versions, base.versionCode)
      if (!draft) return
      if (!Array.isArray(draft.inputs)) draft.inputs = []
      const fam = this.families.find(f => f.familyCode === base.familyCode)
      this.verFamily = fam || { familyCode: base.familyCode, name: base.familyCode }
      this.verBaseline = base
      this.verForm = draft
      this.verEditorMode = 'from'
      this.verEditorVisible = true
    },
    /** 从公式族清单直接进草稿（空版本，从零写公式） */
    openVersionCreateEmpty(family) {
      const fam = family || this.selectedFamily
      if (!fam || fam.isPlaceholder) return
      this.verFamily = fam
      this.verBaseline = null
      const form = this.emptyVerForm()
      form.version = 'v1.0.0'
      form.versionCode = ''
      form.unitOut = fam.unit || ''
      this.verForm = form
      this.verEditorMode = 'create'
      this.verEditorVisible = true
    },
    /** 编辑一份还没发布的草稿 */
    openVersionEdit(ver) {
      if (!ver) return
      if (ver.status !== 'draft') {
        this.$message.warning('已发布版本不可编辑：计算域的改动请用「基于此版本新建草稿」，描述域的改动用「编辑描述域」')
        return
      }
      const fam = this.families.find(f => f.familyCode === ver.familyCode)
      this.verFamily = fam || { familyCode: ver.familyCode, name: ver.familyCode }
      const draft = JSON.parse(JSON.stringify(ver))
      if (!Array.isArray(draft.inputs)) draft.inputs = []
      this.verBaseline = JSON.parse(JSON.stringify(draft))
      this.verForm = draft
      this.verEditorMode = 'edit'
      this.verEditorVisible = true
    },
    addInputRow() {
      this.verForm.inputs.push({ symbol: '', name: '', unit: '', source: '', required: true, defaultValue: '' })
    },
    removeInputRow(i) {
      this.verForm.inputs.splice(i, 1)
    },
    /** 按「填入 AR 这样写」快捷添加变量：自动从表达式里识别未声明符号（含中文，与契约校验同一词法） */
    autoAddSymbols() {
      const used = (String(this.verForm.expr || '').match(/[A-Za-z_\u4e00-\u9fa5][A-Za-z0-9_\u4e00-\u9fa5]*/g) || [])
      const declared = (this.verForm.inputs || []).map(i => i.symbol)
      const missing = Array.from(new Set(used)).filter(s => declared.indexOf(s) < 0)
      if (!missing.length) {
        this.$message.info('表达式里的变量都已在契约中声明')
        return
      }
      // 按符号从参数库自动带出名称/单位/必填——已建参数零手填
      let fromLib = 0
      missing.forEach(s => {
        const hit = this.paramGroups.find(g => g.fields && g.fields[0] && g.fields[0].symbol === s)
        if (hit) {
          const f0 = hit.fields[0]
          this.verForm.inputs.push({ symbol: s, name: f0.name || hit.name || '', unit: f0.unit || '', source: '', required: f0.required !== false, defaultValue: f0.defaultValue || '' })
          fromLib++
        } else {
          this.verForm.inputs.push({ symbol: s, name: '', unit: '', source: '', required: true, defaultValue: '' })
        }
      })
      this.$message.success(fromLib === missing.length
        ? `已补入 ${missing.length} 个变量（名称/单位已从参数库带出）`
        : `已补入 ${missing.length} 个变量（其中 ${fromLib} 个从参数库带出，其余符号未在参数库登记，请先建参数）`)
    },
    addStdRef() {
      this.verForm.standardRefs.push({ code: '', clause: '', formulaCode: '', verified: false })
    },
    async saveVersion() {
      const f = tidyVersion(this.verForm)
      const fam = this.verFamily || {}
      if (!fam.familyCode) return
      if (!/^v\d+\.\d+\.\d+$/.test(String(f.version || '').trim())) {
        this.$message.warning('版本号建议用 v1.0.0 形式，便于比较新旧')
        return
      }
      const clash = this.versions.find(v => v.familyCode === fam.familyCode &&
        v.version === f.version && v.versionCode !== f.versionCode)
      if (clash) {
        this.$message.error(`该公式族已有 ${f.version}，请换一个版本号`)
        return
      }
      f.effectiveFrom = f.effectiveFrom || new Date().toISOString().slice(0, 10)
      f.unitOut = f.unitOut || fam.unit || ''
      try {
        let saved
        if (this.verEditorMode === 'edit') {
          saved = await updateFormulaVersion(f.versionCode, {
            expr: f.expr, display: f.display, unitOut: f.unitOut, unitIn: f.unitIn,
            inputs: f.inputs, inputMetrics: f.inputMetrics, factors: f.factors,
            standardRefs: f.standardRefs, metricType: f.metricType, execMode: f.execMode,
            engineOp: f.engineOp, agg: f.agg, grain: f.grain, round: f.round,
            effectiveFrom: f.effectiveFrom, note: f.note
          })
          const idx = this.versions.findIndex(v => v.versionCode === f.versionCode)
          if (idx > -1) this.$set(this.versions, idx, { ...this.versions[idx], ...saved, status: 'draft' })
          this.afterVerSaved(saved, '草稿已保存')
        } else {
          saved = await createFormulaVersion(fam.familyCode, {
            version: f.version, expr: f.expr, display: f.display, unitOut: f.unitOut, unitIn: f.unitIn,
            inputs: f.inputs, inputMetrics: f.inputMetrics, factors: f.factors,
            standardRefs: f.standardRefs, metricType: f.metricType, execMode: f.execMode,
            engineOp: f.engineOp, agg: f.agg, grain: f.grain, round: f.round,
            effectiveFrom: f.effectiveFrom, note: f.note,
            baselineVersionCode: this.verBaseline ? this.verBaseline.versionCode : ''
          })
          const famIdx = this.families.findIndex(x => x.familyCode === fam.familyCode)
          if (famIdx > -1 && !this.families[famIdx].versionCodes.includes(saved.versionCode)) {
            this.families[famIdx].versionCodes.push(saved.versionCode)
          }
          this.versions.push(saved)
          this.afterVerSaved(saved, '草稿已创建，校验通过后即可发布')
        }
      } catch (e) {
        const msg = (e && e.response && e.response.data && e.response.data.message) || e.message || '保存失败'
        this.$message.error(msg)
      }
    },
    cloneLike(o) {
      const out = {}
      Object.keys(o).forEach(k => {
        out[k] = (o[k] && typeof o[k] === 'object') ? JSON.parse(JSON.stringify(o[k])) : o[k]
      })
      return out
    },
    afterVerSaved(ver, msg) {
      this.persist()
      this.verEditorVisible = false
      const fam = this.families.find(f => f.familyCode === ver.familyCode)
      if (fam) {
        this.openFamily(fam)
        this.currentVersion = this.versions.find(v => v.versionCode === ver.versionCode) || this.currentVersion
      }
      this.$message.success(msg)
    },

    openMetaEdit(ver) {
      this.metaEditTarget = ver
      this.metaEditForm = {
        note: ver.note || '',
        reason: '',
        standardRefs: clone(ver.standardRefs || [])
      }
      this.metaEditVisible = true
    },
    saveMetaEdit() {
      const target = this.metaEditTarget
      if (!target) return
      if (!this.metaEditForm.reason.trim()) {
        this.$message.warning('请填写修改原因，它会写进变更记录')
        return
      }
      const idx = this.versions.findIndex(v => v.versionCode === target.versionCode)
      if (idx < 0) return
      const base = this.versions[idx]
      // 硬约束落在数据层：即便将来有人绕过这个表单，也只会被 planMetadataEdit 挡下来
      const plan = planMetadataEdit(base, {
        note: this.metaEditForm.note,
        standardRefs: this.metaEditForm.standardRefs
      })
      if (plan.rejected.length) {
        this.$message.error(plan.rejected[0].reason)
        return
      }
      if (!plan.changedFields.length) {
        this.$message.info('没有检测到改动')
        this.metaEditVisible = false
        return
      }
      const today = new Date().toISOString().slice(0, 10)
      const labels = plan.changedFields.map(k => FIELD_LABELS[k] || k).join('、')
      const next = {
        ...base,
        ...plan.accepted,
        changelog: (base.changelog || []).concat([{
          version: base.version,
          date: today,
          note: `原地修改描述域（${labels}）：${this.metaEditForm.reason.trim()}`,
          metaEdit: true
        }])
      }
      this.$set(this.versions, idx, next)
      this.currentVersion = next
      this.persist()
      this.metaEditVisible = false
      this.$message.success('已保存，版本号与指纹不变，变更记录已留痕')
    },

    publishVersion(v) {
      this.doPublish(v)
    },

    retireVersion(v) {
      if (!v) return
      this.impactTargetCode = v.versionCode
      this.impactTargetVersion = v.version
      this.impactDialogVisible = true
    },
    async confirmRetire() {
      const code = this.impactTargetCode
      const idx = this.versions.findIndex(x => x.versionCode === code)
      if (idx < 0) return
      try {
        const next = await retireFormulaVersion(code, this.impactReason || '')
        this.$set(this.versions, idx, next)
        this.syncFamilyStatus(next.familyCode)
        if (this.currentVersion && this.currentVersion.versionCode === next.versionCode) this.currentVersion = { ...next }
        this.impactDialogVisible = false
        this.$message.success(code + ' 已停用')
      } catch (e) {
        const msg = (e && e.response && e.response.data && e.response.data.message) || e.message || '停用失败'
        this.$message.error(msg)
      }
    },

    async restoreVersion(v) {
      try {
        await this.$confirm(`恢复后该版本重新参与新任务解析，历史快照不变。确认恢复？`, `恢复发布 · ${v.versionCode}`, { type: 'warning', confirmButtonText: '确认恢复' })
      } catch (e) { return }
      try {
        const next = await restoreFormulaVersion(v.versionCode)
        const idx = this.versions.findIndex(x => x.versionCode === v.versionCode)
        if (idx > -1) this.$set(this.versions, idx, next)
        this.syncFamilyStatus(next.familyCode)
        if (this.currentVersion && this.currentVersion.versionCode === next.versionCode) this.currentVersion = { ...next }
        this.$message.success(v.versionCode + ' 已恢复发布')
      } catch (e) {
        const msg = (e && e.response && e.response.data && e.response.data.message) || e.message || '恢复失败'
        this.$message.error(msg)
      }
    },

    syncFamilyStatus(familyCode) {
      const fam = this.families.find(f => f.familyCode === familyCode)
      if (!fam) return
      const vs = this.versions.filter(v => v.familyCode === familyCode)
      fam.familyStatus = vs.some(v => v.status === 'published')
        ? `已发布`
        : (vs.some(v => v.status === 'draft') ? `草稿` : `已停用`)
    },

    /* ---------------- 发布（元维护者直发，无审批流） ---------------- */
    async doPublish(row) {
      const gate = runGate(row, this.families, this.versions)
      if (gate.blockers.length) {
        this.$message.error('发布被阻断：' + gate.blockers[0])
        return
      }
      const tip = gate.warns.length
        ? `<div style="line-height:1.9">以下提示项将随发布写入变更记录，确认继续？<ul style="margin:8px 0 0 18px; color:#b88230">${gate.warns.map(w => '<li>' + w + '</li>').join('')}</ul></div>`
        : '确认发布？发布后版本不可变，要改须新建草稿。'
      try {
        await this.$confirm(tip, '发布确认 · ' + row.versionCode, {
          confirmButtonText: '确认发布',
          cancelButtonText: '取消',
          dangerouslyUseHTMLString: true,
          type: 'warning'
        })
      } catch (e) {
        return
      }
      try {
        const next = await publishFormulaVersion(row.versionCode)
        const idx = this.versions.findIndex(v => v.versionCode === row.versionCode)
        if (idx > -1) this.$set(this.versions, idx, next)
        this.syncFamilyStatus(next.familyCode)
        if (this.currentVersion && this.currentVersion.versionCode === next.versionCode) {
          this.currentVersion = { ...next }
        }
        if (this.verFamily && this.verFamily.familyCode === next.familyCode && this.verEditorVisible) {
          this.verEditorVisible = false
        }
        this.$message.success(row.versionCode + ' 已发布（发布后不可编辑）')
      } catch (e) {
        const msg = (e && e.response && e.response.data && e.response.data.message) || e.message || '发布失败'
        this.$message.error(msg)
      }
    }
  }
}
</script>

<style scoped>
.unit-override-block {
  padding: 10px 12px;
  margin-bottom: 12px;
  background: #f7fafd;
  border: 1px solid #d9e6f5;
  border-radius: 8px;
}
.uo-title { font-size: 12px; font-weight: 600; color: #2b3d55; margin-bottom: 4px; }
.uo-hint { font-size: 11px; color: #7a8ba0; line-height: 1.5; margin-bottom: 8px; }
.uo-row { display: flex; align-items: center; gap: 10px; margin-bottom: 6px; }
.uo-symbol { background: #eef3fa; padding: 1px 6px; border-radius: 4px; font-size: 11px; color: #2b5fad; min-width: 34px; text-align: center; }
.uo-name { font-size: 12px; color: #3d5270; min-width: 90px; }
.uo-declared { font-size: 11px; color: #8a99ad; min-width: 90px; }
.calc-chip { display: inline-block; margin-left: 8px; padding: 0 6px; background: #eef7ee; color: #2b7a3d; border: 1px solid #c3e2c8; border-radius: 8px; font-size: 10px; line-height: 16px; }
.expr-helper { margin-top: 6px; padding: 8px 10px; background: #f7fafd; border: 1px solid #d9e6f5; border-radius: 6px; }
.eh-row { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-bottom: 4px; }
.eh-row:last-child { margin-bottom: 0; }
.eh-label { font-size: 11px; color: #7a8ba0; min-width: 30px; }
.eh-chip { display: inline-block; padding: 1px 8px; background: #eef3fa; border: 1px solid #c9dcf2; border-radius: 10px; font-size: 11px; color: #2b5fad; cursor: pointer; line-height: 18px; }
.eh-chip:hover { background: #dce8f7; }
.eh-chip.eh-op { background: #f0f2f5; border-color: #d5dae2; color: #47566b; min-width: 26px; text-align: center; }
.eh-empty { font-size: 11px; color: #9aa7b8; }
.eh-check { font-size: 11px; margin-top: 2px; }
.eh-check.is-ok { color: #2b7a3d; }
.eh-check.is-bad { color: #c0392b; }

.calc-hint { font-size: 11px; color: #7a8ba0; line-height: 1.5; margin-top: 4px; }

.uo-chip { display: inline-block; margin-left: 6px; padding: 0 6px; background: #fff4e0; color: #b07a1a; border: 1px solid #f0d9a8; border-radius: 8px; font-size: 10px; line-height: 16px; }

.obj-tabs { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.obj-tabs ::v-deep .el-tabs__header { margin-bottom: 8px; flex-shrink: 0; }
.obj-tabs ::v-deep .el-tabs__item { font-size: 13px; }
.obj-tabs ::v-deep .el-tabs__content { flex: 1; min-height: 0; overflow: auto; }
.obj-tabs ::v-deep .el-tab-pane { height: 100%; }
/* 非对象类型工作区（公式族详情/空态/缺口）保持整块滚动 */
.catalog-right > * { flex-shrink: 0; }
.catalog-right > .object-type-panel { flex-shrink: 1; }
.catalog-right > .empty-state, .catalog-right > .placeholder-panel, .catalog-right > .family-panel { flex: 1; min-height: 0; overflow: auto; }
.obj-stat.is-active { border-color: #2b5fad; background: #eef3fa; }
.obj-stat.is-active b { color: #2b5fad; }

.formula-library-v2-page .is-clickable-rows .el-table__row {
  cursor: pointer;
}

.formula-library-v2-page {
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin: 0 0 10px;
  padding: 0 0 10px;
  border-bottom: 1px solid #edf1f7;
  flex-shrink: 0;
}
.page-title {
  font-size: 18px;
  font-weight: 600;
  color: var(--text-primary);
  margin: 0;
  display: flex;
  align-items: center;
  gap: 6px;
}
.page-title i { color: var(--primary); }
.page-desc { font-size: 12px; color: var(--text-muted); margin: 6px 0 0; line-height: 1.5; }

/* 概览条 */
.overview-bar {
  display: flex;
  width: 100%;
  margin-bottom: 10px;
  flex-shrink: 0;
  overflow-x: auto;
}
.overview-items {
  display: flex;
  align-items: center;
  width: 100%;
  padding: 8px 8px;
  background: #fbfcfe;
  border: 1px solid #edf1f7;
  border-radius: 8px;
}
.overview-items .ov-item {
  flex: 1 1 0;
  min-width: 74px;
}
.ov-item {
  min-width: 74px;
  padding: 0 10px;
  text-align: center;
  border-right: 1px solid #f0f3f8;
}
.ov-item.is-clickable { cursor: pointer; border-radius: 6px; transition: background .15s; }
.ov-item {
  appearance: none;
  border: 0;
  background: transparent;
  font: inherit;
  color: inherit;
  cursor: default;
}
.ov-item.is-clickable:hover { background: #f0f7ff; }
.ov-item.is-clickable.is-active {
  background: #eaf3ff;
  box-shadow: inset 0 0 0 1px #bcd8ff;
}
.processing-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: -2px 0 10px;
  padding: 8px 12px;
  border: 1px solid #d8e7ff;
  border-radius: 7px;
  background: #f5f9ff;
  flex-shrink: 0;
}
.processing-title {
  font-size: 12px;
  font-weight: 600;
  color: #245b9c;
}
.processing-title i { margin-right: 4px; }
.processing-hint { flex: 1; min-width: 0; font-size: 11px; color: #71839a; }
.tree-status {
  flex-shrink: 0;
  padding: 0 5px;
  border-radius: 4px;
  font-size: 10px;
  line-height: 17px;
  border: 1px solid;
}
.tree-status.is-warn { color: #a36a0c; border-color: #f3d7a3; background: #fff8ea; }
.tree-status.is-danger { color: #c53030; border-color: #f5c4be; background: #fff4f2; }
.tree-status.is-info { color: #64748b; border-color: #dbe3ed; background: #f8fafc; }
.ov-divider { width: 1px; height: 22px; background: #e6ebf2; margin: 0 6px; }
.ov-num { font-size: 18px; font-weight: 700; line-height: 1.2; color: var(--text-primary); }
.ov-item.is-ok .ov-num { color: #67c23a; }
.ov-item.is-warn .ov-num { color: #e6a23c; }
.ov-item.is-danger .ov-num { color: #f56c6c; }
.ov-item.is-muted .ov-num { color: #909399; }
.ov-label { font-size: 11px; color: var(--text-muted); margin-top: 1px; }

/* 目录树 */
.view-body.catalog-body {
  display: flex;
  align-items: stretch;
  gap: 12px;
  flex: 1;
  min-height: 0;
}
.catalog-left {
  width: 268px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: #fff;
  border: 1px solid #e6ebf2;
  border-radius: 6px;
}
.pane-title {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 9px 12px;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary);
  border-bottom: 1px solid #f0f3f8;
  flex-shrink: 0;
}
.pane-title i { color: var(--primary); }
.pane-title-sub { margin-left: auto; font-size: 11px; font-weight: 400; color: var(--text-muted); }
.catalog-add { padding: 0 2px !important; font-size: 12px; }
.catalog-search { padding: 8px 10px 4px; flex-shrink: 0; }
.tree-add-object { width: 22px; height: 22px; padding: 0 !important; margin-left: auto; font-size: 12px; line-height: 22px; }
.tree-scroll { flex: 1; min-height: 0; overflow: auto; padding: 2px 6px 10px; }
.tree-node { display: flex; align-items: center; gap: 5px; width: 100%; min-width: 0; line-height: 28px; }
.tree-icon { width: 14px; font-size: 13px; text-align: center; color: #7aa7e8; flex-shrink: 0; }
.tree-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; }
.tree-label.is-indicator { font-weight: 500; }
.tree-tag { font-size: 11px; color: #94a3b8; }
.tree-unit { font-size: 11px; color: #a8b6c9; font-family: 'Exo 2', monospace; }

.catalog-right {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  background: #fff;
  border: 1px solid #e6ebf2;
  border-radius: 6px;
  padding: 0 0 12px;
}


@media (max-width: 900px) {
  .view-body.catalog-body {
    flex-direction: column;
  }
  .catalog-left {
    width: 100%;
    max-height: 40vh;
  }
  .catalog-right {
    flex: none;
  }
}/* 空状态 */
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100%;
  color: var(--text-muted);
}
.empty-state i { font-size: 42px; color: #c8d3e1; margin-bottom: 10px; }
.empty-state p { font-size: 14px; margin: 0 0 4px; color: #64748b; }
.empty-state span { font-size: 12px; }

/* 缺口虚位 */
.placeholder-panel { padding: 18px 20px; }
.ph-head { display: flex; align-items: center; gap: 9px; margin-bottom: 14px; }
.ph-title { font-size: 16px; font-weight: 600; color: #1e293b; }
.ph-unit { font-size: 12px; color: #94a3b8; font-family: 'Exo 2', monospace; }
.ph-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1px; background: #edf1f7; border: 1px solid #edf1f7; border-radius: 8px; overflow: hidden; }
.ph-field { padding: 9px 12px; background: #fff; }
.ph-field.is-wide { grid-column: 1 / -1; }
.ph-field label { display: block; font-size: 11px; color: #94a3b8; margin-bottom: 4px; }
.ph-field span { font-size: 13px; color: #334155; }
.ph-note {
  display: flex; gap: 7px; align-items: flex-start;
  margin: 14px 0; padding: 10px 12px;
  font-size: 12px; line-height: 1.6; color: #b88230;
  background: #fffaf0; border: 1px solid #f5e2c0; border-radius: 7px;
}
.mono { font-family: 'Exo 2', monospace; font-size: 12px; color: #475569; word-break: break-all; }

/* 对象类型总览 */
.object-type-panel {
  padding: 12px 18px 0;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.obj-hero { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 16px 18px; border: 1px solid #d9e9ff; border-radius: 10px; background: linear-gradient(135deg, #f0f7ff, #fbfdff); }
.obj-hero-main { display: flex; align-items: center; gap: 12px; min-width: 0; }
.obj-icon { width: 38px; height: 38px; display: flex; align-items: center; justify-content: center; border-radius: 9px; color: #0067FE; background: #fff; box-shadow: 0 2px 6px rgba(0,103,254,.12); }
.obj-name { font-size: 17px; font-weight: 700; color: #1e293b; }
.obj-code { margin-top: 4px; font-family: 'Exo 2', monospace; font-size: 12px; color: #7c8ca3; }
.obj-hero-ops { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.obj-stat-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin-top: 12px; }
.obj-stat-grid > div { padding: 10px 12px; border: 1px solid #edf1f7; border-radius: 7px; background: #fbfcfe; }
.obj-stat-grid b { display: block; font-size: 19px; color: #0067FE; }
.obj-stat-grid span { font-size: 11px; color: #94a3b8; }
.obj-table-main { display: block; font-size: 12px; font-weight: 600; color: #334155; }
.obj-table-code { display: block; margin-top: 2px; font-family: 'Exo 2', monospace; font-size: 11px; color: #7c8ca3; }
.obj-field-chip { display: inline-block; margin: 2px 5px 2px 0; padding: 1px 6px; border: 1px solid #e2e8f0; border-radius: 4px; font-size: 11px; color: #64748b; background: #fff; }
.obj-field-chip code { color: #0067FE; }
.obj-section .panel-section-title .el-button { margin-left: auto; }
.obj-section-foot { margin-top: 7px; padding: 7px 10px; border-radius: 5px; background: #f8fafc; font-size: 11px; color: #94a3b8; }
.object-inherit-tip { display: flex; align-items: flex-start; gap: 7px; padding: 10px 12px; border: 1px solid #d9e9ff; border-radius: 7px; background: #f5f9ff; font-size: 12px; line-height: 1.6; color: #52637a; }
.object-inherit-tip i { color: #0067FE; margin-top: 2px; }
.object-advanced-toggle { margin: 2px 0 8px; text-align: center; }
.object-advanced-box { padding: 12px 12px 2px; border: 1px solid #edf1f7; border-radius: 7px; background: #fbfcfe; }
.obj-node-list { display: flex; flex-direction: column; gap: 6px; }
.obj-node-item { display: flex; align-items: center; gap: 8px; padding: 9px 11px; border: 1px solid #edf1f7; border-radius: 6px; background: #fbfcfe; font-size: 12px; color: #475569; }
.obj-node-item > i { color: #7aa7e8; }
.obj-node-item > span { flex: 1; }

/* 公式族面板 */
.family-panel { padding: 16px 18px 0; }
.fam-hero {
  padding: 16px 18px;
  border-radius: 10px;
  background: linear-gradient(135deg, #f0f7ff 0%, #f8fbff 62%, #eef6ff 100%);
  border: 1px solid #d9e9ff;
}
.fam-hero-top { display: flex; align-items: flex-start; gap: 11px; }
.fam-icon {
  width: 36px; height: 36px; flex: 0 0 36px;
  display: flex; align-items: center; justify-content: center;
  border-radius: 9px; background: #fff; color: #0067FE;
  box-shadow: 0 2px 6px rgba(0, 103, 254, .12);
}
.fam-icon i { font-size: 20px; }
.fam-heading { flex: 1; min-width: 0; }
.fam-name { font-size: 16px; font-weight: 600; color: #1e293b; }
.fam-code { margin-top: 3px; font-family: 'Exo 2', monospace; font-size: 12px; color: #7c8ca3; }
.fam-hero-tags { display: flex; gap: 6px; flex-shrink: 0; }
.fam-meaning { margin-top: 12px; font-size: 13px; line-height: 1.7; color: #475569; }
.fam-meta-row {
  display: flex; flex-wrap: wrap; gap: 14px;
  margin-top: 12px; padding-top: 11px;
  border-top: 1px solid rgba(0, 103, 254, .1);
  font-size: 12px; color: #52637a;
}
.fam-meta-row i { color: #7aa7e8; margin-right: 3px; }

.panel-section { margin-top: 20px; }
.panel-section-title {
  display: flex; align-items: center; gap: 7px;
  margin-bottom: 11px;
  font-size: 14px; font-weight: 600; color: #334155;
}
.panel-section-title i { color: #0067FE; }
.panel-section-hint { margin-left: auto; font-size: 11px; font-weight: 400; color: #94a3b8; }
.pv-ver {
  padding: 0 6px; border-radius: 8px; background: #eef4ff;
  font-size: 11px; font-weight: 500; color: #0067FE;
}

/* 版本时间轴 */
.timeline { display: flex; flex-direction: column; gap: 8px; }
.tl-item {
  position: relative;
  display: flex; gap: 10px;
  padding: 10px 12px 10px 14px;
  border: 1px solid #edf1f7; border-radius: 8px;
  background: #fbfcfe;
  cursor: pointer;
  transition: all .15s;
}
.tl-item:hover { border-color: #a9d0ff; background: #f7fbff; }
.tl-item.is-active { border-color: #0067FE; background: #f0f7ff; box-shadow: 0 2px 8px rgba(0, 103, 254, .08); }
.tl-item.is-retired { opacity: .82; }
.tl-dot {
  width: 8px; height: 8px; margin-top: 6px; flex: 0 0 8px;
  border-radius: 50%; background: #c8d3e1;
}
.tl-item.is-published .tl-dot { background: #67c23a; box-shadow: 0 0 0 3px rgba(103, 194, 58, .16); }
.tl-item.is-reviewing .tl-dot { background: #e6a23c; box-shadow: 0 0 0 3px rgba(230, 162, 60, .16); }
.tl-item.is-draft .tl-dot { background: #909399; box-shadow: 0 0 0 3px rgba(144, 147, 153, .16); }
.tl-item.is-retired .tl-dot { background: #c0c4cc; }
.tl-body { flex: 1; min-width: 0; }
.tl-head { display: flex; align-items: center; gap: 8px; }
.tl-ver { font-family: 'Exo 2', monospace; font-size: 13px; font-weight: 700; color: #1e293b; }
.tl-grain { font-size: 11px; color: #94a3b8; }
.tl-lock { margin-left: auto; font-size: 11px; color: #94a3b8; }
.tl-formula {
  display: inline-block; margin-top: 6px;
  padding: 2px 8px; border-radius: 4px;
  background: #fff5e6; border: 1px solid #f8e3c0;
  font-family: 'Courier New', monospace; font-size: 13px; font-weight: 700; color: #b88230;
}
.tl-range { margin-top: 6px; font-size: 11px; color: #94a3b8; }
.tl-sep { margin: 0 5px; }

/* 版本详情 */
.pv-formula-box { padding: 12px 14px; background: #f8fafc; border: 1px solid #edf1f7; border-radius: 8px; margin-bottom: 10px; }
.pv-formula-row { display: flex; align-items: baseline; gap: 12px; flex-wrap: wrap; }
.pv-expr { font-family: 'Courier New', monospace; font-size: 16px; font-weight: 700; color: #0f172a; }
.pv-eq { color: #94a3b8; }
.pv-out { font-family: 'Exo 2', monospace; font-size: 14px; font-weight: 700; color: #0067FE; }
.pv-formula-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 9px; padding-top: 9px; border-top: 1px dashed #e2e8f0; }
.pv-mode { padding: 1px 8px; border: 1px solid; border-radius: 10px; font-size: 11px; }
.pv-round { font-size: 11px; color: #94a3b8; }

.contract-table { margin-bottom: 4px; }
.sym { font-family: 'Courier New', monospace; font-size: 13px; font-weight: 700; color: #E6A23C; }
.unit-text { font-family: 'Exo 2', monospace; font-size: 12px; color: #64748b; }
.src { font-family: 'Exo 2', monospace; font-size: 12px; color: #475569; }
.req { font-size: 11px; color: #f56c6c; }
.opt { font-size: 11px; color: #94a3b8; cursor: help; }

/* 引用块 */
.ref-block { margin-top: 16px; }
.ref-block-title { display: flex; align-items: center; gap: 6px; margin-bottom: 8px; font-size: 13px; font-weight: 600; color: #475569; }
.ref-block-title i { color: #7aa7e8; }
.ref-item, .factor-item, .std-item, .log-item {
  display: flex; align-items: center; gap: 9px;
  padding: 7px 11px; margin-bottom: 6px;
  border: 1px solid #edf1f7; border-radius: 6px; background: #fbfcfe;
}
.ref-item.is-missing { background: #fffaf0; border-color: #f5e2c0; }
.ref-code { font-family: 'Exo 2', monospace; font-size: 12px; color: #0067FE; }
.ref-note { flex: 1; min-width: 0; font-size: 12px; color: #64748b; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ref-block-note {
  margin-top: 6px; padding: 8px 11px;
  font-size: 12px; line-height: 1.6; color: #52637a;
  background: #f8fafc; border-left: 3px solid #a8c7fa; border-radius: 0 6px 6px 0;
}
.std-item.is-unverified { background: #fffaf0; border-color: #f5e2c0; }
.std-code { font-size: 12px; color: #0067FE; white-space: nowrap; }
.std-clause { flex: 1; font-size: 12px; color: #64748b; }
.std-version { padding: 0 5px; border-radius: 3px; background: #eef4ff; font-size: 11px; color: #0067FE; }
.std-formula-code { font-family: 'Exo 2', monospace; font-size: 12px; color: #475569; }

.check-ok { display: flex; align-items: center; gap: 7px; padding: 9px 11px; font-size: 12px; color: #52a338; background: #f6fdf2; border: 1px solid #d9f0c8; border-radius: 6px; }
.check-issues { display: flex; flex-direction: column; gap: 6px; }
.check-issue { display: flex; align-items: flex-start; gap: 7px; padding: 8px 11px; font-size: 12px; line-height: 1.6; border-radius: 6px; }
.check-issue.is-error { color: #c53030; background: #fff2f0; border: 1px solid #ffd8d2; }
.check-issue.is-warn { color: #b88230; background: #fffaf0; border: 1px solid #f5e2c0; }

/* 样例试算（设计版校验演示） */
.trial-grid { display: flex; flex-direction: column; gap: 6px; }
.trial-row { display: flex; align-items: center; gap: 8px; }
.trial-row.is-derived { opacity: .75; }
.trial-row.is-derived .trial-derived { font-size: 11px; color: #7a8ba0; font-family: monospace; flex: 1; margin-right: auto; }
.trial-symbol { font-family: 'Exo 2', monospace; font-size: 12px; color: #0b4fb3; min-width: 56px; }
.trial-name { flex: 1 1 40%; min-width: 0; font-size: 12px; color: #52637a; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.trial-input { width: 140px; }
.trial-unit { font-size: 12px; color: #94a3b8; min-width: 40px; }
.trial-empty { font-size: 12px; color: #94a3b8; }
.trial-actions { display: flex; align-items: center; gap: 8px; margin-top: 8px; }
.trial-result { font-size: 12px; }
.trial-result.is-ok { color: #2e8b57; }
.trial-result.is-ok strong { font-family: 'Exo 2', monospace; font-size: 14px; }
.trial-result.is-error { color: #c53030; }

.log-ver { font-family: 'Exo 2', monospace; font-size: 12px; color: #334155; width: 60px; }
.log-date { font-size: 11px; color: #94a3b8; width: 80px; }
.log-note { flex: 1; font-size: 12px; color: #52637a; }

.digest-bar {
  display: flex; align-items: center; gap: 8px;
  margin-top: 18px; padding: 9px 12px;
  font-size: 11px; color: #94a3b8;
  background: #f8fafc; border-radius: 6px;
}
.digest-label { color: #64748b; }
.digest-val { font-family: 'Exo 2', monospace; color: #475569; }
.digest-hint { margin-left: auto; }

/* 表格与弹窗 */
.table-wrapper {
  flex: 1; min-height: 0;
  display: flex; flex-direction: column; overflow: hidden;
  background: #fff; border: 1px solid #e6ebf2; border-radius: 6px;
}
.table-title-bar {
  display: flex; align-items: center; gap: 10px;
  padding: 8px 12px; border-bottom: 1px solid var(--border-color);
  flex-shrink: 0;
}
.table-title-text { font-size: 14px; font-weight: 600; color: var(--text-primary, #0f172a); }
.table-title-count { font-size: 12px; color: var(--text-muted); }
.table-title-actions { display: flex; align-items: center; margin-left: auto; }
.table-scroll { flex: 1; min-height: 0; overflow: auto; padding: 4px 4px 0; }
.code-strong { font-family: 'Exo 2', monospace; font-size: 12px; font-weight: 600; color: #0067FE; }
.code-weak { font-family: 'Exo 2', monospace; font-size: 11px; color: #64748b; }
.ind-name { font-weight: 600; color: var(--text-primary); }
.ind-unit { margin-left: 4px; font-size: 12px; color: var(--text-muted); }
.btn-op { padding: 0 4px; font-size: 12px; }
.impact-dialog-body { padding: 4px 0; }
.impact-stat { display: flex; align-items: baseline; gap: 6px; margin: 14px 0 8px; }
.impact-num { font-size: 22px; font-weight: 700; color: #0067FE; }
.impact-label { font-size: 12px; color: #64748b; }
.impact-list { display: flex; flex-direction: column; gap: 6px; }
.impact-item { padding: 8px 10px; border: 1px solid #edf1f7; border-radius: 6px; background: #fbfcfe; }
.impact-item-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.impact-item-head code { font-family: 'Exo 2', monospace; font-size: 12px; color: #334155; }
.impact-item-meta { margin-top: 4px; font-size: 11px; color: #94a3b8; }
.impact-empty { padding: 16px; text-align: center; font-size: 12px; color: #a8b6c9; }

.ref-block-hint { margin-left: 8px; font-size: 11px; font-weight: 400; color: #94a3b8; }
.zone-hint { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.zone-hint.is-locked { margin-top: 6px; }
.zone-chip { display: inline-flex; align-items: center; gap: 4px; padding: 1px 8px; border-radius: 10px; font-size: 11px; }
.zone-chip.is-ok { color: #3f8f2b; background: rgba(103, 194, 58, .12); }
.zone-chip.is-lock { color: #c45656; background: rgba(245, 108, 108, .1); }
.zone-field { padding: 1px 7px; border: 1px solid #e6ebf2; border-radius: 4px; font-size: 11px; color: #64748b; background: #fff; }
.zone-hint.is-locked .zone-field { color: #a8b6c9; background: #fafbfd; text-decoration: line-through; }
.zone-actions { display: flex; align-items: center; gap: 10px; margin-top: 10px; }
.zone-tip { font-size: 11px; color: #94a3b8; }
.meta-edit-head { display: flex; align-items: center; gap: 8px; }
.meta-ref-list { display: flex; flex-direction: column; gap: 6px; }
.meta-ref-item { display: flex; align-items: center; flex-wrap: wrap; }
.meta-edit-lock { margin-top: 4px; padding: 8px 10px; border-radius: 5px; background: #fff8ec; font-size: 11px; line-height: 1.6; color: #b88230; }

/* 公式族头部的操作按钮 */
.fam-hero-ops { display: flex; align-items: center; gap: 6px; margin-left: auto; flex-shrink: 0; }
.fam-hero-top { flex-wrap: wrap; }
.tl-empty { display: flex; align-items: center; gap: 7px; padding: 14px; border: 1px dashed #d9e2ec; border-radius: 6px; font-size: 12px; color: #94a3b8; }
.tl-ops { margin-left: auto; display: inline-flex; align-items: center; gap: 2px; }
.tl-op { padding: 0 4px !important; }
.tl-op.is-primary { color: #52a338; }
.dd-code { font-family: 'Exo 2', monospace; font-size: 11px; color: #64748b; margin-right: 8px; }
.dd-name { font-size: 12px; }

/* 版本编辑弹窗 */
.ve-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding-bottom: 10px; border-bottom: 1px solid #eef2f7; }
.ve-head-main { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
.ve-fam { font-size: 15px; font-weight: 700; color: #0f172a; }
.ve-code { font-family: 'Exo 2', monospace; font-size: 11px; color: #64748b; }
.ve-head-meta { display: flex; flex-direction: column; align-items: flex-end; gap: 3px; font-size: 11px; }
.ve-base { color: #409eff; }
.ve-base.is-fresh { color: #b88230; }
.ve-status { color: #94a3b8; }
.ve-grid { display: grid; grid-template-columns: minmax(0, 1fr) 268px; gap: 12px; margin-top: 12px; max-height: 62vh; overflow: auto; padding-right: 4px; }
.ve-main { min-width: 0; display: flex; flex-direction: column; gap: 12px; }
.ve-side { display: flex; flex-direction: column; gap: 10px; }
.ve-block { padding: 10px 12px; border: 1px solid #eef2f7; border-radius: 7px; background: #fff; }
.ve-block-title { display: flex; align-items: center; gap: 6px; margin-bottom: 8px; font-size: 12px; font-weight: 600; color: #475569; }
.ve-block-title .el-button { margin-left: auto; }
.ve-hint { font-size: 11px; font-weight: 400; color: #94a3b8; }
.ve-inline-hint { margin-left: 8px; font-size: 11px; color: #94a3b8; }
.ve-empty { font-size: 11px; color: #a8b6c9; padding: 4px 0; }
.bind-hint { font-size: 11px; color: #94a3b8; margin-top: 4px; line-height: 1.5; }

.std-picked-name { font-size: 11px; color: #7a8ba0; max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.ve-ref-readonly { display: flex; align-items: center; gap: 10px; padding: 4px 0; border-bottom: 1px dashed #edf1f7; }
.ve-ref-readonly:last-child { border-bottom: none; }
.ve-ref-readonly .ref-unit { color: #7a8ba0; font-size: 12px; }

.ve-ref-row { display: flex; align-items: center; flex-wrap: wrap; margin-bottom: 6px; }
.ve-expr-input .el-textarea__inner { font-family: 'Exo 2', Consolas, monospace; font-size: 13px; }
.ve-check .check-ok, .ve-check .check-issues { font-size: 11px; }
.ve-check .check-issue { padding: 6px 8px; }
.ci-badge { flex-shrink: 0; padding: 0 4px; border-radius: 3px; font-size: 10px; background: rgba(245, 108, 108, .12); color: #c45656; }
.check-issue.is-warn .ci-badge { background: rgba(230, 162, 60, .14); color: #b88230; }
.ve-digest code { display: block; font-family: 'Exo 2', monospace; font-size: 11px; color: #409eff; word-break: break-all; }
.ve-digest-cmp { display: inline-block; margin-top: 5px; font-size: 11px; }
.ve-digest-cmp.is-changed { color: #e6a23c; }
.ve-digest-cmp.is-same { color: #67c23a; }
.ve-diff { margin-top: 8px; padding-top: 8px; border-top: 1px dashed #eef2f7; }
.ve-diff-title { font-size: 11px; color: #94a3b8; margin-bottom: 5px; }
.ve-diff-none { font-size: 11px; color: #67c23a; }
.ve-diff-chips { display: flex; flex-wrap: wrap; gap: 4px; }
.ve-diff-chip { padding: 1px 7px; border-radius: 3px; font-size: 11px; color: #c45656; background: rgba(245, 108, 108, .1); }
.ve-steps { margin: 0; padding-left: 16px; font-size: 11px; line-height: 1.9; color: #64748b; }
.ph-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 10px; }
.ph-actions-tip { font-size: 11px; color: #94a3b8; }

/* 页头用法引导 */
.fg-steps li { margin-bottom: 7px; }
.fg-chip.is-gap { color: #f56c6c; border-color: #f6c6c6; background: #fff5f5; }
/* 滚动条 */
.tree-scroll::-webkit-scrollbar,
.catalog-right::-webkit-scrollbar,
.table-scroll::-webkit-scrollbar { width: 10px; height: 10px; }
.tree-scroll::-webkit-scrollbar-track,
.catalog-right::-webkit-scrollbar-track,
.table-scroll::-webkit-scrollbar-track { background: #f5f7fa; border-radius: 5px; }
.tree-scroll::-webkit-scrollbar-thumb,
.catalog-right::-webkit-scrollbar-thumb,
.table-scroll::-webkit-scrollbar-thumb { background: #c8d0dc; border-radius: 5px; border: 2px solid #f5f7fa; }
.tree-scroll::-webkit-scrollbar-thumb:hover,
.catalog-right::-webkit-scrollbar-thumb:hover,
.table-scroll::-webkit-scrollbar-thumb:hover { background: #a8b4c4; }
</style>
