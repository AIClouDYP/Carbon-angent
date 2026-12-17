from openpyxl import load_workbook
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.utils import get_column_letter
from pathlib import Path
from hashlib import sha256
import os

root=Path(r"E:\Work_pro\projects\零碳园区_智能体\98输出材料\06绿色工厂\行业细则")
industry=root/"C3610_机械行业_汽车整车"
raw=industry/"_原始文件"
book=root/"_02_官方来源登记.xlsx"
wb=load_workbook(book)
ws=wb["官方来源登记"]
# Clear existing table rows below the header.
for row in ws.iter_rows(min_row=6, max_row=ws.max_row):
    for cell in row:
        cell.value=None

def h(p): return sha256(p.read_bytes()).hexdigest()
def row(kind, name, role, level, region, industry_name, year, path, state, check, note):
    p=Path(path)
    return [kind,name,role,level,region,industry_name,year,str(p),p.stat().st_size if p.exists() else "",h(p) if p.exists() else "",state,check,note]

rows=[
row("公共标准","国民经济行业分类.pdf","GB/T 4754-2017 国民经济行业分类","公共","全国","通用","2017",root/"国民经济行业分类.pdf","已归档","已确认","公共文件，供所有行业引用，不在行业目录重复复制"),
row("公共标准","规模以上工业产品产量目录.pdf","规模以上工业产品产量目录","公共","全国","通用","2026",root/"规模以上工业产品产量目录.pdf","已归档","已确认","公共文件，供企业基本信息中的产品产量填报参考"),
row("在线表导出","C3610_评价指标表_国家级_汽车整车_2026.xlsx","汽车整车评价指标表（官方在线表导出）","国家级","不涉及","机械行业 / 汽车整车","2026",raw/"C3610_评价指标表_国家级_汽车整车_2026.xlsx","已归档","已解析","官方原表共49行、96个合并单元格；展开为20条逻辑指标和46条明细行"),
row("官方附件","C3610_绿色工厂指标计算方法_国家级_汽车整车_2026.docx","绿色工厂指标计算方法","国家级","不涉及","机械行业 / 汽车整车","2026",raw/"C3610_绿色工厂指标计算方法_国家级_汽车整车_2026.docx","已归档","已确认","官方附件，含各指标计算方法"),
row("官方附件","C3610_绿色工厂指标计算过程表及附件模板_国家级_汽车整车_2026.docx","指标计算过程表及其附件模板","国家级","不涉及","机械行业 / 汽车整车","2026",raw/"C3610_绿色工厂指标计算过程表及附件模板_国家级_汽车整车_2026.docx","已归档","已确认","官方模板，含指标计算过程表"),
row("官方附件","C3610_可再生能源电力消费核算清单模板_国家级_汽车整车_2026.docx","可再生能源电力消费核算清单模板","国家级","不涉及","机械行业 / 汽车整车","2026",raw/"C3610_可再生能源电力消费核算清单模板_国家级_汽车整车_2026.docx","已归档","已确认","官方模板，含核算清单及明细表"),
row("官方附件","C3610_绿色工厂建设经验模板_国家级_汽车整车_2026.docx","绿色工厂建设经验模板","国家级","不涉及","机械行业 / 汽车整车","2026",raw/"C3610_绿色工厂建设经验模板_国家级_汽车整车_2026.docx","已归档","已确认","与根目录手动下载版本哈希一致，不重复复制"),
row("官方附件","C3610_真实性自我声明模板_国家级_汽车整车_2026.docx","真实性自我声明模板","国家级","不涉及","机械行业 / 汽车整车","2026",raw/"C3610_真实性自我声明模板_国家级_汽车整车_2026.docx","已归档","已确认","由企业签署盖章，第三方不得代签"),
row("官方附件","C3610_参考标准清单_国家级_汽车整车_2026.xlsx","参考标准清单","国家级","不涉及","机械行业 / 汽车整车","2026",raw/"C3610_参考标准清单_国家级_汽车整车_2026.xlsx","已归档","已解析","官方附件，用于指标对标标准与限额"),
row("通用示例","C3610_能源消耗强度填写示例_国家级_汽车整车_2026.xlsx","能源消耗强度填写示例","国家级","不涉及","通用","2026",raw/"C3610_能源消耗强度填写示例_国家级_汽车整车_2026.xlsx","已归档","已确认","通用填写示例，不是汽车整车专用指标数据"),
row("通用示例","C3610_取水强度填写示例_国家级_汽车整车_2026.xlsx","取水强度填写示例","国家级","不涉及","通用","2026",raw/"C3610_取水强度填写示例_国家级_汽车整车_2026.xlsx","已归档","已确认","通用填写示例，不是汽车整车专用指标数据"),
row("行业底稿","C3610_机械行业_汽车整车_规则底稿.xlsx","行业规则整理工作簿","国家级","不涉及","机械行业 / 汽车整车","2026",industry/"C3610_机械行业_汽车整车_规则底稿.xlsx","已生成","待确认","含企业基本信息、基本要求、20条逻辑评价指标、46条官方明细、真实性承诺、差异与待确认事项"),
]
headers=["文件类别","文件名称","业务用途","申报层级","申报地区","行业","年度","本地路径","文件大小","SHA256","归档状态","核对状态","备注"]
for c,v in enumerate(headers,2): ws.cell(5,c,v)
for r,vals in enumerate(rows,6):
    for c,v in enumerate(vals,2): ws.cell(r,c,v)
# Style table.
primary="233B50"; white="FFFFFF"; text="1F2937"
for c in range(2,15):
    cell=ws.cell(5,c); cell.fill=PatternFill("solid",fgColor=primary); cell.font=Font(name="Helvetica Neue",size=10,bold=True,color=white); cell.alignment=Alignment(horizontal="center",vertical="center",wrap_text=True)
for r in range(6,6+len(rows)):
    for c in range(2,15):
        cell=ws.cell(r,c); cell.font=Font(name="Helvetica Neue",size=10,color=text); cell.alignment=Alignment(vertical="center",wrap_text=True)
    ws.row_dimensions[r].height=42
widths=[16,58,40,14,16,28,10,95,12,68,14,14,48]
for i,w in enumerate(widths,2): ws.column_dimensions[get_column_letter(i)].width=w
ws.row_dimensions[5].height=34
ws.freeze_panes="B6"
ws.auto_filter.ref=f"B5:N{5+len(rows)}"
wb.save(book)
print('saved',book,'rows',len(rows))