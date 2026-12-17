-- ============================================================
-- 零碳园区智能体 · 本地开发后端 建表脚本
-- 说明：
--   1. 本文件是「源码」，随仓库入库；数据文件 app.db 不入库（见 .gitignore）。
--   2. 同事 clone 后执行 npm run db:init 即可按本脚本 + seed 重建同样的数据库。
--   3. 将来对接真实后端（MySQL / 达梦）时，表结构以本文件为基线迁移。
-- ============================================================

PRAGMA foreign_keys = ON;

-- ---------- 智能体 ----------
CREATE TABLE IF NOT EXISTS agent (
  id                TEXT PRIMARY KEY,
  name              TEXT    NOT NULL,
  icon              TEXT,
  icon_bg           TEXT,
  description       TEXT,
  status            TEXT    NOT NULL DEFAULT 'online',
  today_completed   INTEGER NOT NULL DEFAULT 0,
  today_running     INTEGER NOT NULL DEFAULT 0,
  today_exceptions  INTEGER NOT NULL DEFAULT 0,
  capabilities      TEXT,              -- JSON 字符串数组
  sort_no           INTEGER NOT NULL DEFAULT 0
);

-- ---------- 任务 ----------
CREATE TABLE IF NOT EXISTS task (
  id            TEXT PRIMARY KEY,
  agent_id      TEXT NOT NULL,
  agent_name    TEXT,
  type          TEXT,
  status        TEXT NOT NULL DEFAULT 'pending',
  start_time    TEXT,
  duration      INTEGER NOT NULL DEFAULT 0,   -- 秒
  summary       TEXT,
  sort_no       INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_task_agent  ON task(agent_id);
CREATE INDEX IF NOT EXISTS idx_task_status ON task(status);

-- ---------- 任务步骤（一个任务多步，顺序由 step_no 决定） ----------
CREATE TABLE IF NOT EXISTS task_step (
  step_id     TEXT PRIMARY KEY,
  task_id     TEXT NOT NULL REFERENCES task(id) ON DELETE CASCADE,
  step_no     INTEGER NOT NULL,
  name        TEXT NOT NULL,
  detail      TEXT,
  status      TEXT NOT NULL DEFAULT 'pending',
  start_time  TEXT,
  duration    INTEGER NOT NULL DEFAULT 0,
  result      TEXT
);
CREATE INDEX IF NOT EXISTS idx_step_task ON task_step(task_id, step_no);

-- ---------- 告警 / 通知 ----------
CREATE TABLE IF NOT EXISTS notification (
  id                  TEXT PRIMARY KEY,
  agent_id            TEXT,
  agent_name          TEXT,
  title               TEXT NOT NULL,
  description         TEXT,
  severity            TEXT NOT NULL DEFAULT 'low',   -- high | medium | low
  status              TEXT NOT NULL DEFAULT 'pending', -- pending | resolved
  time                TEXT,
  suggested_action    TEXT,
  business_page       TEXT,
  task_id             TEXT,
  intervention_options TEXT,          -- JSON 字符串数组
  resolved_time       TEXT,
  sort_no             INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_notif_status ON notification(status);

-- ---------- 会话与消息（聊天演示用，真实大模型接入后由后端替换） ----------
CREATE TABLE IF NOT EXISTS conversation (
  id          TEXT PRIMARY KEY,
  title       TEXT,
  agent_id    TEXT,
  model       TEXT,
  created_at  INTEGER
);

CREATE TABLE IF NOT EXISTS message (
  id              TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversation(id) ON DELETE CASCADE,
  role            TEXT NOT NULL,          -- user | agent
  content         TEXT,
  payload         TEXT,                   -- JSON，结构化卡片数据
  model           TEXT,
  created_at      INTEGER
);
CREATE INDEX IF NOT EXISTS idx_msg_conv ON message(conversation_id, created_at);

-- ---------- 文案型种子（快捷问题、各智能体回复池） ----------
CREATE TABLE IF NOT EXISTS chat_quick_question (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  text     TEXT NOT NULL,
  sort_no  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS chat_reply (
  id        TEXT PRIMARY KEY,
  agent_id  TEXT NOT NULL,               -- '*' 表示兜底回复
  sort_no   INTEGER NOT NULL,
  text      TEXT NOT NULL,
  payload   TEXT                          -- JSON，结构化卡片数据
);
CREATE INDEX IF NOT EXISTS idx_reply_agent ON chat_reply(agent_id, sort_no);

-- ---------- 元信息（记录 seed 版本，便于判断是否需要重建） ----------
CREATE TABLE IF NOT EXISTS meta (
  key    TEXT PRIMARY KEY,
  value  TEXT
);

-- ---------- 资源台账：组织资源 ----------
CREATE TABLE IF NOT EXISTS org_resource (
  id                TEXT PRIMARY KEY,
  org               TEXT,
  category          TEXT NOT NULL,
  sub_category      TEXT,
  name              TEXT NOT NULL,
  building          TEXT,
  source_category   TEXT,
  source_type       TEXT,
  desc              TEXT,
  combustion_type   TEXT,
  transport_mode    TEXT,
  disposal_type     TEXT,
  data_method       TEXT,
  is_public_facility INTEGER NOT NULL DEFAULT 0,
  is_emission_source INTEGER NOT NULL DEFAULT 0,
  has_metering_point INTEGER NOT NULL DEFAULT 0,
  is_scope3         INTEGER NOT NULL DEFAULT 0,
  enabled           INTEGER NOT NULL DEFAULT 1,
  payload           TEXT,
  created_at        TEXT,
  updated_at        TEXT
);
CREATE INDEX IF NOT EXISTS idx_org_resource_category ON org_resource(category);

-- ---------- 企业信息：所有业务场景共用的演示企业资料 ----------
CREATE TABLE IF NOT EXISTS enterprise_info (
  id              TEXT PRIMARY KEY,
  skey            TEXT NOT NULL UNIQUE,
  name            TEXT NOT NULL,
  industry        TEXT,
  location        TEXT,
  main_product    TEXT,
  union_code      TEXT,
  org_key         TEXT,
  scenario_data   TEXT,
  enabled         INTEGER NOT NULL DEFAULT 1,
  created_at      TEXT,
  updated_at      TEXT
);
CREATE INDEX IF NOT EXISTS idx_enterprise_info_skey ON enterprise_info(skey);
CREATE INDEX IF NOT EXISTS idx_enterprise_info_name ON enterprise_info(name);
-- ---------- 资源台账：企业产品 ----------
CREATE TABLE IF NOT EXISTS enterprise_product (
  id                  TEXT PRIMARY KEY,
  category            TEXT NOT NULL,
  name                TEXT NOT NULL,
  specs               TEXT,
  weight              REAL,
  gross_weight        REAL,
  packaging_info      TEXT,
  service_life        TEXT,
  use_phase_energy    TEXT,
  production_location TEXT,
  discontinued        INTEGER NOT NULL DEFAULT 0,
  payload             TEXT,
  created_at          TEXT,
  updated_at          TEXT
);
CREATE INDEX IF NOT EXISTS idx_product_category ON enterprise_product(category);

-- ---------- 资源台账：佐证材料 ----------
CREATE TABLE IF NOT EXISTS evidence_material (
  code          TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  type          TEXT NOT NULL,
  subject       TEXT NOT NULL,
  upload_time   TEXT,
  expire_date   TEXT,
  status        TEXT NOT NULL DEFAULT '有效',
  source        TEXT NOT NULL DEFAULT 'manual',
  file_hash     TEXT,
  references_json TEXT,
  created_at    TEXT,
  updated_at    TEXT
);
CREATE INDEX IF NOT EXISTS idx_evidence_type ON evidence_material(type);
CREATE INDEX IF NOT EXISTS idx_evidence_status ON evidence_material(status);
-- ---------- 核算任务（智能场景任务，payload 存完整业务快照） ----------
CREATE TABLE IF NOT EXISTS accounting_task (
  id            TEXT PRIMARY KEY,
  scenario_code TEXT NOT NULL,
  name          TEXT,
  product_name  TEXT,
  standard      TEXT,
  status        TEXT NOT NULL DEFAULT 'in-progress',
  current_step  INTEGER NOT NULL DEFAULT 0,
  payload       TEXT,
  created_at    TEXT,
  updated_at    TEXT
);
CREATE INDEX IF NOT EXISTS idx_acct_task_scenario ON accounting_task(scenario_code, updated_at);
CREATE INDEX IF NOT EXISTS idx_acct_task_status ON accounting_task(status);

-- ---------- 报告归档 ----------
CREATE TABLE IF NOT EXISTS report_archive (
  id             TEXT PRIMARY KEY,
  report_no      TEXT UNIQUE,
  name           TEXT NOT NULL,
  type           TEXT,
  type_label     TEXT,
  subject        TEXT,
  standard       TEXT,
  period         TEXT,
  total_emission TEXT,
  emission_unit  TEXT,
  status         TEXT,
  source_agent   TEXT,
  payload        TEXT,
  created_at     TEXT,
  updated_at     TEXT
);
CREATE INDEX IF NOT EXISTS idx_report_archive_no ON report_archive(report_no);
-- ---------- 资源台账：产品 SOP ----------
CREATE TABLE IF NOT EXISTS product_sop (
  id              TEXT PRIMARY KEY,
  name            TEXT NOT NULL,
  standard        TEXT,
  version         TEXT,
  source_task_id  TEXT,
  verified        INTEGER NOT NULL DEFAULT 0,
  payload         TEXT,
  created_at      TEXT,
  updated_at      TEXT
);
CREATE INDEX IF NOT EXISTS idx_product_sop_standard ON product_sop(standard);

-- ---------- 资源台账：组织模板 ----------
CREATE TABLE IF NOT EXISTS org_accounting_template (
  id                       TEXT PRIMARY KEY,
  name                     TEXT NOT NULL,
  standard                 TEXT,
  origin_type              TEXT,
  platform_template_id     TEXT,
  platform_template_version TEXT,
  source_task_id           TEXT,
  payload                  TEXT,
  created_at               TEXT,
  updated_at               TEXT
);

-- ---------- 资源台账：企业因子 ----------
CREATE TABLE IF NOT EXISTS enterprise_factor (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  category      TEXT,
  value         REAL,
  unit          TEXT,
  source_type   TEXT,
  valid_from    TEXT,
  valid_to      TEXT,
  evidence_code TEXT,
  payload       TEXT,
  created_at    TEXT,
  updated_at    TEXT
);
CREATE INDEX IF NOT EXISTS idx_enterprise_factor_name ON enterprise_factor(name);
-- ---------- 平台模板 ----------
CREATE TABLE IF NOT EXISTS platform_template (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  type         TEXT,
  scope        TEXT,
  status       TEXT,
  version      TEXT,
  payload      TEXT,
  created_at   TEXT,
  updated_at   TEXT
);
-- ---------- 政策标准 ----------
CREATE TABLE IF NOT EXISTS policy_standard (
  code           TEXT NOT NULL,
  version        TEXT NOT NULL DEFAULT '',
  name           TEXT NOT NULL,
  type           TEXT,
  scope          TEXT,
  issuer         TEXT,
  year           TEXT,
  status         TEXT,
  parse_status   TEXT,
  payload        TEXT,
  created_at     TEXT,
  updated_at     TEXT,
  PRIMARY KEY (code, version)
);
CREATE INDEX IF NOT EXISTS idx_policy_standard_scope ON policy_standard(scope);

-- ---------- 统一知识库条目：平台模板 / 单元过程 / 排放因子 ----------
CREATE TABLE IF NOT EXISTS knowledge_item (
  id           TEXT PRIMARY KEY,
  library_key  TEXT NOT NULL,
  item_type    TEXT NOT NULL,
  name         TEXT NOT NULL,
  category     TEXT,
  version      TEXT,
  status       TEXT,
  source       TEXT,
  payload      TEXT,
  created_at   TEXT,
  updated_at   TEXT
);
CREATE INDEX IF NOT EXISTS idx_knowledge_item_library ON knowledge_item(library_key, updated_at);
CREATE INDEX IF NOT EXISTS idx_knowledge_item_name ON knowledge_item(name);
-- ---------- 分时分区电碳因子明细：月 / 日 / 小时三级独立记录 ----------
CREATE TABLE IF NOT EXISTS electricity_factor_record (
  record_id      TEXT PRIMARY KEY,
  library_id     TEXT NOT NULL,
  region_code    TEXT NOT NULL,
  region_name    TEXT NOT NULL,
  region_level   TEXT NOT NULL,
  parent_code    TEXT,
  grid           TEXT,
  granularity    TEXT NOT NULL CHECK (granularity IN ('month','day','hour')),
  period         TEXT NOT NULL,
  hour           INTEGER,
  value          REAL NOT NULL,
  unit           TEXT NOT NULL,
  quality        TEXT,
  source         TEXT,
  generation_mix TEXT,
  created_at     TEXT,
  updated_at     TEXT,
  UNIQUE (library_id, region_code, granularity, period, hour)
);
CREATE INDEX IF NOT EXISTS idx_electricity_factor_library_period ON electricity_factor_record(library_id, period, granularity);
CREATE INDEX IF NOT EXISTS idx_electricity_factor_region_period ON electricity_factor_record(library_id, region_code, period, granularity);
-- ---------- 智慧报告工作台 ----------
CREATE TABLE IF NOT EXISTS smart_report (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  report_type  TEXT,
  status       TEXT,
  stage        INTEGER NOT NULL DEFAULT 1,
  period       TEXT,
  dept         TEXT,
  payload      TEXT,
  created_at   TEXT,
  updated_at   TEXT
);
CREATE INDEX IF NOT EXISTS idx_smart_report_status ON smart_report(status, updated_at);


-- ---------- 核算公式库 ----------
CREATE TABLE IF NOT EXISTS formula_lib_family (
  family_code       TEXT PRIMARY KEY,
  indicator_code    TEXT,
  name              TEXT NOT NULL,
  scenario          TEXT NOT NULL,
  boundary_code     TEXT,
  object_code       TEXT,
  indicator         TEXT,
  unit              TEXT,
  kind              TEXT,
  metric_type       TEXT,
  method_code       TEXT,
  layer             TEXT,
  reuse_of          TEXT,
  status            TEXT,
  owner             TEXT,
  meaning           TEXT,
  payload           TEXT,
  created_at        TEXT,
  updated_at        TEXT
);
CREATE INDEX IF NOT EXISTS idx_formula_family_scenario ON formula_lib_family(scenario, status);
CREATE INDEX IF NOT EXISTS idx_formula_family_indicator ON formula_lib_family(indicator_code);

CREATE TABLE IF NOT EXISTS formula_lib_version (
  version_code      TEXT PRIMARY KEY,
  family_code       TEXT NOT NULL,
  version           TEXT NOT NULL,
  status            TEXT NOT NULL,
  digest            TEXT,
  effective_from    TEXT,
  effective_to      TEXT,
  published_at      TEXT,
  retired_at        TEXT,
  payload           TEXT,
  created_at        TEXT,
  updated_at        TEXT,
  FOREIGN KEY(family_code) REFERENCES formula_lib_family(family_code)
);
CREATE INDEX IF NOT EXISTS idx_formula_version_family ON formula_lib_version(family_code, status);

CREATE TABLE IF NOT EXISTS formula_lib_object_type (
  object_type_code  TEXT PRIMARY KEY,
  scenario          TEXT NOT NULL,
  name              TEXT NOT NULL,
  object_code       TEXT,
  status            TEXT,
  owner             TEXT,
  payload           TEXT,
  created_at        TEXT,
  updated_at        TEXT
);
CREATE INDEX IF NOT EXISTS idx_formula_object_type_scenario ON formula_lib_object_type(scenario, status);

CREATE TABLE IF NOT EXISTS formula_lib_source_object (
  source_object_code TEXT PRIMARY KEY,
  object_type_code   TEXT NOT NULL,
  name               TEXT NOT NULL,
  group_code         TEXT DEFAULT '',
  group_name         TEXT DEFAULT '',
  status             TEXT,
  payload            TEXT,
  created_at         TEXT,
  updated_at         TEXT,
  FOREIGN KEY(object_type_code) REFERENCES formula_lib_object_type(object_type_code)
);

CREATE TABLE IF NOT EXISTS formula_lib_param_group (
  param_group_code  TEXT NOT NULL,
  version           TEXT NOT NULL,
  name              TEXT NOT NULL,
  status            TEXT,
  payload           TEXT,
  created_at        TEXT,
  updated_at        TEXT,
  PRIMARY KEY(param_group_code, version)
);

CREATE TABLE IF NOT EXISTS formula_lib_binding (
  binding_code       TEXT PRIMARY KEY,
  object_type_code   TEXT NOT NULL,
  source_object_code TEXT,
  family_code        TEXT NOT NULL,
  payload            TEXT,
  created_at         TEXT,
  updated_at         TEXT,
  FOREIGN KEY(object_type_code) REFERENCES formula_lib_object_type(object_type_code),
  FOREIGN KEY(family_code) REFERENCES formula_lib_family(family_code)
);
CREATE INDEX IF NOT EXISTS idx_formula_binding_object ON formula_lib_binding(object_type_code, source_object_code);

CREATE TABLE IF NOT EXISTS formula_lib_snapshot (
  id         TEXT PRIMARY KEY,
  payload    TEXT,
  created_at TEXT
);

CREATE TABLE IF NOT EXISTS formula_lib_audit (
  id          TEXT PRIMARY KEY,
  event_type  TEXT NOT NULL,
  target_type TEXT,
  target_code TEXT,
  actor       TEXT,
  action      TEXT,
  reason      TEXT,
  payload     TEXT,
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_formula_audit_target ON formula_lib_audit(target_type, target_code);
CREATE INDEX IF NOT EXISTS idx_formula_audit_time ON formula_lib_audit(created_at);

CREATE TABLE IF NOT EXISTS formula_lib_calc_variant (variant_code TEXT PRIMARY KEY, object_code TEXT NOT NULL, name TEXT NOT NULL, status TEXT, payload TEXT, created_at TEXT, updated_at TEXT);

CREATE TABLE IF NOT EXISTS formula_lib_source_group (group_code TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT, status TEXT, payload TEXT, created_at TEXT, updated_at TEXT);
