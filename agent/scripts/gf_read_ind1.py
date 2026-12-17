import json
from pathlib import Path
p=Path("agent/scripts/gf_indicators_1.json")
d=json.loads(p.read_text(encoding="utf-8"))
print(len(d["rows"]),d["rows"][0][0])