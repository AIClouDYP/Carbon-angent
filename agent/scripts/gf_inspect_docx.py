from docx import Document
from pathlib import Path
base=Path(r"E:\Work_pro\projects\零碳园区_智能体\98输出材料\06绿色工厂\行业细则\C3610_机械行业_汽车整车\_原始文件")
for f in sorted(base.glob('*.docx')):
    doc=Document(f)
    paras=[p.text.strip() for p in doc.paragraphs if p.text.strip()]
    print('FILE',f.name,'paragraphs',len(paras),'tables',len(doc.tables))
    print(' | '.join(paras[:8]))