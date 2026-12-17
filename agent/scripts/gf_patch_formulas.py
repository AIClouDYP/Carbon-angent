from openpyxl import load_workbook
p=r"E:\Work_pro\projects\零碳园区_智能体\98输出材料\06绿色工厂\行业细则\C3610_机械行业_汽车整车\C3610_机械行业_汽车整车_规则底稿.xlsx"
wb=load_workbook(p)
ws=wb["评价指标"]
ws["J12"]="Kr = Zr / (Z + Zw) × 100%"
ws["J18"]="Rcyc = (mD预处理 + mD拆解 + mM + mTr) / mV × 100%"
ws["J19"]="Rcov = (mD预处理 + mD拆解 + mM + mTr + mTe) / mV × 100%"
ws["K18"]="Rcyc：汽车产品可再利用率；mD预处理：预处理阶段可再利用材料质量；mD拆解：拆解阶段可再利用材料质量；mM：金属材料质量；mTr：非金属材料中可再利用材料质量；mV：汽车产品总质量"
ws["K19"]="Rcov：汽车产品可回收利用率；mD预处理：预处理阶段可回收材料质量；mD拆解：拆解阶段可回收材料质量；mM：金属材料质量；mTr：非金属材料中可回收材料质量；mTe：非金属材料中可回收利用材料质量；mV：汽车产品总质量"
wb.save(p)
print("patched")