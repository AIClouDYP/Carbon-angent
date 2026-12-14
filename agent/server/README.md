# 本地后端（server/）

> 目的：让开发环境脱离 `src/mock` 的 MockJS 拦截，数据走真实 HTTP 接口 + SQLite，
> 业务代码与将来对接的真实后端保持同一套调用方式。
> 只影响开发；`npm run build` 出来的产物同样走 HTTP 接口，双击打开也能连到配置的后端地址。

## 一、技术选型与理由

| 项 | 选择 | 理由 |
|---|---|---|
| 运行时 | Node 22 + Express 4 | 机器上已有 Node，前端项目本身就是 npm 生态，不引入第二种语言 |
| 数据库 | SQLite（`better-sqlite3`） | 嵌入式、免安装、免配置、单文件；仓库内提供共享演示库，同事 clone 后即可看到同一份数据；装的是预编译包，不需要 C++ 编译器 |
| 端口 | 3001 | 前端 dev server 占 8080，后端独占 3001，互不干扰 |
| 响应体 | `{ code, data, message }` | 与前端原 mock 完全一致，切换时业务代码零改动 |

> 将来对接真实后端（MySQL / 达梦 / 客户平台）时，`schema.sql` 可直接作为表结构基线，
> 各 `routes/*.js` 换成上游调用即可，前端不用动。

## 二、目录结构

```
agent/
├─ server/
│  ├─ index.js            Express 入口（端口、路由挂载、错误处理）
│  ├─ db.js               连接 / 通用工具（统一响应体、JSON 解析、时间格式）
│  ├─ schema.sql          建表脚本（入库，是数据结构的唯一真相）
│  ├─ seed.js             种子数据写入
│  ├─ mock-source.js      从 src/mock/*.js 读取种子（固定随机种子，结果可复现）
│  ├─ routes/             agents.js / tasks.js / notifications.js / chat.js
│  ├─ scripts/
│  │  ├─ db-init.js       npm run db:init / db:reset
│  │  └─ smoke.js         npm run smoke（接口冒烟）
│  ├─ data/app.db         ← 共享演示数据（入库）；WAL/SHM 运行期文件不入库
│  └─ package.json
├─ src/api/               前端统一请求层（axios），业务代码只认这里
├─ .env.example           环境变量示例
└─ vue.config.js          devServer.proxy：/api → http://127.0.0.1:3001
```

## 三、首次上手

```bash
cd agent
npm install            # 前端依赖（已装过可跳过）
npm run env:init       # 从共享模板生成本地 server/.env，不覆盖已有文件
npm run server         # 启动后端 → http://127.0.0.1:3001
```

仓库已包含 `server/data/app.db`，克隆后可直接启动查看同一份演示数据。
如需初始化一份全新的本地库，再执行 `npm run db:init`。

首次启动前，在 `server/.env` 中填写团队通过安全渠道提供的 `LLM_API_KEY`。
`.env.example` 会随仓库同步非敏感的模型地址、模型名和请求路径；
真实的 `.env` 只保存在本机，不会进入 Git。

另开一个终端：

```bash
cd agent
npm run serve          # 前端 → http://localhost:8080（/api 自动转发到 3001）
```

验证后端是否正常：浏览器打开 <http://127.0.0.1:3001/api/health>，应看到
`{"code":200,"message":"ok","data":{"service":"zcip-agent-server","agents":5,...}}`。

## 四、常用命令

| 命令（在 `agent/` 下执行） | 作用 |
|---|---|
| `npm run env:init` | 从 `.env.example` 生成本地 `.env`；已存在时不会覆盖 |
| `npm run db:init` | 确保库结构存在；空库时灌入种子，已有数据且版本一致时跳过 |
| `npm run db:reset` | 删库重建（数据被改乱了就用它） |
| `npm run server` | 启动后端（`npm --prefix server run dev`） |
| `npm run smoke` | 依次打一遍所有接口，逐条打印 PASS/FAIL |
| `npm run serve` | 前端开发，走**本地后端** |
| `npm run serve:mock` | 前端开发，走**MockJS**（不启动后端也能看页面） |
| `npm run build` | 生产构建，走 `VUE_APP_API_BASE_URL` 指定的后端 |

## 五、接口清单

前缀统一 `/api`，响应体统一 `{ code, data, message }`（`code === 200` 为成功）。

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/health` | 健康检查，返回库文件路径与各表条数 |
| GET | `/api/agents` | 智能体列表（5 条） |
| GET | `/api/agents/:id` | 单个智能体，不存在返回 404 |
| GET | `/api/tasks?status=&agentId=` | 任务列表，返回 `{ code, data, total }` |
| GET | `/api/tasks/:id` | 任务详情，`data.steps` 为步骤数组 |
| GET | `/api/notifications?status=` | 告警列表 |
| GET | `/api/notifications/unread-count` | 待处理数量，`data: { count }` |
| POST | `/api/notifications/:id/intervene` | 人工干预，body `{ action }`，置为 resolved |
| GET | `/api/chat/quick-questions` | 快捷问题（5 条） |
| POST | `/api/chat/send` | body `{ agentId, content, model }` → `{ id, content, data, taskId, taskStatus }` |
| GET | `/api/chat/messages?agentId=` | 会话历史（前端暂未使用，为接真实模型预留） |
| * | `/api/resources` | 资源台账（组织资源、企业信息、产品与物料、佐证材料、企业因子、SOP、组织模板等）**已在用** |
| * | `/api/enterprise-entities` | 企业主体信息 |
| * | `/api/accounting` | 核算任务 + 报告档案（`report-archive`）**已在用** |
| * | `/api/assets` | 资产/佐证材料相关 |
| * | `/api/standards` | 政策标准库 |
| * | `/api/knowledge` | 知识库（政策标准、排放因子、单元过程、平台模板等） |
| * | `/api/smart-reports` | 智慧报告任务与工作区快照（GET/POST/PUT/DELETE）**已在用** |
| * | `/api/factors` | 排放因子库（因子记录 CRUD、批量导入）**已在用** |
| * | `/api/formulas` | 核算公式库 V2（catalog / families / model-contract / object-types / source-objects / param-groups / bindings 等治理接口）**已在用** |
| * | `/api/ai` | 大模型网关（润色/扩写/精简/重写），密钥仅存服务端 |

> 「已在用」= `src/api/` 对应模块已被 `src/pages` 下的页面真实 import。`agents / tasks / notifications / chat` 四组目前页面零引用，仅 `scripts/smoke.js` 自证，属预留层。前端 `/api/formulas` 经 `src/api/formulas.js` 被公式库 V2 页面与 GWP 运行时真实引用；`/api/factors` 被排放因子库页面真实引用。

## 六、数据表

| 表 | 说明 |
|---|---|
| `agent` | 智能体；`capabilities` 存 JSON 数组 |
| `task` / `task_step` | 任务与任务步骤（一对多，`step_no` 排序） |
| `notification` | 告警；`intervention_options` 存 JSON 数组 |
| `conversation` / `message` | 聊天会话与消息，为接入真实模型预留上下文 |
| `chat_quick_question` / `chat_reply` | 快捷问题、各智能体回复模板 |
| `meta` | `seed_version` / `seeded_at` |
| `org_resource` / `enterprise_info` / `enterprise_product` | 组织资源、企业主体、产品与物料（自产产品 / 外购原辅料 / 包装材料） |
| `evidence_material` | 佐证材料库（带来源哈希与被引用留痕） |
| `accounting_task` / `report_archive` | 核算任务、报告与档案中心归档 |
| `product_sop` / `org_accounting_template` / `platform_template` | 产品 SOP 库、组织模板库、平台模板库 |
| `enterprise_factor` | 企业因子库（企业实测/自定义因子，带检测凭证、有效期、适用边界） |
| `policy_standard` / `knowledge_item` | 政策标准库、知识库条目（排放因子、单元过程等） |
| `smart_report` | 智慧报告任务与工作区快照（`payload` 存 JSON） |
| `electricity_factor_record` | 分时分区电碳因子记录（省级/市级 × 小时级电力碳强度） |
| `formula_lib_family` / `formula_lib_version` | 公式家族与版本（公式库 V2 治理主表） |
| `formula_lib_object_type` / `formula_lib_source_object` | 公式核算对象类型与来源对象 |
| `formula_lib_param_group` / `formula_lib_binding` | 公式参数组与指标绑定 |
| `formula_lib_snapshot` | 公式版本快照（任务冻结版本坐标的取数依据） |

> 共 **29 张表**，以 `schema.sql` 为唯一真相（`org_resource` 已随组织资源库删除移除，组织信息走 `enterprise_info` 主数据）。

> 字段命名：库里用 snake_case，接口返回时转成 camelCase（前端原有命名），转换写在 `routes/*.js` 的 `toXxx()` 里。

## 七、种子数据从哪来

`mock-source.js` 会用 `vm` 沙箱执行 `src/mock/{agents,tasks,chat,notifications}.js`（剥掉 import/export，注入固定随机种子的 Mock 桩），
所以 seed 的数据源**始终是仓库里那份 mock 文件**，不另存副本：改了 mock 数据，执行 `npm run db:reset` 即可同步进库。

## 八、用 DBeaver 直接看/改库

1. DBeaver 新建连接 → SQLite → 文件选 `agent/server/data/app.db`（驱动首次会自动下载）。
2. 可直接看表、执行 SQL、手工改数据；改完刷新页面即可看到效果。
3. 注意后端开启了 WAL：同一时刻 DBeaver 只读没问题，**写操作别和后端同时进行**，否则可能 `database is locked`。
4. 提交数据库改动前，先停止写入并执行一次 WAL 检查点，只提交合并后的 `data/app.db`；`app.db-wal`、`app.db-shm` 属于运行期文件，不提交。
5. 想看干净数据：DBeaver 里断开连接 → `npm run db:reset` → 重新连接。

## 九、常见问题

| 现象 | 原因 / 处理 |
|---|---|
| 页面能开，数据全空，控制台报 `无法连接后端接口 /api` | 后端没启动：`npm run server` |
| 控制台报 `ECONNREFUSED 127.0.0.1:3001` | 同上；或端口被占，改 `server/index.js` 的 `PORT` 与 `vue.config.js` 的 proxy target |
| `better-sqlite3` 装不上 | Node 版本过新没有预编译包，会尝试现场编译，需要 VS C++ 生成工具；目前 Node 22 有官方预编译包，正常不会触发 |
| 想临时甩开后端演示 | `npm run serve:mock` |
| 数据改乱了 | `npm run db:reset` |

## 十、尚未接入的部分（下一阶段）

当前 14 组路由全部挂载，其中 10 组已被页面真实使用（agents / tasks / notifications / chat 四组为预留层）。项目里仍有大量**页面内硬编码数据**，它们不是 HTTP mock，需要单独评估：

- `src/pages/zcip/report-submission/views/ReportSubmissionCenter.vue`（11098 行；主报告列表与在线填报快照走 `RS_REPORTS_KEY = 'rs_reports_v1'`，但工作区快照已接 `/api/smart-reports`、档案已接 `/api/accounting`）
- `src/pages/zcip/*/accounting/mock/data.js`（5 个场景，各约 95KB，约 50 个 `mock*` 常量）
- `src/utils/policyStandardService.js`（政策标准库，localStorage + `SEED_VERSION=16`）

这些要真正脱 mock，得等真实后端的接口与字段口径确定后再按模块迁移，逐块替换成 `src/api/` 下的调用。
