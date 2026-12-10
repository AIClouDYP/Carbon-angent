// 核算公式库默认数据（共享模块）。
// 契约见 docs/业务设计/平台/标准与三库.md：
//   - appliedStandard 仅作展示派生字段，真实关联用 standardRefs（数组式，跨标准复用同一条公式）
//   - kind：emission 排放量 / indicator 评价指标 / aggregation 汇总聚合 / conversion 换算派生
//   - scope：适用场景编码；'通用工具' 表示不绑定场景，不进入任何标准的取数链路
//   - verified：false 表示表达式尚未与标准原文逐字核对（不等于错误）
//   - layer：产品类专用 flow 流级 / process 过程级 / product 产品级；缺省表示非产品类
//   - resolveMode：expression 可被 evaluateExpression 求值（缺省）/ engine Σ 类由计算引擎内置实现
//   - supersededBy：被哪条新公式取代；被取代条目不停用删除，历史快照仍可读
//   - params[].source：人读的来源说明（自由文本，保留可读性）
//
// 【职责边界】公式库只承担「口径说明」，不承担取数与计算：
//   核算模型/排放源清单搭建完成后，按「核算对象 + 核算指标」关联本库的公式与参数，
//   把参数映射到数据清单，并保留公式快照；计算阶段由计算引擎读公式快照 + 实际参数值求解。
//   因此本库不存放取数层级、聚合关系、参数与数据项的绑定——这些都属于核算任务实例。
// 前端原型数据存 localStorage['cfp_formula_library']，此数组为兜底种子。
export const DEFAULT_FORMULAS = [
        // === 排放源级 ===
        {
          id: 'FL-001', kind: 'emission', scope: ['ORG', 'BJ', 'PARK', 'ZCF', 'GF'],
          actionKeywords: ['燃烧', '燃料', '化石燃料', '燃煤', '天然气', '柴油', '汽油', '燃料油', '焦炭', '煤气', '液化石油气'],
          calcObject: '燃料燃烧源', indicator: '排放量', indicatorUnit: 'tCO₂',
          formula: 'E = AD × EF × (1 − 氧化率)',
          appliedStandard: 'GHG Protocol', version: 'v1.1', status: '启用', updateTime: '2026-12-07',
          description: '适用于化石燃料燃烧产生的直接碳排放计算。也可按「消耗量 × 低位发热量 × 单位热值含碳量 × 碳氧化率 × 44/12」展开计算',
          standardRefs: [
            { code: 'GHG Protocol', clause: '第6章 收集数据与选择排放因子', formulaCode: 'GHG-ORG-01', verified: false },
            { code: 'ISO 14064-1:2018', clause: '6.3 温室气体排放量和清除量的计算', formulaCode: 'ISO-14064-01', verified: false },
            { code: 'DB11/T 1787-2020', clause: '第5.2.2.1条 公式（2）', formulaCode: 'DB11-1787-02', verified: false },
            { code: '发改环资〔2025〕910号', clause: '附件4 二（二）1', formulaCode: 'PARK-03', verified: false },
            { code: 'GB/T 32150-2025', clause: '待入库', formulaCode: '', verified: false, pendingImport: true }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-06-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '来源标准由泛称「GB/T 32150」改为 standardRefs 数组式引用' }
          ],
          params: [
            { symbol: 'AD', meaning: '燃料消耗量', unit: 't或m³', source: '数据采集'  },
            { symbol: 'EF', meaning: '排放因子', unit: 'tCO₂/t', source: '排放因子库'  },
            { symbol: '氧化率', meaning: '碳氧化率', unit: '%', source: '标准默认值'  }
          ]
        },
        {
          id: 'FL-002', kind: 'emission', scope: ['ORG', 'BJ', 'PARK', 'ZCF', 'GF'],
          actionKeywords: ['电力', '外购电', '净购入电力', '绿电', '光伏', '电网'],
          calcObject: '外购电力', indicator: '排放量', indicatorUnit: 'tCO₂',
          formula: 'E = AD × EF',
          appliedStandard: 'GHG Protocol', version: 'v1.1', status: '启用', updateTime: '2026-12-07',
          description: '外购电力间接排放，采用分时分区电碳因子时精度更高',
          standardRefs: [
            { code: 'GHG Protocol', clause: '附录I 选择电力排放因子', formulaCode: 'GHG-ORG-05', verified: false },
            { code: 'ISO 14064-1:2018', clause: '6.3 温室气体排放量和清除量的计算', formulaCode: 'ISO-14064-01', verified: false },
            { code: 'DB11/T 1787-2020', clause: '第5.2.3.1条 公式（5）', formulaCode: 'DB11-1787-05', verified: false },
            { code: '发改环资〔2025〕910号', clause: '附件4 二（二）3①', formulaCode: 'PARK-06', verified: false },
            { code: 'GB/T 32150-2025', clause: '待入库', formulaCode: '', verified: false, pendingImport: true }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-06-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '来源标准改为 standardRefs 数组式引用' }
          ],
          params: [
            { symbol: 'AD', meaning: '外购电量', unit: 'MWh', source: '数据采集'  },
            { symbol: 'EF', meaning: '电网排放因子', unit: 'tCO₂/MWh', source: '电碳因子库'  }
          ]
        },
        {
          id: 'FL-003', kind: 'emission', scope: ['ORG', 'BJ', 'PARK', 'ZCF', 'GF'],
          actionKeywords: ['热力', '蒸汽', '热水', '外购热'],
          calcObject: '外购热力/蒸汽', indicator: '排放量', indicatorUnit: 'tCO₂',
          formula: 'E = AD × EF',
          appliedStandard: 'ISO 14064-1:2018', version: 'v1.1', status: '启用', updateTime: '2026-12-07',
          description: '外购热力或蒸汽的间接排放计算',
          standardRefs: [
            { code: 'ISO 14064-1:2018', clause: '6.3 温室气体排放量和清除量的计算', formulaCode: 'ISO-14064-01', verified: false },
            { code: 'DB11/T 1787-2020', clause: '第5.2.4.1条 公式（6）', formulaCode: 'DB11-1787-06', verified: false },
            { code: '发改环资〔2025〕910号', clause: '附件4 二（二）3②', formulaCode: 'PARK-07', verified: false },
            { code: 'GB/T 32150-2025', clause: '待入库', formulaCode: '', verified: false, pendingImport: true }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-06-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '来源标准改为 standardRefs 数组式引用' }
          ],
          params: [
            { symbol: 'AD', meaning: '外购热量', unit: 'GJ', source: '数据采集'  },
            { symbol: 'EF', meaning: '热力排放因子', unit: 'tCO₂/GJ', source: '排放因子库'  }
          ]
        },
        {
          id: 'FL-004', kind: 'emission', scope: ['ORG', 'BJ', 'PARK'],
          actionKeywords: ['过程', '工艺', '化学反应', '生产', '熟料', '水泥', '冶炼', '化工'],
          calcObject: '过程排放', indicator: '排放量', indicatorUnit: 'tCO₂',
          formula: 'E = M × R × GWP',
          appliedStandard: 'ISO 14064-1:2018', version: 'v1.1', status: '启用', updateTime: '2026-12-07',
          description: '生产工艺过程中化学反应产生的碳排放',
          standardRefs: [
            { code: 'ISO 14064-1:2018', clause: '6.3 温室气体排放量和清除量的计算', formulaCode: 'ISO-14064-01', verified: false },
            { code: '发改环资〔2025〕910号', clause: '附件4 三（二）', formulaCode: 'PARK-08', verified: false },
            { code: 'GB/T 32150-2025', clause: '待入库', formulaCode: '', verified: false, pendingImport: true }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-06-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '来源标准改为 standardRefs 数组式引用' }
          ],
          params: [
            { symbol: 'M', meaning: '原料消耗量', unit: 't', source: '数据采集'  },
            { symbol: 'R', meaning: '化学计量比', unit: '—', source: '标准默认值' },
            { symbol: 'GWP', meaning: 'GWP转换系数', unit: 'tCO₂/t', source: '排放因子库'  }
          ]
        },
        {
          id: 'FL-005', kind: 'emission', scope: ['ORG', 'BJ', 'PARK'],
          actionKeywords: ['逃逸', '泄漏', '逸散', '制冷剂', '灭火剂', 'SF6', '甲烷', '六氟化硫'],
          calcObject: '逃逸排放', indicator: '排放量', indicatorUnit: 'tCO₂e',
          formula: 'E = M × GWP',
          appliedStandard: 'GHG Protocol', version: 'v1.1', status: '启用', updateTime: '2026-12-07',
          description: '制冷剂、六氟化硫等温室气体逃逸排放',
          standardRefs: [
            { code: 'GHG Protocol', clause: '第6章 采用计算工具', formulaCode: 'GHG-ORG-04', verified: false },
            { code: 'ISO 14064-1:2018', clause: '3.1.13 二氧化碳当量；6.3', formulaCode: 'ISO-14064-02', verified: false }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-06-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '来源标准改为 standardRefs 数组式引用' }
          ],
          params: [
            { symbol: 'M', meaning: '气体补充量/泄漏量', unit: 't', source: '数据采集'  },
            { symbol: 'GWP', meaning: 'GWP转换系数', unit: 'tCO₂e/t', source: '排放因子库'  }
          ]
        },
        {
          id: 'FL-006', kind: 'emission', scope: ['ORG'],
          actionKeywords: ['生物质', '生物燃料', '秸秆', '木屑'],
          calcObject: '生物质燃烧源', indicator: '生物源排放量', indicatorUnit: 'tCO₂',
          formula: 'E_生物 = AD × EF_生物',
          appliedStandard: 'GB/T 32150-2025', version: 'v1.1', status: '启用', updateTime: '2026-12-07',
          description: '生物质燃料燃烧产生的生物源碳排放，单独计量不计入总量',
          standardRefs: [
            { code: 'GB/T 32150-2025', clause: '待入库', formulaCode: '', verified: false, pendingImport: true }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-06-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '来源标准改为 standardRefs 数组式引用' }
          ],
          params: [
            { symbol: 'AD', meaning: '生物质消耗量', unit: 't', source: '数据采集'  },
            { symbol: 'EF_生物', meaning: '生物质排放因子', unit: 'tCO₂/t', source: '排放因子库'  }
          ]
        },

        // === 设施级 ===
        {
          id: 'FL-007', kind: 'conversion', scope: ['通用工具'],
          calcObject: '锅炉设施', indicator: '热量产出', indicatorUnit: 'GJ',
          formula: 'Q = AD × NCV',
          appliedStandard: 'DB11/T 1787-2020', version: 'v1.1', status: '启用', updateTime: '2026-12-07',
          description: '锅炉燃料燃烧产生的有效热量',
          standardRefs: [
            { code: 'DB11/T 1787-2020', clause: '第5.2.2.2.1条 公式（3）', formulaCode: 'DB11-1787-03', verified: false }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-06-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '来源标准改为 standardRefs 数组式引用' }
          ],
          params: [
            { symbol: 'AD', meaning: '燃料消耗量', unit: 't', source: '数据采集'  },
            { symbol: 'NCV', meaning: '低位热值', unit: 'GJ/t', source: '排放因子库'  }
          ]
        },
        {
          id: 'FL-008', kind: 'conversion', scope: ['通用工具'],
          calcObject: '锅炉设施', indicator: '设施效率', indicatorUnit: '%',
          formula: 'η = Q_产出 ÷ Q_输入',
          appliedStandard: '', version: 'v1.1', status: '启用', updateTime: '2026-12-07',
          description: '锅炉热效率，用于效率折算和能效评估（视图层派生，无标准条款）',
          standardRefs: [],
          changelog: [
            { version: 'v1.0', date: '2026-06-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '明确为通用工具，无标准条款来源' }
          ],
          params: [
            { symbol: 'Q_产出', meaning: '有效热量产出', unit: 'GJ', source: '本对象指标'  },
            { symbol: 'Q_输入', meaning: '燃料输入热量', unit: 'GJ', source: '本对象指标'  }
          ]
        },
        {
          id: 'FL-009', kind: 'conversion', scope: ['通用工具'],
          calcObject: '锅炉设施', indicator: '数据调和系数', indicatorUnit: '—',
          formula: 'k = AD_总 ÷ AD_子合计',
          appliedStandard: '', version: 'v1.2', status: '启用', updateTime: '2026-12-09',
          description: '子表读数之和与总表不一致时，按比例计算调和系数用于校正（视图层派生，无标准条款）。分子分母均为已汇总好的标量，Σ 不写进公式——求和由「下级汇总」环节完成，公式只做一次除法，避免引擎对 Σ 前缀做特殊解析',
          standardRefs: [],
          changelog: [
            { version: 'v1.0', date: '2026-06-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '明确为通用工具，无标准条款来源' },
            { version: 'v1.2', date: '2026-12-09', note: 'Formula 去掉 ΣAD_子表 内嵌写法，改为标量 AD_子合计；统一除法符号为 ÷' }
          ],
          params: [
            { symbol: 'AD_总', meaning: '总表读数', unit: '各异的', source: '数据采集'  },
            { symbol: 'AD_子合计', meaning: '子表读数之和', unit: '各异的', source: '下级汇总'  }
          ]
        },

        // === 排放单元级 ===
        {
          id: 'FL-010', kind: 'aggregation', scope: ['ORG', 'BJ'],
          calcObject: '排放单元', indicator: '单元排放量', indicatorUnit: 'tCO₂e',
          formula: 'E_单元 = Σ E_源i',
          appliedStandard: 'GHG Protocol', version: 'v1.1', status: '启用', updateTime: '2026-12-07',
          description: '汇总排放单元内所有排放源的排放量（由计算引擎内置，通常不单独查库）',
          standardRefs: [
            { code: 'GHG Protocol', clause: '第6章 将温室气体排放数据汇总到企业一级', formulaCode: 'GHG-ORG-02', verified: false },
            { code: 'ISO 14064-1:2018', clause: '5.2.4 温室气体清单类别', formulaCode: 'ISO-14064-03', verified: false }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-06-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '来源标准改为 standardRefs 数组式引用' }
          ],
          params: [
            { symbol: 'E_源i', meaning: '第i个排放源排放量', unit: 'tCO₂e', source: '下级汇总'  }
          ]
        },
        {
          id: 'FL-011', kind: 'conversion', scope: ['通用工具'],
          calcObject: '排放单元', indicator: '分配系数（质量法）', indicatorUnit: '—',
          formula: 'f_i = m_i ÷ M合计',
          appliedStandard: '', version: 'v1.2', status: '启用', updateTime: '2026-12-09',
          description: '按产出质量比例分配共用设施碳排放。分母为外部汇总好的标量 M合计，公式内的求和下标与 FL-P12（f_j = m_j ÷ Σ m_k）保持单索引，不与被求和的 k 混用',
          standardRefs: [],
          changelog: [
            { version: 'v1.0', date: '2026-06-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '明确为通用工具，无标准条款来源' },
            { version: 'v1.2', date: '2026-12-09', note: '分母 Σm_j 改为标量 M合计，消除与 FL-P12 的索引基数冲突' }
          ],
          params: [
            { symbol: 'm_i', meaning: '产品i的质量', unit: 't', source: '数据采集'  },
            { symbol: 'M合计', meaning: '各产品产出质量之和', unit: 't', source: '下级汇总'  }
          ]
        },
        {
          id: 'FL-012', kind: 'conversion', scope: ['通用工具'],
          calcObject: '排放单元', indicator: '分配系数（经济法）', indicatorUnit: '—',
          formula: 'f_i = V_i ÷ V合计',
          appliedStandard: '', version: 'v1.2', status: '启用', updateTime: '2026-12-09',
          description: '按产出经济价值比例分配共用设施碳排放。分母为外部汇总好的标量 V合计',
          standardRefs: [],
          changelog: [
            { version: 'v1.0', date: '2026-06-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '明确为通用工具，无标准条款来源' },
            { version: 'v1.2', date: '2026-12-09', note: '分母 ΣV_j 改为标量 V合计，消除与 FL-P12 的索引基数冲突' }
          ],
          params: [
            { symbol: 'V_i', meaning: '产品i的产值', unit: '元', source: '数据采集'  },
            { symbol: 'V合计', meaning: '各产品产值之和', unit: '元', source: '下级汇总'  }
          ]
        },
        {
          id: 'FL-013', kind: 'conversion', scope: ['通用工具'],
          calcObject: '排放单元', indicator: '分配系数（能耗法）', indicatorUnit: '—',
          formula: 'f_i = E_i ÷ E合计',
          appliedStandard: '', version: 'v1.2', status: '启用', updateTime: '2026-12-09',
          description: '按能耗比例分配共用设施碳排放。分子 E_i 为待分配产品自身能耗，分母 E合计 为各产品能耗之和（外部汇总好的标量）——分子分母是两个独立量，不存在自引用',
          standardRefs: [],
          changelog: [
            { version: 'v1.0', date: '2026-06-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '明确为通用工具，无标准条款来源' },
            { version: 'v1.2', date: '2026-12-09', note: '分母 ΣE_j 改为标量 E合计，消除「参数 r_j 既当分子又当 Σ 被加项」的自引用' }
          ],
          params: [
            { symbol: 'E_i', meaning: '产品i的能耗', unit: 'GJ', source: '数据采集' },
            { symbol: 'E合计', meaning: '各产品能耗之和', unit: 'GJ', source: '下级汇总'  }
          ]
        },
        {
          id: 'FL-014', kind: 'indicator', scope: ['PCF', 'PEF', 'ORG'],
          calcObject: '排放单元', indicator: '单元碳强度', indicatorUnit: 'tCO₂e/t',
          formula: 'I = E_单元 ÷ Q_单元',
          appliedStandard: '乘用车生命周期碳排放核算技术规范', version: 'v1.1', status: '启用', updateTime: '2026-12-07',
          description: '排放单元单位产出的碳排放强度',
          standardRefs: [
            { code: '乘用车生命周期碳排放核算技术规范', clause: '第5.2.2.3条', formulaCode: 'CAR-UNIT-001', verified: false }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-06-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '来源标准改为 standardRefs 数组式引用' }
          ],
          params: [
            { symbol: 'E_单元', meaning: '单元排放量', unit: 'tCO₂e', source: '本对象指标'  },
            { symbol: 'Q_单元', meaning: '单元产出量', unit: 't', source: '数据采集'  }
          ]
        },

        // === 汇总级 ===
        {
          id: 'FL-015', kind: 'aggregation', scope: ['ORG', 'BJ'],
          calcObject: '范围汇总', indicator: '范围一排放量', indicatorUnit: 'tCO₂e',
          formula: 'E_范围一 = Σ E_直接i',
          appliedStandard: 'GHG Protocol', version: 'v1.1', status: '启用', updateTime: '2026-12-07',
          description: '汇总所有直接排放源（燃料燃烧、过程排放、逃逸排放）（由计算引擎内置）',
          standardRefs: [
            { code: 'GHG Protocol', clause: '第4章 设立运营边界', formulaCode: 'GHG-ORG-03', verified: false },
            { code: 'ISO 14064-1:2018', clause: '5.2.4 温室气体清单类别', formulaCode: 'ISO-14064-03', verified: false }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-06-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '来源标准改为 standardRefs 数组式引用' }
          ],
          params: [
            { symbol: 'E_直接i', meaning: '第i个直接排放源排放量', unit: 'tCO₂e', source: '下级汇总'  }
          ]
        },
        {
          id: 'FL-016', kind: 'aggregation', scope: ['ORG', 'BJ'],
          calcObject: '范围汇总', indicator: '范围二排放量', indicatorUnit: 'tCO₂e',
          formula: 'E_范围二 = Σ E_间接i',
          appliedStandard: 'GHG Protocol', version: 'v1.1', status: '启用', updateTime: '2026-12-07',
          description: '汇总所有外购电力、热力、蒸汽的间接排放（由计算引擎内置）',
          standardRefs: [
            { code: 'GHG Protocol', clause: '第4章 设立运营边界', formulaCode: 'GHG-ORG-03', verified: false },
            { code: 'ISO 14064-1:2018', clause: '5.2.4 温室气体清单类别', formulaCode: 'ISO-14064-03', verified: false }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-06-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '来源标准改为 standardRefs 数组式引用' }
          ],
          params: [
            { symbol: 'E_间接i', meaning: '第i个间接排放源排放量', unit: 'tCO₂e', source: '下级汇总'  }
          ]
        },
        {
          id: 'FL-017', kind: 'aggregation', scope: ['ORG'],
          calcObject: '范围汇总', indicator: '范围三排放量', indicatorUnit: 'tCO₂e',
          formula: 'E_范围三 = Σ E_价值链i',
          appliedStandard: 'GHG Protocol', version: 'v1.1', status: '启用', updateTime: '2026-12-07',
          description: '汇总价值链上下游间接排放（差旅、通勤、采购、废弃物等）（由计算引擎内置）',
          standardRefs: [
            { code: 'GHG Protocol', clause: '第4章 设立运营边界', formulaCode: 'GHG-ORG-03', verified: false }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-06-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '来源标准改为 standardRefs 数组式引用' }
          ],
          params: [
            { symbol: 'E_价值链i', meaning: '第i类价值链排放量', unit: 'tCO₂e', source: '下级汇总'  }
          ]
        },
        {
          id: 'FL-018', kind: 'aggregation', scope: ['ORG'],
          calcObject: '范围汇总', indicator: '总排放量', indicatorUnit: 'tCO₂e',
          formula: 'E_总 = E_范围一 + E_范围二 + E_范围三',
          appliedStandard: 'GHG Protocol', version: 'v1.1', status: '启用', updateTime: '2026-12-07',
          description: '三个范围排放量加总，得到组织温室气体排放总量（由计算引擎内置）',
          standardRefs: [
            { code: 'GHG Protocol', clause: '第9章 报告温室气体排放量', formulaCode: 'GHG-ORG-03', verified: false }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-06-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '来源标准改为 standardRefs 数组式引用' }
          ],
          params: [
            { symbol: 'E_范围一', meaning: '范围一排放量', unit: 'tCO₂e', source: '本对象指标'  },
            { symbol: 'E_范围二', meaning: '范围二排放量', unit: 'tCO₂e', source: '本对象指标'  },
            { symbol: 'E_范围三', meaning: '范围三排放量', unit: 'tCO₂e', source: '本对象指标'  }
          ]
        },
        {
          id: 'FL-019', kind: 'conversion', scope: ['通用工具'],
          calcObject: '范围汇总', indicator: 'GWP转换排放量', indicatorUnit: 'tCO₂e',
          formula: 'E_CO₂e = Σ (E_i × GWP_i)',
          appliedStandard: 'GHG Protocol', version: 'v1.1', status: '启用', updateTime: '2026-12-07',
          description: '将多种温室气体排放量按GWP系数转换为CO₂当量。IPCC 提供 GWP 数值，折算公式出处为 GHG Protocol / ISO 14064-1',
          standardRefs: [
            { code: 'GHG Protocol', clause: '词汇表 二氧化碳当量（CO₂-e）', formulaCode: 'GHG-ORG-04', verified: false },
            { code: 'ISO 14064-1:2018', clause: '3.1.13 二氧化碳当量', formulaCode: 'ISO-14064-02', verified: false }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-06-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '来源由「IPCC」更正为 GHG Protocol / ISO 14064-1；IPCC 只提供 GWP 数值' }
          ],
          params: [
            { symbol: 'E_i', meaning: '第i种温室气体排放量', unit: 't', source: '下级汇总'  },
            { symbol: 'GWP_i', meaning: '第i种气体GWP系数', unit: 'tCO₂e/t', source: '排放因子库'  }
          ]
        },

        // === 整体级（指标）===
        {
          id: 'FL-020', kind: 'indicator', scope: ['ORG', 'BJ', 'PARK'],
          calcObject: '组织整体', indicator: '碳强度（单位产值）', indicatorUnit: 'tCO₂e/万元',
          formula: 'I = E_总 ÷ V',
          appliedStandard: 'GB/T 2589', version: 'v1.1', status: '启用', updateTime: '2026-12-07',
          description: '组织单位产值碳排放强度。分母口径须与所选标准一致（GW 改用万元，GDP 为国家口径）',
          standardRefs: [
            { code: 'GB/T 2589', clause: '待入库', formulaCode: '', verified: false, pendingImport: true }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-06-01', note: '初版，分母写 GDP' },
            { version: 'v1.1', date: '2026-12-07', note: '分母改为工业总产值 V，与附件2 表1「单位产值综合能耗」口径对齐；来源改 standardRefs' }
          ],
          params: [
            { symbol: 'E_总', meaning: '组织排放总量', unit: 'tCO₂e', source: '下级汇总'  },
            { symbol: 'V', meaning: '工业总产值', unit: '万元', source: '统计数据'  }
          ]
        },
        {
          id: 'FL-022', kind: 'conversion', scope: ['通用工具'],
          calcObject: '组织整体', indicator: '人均碳排放', indicatorUnit: 'tCO₂e/人',
          formula: 'I = E_总 ÷ N',
          appliedStandard: '', version: 'v1.1', status: '启用', updateTime: '2026-12-07',
          description: '组织人均碳排放量（无标准条款要求，视图层派生，仅作分析展示）',
          standardRefs: [],
          changelog: [
            { version: 'v1.0', date: '2026-06-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '降级为通用工具：无标准要求，不进任何标准取数链路' }
          ],
          params: [
            { symbol: 'E_总', meaning: '组织排放总量', unit: 'tCO₂e', source: '下级汇总'  },
            { symbol: 'N', meaning: '员工总数', unit: '人', source: '统计数据'  }
          ]
        },
        {
          id: 'FL-023', kind: 'conversion', scope: ['通用工具'],
          calcObject: '组织整体', indicator: '地均碳排放', indicatorUnit: 'tCO₂e/m²',
          formula: 'I = E_总 ÷ A',
          appliedStandard: '', version: 'v1.1', status: '启用', updateTime: '2026-12-07',
          description: '组织单位面积碳排放量（无标准条款要求，视图层派生）',
          standardRefs: [],
          changelog: [
            { version: 'v1.0', date: '2026-06-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '降级为通用工具：无标准要求' }
          ],
          params: [
            { symbol: 'E_总', meaning: '组织排放总量', unit: 'tCO₂e', source: '下级汇总'  },
            { symbol: 'A', meaning: '占地面积', unit: 'm²', source: '统计数据'  }
          ]
        },

        // === 园区整体级 ===
        {
          id: 'FL-024', kind: 'aggregation', scope: ['PARK'],
          calcObject: '园区整体', indicator: '园区排放总量', indicatorUnit: '万吨CO₂',
          formula: 'E_园区 = Σ E_企业i',
          appliedStandard: '发改环资〔2025〕910号', version: 'v1.1', status: '启用', updateTime: '2026-12-07',
          description: '汇总园区内所有企业的排放量。园区口径仅核算二氧化碳，单位万吨CO₂',
          standardRefs: [
            { code: '发改环资〔2025〕910号', clause: '附件4 一、总体方法', formulaCode: 'PARK-01', verified: false }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-06-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '来源由「零碳园区指标体系」更正为发改环资〔2025〕910号；单位改万吨CO₂' }
          ],
          params: [
            { symbol: 'E_企业i', meaning: '第i个企业排放量', unit: '万吨CO₂', source: '下级汇总'  }
          ]
        },
        {
          id: 'FL-025', kind: 'indicator', scope: ['PARK'],
          calcObject: '园区整体', indicator: '零碳路径缺口', indicatorUnit: '万吨CO₂',
          formula: 'Gap = E_目标 − E_实际',
          appliedStandard: '发改环资〔2025〕910号', version: 'v1.2', status: '启用', updateTime: '2026-12-09',
          description: '园区实际排放与零碳目标的差距，正值表示需进一步减排。左端统一写结果符号 Gap，与 params 可映射',
          standardRefs: [
            { code: '发改环资〔2025〕910号', clause: '附件3 部分指标解释', formulaCode: 'PARK-09', verified: false }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-06-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '来源由「零碳园区指标体系」更正为发改环资〔2025〕910号' },
            { version: 'v1.2', date: '2026-12-09', note: '减号统一为 −；描述补结果符号说明' }
          ],
          params: [
            { symbol: 'E_目标', meaning: '目标排放量', unit: '万吨CO₂', source: '目标设定'  },
            { symbol: 'E_实际', meaning: '实际排放量', unit: '万吨CO₂', source: '下级汇总'  }
          ]
        },

        // === 碳市场/配额 ===
        {
          id: 'FL-026', kind: 'indicator', scope: ['BJ'],
          calcObject: '配额履约', indicator: '配额盈亏', indicatorUnit: '元',
          formula: 'P = (E_配额 − E_实际) × Price',
          appliedStandard: '北京市碳排放配额分配方法',
          version: 'v1.1', status: '启用', updateTime: '2026-12-07',
          description: '配额履约盈亏计算，正值表示盈余可出售，负值表示需购入。配额分配规则（历史法/基准线法）与方法学目前在标准库中尚无对应标准，需先由运维在政策标准库完成「北京市碳排放配额分配方法」解析入库',
          standardRefs: [
            { code: '北京市碳排放配额分配方法', clause: '待入库', formulaCode: '', verified: false, pendingImport: true }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-06-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '来源由「北京核算指南」改为 DB11/T 1787-2020' }
          ],
          params: [
            { symbol: 'E_配额', meaning: '分配配额量', unit: 'tCO₂', source: '配额分配'  },
            { symbol: 'E_实际', meaning: '实际排放量', unit: 'tCO₂', source: '下级汇总'  },
            { symbol: 'Price', meaning: '碳价', unit: '元/tCO₂', source: '碳市场行情'  }
          ]
        },
        {
          id: 'FL-027', kind: 'indicator', scope: ['BJ'],
          calcObject: '配额履约', indicator: 'CCER抵消后净排放量', indicatorUnit: 'tCO₂',
          formula: 'E_净 = E_实际 − E_CCER × r',
          appliedStandard: '北京市碳排放抵消管理规定',
          version: 'v1.1', status: '启用', updateTime: '2026-12-07',
          description: '扣除CCER抵消量后的净排放量，r为允许抵消比例。抵消比例与抵消品种由主管部门抵消规则确定，不在核算标准中，需单独入库',
          standardRefs: [
            { code: '北京市碳排放抵消管理规定', clause: '待入库', formulaCode: '', verified: false, pendingImport: true }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-06-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '来源由「北京核算指南」改为 DB11/T 1787-2020' }
          ],
          params: [
            { symbol: 'E_实际', meaning: '实际排放量', unit: 'tCO₂', source: '下级汇总'  },
            { symbol: 'E_CCER', meaning: 'CCER抵消量', unit: 'tCO₂', source: '配额分配'  },
            { symbol: 'r', meaning: '允许抵消比例', unit: '%', source: '标准默认值'  }
          ]
        },
        {
          id: 'FL-028', kind: 'indicator', scope: ['BJ'],
          calcObject: '配额履约', indicator: '基准线法配额量', indicatorUnit: 'tCO₂',
          formula: 'E_配额 = Q × B × k',
          appliedStandard: '北京市碳排放配额分配方法',
          version: 'v1.1', status: '启用', updateTime: '2026-12-07',
          description: '基准线法配额分配，Q为产出量，B为基准值，k为调节系数。基准线取值按行业发布，属配额分配方法学，非核算标准',
          standardRefs: [
            { code: '北京市碳排放配额分配方法', clause: '待入库', formulaCode: '', verified: false, pendingImport: true }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-06-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '来源由「北京核算指南」改为 DB11/T 1787-2020' }
          ],
          params: [
            { symbol: 'Q', meaning: '产出量', unit: 't或MWh', source: '数据采集'  },
            { symbol: 'B', meaning: '基准值', unit: 'tCO₂/单位产出', source: '标准默认值'  },
            { symbol: 'k', meaning: '调节系数', unit: '—', source: '配额分配'  }
          ]
        },

        // === 通用分析 ===
        {
          id: 'FL-029', kind: 'conversion', scope: ['通用工具'],
          calcObject: '通用分析', indicator: '不确定性分布', indicatorUnit: '%',
          formula: 'U = MonteCarlo(AD, EF, n)',
          appliedStandard: 'ISO 14064-1:2018', version: 'v1.1', status: '启用', updateTime: '2026-12-07',
          description: '蒙特卡洛模拟计算碳排放结果的不确定性分布和置信区间',
          standardRefs: [
            { code: 'ISO 14064-1:2018', clause: '6.3 温室气体排放量和清除量的计算', formulaCode: 'ISO-14064-01', verified: false, note: '条款未明确要求蒙特卡洛，仅为方法论参考' }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-06-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '来源由「ISO 14064」改为精确 code「ISO 14064-1:2018」' }
          ],
          params: [
            { symbol: 'AD', meaning: '活动数据概率分布', unit: '—', source: '数据采集'  },
            { symbol: 'EF', meaning: '排放因子概率分布', unit: '—', source: '排放因子库'  },
            { symbol: 'n', meaning: '模拟次数', unit: '次', source: '标准默认值'  }
          ]
        },

        // === 能源折标类（GB/T 2589 综合能耗计算通则 · 当量值口径）===
        {
          id: 'FL-030', kind: 'conversion', scope: ['ZCF', 'GF', 'PARK', 'ORG'],
          calcObject: '能源品种', indicator: '折标量（当量值）', indicatorUnit: 'tce',
          formula: 'Ece = Q × Cce',
          appliedStandard: 'GB/T 2589', version: 'v1.1', status: '启用', updateTime: '2026-12-07',
          description: '将各能源品种实物量按当量值折标系数折算为标准煤，是综合能耗计算的基础',
          standardRefs: [
            { code: 'GB/T 2589', clause: '待入库', formulaCode: '', verified: false, pendingImport: true }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-08-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '来源改为 standardRefs；标注 GB/T 2589 未入库' }
          ],
          params: [
            { symbol: 'Q', meaning: '能源实物量', unit: 't / 万m³ / 万kWh', source: '数据采集'  },
            { symbol: 'Cce', meaning: '当量值折标系数', unit: 'tce/实物单位', source: '排放因子库'  }
          ]
        },
        {
          id: 'FL-031', kind: 'aggregation', scope: ['ZCF', 'GF', 'PARK', 'ORG'],
          calcObject: '用能单位', indicator: '综合能源消费量', indicatorUnit: 'tce',
          formula: 'E_综合 = Σ Ece_i',
          appliedStandard: 'GB/T 2589', version: 'v1.1', status: '启用', updateTime: '2026-12-07',
          description: '汇总各能源品种折标量得到综合能源消费量，须与分品种折标加总一致（由计算引擎内置）',
          standardRefs: [
            { code: 'GB/T 2589', clause: '待入库', formulaCode: '', verified: false, pendingImport: true }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-08-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '来源改为 standardRefs；标注 GB/T 2589 未入库' }
          ],
          params: [
            { symbol: 'Ece_i', meaning: '第 i 个能源品种折标量', unit: 'tce', source: '下级汇总'  }
          ]
        },
        {
          id: 'FL-032', kind: 'indicator', scope: ['ZCF', 'GF', 'ORG'],
          calcObject: '用能单位', indicator: '单位产值综合能耗', indicatorUnit: 'tce/万元',
          formula: 'e = E_综合 ÷ V',
          appliedStandard: 'GB/T 2589', version: 'v1.1', status: '启用', updateTime: '2026-12-07',
          description: '单位产值综合能耗，用于产值能耗指标与同比下降率计算（附件2 表1 法定填报字段）',
          standardRefs: [
            { code: 'GB/T 2589', clause: '待入库', formulaCode: '', verified: false, pendingImport: true }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-08-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '来源改为 standardRefs；补附件2 表1 依据' }
          ],
          params: [
            { symbol: 'E_综合', meaning: '综合能源消费量', unit: 'tce', source: '本对象指标'  },
            { symbol: 'V', meaning: '工业总产值', unit: '万元', source: '数据采集' }
          ]
        },
        {
          id: 'FL-033', kind: 'indicator', scope: ['ZCF', 'GF', 'PARK'],
          calcObject: '能源品种', indicator: '能源消费结构占比', indicatorUnit: '%',
          formula: 'r_i = Ece_i ÷ E_综合 × 100%',
          appliedStandard: 'GB/T 2589', version: 'v1.1', status: '启用', updateTime: '2026-12-07',
          description: '各能源品种占综合能耗的比重，用于能源消费结构表填报与零碳工厂非化石能源消费占比',
          standardRefs: [
            { code: 'GB/T 2589', clause: '待入库', formulaCode: '', verified: false, pendingImport: true }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-08-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '来源改为 standardRefs' }
          ],
          params: [
            { symbol: 'Ece_i', meaning: '第 i 个能源品种折标量', unit: 'tce', source: '下级汇总'  },
            { symbol: 'E_综合', meaning: '综合能源消费量', unit: 'tce', source: '本对象指标'  }
          ]
        },
        {
          id: 'FL-034', kind: 'indicator', scope: ['通用工具'],
          calcObject: '用能单位', indicator: '同比变化率', indicatorUnit: '%',
          formula: 'Δ = (本期值 − 上年值) ÷ 上年值 × 100%',
          appliedStandard: '', version: 'v1.1', status: '启用', updateTime: '2026-12-07',
          description: '同比变化率，用于硬规则校验的同比波动阈值判定（法定填报字段，无单独条款）',
          standardRefs: [],
          changelog: [
            { version: 'v1.0', date: '2026-08-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '改为通用工具（附件2 各表通用字段，无单独条款）' }
          ],
          params: [
            { symbol: '本期值', meaning: '本期统计值', unit: '随指标', source: '本对象指标'  },
            { symbol: '上年值', meaning: '上年同期值', unit: '随指标', source: '数据采集'  }
          ]
        },

        // === 能源审计类（GB/T 17166 企业能源审计技术通则）===
        {
          id: 'FL-035', kind: 'aggregation', scope: ['GF', 'ZCF'],
          calcObject: '用能单位', indicator: '企业能源消费量合计', indicatorUnit: 'tce',
          formula: 'E总 = E_购入储存 + E_加工转换 + E_输送分配 + E_终端利用',
          appliedStandard: 'GB/T 17166', version: 'v1.2', status: '启用', updateTime: '2026-12-09',
          description: '按能源流四环节归集企业能源消费量，编制能源平衡表的基础（差额不超过 ±1%）。结果符号用 E总（无下划线），四个分项均为独立 params，引擎可按符号逐一映射',
          standardRefs: [
            { code: 'GB/T 17166', clause: '待入库', formulaCode: '', verified: false, pendingImport: true }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-09-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '来源改为 standardRefs；标注 GB/T 17166 未入库' },
            { version: 'v1.2', date: '2026-12-09', note: '结果符号 E_总 改为 E总，与分项符号（含下划线）区分开，避免被当作 params 键匹配失败' }
          ],
          params: [
            { symbol: 'E_购入储存', meaning: '购入储存环节能耗', unit: 'tce', source: '数据采集'  },
            { symbol: 'E_加工转换', meaning: '加工转换环节能耗', unit: 'tce', source: '数据采集' },
            { symbol: 'E_输送分配', meaning: '输送分配环节损耗', unit: 'tce', source: '数据采集'  },
            { symbol: 'E_终端利用', meaning: '终端利用环节能耗', unit: 'tce', source: '数据采集'  }
          ]
        },
        {
          id: 'FL-036', kind: 'indicator', scope: ['GF', 'ZCF'],
          calcObject: '用能单位', indicator: '节能量', indicatorUnit: 'tce',
          formula: 'ΔE = (E_基期 ÷ Q_基期 − E_审计期 ÷ Q_审计期) × Q_审计期',
          appliedStandard: 'GB/T 17166', version: 'v1.1', status: '启用', updateTime: '2026-12-07',
          description: '按产品产量修正后的节能量，用于能源审计报告与政策奖补申报',
          standardRefs: [
            { code: 'GB/T 17166', clause: '待入库', formulaCode: '', verified: false, pendingImport: true }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-09-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '来源改为 standardRefs；标注 GB/T 17166 未入库' }
          ],
          params: [
            { symbol: 'E_基期', meaning: '基期能源消费量', unit: 'tce', source: '历史数据'  },
            { symbol: 'Q_基期', meaning: '基期产品产量', unit: '随产品', source: '生产统计'  },
            { symbol: 'E_审计期', meaning: '审计期能源消费量', unit: 'tce', source: '本对象指标'  },
            { symbol: 'Q_审计期', meaning: '审计期产品产量', unit: '随产品', source: '生产统计'  }
          ]
        },
        {
          id: 'FL-037', kind: 'conversion', scope: ['GF', 'ZCF'],
          calcObject: '能源品种', indicator: '能源平衡差额', indicatorUnit: '%',
          formula: 'δ = (E_购入 − E_消费 + E_库存变化) ÷ E_购入 × 100',
          appliedStandard: 'GB/T 17166', version: 'v1.2', status: '启用', updateTime: '2026-12-09',
          description: '能源平衡表校验：购入量与消费量及库存变化的差额占比，用于数据逻辑校验。符号统一为「±」→「+」：库存变化在取数时已带符号（库存增加为正、减少为负），公式不再保留二义性；× 100 不再带 %，结果单位由 indicatorUnit 声明',
          standardRefs: [
            { code: 'GB/T 17166', clause: '待入库', formulaCode: '', verified: false, pendingImport: true }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-09-01', note: '初版' },
            { version: 'v1.1', date: '2026-12-07', note: '来源改为 standardRefs；标注 GB/T 17166 未入库' },
            { version: 'v1.2', date: '2026-12-09', note: '「±」改为「+」（符号含义移入取数约定）；「× 100%」改为「× 100」，% 由 indicatorUnit 承载' }
          ],
          params: [
            { symbol: 'E_购入', meaning: '购入能源量', unit: 'tce', source: '数据采集'  },
            { symbol: 'E_消费', meaning: '消费能源量', unit: 'tce', source: '下级汇总'  },
            { symbol: 'E_库存变化', meaning: '期初期末库存差', unit: 'tce', source: '数据采集'  }
          ]
        },

        // === 零碳工厂指标（工信厅节函〔2026〕334号）===
        {
          id: 'FL-038', kind: 'indicator', scope: ['ZCF'],
          calcObject: '零碳工厂', indicator: '单位能耗碳排放', indicatorUnit: 'tCO₂/tce',
          formula: 'I = C ÷ E₁',
          appliedStandard: '工信厅节函〔2026〕334号', version: 'v1.0', status: '启用', updateTime: '2026-12-07',
          description: '零碳工厂核心门槛指标。C 为核算期碳排放总量（含购入电 − 输出电、购入热 − 输出热），E₁ 为综合能源消费量（扣除原料用能）',
          standardRefs: [
            { code: '工信厅节函〔2026〕334号', clause: '待入库', formulaCode: '', verified: false, pendingImport: true }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-12-07', note: '新建：从零碳工厂页面写死的字符串公式迁移入库' }
          ],
          params: [
            { symbol: 'C', meaning: '核算期碳排放总量', unit: 'tCO₂', source: '核算结果'  },
            { symbol: 'E₁', meaning: '综合能源消费量（不含原料用能）', unit: 'tce', source: '核算结果'  }
          ],
          // 可求值变量表：resolve 为取值公式，sum 为求和口径（同 symbol 多来源求和）
          expression: 'C / E1',
          variables: [
            { symbol: 'C', name: '核算期碳排放总量', unit: 'tCO₂', type: 'emission',
              resolve: {
                kind: 'aggregate',
                scope: 'collectModel',
                indicator: '单位能耗碳排放',
                subs: ['C燃烧', 'C过程', 'C购入电', 'C购入热', 'C备用柴油', 'C生物质', 'C输出电', 'C输出热', 'C回收利用'],
                sign: { 'C输出电': -1, 'C输出热': -1, 'C回收利用': -1 },
                rowValue: 'value × factor',
                unitConvert: { '万kWh': { toBase: 10000, base: 'kWh' }, '万m³': { toBase: 10000, base: 'm³' },
                  '吨': { toBase: 1, base: 't' }, 'tCO₂': { toBase: 1, base: 'tCO₂' }, 't': { toBase: 1, base: 't' } },
                factorUnit: 'tCO₂/单位活动量'
              }  },
            { symbol: 'E₁', name: '综合能源消费量', unit: 'tce', type: 'energy',
              resolve: {
                kind: 'aggregate',
                scope: 'collectModel',
                indicator: '单位能耗碳排放',
                subs: ['E₁'],
                sign: {},
                rowValue: 'value × factor',
                factorUnit: 'kgce/kWh | tce/t',
                derived: 'syncE1Sources() 维护品种清单'
              }  }
          ]
        },
        {
          id: 'FL-039', kind: 'indicator', scope: ['ZCF'],
          calcObject: '零碳工厂', indicator: '非化石能源消费占比', indicatorUnit: '%',
          formula: 'r = R ÷ E₂ × 100%',
          appliedStandard: '工信厅节函〔2026〕334号', version: 'v1.0', status: '启用', updateTime: '2026-12-07',
          description: '非化石能源消费量占综合能源消费量（扣除原料用能）的比重',
          standardRefs: [
            { code: '工信厅节函〔2026〕334号', clause: '待入库', formulaCode: '', verified: false, pendingImport: true }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-12-07', note: '新建：从零碳工厂页面写死的字符串公式迁移入库' }
          ],
          params: [
            { symbol: 'R', meaning: '非化石能源消费量', unit: 'tce', source: '核算结果'  },
            { symbol: 'E₂', meaning: '综合能源消费量（扣除原料用能）', unit: 'tce', source: '核算结果'  }
          ],
          expression: 'R / (E1 - E1raw) * 100',
          variables: [
            { symbol: 'R', name: '非化石能源消费量', unit: 'tce', type: 'renewable',
              resolve: {
                kind: 'aggregate',
                scope: 'collectModel',
                indicator: '非化石能源消费占比',
                subs: ['E物理', 'E电能量', 'E绿证', 'E分摊', '其他'],
                sign: {},
                rowValue: 'value × factor',
                // E物理 行的 factor 是「排放因子 0」用于展示非化石电力零排放，
                // 计算非化石能源消费量要用折标系数，故按能源品种从 E₁ 分组同表取折标系数
                factorFrom: { kind: 'groupSub', groupNo: '', indicator: '单位能耗碳排放', sub: 'E₁', matchItem: true },
                note: '非化石能源电力按折标 tce 计入；生物质能计入「其他」'
              }  },
            { symbol: 'E₁', name: '综合能源消费量（中间量）', unit: 'tce', type: 'energy', hidden: true,
              // 仅作为 E₂ 的派生来源，不直接出现在 resultExpression 的展示式中
              resolve: {
                kind: 'aggregate',
                scope: 'collectModel',
                indicator: '单位能耗碳排放',
                subs: ['E₁'],
                sign: {},
                rowValue: 'value × factor',
                factorUnit: 'kgce/kWh | tce/t'
              }  },
            { symbol: 'E1raw', name: 'E₁ 中原料用能品种折标量（仅作为剔除项）', unit: 'tce', type: 'energy', hidden: true,
              // E₁ 分组里「品种名含（原料用能）」的行不进综合能耗，而是作为 E₂ 的扣减项
              // 展示式为 E₂ = E₁ − 原料用能，故这里独立取一次，避免在多处重复写行过滤条件
              resolve: {
                kind: 'aggregate',
                scope: 'collectModel',
                indicator: '单位能耗碳排放',
                subs: ['E₁'],
                sign: {},
                rowValue: 'value × factor',
                rowInclude: '原料用能',
                emptyAsZero: true,
                note: '采集模板无原料用能品种时计 0'
              }  }
          ]
        },
        {
          id: 'FL-040', kind: 'indicator', scope: ['ZCF'],
          calcObject: '零碳工厂', indicator: '碳清除率', indicatorUnit: '%',
          formula: 'r = (C_碳汇 + C_CCUS) ÷ C_总 × 100%',
          appliedStandard: '工信厅节函〔2026〕334号', version: 'v1.0', status: '启用', updateTime: '2026-12-07',
          description: '碳汇与 CCUS 清除量占碳排放总量的比重',
          standardRefs: [
            { code: '工信厅节函〔2026〕334号', clause: '待入库', formulaCode: '', verified: false, pendingImport: true }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-12-07', note: '新建' }
          ],
          params: [
            { symbol: 'C_碳汇', meaning: '厂区碳汇清除量', unit: 'tCO₂', source: '核算结果'  },
            { symbol: 'C_CCUS', meaning: 'CCUS 清除量', unit: 'tCO₂', source: '核算结果'  },
            { symbol: 'C_总', meaning: '碳排放总量', unit: 'tCO₂', source: '核算结果'  }
          ],
          expression: '(C_carbonSink + C_ccus) / C_total * 100',
          variables: []
        },

        // === 绿色工厂指标（GB/T 36132-2025 附录B / 表C.1）===
        {
          id: 'FL-041', kind: 'indicator', scope: ['GF'],
          calcObject: '绿色工厂', indicator: '能源消耗强度', indicatorUnit: 'tce/万元',
          formula: 'I = E ÷ P',
          appliedStandard: 'GB/T 36132-2025', version: 'v1.1', status: '启用', updateTime: '2026-12-09',
          description: '单位产值综合能耗，绿色工厂评价指标 1（逆向定量，权重 8）。formula 与 expression 同为 E ÷ P，两处保持一致',
          standardRefs: [
            { code: 'GB/T 36132-2025', clause: '附录B.1', formulaCode: '', verified: false },
            { code: 'GB/T 2589', clause: '待入库', formulaCode: '', verified: false, pendingImport: true }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-12-07', note: '新建：从绿色工厂页面 FORMULA_LIBRARY 的 F-ENERGY-INTENSITY 迁移入库' },
            { version: 'v1.1', date: '2026-12-09', note: '除法符号由 / 统一为 ÷，与 expression 及全库其余公式一致' }
          ],
          params: [
            { symbol: 'E', meaning: '综合能耗', unit: 'tce', source: '核算结果'  },
            { symbol: 'P', meaning: '工业总产值', unit: '万元', source: '统计数据'  }
          ],
          expression: 'E / P',
          variables: [
            { symbol: 'E', name: '综合能耗', unit: 'tce', type: 'energy',
              resolve: { kind: 'groupSub', groupNo: '1', sub: 'E', rowValue: 'value × factor' }  },
            { symbol: 'P', name: '工业总产值', unit: '万元', type: 'output_value',
              resolve: { kind: 'groupSub', groupNo: '1', sub: 'V', rowValue: 'value', prefer: 'output' },
              alt: { name: '产品产量', unit: '辆', type: 'product_output',
                resolve: { kind: 'groupProduct', groupNo: '1', rowValue: 'value' } }  }
          ]
        },
        {
          id: 'FL-042', kind: 'indicator', scope: ['GF'],
          calcObject: '绿色工厂', indicator: '碳排放强度', indicatorUnit: 'tCO₂e/万元',
          formula: 'I = Σ(Ai × Fi) ÷ P',
          appliedStandard: 'GB/T 36132-2025', version: 'v1.0', status: '启用', updateTime: '2026-12-07',
          description: '单位产值碳排放，绿色工厂评价指标 2（逆向定量，权重 8）',
          standardRefs: [
            { code: 'GB/T 36132-2025', clause: '附录B.2', formulaCode: '', verified: false }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-12-07', note: '新建：从绿色工厂页面 F-CARBON-INTENSITY 迁移入库' }
          ],
          params: [
            { symbol: 'Ai', meaning: '第 i 种能源活动量', unit: '随能源', source: '数据采集'  },
            { symbol: 'Fi', meaning: '对应排放因子', unit: 'tCO₂e/单位', source: '排放因子库'  },
            { symbol: 'P', meaning: '工业总产值', unit: '万元', source: '统计数据'  }
          ],
          expression: 'C / P',
          variables: [
            { symbol: 'C', name: '碳排放总量', unit: 'tCO₂', type: 'emission',
              resolve: { kind: 'groupSub', groupNo: '2', sub: 'C', rowValue: 'value × factor' }  },
            { symbol: 'P', name: '工业总产值', unit: '万元', type: 'output_value',
              resolve: { kind: 'groupSub', groupNo: '2', sub: 'V', rowValue: 'value', prefer: 'output' },
              alt: { name: '产品产量', unit: '辆', type: 'product_output',
                resolve: { kind: 'groupProduct', groupNo: '2', rowValue: 'value' } }  }
          ]
        },
        {
          id: 'FL-043', kind: 'indicator', scope: ['GF'],
          calcObject: '绿色工厂', indicator: '可再生能源利用率', indicatorUnit: '%',
          formula: 'r = Ere ÷ E × 100%',
          appliedStandard: 'GB/T 36132-2025', version: 'v1.0', status: '启用', updateTime: '2026-12-07',
          description: '可再生能源消费量占总能耗比重，绿色工厂评价指标 3（正向定量，权重 8）',
          standardRefs: [
            { code: 'GB/T 36132-2025', clause: '附录B.5', formulaCode: '', verified: false }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-12-07', note: '新建：从绿色工厂页面 F-RENEWABLE-RATE 迁移入库' }
          ],
          params: [
            { symbol: 'Ere', meaning: '可再生能源消费量', unit: 'tce', source: '核算结果'  },
            { symbol: 'E', meaning: '综合能耗', unit: 'tce', source: '核算结果'  }
          ],
          expression: 'Ere / E * 100',
          variables: [
            { symbol: 'Ere', name: '可再生能源消耗量', unit: 'tce', type: 'renewable',
              resolve: { kind: 'groupSub', groupNo: '3', sub: 'Ere', rowValue: 'value × factor' }  },
            { symbol: 'E', name: '综合能耗', unit: 'tce', type: 'energy',
              // 组3 的 E 是「综合能耗合计」一行，值本身已是折标结果，不再乘因子
              resolve: { kind: 'groupSub', groupNo: '3', sub: 'E', rowValue: 'value' }  }
          ]
        },
        {
          id: 'FL-044', kind: 'indicator', scope: ['GF'],
          calcObject: '绿色工厂', indicator: '工业用水重复利用率', indicatorUnit: '%',
          formula: 'r = W_r ÷ (W_r + W_f) × 100%',
          appliedStandard: 'GB/T 36132-2025', version: 'v1.0', status: '启用', updateTime: '2026-12-07',
          description: '重复利用水量占用水总量比重，绿色工厂评价指标 7（正向定量，权重 8）',
          standardRefs: [
            { code: 'GB/T 36132-2025', clause: '附录B.10', formulaCode: '', verified: false }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-12-07', note: '新建：从绿色工厂页面 F-WATER-REUSE 迁移入库' }
          ],
          params: [
            { symbol: 'W_r', meaning: '重复利用水量', unit: '万m³', source: '数据采集'  },
            { symbol: 'W_f', meaning: '新水取用量', unit: '万m³', source: '数据采集'  }
          ],
          expression: 'Vr / (Vr + V) * 100',
          variables: [
            { symbol: 'Vr', name: '重复利用水量', unit: 'm³', type: 'water_reuse',
              resolve: { kind: 'groupSub', groupNo: '7', sub: 'Vr', rowValue: 'value' }  },
            { symbol: 'V', name: '取水量', unit: 'm³', type: 'water',
              resolve: { kind: 'groupSub', groupNo: '7', sub: 'V', rowValue: 'value' }  }
          ]
        },
        {
          id: 'FL-045', kind: 'indicator', scope: ['GF'],
          calcObject: '绿色工厂', indicator: '一般工业固体废物综合利用率', indicatorUnit: '%',
          formula: 'r = W_u ÷ (W_u + W_d) × 100%',
          appliedStandard: 'GB/T 36132-2025', version: 'v1.0', status: '启用', updateTime: '2026-12-07',
          description: '综合利用量占产生量比重，绿色工厂评价指标 8（正向定量，权重 6）',
          standardRefs: [
            { code: 'GB/T 36132-2025', clause: '附录B.11', formulaCode: '', verified: false }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-12-07', note: '新建：从绿色工厂页面 F-SOLID-WASTE 迁移入库' }
          ],
          params: [
            { symbol: 'W_u', meaning: '综合利用量', unit: 't', source: '数据采集'  },
            { symbol: 'W_d', meaning: '处置量', unit: 't', source: '数据采集'  }
          ],
          expression: 'Zr / (Z + Zw) * 100',
          variables: [
            { symbol: 'Zr', name: '综合利用量', unit: '吨', type: 'waste_reuse',
              resolve: { kind: 'groupSub', groupNo: '8', sub: 'Zr', rowValue: 'value' }  },
            { symbol: 'Z', name: '产生量', unit: '吨', type: 'waste',
              resolve: { kind: 'groupSub', groupNo: '8', sub: 'Z', rowInclude: '产生量', rowValue: 'value' }  },
            { symbol: 'Zw', name: '往年贮存量', unit: '吨', type: 'waste_stock',
              resolve: { kind: 'groupSub', groupNo: '8', sub: 'Z', rowInclude: '贮存', rowValue: 'value' }  }
          ]
        },

        // === 园区碳排放（发改环资〔2025〕910号 附件4）===
        {
          id: 'FL-046', kind: 'emission', scope: ['PARK'],
          calcObject: '园区能源活动', indicator: '能源活动碳排放', indicatorUnit: '万吨CO₂',
          formula: 'E_能源活动 = E_用作燃料 + E_加工转换 + E_间接排放',
          appliedStandard: '发改环资〔2025〕910号', version: 'v1.0', status: '启用', updateTime: '2026-12-07',
          description: '园区能源活动碳排放的三个组成部分（由计算引擎内置）',
          standardRefs: [
            { code: '发改环资〔2025〕910号', clause: '附件4 二（二）', formulaCode: 'PARK-02', verified: false }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-12-07', note: '新建：从园区标准 structured.formulas 落地为可执行条目' }
          ],
          params: [
            { symbol: 'E_用作燃料', meaning: '化石能源用作燃料排放', unit: '万吨CO₂', source: '下级汇总'  },
            { symbol: 'E_加工转换', meaning: '能源加工转换排放', unit: '万吨CO₂', source: '下级汇总'  },
            { symbol: 'E_间接排放', meaning: '电力热力净受入排放', unit: '万吨CO₂', source: '下级汇总'  }
          ]
        },
        {
          id: 'FL-047', kind: 'emission', scope: ['PARK'],
          calcObject: '园区能源活动', indicator: '电力净受入间接排放', indicatorUnit: 'tCO₂',
          formula: 'E电 = Σ(El受入i × Efi) − Σ(El送出i × Efi)',
          appliedStandard: '发改环资〔2025〕910号', version: 'v1.1', status: '启用', updateTime: '2026-12-09',
          description: '园区电力净受入量乘以对应排放因子之和。单位取 tCO₂（= 万kWh × tCO₂/MWh × 10），与其他排放源级公式同量纲，汇总到万吨由上级口径换算',
          standardRefs: [
            { code: '发改环资〔2025〕910号', clause: '附件4 二（二）3①', formulaCode: 'PARK-06', verified: false }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-12-07', note: '新建' },
            { version: 'v1.1', date: '2026-12-09', note: '结果单位由 万吨CO₂ 改为 tCO₂：原单位下 万kWh × tCO₂/MWh 的量纲直接得 t，声明万吨缺 10000 倍换算' }
          ],
          params: [
            { symbol: 'El受入i', meaning: '第 i 路受入电量', unit: '万kWh', source: '数据采集'  },
            { symbol: 'El送出i', meaning: '第 i 路送出电量', unit: '万kWh', source: '数据采集'  },
            { symbol: 'Efi', meaning: '对应电力排放因子', unit: 'tCO₂/MWh', source: '排放因子库'  }
          ]
        },
        {
          id: 'FL-048', kind: 'emission', scope: ['PARK'],
          calcObject: '园区工业过程', indicator: '工业生产过程碳排放', indicatorUnit: 'tCO₂',
          formula: 'E工业过程 = Σ(产品产量i × 排放因子i)',
          appliedStandard: '发改环资〔2025〕910号', version: 'v1.1', status: '启用', updateTime: '2026-12-09',
          description: '园区工业生产过程排放，按产品产量与工艺排放因子计算。单位取 tCO₂（t × tCO₂/t），与其他排放源级公式同量纲',
          standardRefs: [
            { code: '发改环资〔2025〕910号', clause: '附件4 三（二）', formulaCode: 'PARK-08', verified: false }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-12-07', note: '新建' },
            { version: 'v1.1', date: '2026-12-09', note: '结果单位由 万吨CO₂ 改为 tCO₂：t × tCO₂/t 的量纲直接得 t，原声明万吨缺 10000 倍换算' }
          ],
          params: [
            { symbol: '产品产量i', meaning: '第 i 类产品产量', unit: 't', source: '数据采集'  },
            { symbol: '排放因子i', meaning: '对应工艺排放因子', unit: 'tCO₂/t', source: '排放因子库'  }
          ]
        },
        {
          id: 'FL-049', kind: 'indicator', scope: ['PARK'],
          calcObject: '园区整体', indicator: '单位能耗碳排放', indicatorUnit: 'tCO₂/tce',
          formula: 'I = Ec ÷ Et',
          appliedStandard: '发改环资〔2025〕910号', version: 'v1.1', status: '启用', updateTime: '2026-12-09',
          description: '零碳园区核心指标。门槛：年综合能耗 20~100 万吨标煤园区 ≤0.2 tCO₂/tce；≥100 万吨 ≤0.3 tCO₂/tce',
          standardRefs: [
            { code: '发改环资〔2025〕910号', clause: '附件3 部分指标解释2', formulaCode: 'PARK-09', verified: false }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-12-07', note: '新建：从园区标准 structured.formulas 落地；替代页面写死的 total/tce 表达式' },
            { version: 'v1.1', date: '2026-12-09', note: '公式由中文句子「单位能耗碳排放 = E园区 ÷ 园区综合能源消费量」改为符号式 I = Ec ÷ Et，参数符号同步简化；中文名保留在 indicator 字段' }
          ],
          params: [
            { symbol: 'Ec', meaning: '园区碳排放总量', unit: 'tCO₂', source: '核算结果'  },
            { symbol: 'Et', meaning: '园区综合能耗折标量', unit: 'tce', source: '核算结果'  }
          ]
        },
        {
          id: 'FL-050', kind: 'indicator', scope: ['PARK'],
          calcObject: '园区整体', indicator: '清洁能源消费比重', indicatorUnit: '%',
          formula: 'r = 非化石能源折标消纳量 ÷ 园区综合能耗量 × 100%',
          appliedStandard: '发改环资〔2025〕910号', version: 'v1.0', status: '启用', updateTime: '2026-12-07',
          description: '零碳园区引导指标，门槛 ≥90%',
          standardRefs: [
            { code: '发改环资〔2025〕910号', clause: '附件3 部分指标解释（引导指标）', formulaCode: '', verified: false }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-12-07', note: '新建' }
          ],
          params: [
            { symbol: '非化石能源折标消纳量', meaning: '非化石能源消费折标量', unit: 'tce', source: '核算结果'  },
            { symbol: '园区综合能耗量', meaning: '园区综合能耗折标量', unit: 'tce', source: '核算结果'  }
          ]
        },

        // === 产品类·流级（layer: flow，编号段 FL-P01~P10）===
        // 设计见 docs/业务设计/平台/核算公式库深化设计.md §3.3
        {
          id: 'FL-P01', kind: 'emission', layer: 'flow', resolveMode: 'expression', scope: ['PCF', 'PEF'],
          calcObject: '输入流', indicator: '输入流排放量', indicatorUnit: 'tCO₂e',
          formula: 'E = AD × EF',
          appliedStandard: '(EU) 2021/2279', version: 'v1.0', status: '启用', updateTime: '2026-12-08',
          description: '产品碳足迹通用流级主式，覆盖原料、能源、耗材等输入流。量纲校验要求 EF 分母量纲与 AD 量纲一致',
          standardRefs: [
            { code: '(EU) 2021/2279', clause: 'Annex II 流排放量计算', formulaCode: '', verified: false }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-12-08', note: '新建：产品类流级通用主式' }
          ],
          inputs: [
            { symbol: 'AD', dim: 'flow-dependent', unit: '随流而定'  },
            { symbol: 'EF', dim: 'co2/flow-dependent', unit: 'tCO₂e/AD单位'  }
          ],
          params: [
            { symbol: 'AD', meaning: '活动量', unit: '随流而定', source: '数据采集'  },
            { symbol: 'EF', meaning: '排放因子', unit: '随流而定', source: '排放因子库'  }
          ]
        },
        {
          id: 'FL-P02', kind: 'emission', layer: 'flow', resolveMode: 'expression', scope: ['PCF', 'PEF'],
          calcObject: '运输流', indicator: '输入流排放量（运输类）', indicatorUnit: 'tCO₂e',
          formula: 'E = m × d × EF',
          appliedStandard: '(EU) 2021/2279', version: 'v1.0', status: '启用', updateTime: '2026-12-08',
          description: '运输类输入流：分填吨数与公里数时使用；若直接填报吨公里（t·km）则回到 FL-P01',
          standardRefs: [
            { code: '(EU) 2021/2279', clause: 'Annex II 运输排放量计算', formulaCode: '', verified: false }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-12-08', note: '新建：运输类流级公式' }
          ],
          inputs: [
            { symbol: 'm', dim: 'mass', unit: 't'  },
            { symbol: 'd', dim: 'length', unit: 'km'  },
            { symbol: 'EF', dim: 'co2/tkm', unit: 'tCO₂e/(t·km)'  }
          ],
          params: [
            { symbol: 'm', meaning: '运输质量', unit: 't', source: '数据采集'  },
            { symbol: 'd', meaning: '运输距离', unit: 'km', source: '数据采集'  },
            { symbol: 'EF', meaning: '运输排放因子', unit: 'tCO₂e/(t·km)', source: '排放因子库'  }
          ]
        },
        {
          id: 'FL-P03', kind: 'emission', layer: 'flow', resolveMode: 'expression', scope: ['PCF', 'PEF'],
          calcObject: '输出流', indicator: '输出流排放量', indicatorUnit: 'tCO₂e',
          formula: 'E = AD × EF',
          appliedStandard: '(EU) 2021/2279', version: 'v1.0', status: '启用', updateTime: '2026-12-08',
          description: '废水、废气、固废、逸散等产出侧流。EF 允许为负（回收抵扣），负值合法性由排放因子库校验，本条不拦截',
          standardRefs: [
            { code: '(EU) 2021/2279', clause: 'Annex II 输出流计算', formulaCode: '', verified: false }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-12-08', note: '新建：输出流公式' }
          ],
          inputs: [
            { symbol: 'AD', dim: 'flow-dependent', unit: '随流而定'  },
            { symbol: 'EF', dim: 'co2/flow-dependent', unit: 'tCO₂e/AD单位'  }
          ],
          params: [
            { symbol: 'AD', meaning: '活动量', unit: '随流而定', source: '数据采集'  },
            { symbol: 'EF', meaning: '排放因子（可为负）', unit: '随流而定', source: '排放因子库'  }
          ]
        },
        {
          id: 'FL-P04', kind: 'emission', layer: 'flow', resolveMode: 'engine', scope: ['PCF', 'PEF'],
          calcObject: '产品流', indicator: '产品流排放量', indicatorUnit: 'tCO₂e',
          formula: 'E = 0',
          appliedStandard: '', version: 'v1.1', status: '启用', updateTime: '2026-12-09',
          description: '产品流不贡献排放（不结转），仅为建模追溯保留产品、共产品与副产品的质量关系；命中本条即说明该流不参与碳计算。resolveMode 与其余 Σ/常值型产品级公式（FL-P06/11/21）对齐为 engine：公式含常值 0，不需要走表达式求值器',
          standardRefs: [],
          changelog: [
            { version: 'v1.0', date: '2026-12-08', note: '新建：产品流零排放，对应「不结转」原则' },
            { version: 'v1.1', date: '2026-12-09', note: 'resolveMode 由 expression 改为 engine，与 FL-P06/11/21 的约定统一' }
          ],
          inputs: [],
          params: []
        },
        {
          id: 'FL-P05', kind: 'emission', layer: 'flow', resolveMode: 'expression', scope: ['PCF', 'PEF'],
          calcObject: '回收抵扣流', indicator: '回收抵扣流排放量', indicatorUnit: 'tCO₂e',
          formula: 'E = -AD × EF',
          appliedStandard: '(EU) 2021/2279', version: 'v1.0', status: '启用', updateTime: '2026-12-08',
          description: '再生料、回收金属等 listType 为 recycled 的流：排放因子按正值填报，负号由公式统一提供，避免同一物料出现两种符号约定',
          standardRefs: [
            { code: '(EU) 2021/2279', clause: 'Annex II 回收与再利用', formulaCode: '', verified: false }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-12-08', note: '新建：回收抵扣流，符号约束收进公式' }
          ],
          inputs: [
            { symbol: 'AD', dim: 'flow-dependent', unit: '随流而定'  },
            { symbol: 'EF', dim: 'co2/flow-dependent', unit: 'tCO₂e/AD单位（填正值）'  }
          ],
          params: [
            { symbol: 'AD', meaning: '回收活动量', unit: '随流而定', source: '数据采集'  },
            { symbol: 'EF', meaning: '回收排放因子（填正值）', unit: '随流而定', source: '排放因子库'  }
          ]
        },
        {
          id: 'FL-P06', kind: 'emission', layer: 'flow', resolveMode: 'engine', scope: ['PCF', 'PEF'],
          calcObject: '分时分区电力', indicator: '分时分区电力排放量', indicatorUnit: 'tCO₂e',
          formula: 'E = Σ(AD_i × EF_i)',
          appliedStandard: '(EU) 2021/2279', version: 'v1.0', status: '启用', updateTime: '2026-12-08',
          description: '按各时段 / 各分区电量分别取电碳因子后求和。Σ 由计算引擎内置实现（表达式求值器不支持 Σ），公式文本仅作展示与留痕',
          standardRefs: [
            { code: '(EU) 2021/2279', clause: 'Annex II 电力消耗', formulaCode: '', verified: false }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-12-08', note: '新建：分时分区电力，resolveMode=engine' }
          ],
          inputs: [
            { symbol: 'AD_i', dim: 'energy', unit: 'kWh'  },
            { symbol: 'EF_i', dim: 'co2/energy', unit: 'tCO₂e/kWh'  }
          ],
          params: [
            { symbol: 'AD_i', meaning: '第 i 个时段/分区的电量', unit: 'kWh', source: '数据采集'  },
            { symbol: 'EF_i', meaning: '第 i 个时段/分区的电碳因子', unit: 'tCO₂e/kWh', source: '电碳因子库'  }
          ]
        },

        // === 产品类·过程级（layer: process，编号段 FL-P11~P20）===
        {
          id: 'FL-P11', kind: 'aggregation', layer: 'process', resolveMode: 'engine', scope: ['PCF', 'PEF'],
          calcObject: '单元过程', indicator: '单元过程排放总量', indicatorUnit: 'tCO₂e',
          formula: 'E_proc = Σ E_flow,i',
          appliedStandard: '', version: 'v1.0', status: '启用', updateTime: '2026-12-08',
          description: '只累加本过程内的非产品流排放；产品流按 FL-P04 为 0，因此自然不贡献。量纲约定：质量一律用 kg、字段名带 _kg；对外展示（报表/看板）可整除折算为 t，但入库与计算内部不得混用两套单位',
          standardRefs: [],
          changelog: [
            { version: 'v1.1', date: '2026-12-08', note: '补量纲约定：质量单位统一 kg，避免报表按 t、采集按 kg 的跨量级误差' },
            { version: 'v1.0', date: '2026-12-08', note: '新建：过程汇总' }
          ],
          inputs: [
            { symbol: 'E_flow,i', dim: 'co2', unit: 'tCO₂e' }
          ],
          params: [
            { symbol: 'E_flow,i', meaning: '本过程第 i 条非产品流的排放量', unit: 'tCO₂e', source: '流级核算结果'  }
          ]
        },
        {
          id: 'FL-P12', kind: 'conversion', layer: 'process', resolveMode: 'engine', scope: ['PCF', 'PEF'],
          calcObject: '单元过程', indicator: '质量分配系数', indicatorUnit: '无量纲',
          formula: 'f_j = m_j ÷ Σ m_k',
          appliedStandard: '(EU) 2021/2279', version: 'v1.0', status: '启用', updateTime: '2026-12-08',
          description: '质量分配：分母为过程内全部产品流（主产品 + 共产品 + 副产品）的质量之和；不得只取副产品，否则主产品系数被算成 0。m_j 与 m_k 必须同单位（推荐 kg）；若占比则需在占比之后再做「分母为 0」校验',
          standardRefs: [
            { code: '(EU) 2021/2279', clause: 'Annex II 分配规则', formulaCode: '', verified: false }
          ],
          changelog: [
            { version: 'v1.1', date: '2026-12-08', note: '统一质量量纲为 kg（m_j / m_k），分配系数无量纲不受量级影响' },
            { version: 'v1.0', date: '2026-12-08', note: '新建：修正页面内仅取副产品质量为分母的缺陷' }
          ],
          inputs: [
            { symbol: 'm_j', dim: 'mass', unit: 'kg'  }
          ],
          params: [
            { symbol: 'm_j', meaning: '第 j 个产品的产量', unit: 'kg', source: '数据采集'  },
            { symbol: 'Σ m_k', meaning: '过程内全部产品产量之和', unit: 'kg', source: '数据采集'  }
          ]
        },
        {
          id: 'FL-P13', kind: 'conversion', layer: 'process', resolveMode: 'engine', scope: ['PCF', 'PEF'],
          calcObject: '单元过程', indicator: '经济/物理分配系数', indicatorUnit: '无量纲',
          formula: 'f_j = r_j ÷ Σ r_k',
          appliedStandard: '(EU) 2021/2279', version: 'v1.0', status: '启用', updateTime: '2026-12-08',
          description: '经济价值或物理量分配：规则名与各产物占比均由用户在阶段 2 边界配置中填报；Σ r_k 须等于 100%，否则阻断计算',
          standardRefs: [
            { code: '(EU) 2021/2279', clause: 'Annex II 分配规则', formulaCode: '', verified: false }
          ],
          changelog: [
            { version: 'v1.0', date: '2026-12-08', note: '新建：用户输入的分配规则与比例' }
          ],
          inputs: [
            { symbol: 'r_j', dim: 'dimensionless', unit: '%'  }
          ],
          params: [
            { symbol: 'r_j', meaning: '第 j 个产物填报的分配比例', unit: '%', source: '边界配置-用户输入'  },
            { symbol: 'Σ r_k', meaning: '全部产物分配比例之和（须为 100%）', unit: '%', source: '边界配置-用户输入'  }
          ]
        },
        {
          id: 'FL-P14', kind: 'conversion', layer: 'process', resolveMode: 'expression', scope: ['PCF', 'PEF'],
          calcObject: '单元过程', indicator: '产品承担排放量', indicatorUnit: 'tCO₂e',
          formula: 'E_j = E_proc × f_j',
          appliedStandard: '', version: 'v1.0', status: '启用', updateTime: '2026-12-08',
          description: '把过程排放按分配系数分摊到每个产品；同一过程内 Σ E_j 应等于 E_proc（误差 < 1e-6）',
          standardRefs: [],
          changelog: [
            { version: 'v1.0', date: '2026-12-08', note: '新建：分配后承担量' }
          ],
          inputs: [
            { symbol: 'E_proc', dim: 'co2', unit: 'tCO₂e' },
            { symbol: 'f_j', dim: 'dimensionless', unit: '-' }
          ],
          params: [
            { symbol: 'E_proc', meaning: '过程排放总量', unit: 'tCO₂e', source: 'FL-P11 结果'  },
            { symbol: 'f_j', meaning: '第 j 个产品的分配系数', unit: '无量纲', source: 'FL-P12 / FL-P13 结果'  }
          ]
        },
        {
          id: 'FL-P15', kind: 'conversion', layer: 'process', resolveMode: 'expression', scope: ['PCF', 'PEF'],
          calcObject: '单元过程', indicator: '分配后主产品排放', indicatorUnit: 'tCO₂e',
          formula: 'E_main = E_proc × f_main',
          appliedStandard: '', version: 'v1.0', status: '启用', updateTime: '2026-12-08',
          description: '仅作计算。f_main 为 0 且合计为 1 属建模错误，由阶段 6 数据校验项报出，不由公式拦截',
          standardRefs: [],
          changelog: [
            { version: 'v1.0', date: '2026-12-08', note: '新建：主产品承担量' }
          ],
          inputs: [
            { symbol: 'E_proc', dim: 'co2', unit: 'tCO₂e' },
            { symbol: 'f_main', dim: 'dimensionless', unit: '-' }
          ],
          params: [
            { symbol: 'E_proc', meaning: '过程排放总量', unit: 'tCO₂e', source: 'FL-P11 结果'  },
            { symbol: 'f_main', meaning: '主产品分配系数', unit: '无量纲', source: 'FL-P12 / FL-P13 结果'  }
          ]
        },

        // === 产品类·产品级（layer: product，编号段 FL-P21~P29）===
        {
          id: 'FL-P21', kind: 'aggregation', layer: 'product', resolveMode: 'engine', scope: ['PCF', 'PEF'],
          calcObject: '产品', indicator: '产品生命周期排放总量', indicatorUnit: 'tCO₂e',
          formula: 'E_total = Σ E_stage,s',
          appliedStandard: '', version: 'v1.0', status: '启用', updateTime: '2026-12-08',
          description: '按生命周期阶段汇总承担到本产品的排放。阶段范围由阶段 2 边界的 includedLifecycleStages 决定，公式不写死阶段名',
          standardRefs: [],
          changelog: [
            { version: 'v1.0', date: '2026-12-08', note: '新建：产品级阶段汇总' }
          ],
          inputs: [
            { symbol: 'E_stage,s', dim: 'co2', unit: 'tCO₂e' }
          ],
          params: [
            { symbol: 'E_stage,s', meaning: '第 s 个生命周期阶段承担到本产品的排放', unit: 'tCO₂e', source: '阶段级分配结果'  }
          ]
        },
        {
          id: 'FL-P22', kind: 'indicator', layer: 'product', resolveMode: 'expression', scope: ['PCF', 'PEF'],
          calcObject: '产品', indicator: '产品碳足迹', indicatorUnit: 'kgCO₂e/{声明单位}',
          formula: 'CFP = E_total ÷ Q',
          appliedStandard: '乘用车生命周期碳排放核算技术规范', version: 'v1.0', status: '启用', updateTime: '2026-12-08',
          description: '产品碳足迹：生命周期排放总量除以声明单位数量。indicatorUnit 默认口径为 kgCO₂e/{声明单位}（分母质量用 kg），保存时按阶段 2 的 unitDetail 渲染实际声明单位，如 kgCO₂e/kg、kgCO₂e/kWh、kgCO₂e/辆；整车等以件计量的产品按行业惯例改写分母，分子保持 kgCO₂e',
          standardRefs: [
            { code: '乘用车生命周期碳排放核算技术规范', clause: '第5.2.2.3条', formulaCode: 'CAR-UNIT-001', verified: false }
          ],
          changelog: [
            { version: 'v1.1', date: '2026-12-08', note: '澄清声明单位不预设 t/kg；将推荐默认单位写进描述' },
            { version: 'v1.0', date: '2026-12-08', note: '新建：替代 FL-021（后者口径为「排放总量 ÷ 产品数量」）' }
          ],
          inputs: [
            { symbol: 'E_total', dim: 'co2', unit: 'tCO₂e' },
            { symbol: 'Q', dim: 'count', unit: '声明单位'  }
          ],
          params: [
            { symbol: 'E_total', meaning: '产品生命周期排放总量', unit: 'tCO₂e', source: 'FL-P21 结果'  },
            { symbol: 'Q', meaning: '声明单位数量', unit: '声明单位', source: '阶段 2 单元信息 unitDetail'  }
          ]
        },
        {
          id: 'FL-P23', kind: 'conversion', layer: 'product', resolveMode: 'expression', scope: ['PCF', 'PEF'],
          calcObject: '产品', indicator: '阶段排放占比', indicatorUnit: '%',
          formula: 'w_s = E_stage,s ÷ E_total',
          appliedStandard: '', version: 'v1.0', status: '启用', updateTime: '2026-12-08',
          description: '阶段 8 分析用；分母为 0 时返回失败（表达式求值器已内置「除数为 0」）',
          standardRefs: [],
          changelog: [
            { version: 'v1.0', date: '2026-12-08', note: '新建：阶段占比' }
          ],
          inputs: [
            { symbol: 'E_stage,s', dim: 'co2', unit: 'tCO₂e' },
            { symbol: 'E_total', dim: 'co2', unit: 'tCO₂e' }
          ],
          params: [
            { symbol: 'E_stage,s', meaning: '第 s 阶段排放', unit: 'tCO₂e', source: '阶段级结果'  },
            { symbol: 'E_total', meaning: '生命周期排放总量', unit: 'tCO₂e', source: 'FL-P21 结果'  }
          ]
        },
        {
          id: 'FL-P24', kind: 'conversion', layer: 'product', resolveMode: 'expression', scope: ['PCF', 'PEF'],
          calcObject: '产品', indicator: '过程排放占比', indicatorUnit: '%',
          formula: 'w_p = E_proc,p ÷ E_total',
          appliedStandard: '', version: 'v1.0', status: '启用', updateTime: '2026-12-08',
          description: '下钻链路（产品 → 阶段 → 过程 → 流）第四级百分比的数据来源',
          standardRefs: [],
          changelog: [
            { version: 'v1.0', date: '2026-12-08', note: '新建：过程占比' }
          ],
          inputs: [
            { symbol: 'E_proc,p', dim: 'co2', unit: 'tCO₂e' },
            { symbol: 'E_total', dim: 'co2', unit: 'tCO₂e' }
          ],
          params: [
            { symbol: 'E_proc,p', meaning: '第 p 个单元过程承担量', unit: 'tCO₂e', source: 'FL-P14 结果'  },
            { symbol: 'E_total', meaning: '生命周期排放总量', unit: 'tCO₂e', source: 'FL-P21 结果'  }
          ]
        }
      ]
