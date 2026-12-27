import type { Field, FieldType } from "./api";

export const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/^(\d)/, "f_$1")
    .slice(0, 40);

export const OWN_FIELDS: Field[] = [
  { key: "name", label: "Name", type: "text", required: true },
  { key: "bought_on", label: "Bought on", type: "date" },
  { key: "cost", label: "Cost", type: "money" },
  { key: "value", label: "Value today", type: "money" },
];

const TYPES = ["text", "number", "money", "date", "percent"];

/** A section read from a line, as the form holds it. Its extra fields come as "Label (type), Label (type)". */
export function toldSection(row: Record<string, string>) {
  const fields = [...OWN_FIELDS];
  for (const part of (row.fields ?? "").split(",")) {
    const [, label = "", type = ""] = /^([^(]*)(?:\((\w+)\))?/.exec(part.trim()) ?? [];
    const key = slug(label);
    const named = label.trim();
    if (!key || fields.some((f) => f.key === key)) continue;
    fields.push({ key, label: named, type: (TYPES.includes(type.toLowerCase()) ? type.toLowerCase() : "text") as FieldType });
  }
  return {
    name: row.name ?? "",
    description: row.notes ?? "",
    counts: row.counts !== "left out",
    valuation: row.valued === "a yearly rate" ? ("rate" as const) : row.valued === "not valued" ? ("none" as const) : ("manual" as const),
    rate: row.rate || "8",
    fields,
  };
}
