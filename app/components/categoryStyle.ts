import type { CSSProperties } from "react";
import { isLightColor } from "@/lib/utils";
import type { Category } from "./types";

// Uncategorized is one grey everywhere (zinc-300 with zinc-900 text, zinc-700 with zinc-100 in dark).
export const UNCATEGORIZED_COLOR = "var(--unc)";

export function categoryColor(category: Category | null | undefined): string {
  return category?.color ?? UNCATEGORIZED_COLOR;
}

// Text on a category colour, exactly as the product does it (isLightColor).
export function textOnColor(color: string): string {
  if (color === UNCATEGORIZED_COLOR) return "var(--unc-on)";
  return isLightColor(color) ? "#0a0a0a" : "#ffffff";
}

export function categoryLabel(category: Pick<Category, "name" | "emoji">): string {
  return `${category.emoji ? `${category.emoji} ` : ""}${category.name}`;
}

// CSS variables the shelf styles read: the colour itself and the text colour on it.
export function categoryVars(color: string): CSSProperties {
  return { "--c": color, "--tagc": color, "--on": textOnColor(color) } as CSSProperties;
}
