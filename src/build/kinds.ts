import type { PropertyValue } from "../site-format.ts";

/** The icon of each kind of property, as Obsidian shows it */
const KIND_ICONS: Record<string, string> = {
  text: "lucide-text",
  multitext: "lucide-list",
  number: "lucide-binary",
  checkbox: "lucide-check-square",
  date: "lucide-calendar",
  datetime: "lucide-clock",
  tags: "lucide-tags",
  aliases: "lucide-forward",
};

/**
 * The kind a property is shown as, by its name and its value. The kind a
 * vault has set for a name is not asked for: Obsidian keeps it where it does
 * not promise plugins to find it, and a site does not depend on the Obsidian
 * it was built in.
 */
export function kindOfProperty(key: string, value: PropertyValue): string {
  const name = key.toLowerCase();
  if (name === "tags" || name === "aliases") {
    return name;
  }
  if (Array.isArray(value)) {
    return "multitext";
  }
  if (typeof value === "boolean") {
    return "checkbox";
  }
  if (typeof value === "number") {
    return "number";
  }
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return "date";
  }
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(value)) {
    return "datetime";
  }
  return "text";
}

export const iconOfKind = (kind: string): string => KIND_ICONS[kind] ?? "lucide-text";
