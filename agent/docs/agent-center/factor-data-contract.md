# 排放因子数据契约、导入与匹配规范

> 版本：v1.0 ｜ 状态：现行规范
> 适用范围：产品碳足迹、PEF、组织碳核算、北京碳市场、零碳园区、绿色工厂、零碳工厂，以及智慧报告中的因子溯源。
> 关联实现：`agent/src/utils/factorDataContract.js`、`agent/src/utils/factorMatchingService.js`、`EmissionFactorLibrary.vue`、`EnterpriseFactorLibrary.vue`。

## 1. 设计原则

1. **因子库与匹配引擎解耦**：因子库存“有什么因子”，匹配引擎负责“选哪个因子”。
2. **公域与私域分库**：公域因子存 `cfp_factor_databases_v5`，企业实测因子存 `enterprise_measured_factors`，不得互相覆盖。
3. **规则只引用因子，不复制因子值**：规则表保存匹配条件和候选范围，因子值、单位、有效期以因子库为准。
4. **两级匹配键**：`activityId` 用于精确召回，`tags` 用于模糊召回；不能只靠名称包含关系。
5. **有序决策而非加权打分**：先硬过滤，再按企业实测 P-1、企业记忆 P0、来源池、技术/地域/时间代表性排序。
6. **匹配只负责选因子和量纲归一**：不执行排放计算；计算由后续计算引擎完成。
7. **全程留痕**：每次匹配输出候选、排除理由、单位换算、置信度和 Evidence Trace。

## 2. 内部统一因子契约

### 2.1 主键与来源

| 字段 | 类型 | 必填 | 说明 |
|---|---|---:|---|
| factorId | string | 是 | 平台内稳定唯一主键；企业库也必须有 |
| sourceLibraryId | string | 是 | 来源库编码，如 CPCD / IPCC / NATIONAL-GEF / ENTERPRISE |
| sourceVersionId | string | 是 | 来源库版本或快照标识 |
| sourceRecordId | string | 否 | 来源库原始记录 ID |
| sourcePublisher | string | 否 | 发布机构 |
| sourceUrl | string | 否 | 来源链接 |
| license | string | 否 | 授权或使用限制说明 |
| revision | string | 否 | 平台内修订号 |

### 2.2 因子类型与活动标识

| 字段 | 类型 | 必填 | 说明 |
|---|---|---:|---|
| factorKind | enum | 是 | `emission_factor` / `energy_conversion` / `gwp` / `process_parameter` |
| activityId | string | 是 | 跨库精确匹配键，如 `electricity_grid-average_east-china` |
| activityAliases | string[] | 否 | 活动标识别名 |
| name | string | 是 | 因子名称 |
| nameEn | string | 否 | 英文名称 |
| category | string | 是 | 能源 / 原材料 / 资源 / 运输 / 废气 / 废水 / 固废 / 转换系数 |
| tags | string[] | 是 | 模糊召回关键词，建议 3~8 个 |

### 2.3 数值与单位

| 字段 | 类型 | 必填 | 说明 |
|---|---|---:|---|
| factorValue | string/decimal | 是 | 因子数值 |
| factorUnit | string | 是 | 因子单位，如 kgCO₂e/kWh |
| activityUnit | string | 是 | 活动数据单位，如 kWh |
| gasType | string | 是 | CO₂ / CO₂e / CH₄ 等 |

### 2.4 适用条件

| 字段 | 类型 | 必填 | 说明 |
|---|---|---:|---|
| region | string | 是 | 标准地区名 |
| regionCode | string | 否 | 结构化地区编码 |
| regionLevel | string | 否 | national / grid / province / city / site |
| year | string | 是 | 数据年份 |
| referenceYear | string | 否 | 核算参考年 |
| validFrom | date | 否 | 生效日期 |
| validTo | date | 否 | 失效日期 |
| techRoute | string | 否 | 技术路线，如热轧/电炉/转炉 |
| materialOrigin | string | 否 | 原生/再生/混合 |
| systemBoundary | enum | 是 | cradle-to-gate / cradle-to-grave / gate-to-gate / direct-combustion / consumption |
| methodology | string | 否 | 方法学 |
| systemModel | string | 否 | 如 ecoinvent cut-off / APOS |
| allocationMethod | string | 否 | 分配方法 |
| gwpVersion | string | 否 | AR5 / AR6 |
| scenarioCodes | string[] | 是 | 适用场景 |
| standardCodes | string[] | 否 | 适用标准 |

### 2.5 质量与治理

| 字段 | 类型 | 必填 | 说明 |
|---|---|---:|---|
| dataQuality | string | 否 | 实测/统计/文献等 |
| dqr | number | 否 | 1~5 |
| uncertainty | string | 否 | 如 ±5% |
| authoritative | boolean | 否 | 是否官方权威 |
| status | enum | 是 | active / expired / pending / disabled |
| updatedAt | datetime | 否 | 更新时间 |

### 2.6 企业因子扩展字段

| 字段 | 类型 | 必填 | 说明 |
|---|---|---:|---|
| scope | string | 是 | 厂区/工序/设备适用范围 |
| lab | string | 否 | 检测机构 |
| reportNo | string | 是 | 佐证材料编号 |
| testDate | date | 否 | 检测日期 |
| approvalStatus | enum | 是 | pending / approved / rejected |

## 3. 因子类型边界

| factorKind | 用途 | 是否参与阶段5活动匹配 |
|---|---|---|
| emission_factor | 活动数据 × 因子 = 排放量 | 是 |
| energy_conversion | 能源实物量 → 标准煤/热量 | 否 |
| gwp | 温室气体 → CO₂e | 否，由折算步骤调用 |
| process_parameter | 回收率、效率、损耗率、浓度等 | 否，由工艺计算调用 |

企业库中的低位热值、回收率不得直接作为 P-1 排放因子命中。

## 4. 外部数据导入规范

### 4.1 导入流程

```text
选择来源库与版本
→ 上传原始文件
→ 字段映射
→ 暂存
→ 字段标准化
→ 校验
→ 去重/冲突检测
→ 预览
→ 确认入库
→ 记录导入批次
```

### 4.2 标准 CSV 列

```text
因子编码, 活动标识, 因子名称, 英文原名, 类别, 气体口径, 强度口径,
因子值, 因子单位, 活动数据单位, 适用地区, 年份, 质量表征类型,
DQR评分, 不确定度, 匹配关键词, 技术适用条件, 出处, 技术路线,
材料属性, 系统边界, 场景编码, 标准编码, 来源库, 来源版本,
来源记录ID, 授权说明, 生效日期, 失效日期
```

### 4.3 必填与预填

必填：因子名称、活动标识、因子值、因子单位、活动数据单位。
可预填后人工确认：类别、强度口径、匹配关键词、技术路线、材料属性、来源库、来源版本。
禁止由系统臆造：因子值、因子单位、年份、地区、出处、来源记录 ID、授权说明。

### 4.4 校验规则

- `factorId` 库内唯一；为空时按库编码+类别生成。
- `activityId` 必须存在，否则该行不得入库。
- `factorUnit` 分子气体口径与 `gasType` 必须一致。
- 活动单位与因子单位的分母必须可换算。
- 地区必须标准化。
- `validFrom` 不得晚于 `validTo`。
- 重复记录默认跳过；更新需显式选择覆盖或生成新版本。
- 每次导入生成 `batchId`，记录文件、库、版本、成功数、失败数和错误清单。

### 4.5 接入真实数据库的扩展

第一层为当前统一因子记录，适用于国家库、IPCC、DEFRA、EPA 等。
第二层预留 LCA 数据集模型：

```text
factor_library
└── factor_library_version
    └── dataset / unit_process
        ├── flow
        ├── reference_product
        └── factor_record
```

外部库接入应通过字段映射适配，不应为每个库单独编写匹配分支。

## 5. 因子匹配规范

### 5.1 输入

```text
活动名称、活动标识、数量、单位、实际生产地、核算年份、
技术路线、材料属性、场景、标准、系统边界、气体口径、企业标识
```

### 5.2 执行顺序

1. 锁定场景、标准、系统边界和气体口径。
2. 读取企业因子库和已启用公域因子库。
3. 企业实测因子 P-1：必须有效、已审核、在适用范围内、凭证存在。
4. 企业映射记忆 P0：校验所引用因子仍存在且值未变化。
5. 公域候选召回：`activityId` 精确 → `tags` 模糊 → 名称模糊。
6. 硬过滤：单位、气体口径、地区、年份、技术路线、材料属性、系统边界、有效期。
7. 排序：来源池 → 技术代表性 → 地理代表性 → 时间代表性。
8. 单位归一。
9. 反操纵审计。
10. 输出候选、排除理由、置信度、Trace。
11. 低置信度或冲突转人工确认。

### 5.3 优先级

```text
企业实测 P-1
→ 企业映射记忆 P0
→ 权威公域来源池
→ 区域/国家公域因子
→ 通用缺省因子
```

### 5.4 输出契约

```json
{
  "traceId": "",
  "matchLevel": "exact|fuzzy",
  "selected": {
    "factorId": "",
    "factorName": "",
    "factorValue": "",
    "factorUnit": "",
    "sourcePool": "",
    "dbName": "",
    "confidence": 0
  },
  "unitConversion": {},
  "candidates": [],
  "antiManipulation": {},
  "decisionChain": ""
}
```

## 6. 验收用例

| 用例 | 预期 |
|---|---|
| 市电，华东，有有效企业电力实测因子 | 命中企业 P-1，`matchLevel=exact` |
| 市电，企业电力因子过期 | 不回退演示种子，进入公域因子库 |
| 光伏电 | 命中 `electricity_generation_pv`，不得命中市电 |
| 天然气燃烧 | 命中燃烧因子，不得命中低位热值 |
| 天然气生产 | 命中上游生产因子，不得命中燃烧因子 |
| 热轧钢棒 | 命中热轧钢因子 |
| 再生钢 | 优先命中再生钢因子 |
| 企业记忆引用已删除因子 | 记忆不得直接命中 |
| 单位 t 与 kg 不一致 | 自动归一或明确报错 |
| 活动数据缺值 | 不匹配因子，进入未命中清单 |

## 7. 当前实现边界

- 前端原型使用 localStorage，生产环境应替换为后端因子库、记忆库和 Trace 服务。
- 当前已支持企业库持久化、公域库种子持久化、统一契约标准化、双库候选召回、P-1/P0、候选与决策链输出。
- 尚未完成：后端多版本库表、完整 LCA 数据集层、复杂单位体系、浓度折纯、候选池分位审计、人工复核工作流。
- 当前不引入向量检索或机器学习打分；匹配采用确定性规则链。

## 8. 后续演进顺序

1. 将 `factorDataContract.js` 契约落到后端表结构。
2. 增加库版本、源记录主键、授权与导入批次表。
3. 将匹配引擎迁到后端统一服务。
4. 接入国家库、IPCC、CPCD、ELCD、ecoinvent。
5. 扩展 LCA 数据集、流、单元过程和参考产品模型。
6. 建立规则矩阵单元测试和回归测试。
