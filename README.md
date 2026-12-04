# Carbon-Agent · 零碳园区智慧能碳服务平台

面向零碳园区的智能碳核算平台前端，包含产品碳足迹、产品环境足迹、组织碳核算、北京碳市场、园区碳核算、绿色工厂、零碳工厂、智慧报告等多场景智能体。

## 技术栈

- Vue 2.7（实装 2.7.16）+ Vue CLI 5
- Element UI 2.15
- ECharts 5
- Vue Router 3

## 目录结构

```
agent/
├── src/
│   ├── pages/zcip/               # 业务场景
│   │   ├── common/               # 跨场景通用组件（AgentIcon、TraceDrawer）
│   │   ├── agent-center/         # 应用中心、资源台账、运维管理（含各智能体中心入口）
│   │   ├── park-accounting/      # 园区碳核算（九阶段）
│   │   ├── org-accounting/       # 组织碳核算（九阶段）
│   │   ├── beijing-carbon/       # 北京碳市场（九阶段）
│   │   ├── pef-accounting/       # 产品环境足迹（九阶段）
│   │   ├── footprint/            # 产品碳足迹（九阶段）
│   │   ├── zero-carbon-factory/  # 零碳工厂（六阶段申报流）
│   │   ├── report-submission/    # 报告提报智能体
│   │   ├── green-factory/        # 绿色工厂（四阶段自评价）
│   │   └── product-esg/          # 预留空壳（未注册路由，无文件）
│   ├── api/                      # 统一请求层（13 个模块，走 /api + {code,data,message}）
│   ├── config/                   # 智能体注册配置
│   ├── data/                     # 静态数据
│   ├── mock/                     # Mock 数据（开发环境，npm run serve:mock 时启用）
│   ├── router/                   # 路由
│   ├── store/                    # Vuex 状态
│   ├── styles/                   # 全局样式
│   └── utils/                    # 工具（因子匹配服务、政策标准服务、签发指纹等）
├── server/                       # 本地联调后端（Express 4 + SQLite，端口 3001）
│   ├── index.js                  # 入口：挂载 12 组 /api 路由
│   ├── schema.sql                # 建表脚本（22 张表，数据结构的唯一真相）
│   ├── routes/                   # agents/tasks/notifications/chat/resources/
│   │                             #   enterpriseEntities/accounting/assets/standards/
│   │                             #   knowledge/smartReports/ai
│   └── data/app.db               # 共享演示库（入库）
├── docs/                         # 页面功能实现逻辑（Page Spec，与 src/pages/zcip 镜像）
└── package.json
```

## 快速开始

在项目根目录执行一条命令，同时启动智能体后端（3001）和前端（8080）：

```bash
npm run dev
```

需要启动后立即返回终端、让服务在后台运行时：

```bash
npm run start:bg
```

停止后台服务：

```bash
npm run stop:bg
```

也可以在 `agent/` 目录执行同一入口：

```bash
cd agent
npm run dev
```

需要分别调试前后端时，仍可使用以下命令；日常直接使用上面的 `npm run dev` 或 `npm run start:bg` 即可：

```bash
cd agent
npm install
npm run serve      # 开发服务，默认 8080
npm run server     # 仅启动智能体后端，默认 3001
npm run build      # 生产构建，输出 dist/
```

## 主要场景

### 产品碳足迹（九阶段 LCA 核算，主场景）

| 阶段 | 名称 | 说明 |
|---|---|---|
| 1 | 政策标准 | 核算标准选择与政策条款解析 |
| 2 | 核算边界 | 生命周期范围、量化单位、分配与取舍规则 |
| 3 | 核算模型 | 工艺拓扑构建与单元过程建模 |
| 4 | 活动数据 | 多源活动数据并发采集 |
| 5 | 排放因子 | 排放因子库自动匹配绑定 |
| 6 | 数据校验 | 完整性、一致性、趋势、DQR 多重校验 |
| 7 | 碳足迹计算 | 全生命周期碳排放量汇总计算 |
| 8 | 碳足迹分析 | 统计分析、不确定性分析与敏感度分析 |
| 9 | 碳足迹报告 | 核算报告生成、数据溯源与核查推荐 |

### 其他场景

- **产品环境足迹**：基于产品碳足迹扩展的多类别环境影响评估，支持欧盟 PEF 方法论
- **组织碳核算**：九阶段流程（含组织边界、基准年、排放因子库配置）
- **北京碳市场**：北京地方标准管控
- **园区碳核算**：九阶段（政策标准 → 核算边界 → 排放源清单 → 活动数据 → 排放因子 → 数据校验 → 排放计算 → 排放分析 → 排放报告）
- **绿色工厂**：四阶段自评价（标准规则适配 → 数据收集与校验 → 指标核算与评价 → 数据溯源与材料归档）；`green-factory/accounting/agentCoreMixin.js` 的 `phases` 数组即此四阶段（同行注释写作「5 阶段定义」，以数组实际长度 4 为准），含 5 大类 14 项指标计算与对标赋分
- **零碳工厂**：六阶段申报流（资格确认 → 指标核算 → 数据采集 → 指标结果 → 差距分析 → 材料清单）
- **智慧报告**：按部门/频次/期次模板化生成碳相关报表，支持合规校验

## 本地后端与联调链路

前端不是纯静态演示：`agent/server/` 是一个可在本地跑起来的真实后端（Express 4 + better-sqlite3），前端通过 `agent/src/api/` 的 13 个模块访问它。

- **地址**：`http://localhost:3001`，前端 `vue.config.js` 把 `/api/**` 代理过去；根目录 `npm run dev` 会同时拉起 3001 与 8080。
- **响应体约定**：统一 `{ code, data, message }`，`code === 200` 为成功；错误在 `src/api/request.js` 的响应拦截器里统一 `handleError`（2 秒内不重复弹提示）。
- **数据层**：`server/schema.sql` 定义 **22 张表**，演示数据由 `server/scripts/db-init.js` 灌入 `data/app.db`（入库共享）。
- **路由层**：`server/index.js` 挂载 **12 组** `/api` 路由（agents / tasks / notifications / chat / resources / enterprise-entities / accounting / assets / standards / knowledge / smart-reports / ai），明细见 `server/README.md`。
- **Mock 模式**：`npm run serve:mock` 时 `VUE_APP_USE_MOCK=true`，请求层改调 `src/mock` 下的同名函数，完全不依赖后端。

> 持久化现状是**双轨**：核算任务与部分页面状态仍在浏览器 localStorage（`cfp_ / pef_ / bjc_ / park_ / zcf_ / *_task_list`、`org_carbon_reports_v2`、`rs_reports_v1`），而资源台账、标准库、知识库、核算任务与报告档案、智慧报告工作区快照、AI 网关已走后端。逐条对照见 `docs/文档-代码漂移清单-20261204.md`。

## 因子库

- **排放因子库**：CPCD / IPCC / GWP / Ecoinvent / ELCD / 国家温室气体排放因子库
- **企业因子库**：企业实测私因数（企业自建，与企业因子库分库管理）
- **分时分区电碳因子库**：省级/市级 × 小时级电力碳强度，支持 CSV 模板导入与数据质量校验

## 许可证

内部项目，未经授权不得外传。
