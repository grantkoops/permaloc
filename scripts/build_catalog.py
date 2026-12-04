"""Convert Permaloc's product data workbook into knowledge/catalog.json.

Usage: python3 scripts/build_catalog.py [path/to/catalog.xlsx]
Re-run after editing the workbook, then commit both files.

Sheets used: "Product Data" (one row per part number), "Product Line Data" (links per line),
"Finishes Data". Corrections applied here (the workbook itself is left unchanged):
- inch values typed with a feet mark (3/16' -> 3/16", 2.75' -> 2.75"); 12' stakes -> 12"
- description finish words that contradict the Finish column (finish column wins)
- supplier sourcing details in fastener descriptions are dropped
- "Calculated waste" (length lost to the overlap at each joint, as a fraction of the piece) is kept per
  product line and piece length in "joint_waste", for the quantity calculator
- alternate/accessory part numbers that have no row of their own are dropped (logged as warnings)
"""
import json
import re
import sys
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "knowledge/source/catalog.xlsx"
OUT = ROOT / "knowledge/catalog.json"

FIELDS = {  # workbook column -> catalog key
    "Part Number": "part",
    "Description": "description",
    "Product Line": "line",
    "Thickness": "thickness",
    "Depth/Height": "height",
    "Base length": "base",
    "Part Length": "length",
    "Finish": "finish",
    "Lbs per piece": "lbs_per_piece",
    "# of Stakes included": "stakes_included",
    "Maximum stakes per piece": "max_stakes",
    "Connection": "connection",
    "Alternate length - part number(s)": "alt_length",
    "Alternate finishes - part number(s)": "alt_finishes",
    "Alternate product line - part number(s)": "alt_product_line",
    "Alternate lower cost - part numbers": "alt_lower_cost",
    "Alternate updgrade - part number(s)": "upgrade",
    "Box quantity": "box_quantity",
    "Box part number": "box_part",
    "Option stakes": "option_stakes",
    "Accessories": "accessories",
    "Stock/Special Order": "availability",
    "Material": "material",
    "Alloy": "alloy",
    "Recycleable": "recyclable",
    "Recylced Content": "recycled_content",
    "Manufacturing Point": "made_in",
}
REF_FIELDS = ["alt_length", "alt_finishes", "alt_product_line", "alt_lower_cost", "upgrade", "option_stakes", "accessories"]
DIM_FIELDS = ["thickness", "height", "base"]
LINE_NAMES = {"ProSLide End Stake Adapter": "ProSlide End Stake Adapter"}


def text(v):
    if v is None:
        return None
    s = str(v).strip()
    if s == "" or s.upper() == "N/A":
        return None
    return re.sub(r"\s+", " ", s)


def fix_dim(s):
    """Dimensions are inches (or mm): a trailing feet mark is a typo."""
    if s and s.endswith("'"):
        return s[:-1] + '"'
    return s


def refs(v):
    s = text(v)
    if not s:
        return []
    return [p for p in re.split(r"[,\s]+", s) if p and p.upper() != "N/A"]


def main():
    wb = openpyxl.load_workbook(SRC, data_only=True)
    ws = wb["Product Data"]
    rows = list(ws.iter_rows(values_only=True))
    header = [text(h) for h in rows[0]]
    col = {h: i for i, h in enumerate(header) if h}
    warnings = []

    parts = []
    joint_waste = {}  # line -> {piece length ft: fraction}
    for raw in rows[1:]:
        if not any(v not in (None, "") for v in raw):
            continue
        r = {key: raw[col[name]] if name in col else None for name, key in FIELDS.items()}
        rec = {k: text(v) for k, v in r.items()}
        rec["lbs_per_piece"] = r["lbs_per_piece"] if isinstance(r["lbs_per_piece"], (int, float)) and r["lbs_per_piece"] > 0 else None
        for k in ("stakes_included", "max_stakes"):
            rec[k] = r[k] if isinstance(r[k], int) else None
        rec["box_quantity"] = r["box_quantity"] if isinstance(r["box_quantity"], int) else text(r["box_quantity"])
        rec["line"] = LINE_NAMES.get(rec["line"], rec["line"])
        for k in DIM_FIELDS:
            rec[k] = fix_dim(rec[k])
        if rec["length"] == "12'" and (rec["line"] or "").startswith("Stakes"):
            rec["length"] = '12"'
        w = raw[col["Calculated waste"]] if "Calculated waste" in col else None
        m = re.fullmatch(r"(\d+(?:\.\d+)?)'", rec["length"] or "")
        if isinstance(w, (int, float)) and m and rec["line"]:
            ft = m[1].rstrip("0").rstrip(".") if "." in m[1] else m[1]
            seen = joint_waste.setdefault(rec["line"], {}).setdefault(ft, w)
            if seen != w:
                warnings.append(f"{rec['part']}: calculated waste {w} differs from {seen} for other {rec['line']} {ft}' pieces")
        desc = rec["description"] or ""
        desc = re.split(r";\s*(Fastenal|Fastener SuperStore)", desc)[0].strip()  # supplier sourcing
        fin = rec["finish"]
        if fin and fin != "Mill Finish" and desc.endswith("Mill Finish"):
            desc = desc[: -len("Mill Finish")] + fin
        if fin == "Black DuraFlex" and desc.endswith("Black Finish"):
            desc = desc[: -len("Black Finish")] + fin
        desc = re.sub(r'(\s)(0\d\d)"x', r'\1.\2"x', desc)  # 075"x -> .075"x
        # 0.65"x where the thickness column says .065" (21500V) -> .065"x
        if rec.get("thickness"):
            desc = re.sub(r'(\s)0\.(\d\d)"x', lambda m: f'{m[1]}.0{m[2]}"x' if rec["thickness"] == f'0.0{m[2]}"' else m[0], desc)
        rec["description"] = desc
        for k in REF_FIELDS:
            rec[k] = refs(rec[k])
        parts.append(rec)

    known = {p["part"] for p in parts}
    for p in parts:
        for k in REF_FIELDS:
            missing = [x for x in p[k] if x not in known]
            if missing:
                warnings.append(f"{p['part']} {k}: dropped unknown {', '.join(missing)}")
            p[k] = [x for x in p[k] if x in known]
        if not p["availability"]:
            warnings.append(f"{p['part']}: no stock/special-order status")

    # Product line links
    lines = {}
    ws2 = wb["Product Line Data"]
    r2 = [r for r in ws2.iter_rows(values_only=True) if any(v not in (None, "") for v in r)]
    h2 = [text(h) for h in r2[0]]
    for r in r2[1:]:
        d = {h2[i]: text(v) for i, v in enumerate(r) if i < len(h2) and h2[i]}
        name = LINE_NAMES.get(d.get("Product Line"), d.get("Product Line"))
        lines[name] = {
            "product_page": d.get("Product Hyperlink"),
            "spec_10_part": d.get("10 part spec hyperlink"),
            "spec_3_part": d.get("3 part spec generator"),
            "tech_sheet": d.get("Technical Data sheet"),
            "install_instructions": d.get("Install Instructions"),
            "install_video": d.get("Install Video"),
        }

    finishes = []
    ws3 = wb["Finishes Data"]
    r3 = [r for r in ws3.iter_rows(values_only=True) if any(v not in (None, "") for v in r)]
    for r in r3[1:]:
        desc = (text(r[2]) or "").replace("Electrostatcially", "Electrostatically").replace("backed on", "baked on")
        finishes.append({"finish": text(r[0]), "description": desc, "standard": text(r[3])})

    OUT.write_text(json.dumps({"source": SRC.name, "parts": parts, "lines": lines, "finishes": finishes, "joint_waste": joint_waste}, indent=1, ensure_ascii=False) + "\n")
    print(f"Wrote {OUT.relative_to(ROOT)}: {len(parts)} parts, {len(lines)} product lines, {len(finishes)} finishes")
    print(f"{len(warnings)} warnings")
    for w in warnings:
        print("  -", w)


if __name__ == "__main__":
    main()
