import test from "node:test";
import assert from "node:assert/strict";
import { categoryTree, countLinks, familyIds, linkMatches, linksInView, shelfOrder } from "./categories.ts";

const cat = (id: string, parentId: string | null = null, position = 0) => ({
  id, name: id, color: "#ef4444", emoji: null, parentId, position, createdAt: "2026-01-01",
});
const link = (id: string, categoryId: string | null, createdAt: string, extra = {}) => ({
  id, url: `https://example.com/${id}`, title: id, summary: null, metaImage: null, checked: false,
  transcriptionStatus: "idle", transcriptionJobId: null, transcriptText: null, transcriptUrl: null,
  audioUrl: null, transcriptionError: null, transcriptionRequestedAt: null,
  transcriptionCompletedAt: null, categoryId, createdAt, ...extra,
});

const cats = [cat("design"), cat("web", "design"), cat("clone", "design"), cat("ai"), cat("orphan", "gone")];
const links = [
  link("a", "design", "2026-12-01"),
  link("b", "web", "2026-12-05"),
  link("c", "ai", "2026-12-03"),
  link("d", null, "2026-12-02"),
  link("e", "clone", "2026-12-04"),
];

test("lists categories in tree order and treats a missing parent as top level", () => {
  assert.deepEqual(
    categoryTree(cats).map((r) => `${r.depth}:${r.category.id}`),
    ["0:design", "1:web", "1:clone", "0:ai", "0:orphan"],
  );
});

test("a family is a category and everything below it", () => {
  assert.deepEqual([...familyIds(cats, "design")].sort(), ["clone", "design", "web"]);
  assert.deepEqual([...familyIds(cats, "ai")], ["ai"]);
});

test("a parent's count includes its children", () => {
  const { own, total } = countLinks(cats, links);
  assert.equal(own.get("design"), 1);
  assert.equal(total.get("design"), 3);
  assert.equal(total.get(null), 1);
  assert.equal(total.get("orphan"), 0);
});

test("views pick links by category family", () => {
  assert.equal(linksInView("all", cats, links).length, 5);
  assert.deepEqual(linksInView("none", cats, links).map((l) => l.id), ["d"]);
  assert.deepEqual(linksInView("design", cats, links).map((l) => l.id).sort(), ["a", "b", "e"]);
});

test("search covers title, link and summary", () => {
  const l = link("x", null, "2026-12-01", { title: "Hello", summary: "About #obsidian notes" });
  assert.equal(linkMatches(l, "hello"), true);
  assert.equal(linkMatches(l, "example.com/x"), true);
  assert.equal(linkMatches(l, "OBSIDIAN"), true);
  assert.equal(linkMatches(l, "nothing"), false);
  assert.equal(linkMatches(l, "  "), true);
});

test("shelves: Uncategorized first, then newest category, children after their parent", () => {
  const order = shelfOrder(cats, links, (id) => links.some((l) => l.categoryId === id));
  assert.deepEqual(order.map((s) => s.id), [null, "ai", "design", "web", "clone"]);
});
