import type { Category, Link } from "@/app/components/types";

// The view on the home page: every link, links without a category, or one category.
export type ViewId = "all" | "none" | string;

export type CategoryRow = { category: Category; depth: number };

function childrenByParent(categories: Category[]) {
  const ids = new Set(categories.map((c) => c.id));
  const kids = new Map<string | null, Category[]>();
  for (const c of categories) {
    // A category whose parent no longer exists is shown at the top level.
    const parent = c.parentId && ids.has(c.parentId) ? c.parentId : null;
    const list = kids.get(parent) ?? [];
    list.push(c);
    kids.set(parent, list);
  }
  return kids;
}

// Categories in tree order: each parent, then its children one level in (in the order given).
export function categoryTree(categories: Category[]): CategoryRow[] {
  const kids = childrenByParent(categories);
  const out: CategoryRow[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const category of kids.get(parent) ?? []) {
      out.push({ category, depth });
      walk(category.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

// A category and the ids of everything below it.
export function familyIds(categories: Category[], id: string): Set<string> {
  const kids = childrenByParent(categories);
  const out = new Set<string>([id]);
  const queue = [id];
  while (queue.length) {
    for (const child of kids.get(queue.pop()!) ?? []) {
      if (!out.has(child.id)) {
        out.add(child.id);
        queue.push(child.id);
      }
    }
  }
  return out;
}

export type CategoryCounts = {
  /** Links filed directly in a category (key null: Uncategorized). */
  own: Map<string | null, number>;
  /** The same plus every descendant's links, as the product has always shown a parent. */
  total: Map<string | null, number>;
};

export function countLinks(categories: Category[], links: Link[]): CategoryCounts {
  const own = new Map<string | null, number>();
  for (const link of links) {
    const key = link.categoryId ?? null;
    own.set(key, (own.get(key) ?? 0) + 1);
  }
  const total = new Map<string | null, number>();
  total.set(null, own.get(null) ?? 0);
  for (const c of categories) {
    let n = 0;
    for (const id of familyIds(categories, c.id)) n += own.get(id) ?? 0;
    total.set(c.id, n);
  }
  return { own, total };
}

export function linksInView(view: ViewId, categories: Category[], links: Link[]): Link[] {
  if (view === "all") return links;
  if (view === "none") return links.filter((l) => !l.categoryId);
  const family = familyIds(categories, view);
  return links.filter((l) => l.categoryId && family.has(l.categoryId));
}

// Same fields the product has always searched: title, URL, summary.
export function linkMatches(link: Link, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    link.title.toLowerCase().includes(q) ||
    link.url.toLowerCase().includes(q) ||
    (link.summary ?? "").toLowerCase().includes(q)
  );
}

export type ShelfCategory = { id: string | null; category: Category | null };

// Shelf order on the home page: Uncategorized first, then top-level categories by their most
// recent saved link (newest first), each followed by its children in the same order.
export function shelfOrder(
  categories: Category[],
  links: Link[],
  has: (id: string | null) => boolean,
): ShelfCategory[] {
  const kids = childrenByParent(categories);
  const latest = new Map<string | null, string>();
  for (const l of links) {
    const key = l.categoryId ?? null;
    if (l.createdAt > (latest.get(key) ?? "")) latest.set(key, l.createdAt);
  }
  const newest = (c: Category): string => {
    let best = latest.get(c.id) ?? "";
    for (const k of kids.get(c.id) ?? []) {
      const v = newest(k);
      if (v > best) best = v;
    }
    return best;
  };
  const key = (c: Category) => latest.get(c.id) || newest(c);
  const byNew = (a: Category, b: Category) => (key(b) > key(a) ? 1 : key(b) < key(a) ? -1 : 0);
  const out: ShelfCategory[] = [];
  const walk = (c: Category) => {
    if (has(c.id)) out.push({ id: c.id, category: c });
    [...(kids.get(c.id) ?? [])].sort(byNew).forEach(walk);
  };
  [...(kids.get(null) ?? [])].sort(byNew).forEach(walk);
  return has(null) ? [{ id: null, category: null }, ...out] : out;
}
