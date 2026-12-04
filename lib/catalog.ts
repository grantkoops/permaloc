import fs from "node:fs";
import path from "node:path";

// Permaloc's product catalog, generated from knowledge/source/catalog.xlsx by scripts/build_catalog.py.

type Part = {
  part: string;
  description: string;
  line: string;
  thickness: string | null;
  height: string | null;
  base: string | null;
  length: string | null;
  finish: string | null;
  lbs_per_piece: number | null;
  stakes_included: number | null;
  max_stakes: number | null;
  connection: string | null;
  alt_length: string[];
  alt_finishes: string[];
  alt_product_line: string[];
  alt_lower_cost: string[];
  upgrade: string[];
  box_quantity: number | string | null;
  box_part: string | null;
  option_stakes: string[];
  accessories: string[];
  availability: string | null;
  material: string | null;
  alloy: string | null;
  recyclable: string | null;
  recycled_content: string | null;
  made_in: string | null;
};
type LineInfo = Record<string, string | null>;
type Catalog = {
  parts: Part[];
  lines: Record<string, LineInfo>;
  finishes: { finish: string; description: string; standard: string | null }[];
  /** Permaloc's "Calculated waste": fraction of each piece lost to the overlap at the joint, by line and piece length (ft). */
  joint_waste?: Record<string, Record<string, number>>;
};

let cache: Catalog | null = null;
function load(): Catalog | null {
  if (cache) return cache;
  try {
    cache = JSON.parse(fs.readFileSync(path.join(process.cwd(), "knowledge", "catalog.json"), "utf8"));
  } catch {
    console.error("[catalog] knowledge/catalog.json missing or invalid");
    return null;
  }
  return cache;
}

/** Fraction of a piece's length lost to the joint overlap (Permaloc's figure), or null when the catalog has none. */
export function jointWaste(line: string, pieceLengthFt: number): number | null {
  const w = load()?.joint_waste?.[line]?.[String(pieceLengthFt)];
  return typeof w === "number" ? w : null;
}

export function catalogPartCount(): number {
  return load()?.parts.length ?? 0;
}

export function catalogLines(): string[] {
  return Object.keys(load()?.lines ?? {}).sort();
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** '1-5/8"' -> 1.625, '3/16"' -> 0.1875, '0.075"' -> 0.075, "8'" -> 96 (inches), '30mm' -> 1.18 */
export function toInches(s: string | number | null | undefined): number | null {
  if (s == null) return null;
  const t = String(s).trim().toLowerCase();
  const feet = /'|ft/.test(t) && !/"/.test(t);
  const mm = /mm$/.test(t);
  const m2 = /^\d+(\.\d+)?m$/.test(t);
  const core = t.replace(/["'a-z\s]/g, "");
  let v: number | null = null;
  let m = core.match(/^(\d+)-(\d+)\/(\d+)$/);
  if (m) v = +m[1] + +m[2] / +m[3];
  else if ((m = core.match(/^(\d+)\/(\d+)$/))) v = +m[1] / +m[2];
  else if (core !== "" && !isNaN(+core)) v = +core;
  if (v == null) return null;
  if (feet) return v * 12;
  if (mm) return v / 25.4;
  if (m2) return v * 39.37;
  return v;
}
const near = (a: number | null, b: number | null, tol = 0.01) => a != null && b != null && Math.abs(a - b) <= tol;

const NOT_LISTED = "Not listed - refer the visitor to a Permaloc sales representative";

function brief(p: Part) {
  return `${p.part} (${p.description})`;
}

function present(p: Part, byPart: Map<string, Part>, includeAlternates: boolean) {
  const names = (ids: string[]) => ids.map((id) => (byPart.get(id) ? brief(byPart.get(id)!) : id));
  return {
    part_number: p.part,
    description: p.description,
    product_line: p.line,
    thickness: p.thickness,
    height: p.height,
    base: p.base,
    length: p.length,
    finish: p.finish,
    lbs_per_piece: p.lbs_per_piece ?? "not listed",
    stakes_included: p.stakes_included,
    max_stakes_per_piece: p.max_stakes,
    connection: p.connection,
    box_quantity: p.box_quantity,
    box_part_number: p.box_part,
    availability: p.availability ?? NOT_LISTED,
    optional_stakes: names(p.option_stakes),
    accessories: names(p.accessories),
    material: p.material,
    alloy: p.alloy,
    made_in: p.made_in,
    recyclable: p.recyclable,
    recycled_content: p.recycled_content,
    upgrade_options: names(p.upgrade),
    ...(includeAlternates
      ? {
          other_lengths: names(p.alt_length),
          other_finishes: names(p.alt_finishes),
          other_product_line: names(p.alt_product_line),
          lower_cost_options: names(p.alt_lower_cost),
        }
      : {}),
  };
}

export type CatalogQuery = {
  part_number?: string;
  product_line?: string;
  height?: string;
  thickness?: string;
  finish?: string;
  length?: string;
  text?: string;
  include_alternates?: boolean;
};

export function lookupCatalog(q: CatalogQuery) {
  const data = load();
  if (!data) return { error: "Catalog not loaded. Suggest contacting Permaloc at 1-800-356-9660." };
  const byPart = new Map(data.parts.map((p) => [p.part, p]));
  const include = !!q.include_alternates;

  if (q.part_number) {
    const key = q.part_number.trim().toUpperCase();
    const p = byPart.get(key) ?? data.parts.find((x) => x.part.toUpperCase() === key || x.box_part?.toUpperCase() === key);
    if (!p) return { status: "not_found", note: `No part ${q.part_number} in Permaloc's catalog.` };
    return { status: "found", count: 1, parts: [present(p, byPart, include)], line_info: data.lines[p.line] ?? null };
  }

  let rows = data.parts;
  if (q.product_line) {
    const want = norm(q.product_line);
    const exact = rows.filter((p) => norm(p.line) === want);
    rows = exact.length ? exact : rows.filter((p) => norm(p.line).includes(want));
  }
  if (q.height) {
    const h = toInches(q.height);
    rows = rows.filter((p) => near(toInches(p.height), h, 0.06));
  }
  if (q.thickness) {
    const t = toInches(q.thickness);
    rows = rows.filter((p) => near(toInches(p.thickness), t, 0.004));
  }
  if (q.finish) {
    const f = norm(q.finish).replace("duraflex", "");
    rows = rows.filter((p) => p.finish && norm(p.finish).includes(f));
  }
  if (q.length) {
    const l = toInches(q.length);
    rows = rows.filter((p) => near(toInches(p.length), l, 0.6));
  }
  if (q.text) {
    const words = q.text.toLowerCase().split(/\s+/).filter(Boolean);
    rows = rows.filter((p) => words.every((w) => p.description.toLowerCase().includes(w) || p.line.toLowerCase().includes(w)));
  }

  if (rows.length === 0) {
    return {
      status: "not_found",
      note: "Nothing in Permaloc's catalog matches. Don't guess a part; try fewer filters, or offer a Permaloc sales representative.",
      product_lines: catalogLines(),
    };
  }
  const lines = [...new Set(rows.map((p) => p.line))];
  const line_info = Object.fromEntries(lines.slice(0, 3).map((l) => [l, data.lines[l] ?? null]));
  if (rows.length > 12) {
    const distinct = (f: (p: Part) => string | null) => [...new Set(rows.map(f).filter(Boolean))].sort();
    return {
      status: "too_many",
      count: rows.length,
      note: "Narrow it down (height, thickness, finish, length) or answer from these options.",
      options: {
        product_lines: lines,
        heights: distinct((p) => p.height),
        thicknesses: distinct((p) => p.thickness),
        finishes: distinct((p) => p.finish),
        lengths: distinct((p) => p.length),
      },
      line_info,
    };
  }
  return { status: "found", count: rows.length, parts: rows.map((p) => present(p, byPart, include)), line_info };
}

export function finishInfo() {
  return load()?.finishes ?? [];
}
