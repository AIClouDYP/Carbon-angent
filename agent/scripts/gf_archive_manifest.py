from openpyxl import load_workbook
from pathlib import Path
from hashlib import sha256
root=Path(r"E:\Work_pro\projects\零碳园区_智能体\98输出材料\06绿色工厂\行业细则")
industry=root/"C3610_机械行业_汽车整车"
raw=industry/"_原始文件"
files=[]
for p in sorted(root.glob("*.pdf")):
    files.append(("公共标准",p))
for p in sorted(industry.glob("*.xlsx")):
    files.append(("行业规则底稿",p))
for p in sorted(raw.glob("C3610_*")):
    files.append(("官方原件",p))
for kind,p in files:
    h=sha256(p.read_bytes()).hexdigest()
    print(kind,p.name,p.stat().st_size,h)