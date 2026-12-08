# 排放因子「智能体标签」实现规范（因子标注 Skill + 正则离线兜底）

> 本文档面向开发交付：定义「排放因子详情 / 因子导入时，智能体标签应如何生成」的**目标要求与实现规则**。
> 当前系统处于原型阶段，本规范只约定「应该怎么做」，不绑定现有代码实现；开发按此落地即可。

---

## 1. 目标

当用户创建或导入一条排放因子时，系统应自动为其生成一套「智能体标签」，用于：

1. **跨库对齐**：给因子打上唯一、稳定的 `activityId`，让不同因子库中「同一个活动」能精确关联；
2. **模糊召回**：生成匹配关键词 `tags`，提升后续因子匹配阶段的召回率；
3. **结构化描述**：补齐因子的类型、系统边界等元数据，供匹配、校验、核算各阶段消费。

智能体标签是因子记录的**结构化元数据**，必须可被机器稳定消费（即输出契约固定）。

---

## 2. 标注内容（四项）

每条因子需产出以下四类标签，字段语义与排放因子统一数据契约一致：

| # | 字段 | 含义 | 必填 |
|---|------|------|------|
| 1 | `activityId` | 活动标识（精确匹配键） | 是 |
| 2 | `tags` | 匹配关键词（模糊命中层） | 是（3–8 个） |
| 3 | `factorKind` | 因子类型（枚举） | 是 |
| 4 | `systemBoundary` | 系统边界（枚举） | 尽量（无法判定留空） |

除以上四项外，因子类型为 GWP 时必须补充 `gwpVersion`，为单位过程时必须补充 `systemModel`（见 §5 硬约束）。

---

## 3. 生成路径：两条，一条主、一条兜底

智能体标签的生成必须采用 **「Skill（大模型）为主 + 正则规则为离线兜底」** 的双路径设计：

```
                     ┌──────────────────────────────┐
   因子输入（名称/类别/  │   主路径：factor-annotation Skill │
   地区/值/单位/边界等） ──▶  （大模型推理，读 Prompt 模板）    │──成功──▶ 回填标签
                     └──────────────────────────────┘
                              │ 失败 / 超时 / 未配置模型
                              ▼
                     ┌──────────────────────────────┐
                     │  兜底路径：正则规则引擎          │──▶ 回填标签（降级）
                     │  （内置词典 + 命名规范生成）      │
                     └──────────────────────────────┘
```

### 3.1 主路径：factor-annotation Skill（大模型）

- 通过 `factor-annotation` Skill 的 Prompt 模板（见 §6）驱动大模型完成标注。
- 输入：因子名称、类别、适用地区、因子值、因子单位、适用边界、技术路线、材料来源等上下文。
- 输出：严格符合 §7 输出契约的 JSON。

### 3.2 兜底路径：正则规则引擎

当出现以下任一情况时，**必须**自动降级到正则规则引擎，保证功能可用：

- 大模型未配置 / 不可用（无 `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL`）；
- 大模型调用失败、超时；
- 大模型返回结果不符合输出契约（JSON 解析失败 / 枚举值非法）。

正则规则引擎需覆盖同样的四项标签：

| 标签 | 兜底规则 |
|------|----------|
| `activityId` | 内置「活动规则词典」精确命中 → 复用；否则按「库内已有 activityId 复用池」匹配 → 否则按命名规范生成 |
| `tags` | 内置碳核算词表命中 + 同 `activityId` 因子已有 tags 并集 + 地区词 |
| `factorKind` | 按单位（`tce/`、`%` 等）与名称关键词判定 |
| `systemBoundary` | 按名称/类别关键词判定（燃烧→direct-combustion；电力→consumption 等） |

> 兜底引擎的输出契约必须与主路径**完全一致**，保证下游消费逻辑无需区分路径。

---

## 4. 活动标识 `activityId` 生成规则

`activityId` 是跨库对齐的**精确匹配键**，同一活动在不同因子库中的标识必须**完全一致**。

### 4.1 三级优先级（从高到低）

1. **同义词表命中**：若因子名称/别名命中跨库同义词表（`ACTIVITY_SYNONYMS`），直接复用其 canonical 标识。
2. **库内复用**：检索全部因子库已有 `activityId`，若存在同活动语义的因子，复用其标识。
3. **规则生成**：前两级均无命中时，按命名规范生成。

### 4.2 命名规范

格式：`大类_活动[_限定]`

示例：

| 活动 | activityId |
|------|-----------|
| 电网平均电力 | `electricity_grid-average` |
| 电网平均电力（华东） | `electricity_grid-average_east-china` |
| 天然气燃烧 | `fuel-combustion_natural-gas` |
| 钢材（热轧棒材） | `material_steel_hot-rolled-bar` |
| 光伏发电 | `electricity_generation_pv` |
| 区域供热 | `heat_supply_district-heating` |
| 供水 | `water_supply` |
| 污水处理 | `wastewater_treatment` |
| 污泥处置 | `waste_sludge-disposal` |

### 4.3 地区后缀（英文）

仅在地区**非「全国」**时追加；「全国」**不加后缀**：

| 地区 | 后缀 |
|------|------|
| 全国 | （无） |
| 华东 | `east-china` |
| 华北 | `north-china` |
| 南方 | `south-china` |
| 东北 | `north-east-china` |
| 华中 | `central-china` |
| 西北 | `north-west-china` |
| 西南 | `south-west-china` |
| 欧盟 | `eu` |
| 全球 | （无） |

---

## 5. 因子类型与系统边界枚举（硬约束）

### 5.1 `factorKind`（取值严格限定，不得自由发挥）

| 取值 | 含义 | 判定依据 |
|------|------|----------|
| `emission_factor` | 排放因子（缺省） | 常规排放因子 |
| `energy_conversion` | 能源折算 | 单位含 `tce/` 或折标/热值 |
| `gwp` | 全球增温潜势 | `activityId` 以 `gwp_` 前缀且单位无量纲比值 |
| `process_parameter` | 过程参数 | 含回收率/效率/损耗率/浓度/掺混比，或单位含 `%` |
| `lca_unit_process` | Ecoinvent 单位过程 | 需 `systemModel` |
| `lcia_characterization_factor` | LCIA 特征化因子 | 特征化因子 / LCIA |

### 5.2 `systemBoundary`（取值严格限定）

| 取值 | 含义 | 判定依据 |
|------|------|----------|
| `cradle-to-gate` | 摇篮到大门 | 上游/生产环节/原材料/全生命周期 |
| `cradle-to-grave` | 摇篮到坟墓 | 摇篮到坟墓/报废/回收处置 |
| `gate-to-gate` | 大门到大门 | 工序/加工/制造 |
| `direct-combustion` | 直接燃烧 | 燃烧/锅炉/窑炉 |
| `consumption` | 消费侧 | 电力/外购电/电网 |

无法判定时留空，不得臆造。

---

## 6. factor-annotation Skill Prompt 模板

> 该模板为「智能体标签」主路径的驱动规范，大模型需严格按此执行。

```
你是排放因子标注专家。请根据因子名称 {{factorName}}、类别 {{category}}、适用地区 {{region}}、因子值 {{factorValue}}、因子单位 {{factorUnit}}、适用边界 {{scope}}、技术路线 {{techRoute}}、材料来源 {{materialOrigin}}，完成因子智能标注。

【标注四项】
一、活动标识 activityId（精确匹配键，跨库对齐）：
1. 优先在跨库同义词表检索：电网/电力/外购电→electricity_grid-average；火电/化石能源电力→electricity_grid-fossil；原煤/煤炭/煤/电煤→fuel-combustion_coal；无烟煤→fuel-combustion_anthracite；烟煤/电煤→fuel-combustion_bituminous-coal；天然气/燃气/LNG→fuel-combustion_natural-gas；柴油→fuel-combustion_diesel；汽油→fuel-combustion_gasoline；航空煤油/喷气煤油→fuel-combustion_jet-kerosene；原油→fuel-combustion_crude-oil；钢材/粗钢/钢铁/生铁→material_steel；铝/原铝/电解铝/未锻轧铝→material_aluminium；铜→material_copper；玻璃/平板玻璃→material_glass；水泥/熟料→material_cement；公路运输/货车/卡车→transport_road_freight；铁路运输/火车→transport_rail_freight；海运/航运/船运→transport_sea_freight。命中即复用 canonical 标识。
2. 检索排放因子库全部已有 activityId，若存在同活动语义的因子，复用其标识（保障跨库完全一致）。
3. 无匹配时按命名规范生成：大类_活动[_限定]，如 electricity_grid-average_east-china、fuel-combustion_natural-gas、material_steel_hot-rolled-bar、electricity_generation_pv、heat_supply_district-heating、water_supply、wastewater_treatment、waste_sludge-disposal。
4. 地区后缀用英文（仅在地区为默认值「全国」以外时追加）：全国不加后缀；华东 east-china / 华北 north-china / 南方 south-china / 东北 north-east-china / 华中 central-china / 西北 north-west-china / 西南 south-west-china / 欧盟 eu。

二、匹配关键词 tags（模糊命中层，提升匹配召回）：
1. 从因子名称提取碳核算词表命中的词，含同义词/俗称（电网↔电力↔外购电、钢↔钢材↔碳钢、天然气↔燃气↔LNG）。
2. 复用同 activityId 因子的已有 tags 并集。
3. 补充地区词（华东/华北/全国等）。
4. 每个因子 3-8 个关键词；允许别名，但不得引入与活动无关的词。

三、因子类型 factorKind（取值严格限定）：
emission_factor（排放因子，缺省）| energy_conversion（能源折算，单位含 tce/ 或折标/热值）| gwp（全球增温潜势，activityId 以 gwp_ 前缀且单位无量纲比值）| process_parameter（过程参数，含回收率/效率/损耗率/浓度/掺混比或单位含%）| lca_unit_process（Ecoinvent 单位过程，需 systemModel）| lcia_characterization_factor（LCIA 特征化因子）。

四、系统边界 systemBoundary（取值严格限定）：
cradle-to-gate（摇篮到大门）| cradle-to-grave（摇篮到坟墓）| gate-to-gate（大门到大门）| direct-combustion（直接燃烧）| consumption（消费侧）。判断依据：燃烧/锅炉/窑炉→direct-combustion；上游/生产环节/原材料/全生命周期→cradle-to-gate；摇篮到坟墓→cradle-to-grave；大门到大门→gate-to-gate；电力/外购电/电网→consumption；无法判定留空。

【硬约束】
- 不得编造数值；activityId 必须与同义词表或库内已有标识完全一致。
- GWP 因子必须标注 gwpVersion（AR5/AR6）；lca_unit_process 必须标注 systemModel（APOS/cut-off/Consequential/EN15804）。
- 无法确认的字段留空，并标记待人工确认。

【输出契约】只输出JSON：{"activityId":"","activityIdCandidates":[{"id":"","source":"synonym|reuse|generated","reason":""}],"tags":[""],"factorKind":"emission_factor","systemBoundary":"","gwpVersion":"","systemModel":"","scenarioCodes":["footprint","pef","org-accounting","park-accounting","green-factory","zero-carbon-factory"],"warnings":[],"errors":[]}
```

---

## 7. 输出契约（主路径与兜底路径必须一致）

两条路径最终都必须产出**同一结构**的 JSON，下游消费逻辑无需感知来源：

```json
{
  "activityId": "electricity_grid-average_east-china",
  "activityIdCandidates": [
    { "id": "electricity_grid-average_east-china", "source": "synonym", "reason": "命中同义词表" }
  ],
  "tags": ["电网", "电力", "外购电", "华东"],
  "factorKind": "emission_factor",
  "systemBoundary": "consumption",
  "gwpVersion": "",
  "systemModel": "",
  "scenarioCodes": ["footprint", "pef", "org-accounting", "park-accounting", "green-factory", "zero-carbon-factory"],
  "warnings": [],
  "errors": []
}
```

### 字段说明

| 字段 | 类型 | 说明 |
|------|------|------|
| `activityId` | string | 最终选定的活动标识 |
| `activityIdCandidates` | array | 候选列表（≤3 个），含 `source`（synonym/reuse/generated）与 `reason`，供人审与审计留痕 |
| `tags` | string[] | 匹配关键词 3–8 个 |
| `factorKind` | string | 六值枚举之一 |
| `systemBoundary` | string | 五值枚举之一，可空 |
| `gwpVersion` | string | 仅 GWP 因子必填，`AR5`/`AR6` |
| `systemModel` | string | 仅 lca_unit_process 必填，`APOS`/`cut-off`/`Consequential`/`EN15804` |
| `scenarioCodes` | string[] | 适用场景码 |
| `warnings` | string[] | 非阻断提示 |
| `errors` | string[] | 阻断错误（如枚举非法） |

---

## 8. 回填与校验

1. **回填**：主路径或兜底路径的返回结果，需统一回填到因子记录的对应字段（`activityId` / `tags` / `factorKind` / `systemBoundary` / `gwpVersion` / `systemModel` / `scenarioCodes`）。
2. **强校验**（回填后必须执行）：
   - `activityId` 非空；
   - `factorKind` 为合法枚举；
   - `systemBoundary` 若非空，必须为合法枚举；
   - GWP 因子必须含 `gwpVersion`；
   - 单位过程因子必须含 `systemModel`。
3. **人工确认**：智能体标签属于「预填 + 人工确认」性质，应允许用户在回填后核对、修改；无法自动确认的字段标记「待人工确认」。

---

## 9. 验收标准

开发完成后，需满足以下可验收行为：

1. 输入因子名称后，系统自动生成四项标签（activityId / tags / factorKind / systemBoundary）。
2. 同一活动在不同因子库中 `activityId` 完全一致（跨库对齐）。
3. 大模型不可用时，标签仍能由正则兜底生成（功能不中断）。
4. 主路径与兜底路径产出 JSON 结构一致，下游消费无差异。
5. 所有枚举字段不出现契约外的值。
6. GWP 因子强制带 `gwpVersion`，单位过程因子强制带 `systemModel`。

---

## 附录 A：正则兜底引擎 —— 规则与词典明细

> 本节定义「离线兜底路径」的确定性规则与词典，开发据此实现正则兜底引擎。
> 兜底引擎的输出必须与 §7 输出契约一致，且不依赖大模型。

### A.1 活动标识规则词典（`activityId` 兜底）

按因子名称/类别文本顺序匹配（**首个命中即返回**，注意规则的先后顺序 = 优先级）：

| # | 匹配规则（正则） | 兜底 activityId |
|---|------------------|-----------------|
| 1 | `天然气.*生产\|生产.*天然气` | `fuel-production_natural-gas` |
| 2 | `柴油.*生产\|生产.*柴油` | `fuel-production_diesel` |
| 3 | `化石能源\|火电` | `electricity_grid-fossil` |
| 4 | `电网\|外购电\|购入电\|市电` | `electricity_grid-average` |
| 5 | `光伏` | `electricity_generation_pv` |
| 6 | `风电\|风力` | `electricity_generation_wind` |
| 7 | `水电\|水力` | `electricity_generation_hydro` |
| 8 | `天然气\|燃气` | `fuel-combustion_natural-gas` |
| 9 | `柴油` | `fuel-combustion_diesel` |
| 10 | `汽油` | `fuel-combustion_gasoline` |
| 11 | `无烟煤` | `fuel-combustion_anthracite` |
| 12 | `烟煤` | `fuel-combustion_bituminous-coal` |
| 13 | `热力\|供热\|蒸汽` | `heat_supply_district-heating` |
| 14 | `钢\|铁` | `material_steel_hot-rolled-bar` |
| 15 | `铝\|铸铝` | `material_aluminium_cast` |
| 16 | `铜` | `material_copper` |
| 17 | `塑料\|聚丙烯\|树脂\|PP` | `material_plastic_thermoplastic` |
| 18 | `橡胶\|轮胎` | `material_rubber` |
| 19 | `玻璃` | `material_glass` |
| 20 | `自来水\|供水` | `water_supply` |
| 21 | `废水\|污水` | `wastewater_treatment` |
| 22 | `污泥\|固废\|垃圾\|填埋` | `waste_sludge-disposal` |
| 23 | `公路\|货车\|卡车` | `transport_road_freight-diesel` |
| 24 | `铁路\|火车` | `transport_rail_freight` |
| 25 | `海运\|船运\|航运` | `transport_sea_freight` |

**兜底逻辑**：

1. 用上表规则对「因子名称 + 类别」文本做顺序匹配，命中即得基础 activityId；
2. 若命中基础 id，再在「库内已有 activityId 复用池」中查找同前缀（`activityId.startsWith(base)`）的因子：
   - 存在同 base + 同地区后缀的 → 直接复用（source=复用）；
   - 存在同 base 但无同地区后缀的 → 用 `base + '_' + regionEn` 生成（source=规则生成）；
3. 规则表无命中时，按名称前 2 字在库内找名称相近因子的 activityId 兜底复用；
4. 仍无命中，按命名规范 slug 化生成 `activity_xxx`（source=规则生成）。

### A.2 匹配关键词词表（`tags` 兜底）

内置碳核算词表（命中即加入 tags）：

```
电网, 电力, 外购电, 市电, 购入电力, 光伏, 风电, 水电, 绿电,
天然气, 燃气, 柴油, 汽油, 烟煤, 无烟煤, 煤, 燃烧, 锅炉,
热力, 供热, 蒸汽, 钢, 钢材, 铁, 铝, 铝合金, 铜, 塑料,
聚丙烯, 橡胶, 玻璃, 自来水, 供水, 废水, 污水, 污泥, 固废,
运输, 公路, 铁路, 海运, 物流, 货运
```

**tags 生成三步**（结果去重后取前 8 个）：

1. **词表命中**：从因子名称中提取词表命中的词；
2. **同 activityId 复用**：取库内所有 `activityId` 相同因子的已有 tags 并集；
3. **地区词**：地区非空且非「全球」时，补充标准化后的地区词（≤3 字，全国保留「全国」）。

### A.3 因子类型判定规则（`factorKind` 兜底）

| 判定条件（单位/名称关键词） | factorKind |
|-----------------------------|------------|
| 单位含 `tce/`、`折标`、`热值` | `energy_conversion` |
| 名称含 `回收率`/`效率`/`损耗率`/`浓度`/`掺混比`，或单位含 `%` | `process_parameter` |
| `activityId` 以 `gwp_` 前缀 | `gwp` |
| 其他 | `emission_factor`（缺省） |

> 注：`lca_unit_process`、`lcia_characterization_factor` 两类涉及 Ecoinvent/LCIA，通常来自结构化导入（自带 systemModel/lciaMethod 标记），正则兜底默认不主动判出，交由主路径或导入标记确定。

### A.4 系统边界判定规则（`systemBoundary` 兜底）

按「名称 + 类别」文本匹配，命中即返回：

| 匹配规则（正则） | systemBoundary |
|------------------|----------------|
| `燃烧\|锅炉\|窑炉` | `direct-combustion` |
| `上游\|生产环节\|原材料` | `cradle-to-gate` |
| `电力\|外购电\|市电` | `consumption` |
| 均无命中 | `''`（留空） |

> 注：`cradle-to-grave`、`gate-to-gate` 需更明确的语义（如「全生命周期/报废/回收处置」「工序/大门到大门」），正则兜底按保守策略留空，交由主路径判定或人工确认。

### A.5 气体口径解析（`gasType` 兜底，仅排放类因子）

从因子单位分子解析（兼容 `CO₂e`/`CO2e`/`CO2-eq`/`CO2eq` 等变体）：

| 单位分子匹配 | gasType |
|--------------|---------|
| `CO2` + (`e` 或 `eq` 变体) | `CO₂e` |
| 仅 `CO2` | `CO₂` |
| 无命中 | 空 |

### A.6 活动单位解析（`activityUnit` 兜底）

从因子单位分母反推：取单位中 `/` 之后的部分（如 `kgCO₂e/t·km` → `t·km`）；无 `/` 则为空。

### A.7 辅助推断（可选，用于表单预填）

| 字段 | 兜底规则 |
|------|----------|
| 技术路线 `techRoute` | 电炉→电炉；长流程/高炉→长流程；冷轧→冷轧/热轧→热轧；再生/废钢→再生；电解→电解；电网/电力→电网平均；燃烧/锅炉→燃烧 |
| 材料属性 `materialOrigin` | 再生/废钢/回收→再生；原生/一次→原生 |
| 类别 `category` | 钢/铝/铜/塑料/橡胶/玻璃/金属→原材料；运输/物流/货运/海运/铁路/公路→运输；自来水/供水→资源；废水/污水→废水；污泥/固废/垃圾/填埋/焚烧→固废；电网/电力/光伏/风电/水电/煤/天然气/燃气/热力→能源 |

---

## 附录 B：跨库同义词表（`ACTIVITY_SYNONYMS`）

> 主路径（Skill）与兜底路径**共用**此表，保证 activityId 跨库对齐。canonical 为统一标识，aliases 为各库同义名。

| canonical activityId | 同义名 / 别名（aliases） |
|----------------------|--------------------------|
| `electricity_grid-average` | 电网、电力、外购电、购入电力、电网平均、Electricity、grid electricity |
| `electricity_grid-fossil` | 火电、化石能源电力、fossil electricity |
| `fuel-combustion_coal` | 原煤、煤炭、煤、Coal、Hard coal、Bituminous Coal、Other Bituminous Coal、电煤、无烟煤、烟煤、Anthracite、Lignite、褐煤 |
| `fuel-combustion_anthracite` | 无烟煤、Anthracite |
| `fuel-combustion_bituminous-coal` | 烟煤、Bituminous Coal、Other Bituminous Coal、电煤 |
| `fuel-combustion_natural-gas` | 天然气、燃气、Natural Gas、Liquefied Natural Gas、LNG |
| `fuel-combustion_diesel` | 柴油、Diesel Oil、Diesel、Gas/Diesel Oil |
| `fuel-combustion_gasoline` | 汽油、Motor Gasoline、Gasoline |
| `fuel-combustion_jet-kerosene` | 航空煤油、喷气煤油、Jet Kerosene、Kerosene |
| `fuel-combustion_crude-oil` | 原油、Crude Oil |
| `material_steel` | 钢材、粗钢、钢铁、Steel、pig iron、生铁 |
| `material_aluminium` | 铝、原铝、电解铝、未锻轧铝、Aluminium、Aluminum、primary aluminium |
| `material_copper` | 铜、Copper |
| `material_glass` | 玻璃、平板玻璃、Glass、flat glass |
| `material_cement` | 水泥、熟料、Cement、clinker |
| `transport_road_freight` | 公路运输、货车、卡车、Road freight |
| `transport_rail_freight` | 铁路运输、火车、Rail freight |
| `transport_sea_freight` | 海运、航运、船运、Sea freight、Shipping |
