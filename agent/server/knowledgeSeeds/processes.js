module.exports = [
        {
          id: 'UP-001', name: '原料获取（金属+塑料）', stage: '原材料获取', industry: '通用', allocation: 'mass', verified: true,
          inputs: [
            { name: '非合金钢', value: '620', unit: 'kg', factor: '2.12', factorUnit: 'kgCO₂e/kg', flowType: 'elementary', listType: 'raw_material' },
            { name: '铸造铝合金', value: '85', unit: 'kg', factor: '8.52', factorUnit: 'kgCO₂e/kg', flowType: 'elementary', listType: 'raw_material' },
            { name: '热塑性塑料', value: '135', unit: 'kg', factor: '2.73', factorUnit: 'kgCO₂e/kg', flowType: 'elementary', listType: 'raw_material' },
            { name: '橡胶', value: '75', unit: 'kg', factor: '2.95', factorUnit: 'kgCO₂e/kg', flowType: 'elementary', listType: 'raw_material' },
            { name: '铜(线束)', value: '28', unit: 'kg', factor: '3.48', factorUnit: 'kgCO₂e/kg', flowType: 'elementary', listType: 'raw_material' },
            { name: '原材料入厂物流', value: '8500', unit: 't·km', factor: '0.148', factorUnit: 'kgCO₂e/t·km', flowType: 'elementary', listType: 'transport' }
          ],
          outputs: [
            { name: '汽车零部件毛坯', value: '1388', unit: 'kg', factor: null, factorUnit: null, flowType: 'product', listType: 'main_product' }
          ]
        },
        {
          id: 'UP-002', name: '原材料包装', stage: '原材料获取', industry: '通用', allocation: 'mass', verified: true,
          inputs: [
            { name: '瓦楞纸', value: '12', unit: 'kg', factor: '1.08', factorUnit: 'kgCO₂e/kg', flowType: 'elementary', listType: 'packaging' }
          ],
          outputs: [
            { name: '废瓦楞纸', value: '3', unit: 'kg', factor: '0.52', factorUnit: 'kgCO₂e/kg', flowType: 'elementary', listType: 'solid_waste' }
          ]
        },
        {
          id: 'UP-003', name: '涂装工序', stage: '整车生产', industry: '汽车', allocation: 'mass', verified: true,
          inputs: [
            { name: '市电', value: '1200', unit: 'kWh', factor: '0.581', factorUnit: 'kgCO₂e/kWh', flowType: 'elementary', listType: 'energy' },
            { name: '热力', value: '15000', unit: 'MJ', factor: '0.092', factorUnit: 'kgCO₂e/MJ', flowType: 'elementary', listType: 'energy' },
            { name: '天然气使用', value: '850', unit: 'Nm³', factor: '2.162', factorUnit: 'kgCO₂e/Nm³', flowType: 'elementary', listType: 'energy' },
            { name: '水', value: '850', unit: 't', factor: '0.193', factorUnit: 'kgCO₂e/t', flowType: 'elementary', listType: 'resource' }
          ],
          outputs: [
            { name: 'VOC焚烧', value: '120', unit: 'kg', factor: '2.52', factorUnit: 'kgCO₂e/kg', flowType: 'elementary', listType: 'waste_gas' },
            { name: '污泥', value: '280', unit: 'kg', factor: '0.486', factorUnit: 'kgCO₂e/kg', flowType: 'elementary', listType: 'solid_waste' },
            { name: '废水', value: '950', unit: 'm³', factor: '0.296', factorUnit: 'kgCO₂e/m³', flowType: 'elementary', listType: 'wastewater' }
          ]
        },
        {
          id: 'UP-004', name: '焊接工序', stage: '整车生产', industry: '汽车', allocation: 'mass', verified: true,
          inputs: [
            { name: '市电', value: '2800', unit: 'kWh', factor: '0.581', factorUnit: 'kgCO₂e/kWh', flowType: 'elementary', listType: 'energy' },
            { name: 'CO₂保护气', value: '0.12', unit: 't', factor: '0.705', factorUnit: 'kgCO₂e/t', flowType: 'elementary', listType: 'resource' }
          ],
          outputs: [
            { name: 'CO₂排放', value: '0.12', unit: 't', factor: '1.401', factorUnit: 'kgCO₂e/t', flowType: 'elementary', listType: 'waste_gas' },
            { name: '废水', value: '85', unit: 'm³', factor: '0.296', factorUnit: 'kgCO₂e/m³', flowType: 'elementary', listType: 'wastewater' }
          ]
        },
        {
          id: 'UP-005', name: '冲压工序', stage: '整车生产', industry: '汽车', allocation: 'mass', verified: true,
          inputs: [
            { name: '市电', value: '1800', unit: 'kWh', factor: '0.581', factorUnit: 'kgCO₂e/kWh', flowType: 'elementary', listType: 'energy' },
            { name: '水', value: '65', unit: 't', factor: '0.193', factorUnit: 'kgCO₂e/t', flowType: 'elementary', listType: 'resource' }
          ],
          outputs: [
            { name: '边角料（废钢）', value: '42', unit: 'kg', factor: '1.05', factorUnit: 'kgCO₂e/kg', flowType: 'elementary', listType: 'solid_waste' },
            { name: '废水', value: '35', unit: 'm³', factor: '0.296', factorUnit: 'kgCO₂e/m³', flowType: 'elementary', listType: 'wastewater' }
          ]
        },
        {
          id: 'UP-006', name: '总装工序', stage: '整车生产', industry: '汽车', allocation: 'mass', verified: true,
          inputs: [
            { name: '市电', value: '1200', unit: 'kWh', factor: '0.581', factorUnit: 'kgCO₂e/kWh', flowType: 'elementary', listType: 'energy' },
            { name: '水', value: '45', unit: 't', factor: '0.193', factorUnit: 'kgCO₂e/t', flowType: 'elementary', listType: 'resource' }
          ],
          outputs: [
            { name: '燃油乘用车整车', value: '1', unit: '辆', factor: null, factorUnit: null, flowType: 'product', listType: 'main_product' }
          ]
        },
        {
          id: 'UP-007', name: '分销物流（海陆联运）', stage: '分销运输', industry: '通用', allocation: 'mass', verified: true,
          inputs: [
            { name: '国际海运', value: '8000', unit: 't·km', factor: '0.011', factorUnit: 'kgCO₂e/t·km', flowType: 'elementary', listType: 'transport' },
            { name: '国内公路', value: '1500', unit: 't·km', factor: '0.085', factorUnit: 'kgCO₂e/t·km', flowType: 'elementary', listType: 'transport' },
            { name: '国内水运', value: '1800', unit: 't·km', factor: '0.024', factorUnit: 'kgCO₂e/t·km', flowType: 'elementary', listType: 'transport' }
          ],
          outputs: [
            { name: '已交付产品', value: '1', unit: '批', factor: null, factorUnit: null, flowType: 'product', listType: 'main_product' }
          ]
        },
        {
          id: 'UP-008', name: '燃油车使用环节', stage: '使用阶段', industry: '汽车', allocation: 'mass', verified: true,
          inputs: [
            { name: '汽油燃烧', value: '7500', unit: 'kg', factor: '2.925', factorUnit: 'kgCO₂e/kg', flowType: 'elementary', listType: 'energy' },
            { name: '机油消耗', value: '85', unit: 'kg', factor: '1.488', factorUnit: 'kgCO₂e/kg', flowType: 'elementary', listType: 'consumable' },
            { name: '轮胎磨损', value: '32', unit: 'kg', factor: '2.95', factorUnit: 'kgCO₂e/kg', flowType: 'elementary', listType: 'consumable' }
          ],
          outputs: [
            { name: 'CO₂尾气排放', value: '23500', unit: 'kg', factor: '1.0', factorUnit: 'kgCO₂e/kg', flowType: 'elementary', listType: 'waste_gas' },
            { name: '退役车辆', value: '1', unit: '辆', factor: null, factorUnit: null, flowType: 'product', listType: 'main_product' }
          ]
        },
        {
          id: 'UP-009', name: '拆解报废（金属回收）', stage: '报废回收', industry: '汽车', allocation: 'mass', verified: true,
          inputs: [
            { name: '市电', value: '850', unit: 'kWh', factor: '0.581', factorUnit: 'kgCO₂e/kWh', flowType: 'elementary', listType: 'energy' },
            { name: '柴油使用', value: '1800', unit: 'MJ', factor: '0.072', factorUnit: 'kgCO₂e/MJ', flowType: 'elementary', listType: 'energy' }
          ],
          outputs: [
            { name: '废钢-mM', value: '620', unit: 'kg', factor: null, factorUnit: null, flowType: 'product', listType: 'by_product' },
            { name: '废塑料-mTe', value: '85', unit: 'kg', factor: null, factorUnit: null, flowType: 'product', listType: 'by_product' },
            { name: '轮胎-mp', value: '75', unit: 'kg', factor: null, factorUnit: null, flowType: 'product', listType: 'by_product' },
            { name: '废电池-mp', value: '18', unit: 'kg', factor: null, factorUnit: null, flowType: 'product', listType: 'by_product' },
            { name: '废液-mp', value: '25', unit: 'kg', factor: '0.65', factorUnit: 'kgCO₂e/kg', flowType: 'elementary', listType: 'wastewater' }
          ]
        },
        {
          id: 'UP-010', name: '电池组装工序', stage: '整车生产', industry: '电池', allocation: 'mass', verified: false,
          inputs: [
            { name: '市电', value: '3500', unit: 'kWh', factor: '0.581', factorUnit: 'kgCO₂e/kWh', flowType: 'elementary', listType: 'energy' },
            { name: '正极材料(NCM)', value: '180', unit: 'kg', factor: '14.8', factorUnit: 'kgCO₂e/kg', flowType: 'elementary', listType: 'raw_material' },
            { name: '负极材料(石墨)', value: '95', unit: 'kg', factor: '3.2', factorUnit: 'kgCO₂e/kg', flowType: 'elementary', listType: 'raw_material' },
            { name: '电解液', value: '75', unit: 'kg', factor: '5.8', factorUnit: 'kgCO₂e/kg', flowType: 'elementary', listType: 'raw_material' }
          ],
          outputs: [
            { name: '动力电池包', value: '1', unit: '套', factor: null, factorUnit: null, flowType: 'product', listType: 'main_product' },
            { name: '废电解液', value: '8', unit: 'kg', factor: '1.83', factorUnit: 'kgCO₂e/kg', flowType: 'elementary', listType: 'wastewater' }
          ]
        },
        {
          id: 'UP-011', name: '光伏组件生产', stage: '整车生产', industry: '光伏', allocation: 'mass', verified: false,
          inputs: [
            { name: '市电', value: '2200', unit: 'kWh', factor: '0.581', factorUnit: 'kgCO₂e/kWh', flowType: 'elementary', listType: 'energy' },
            { name: '硅片', value: '180', unit: 'kg', factor: '12.5', factorUnit: 'kgCO₂e/kg', flowType: 'elementary', listType: 'raw_material' },
            { name: '玻璃', value: '320', unit: 'kg', factor: '1.35', factorUnit: 'kgCO₂e/kg', flowType: 'elementary', listType: 'raw_material' },
            { name: '铝边框', value: '45', unit: 'kg', factor: '8.16', factorUnit: 'kgCO₂e/kg', flowType: 'elementary', listType: 'raw_material' }
          ],
          outputs: [
            { name: '光伏组件', value: '1', unit: '块', factor: null, factorUnit: null, flowType: 'product', listType: 'main_product' },
            { name: '废硅片', value: '5', unit: 'kg', factor: '1.2', factorUnit: 'kgCO₂e/kg', flowType: 'elementary', listType: 'solid_waste' }
          ]
        }
      ]
