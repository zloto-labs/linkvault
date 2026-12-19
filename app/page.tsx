"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bookmark, Loader2 } from "lucide-react";
import { SearchBar } from "./components/SearchBar";
import { Sidebar } from "./components/Sidebar";
import { MobileChrome } from "./components/MobileChrome";
import { MobileMenu } from "./components/MobileMenu";
import { CategoryBand } from "./components/CategoryBand";
import { CategoriesDialog } from "./components/CategoriesDialog";
import { CategoryActions } from "./components/CategoryActions";
import { LinkGrid, Shelf } from "./components/Shelf";
import type { CardContext } from "./components/LinkCard";
import { LinkSheet } from "./components/LinkSheet";
import { LinkActions, type MenuTarget } from "./components/LinkActions";
import { SaveLinkModal } from "./components/SaveLinkModal";
import { AddCategoryModal } from "./components/AddCategoryModal";
import { BulkMoveBar } from "./components/BulkMoveBar";
import { ThemeDialog } from "./components/ThemeDialog";
import { DirectCategoryPicker, DirectTranscriptionPrompt } from "./components/DirectDialogs";
import { categoryColor, categoryLabel, UNCATEGORIZED_COLOR } from "./components/categoryStyle";
import { useStoredView } from "./components/useStoredView";
import { subscribeImageRepair } from "./components/imageRepair";
import { categoryTree, countLinks, linkMatches, linksInView, shelfOrder } from "@/lib/categories";
import { isTranscriptionActive, transcriptState } from "@/lib/links";
import { isValidUrl } from "@/lib/utils";
import { isYouTubeUrl } from "@/lib/youtube-url";
import type { Category, Link } from "./components/types";
import { useModalBackButton } from "./components/useModalBackButton";

// The home page shows a shelf per category (All links), or the links of one category as a grid.
const SHELF_CARDS = 12;

export default function Home() {
  const [links, setLinks] = useState<Link[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useStoredView();
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);

  const [selectedLinkIds, setSelectedLinkIds] = useState<Set<string>>(new Set());
  const [selecting, setSelecting] = useState(false);
  const [bulkMoving, setBulkMoving] = useState(false);

  const [sheetId, setSheetId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [transcriptScroll, setTranscriptScroll] = useState(0);
  const [menuTarget, setMenuTarget] = useState<MenuTarget | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [categoryActionsOpen, setCategoryActionsOpen] = useState(false);

  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [prefillUrl, setPrefillUrl] = useState("");
  const [prefillTitle, setPrefillTitle] = useState("");
  const [editingLink, setEditingLink] = useState<Link | null>(null);

  const [directSavedLink, setDirectSavedLink] = useState<Link | null>(null);
  const [pendingDirectTranscriptionLink, setPendingDirectTranscriptionLink] = useState<Link | null>(null);
  const [startingDirectTranscription, setStartingDirectTranscription] = useState(false);
  const [directTranscriptionError, setDirectTranscriptionError] = useState<string | null>(null);
  const [assigningDirectCategoryId, setAssigningDirectCategoryId] = useState<string | null>(null);
  const [directAssignError, setDirectAssignError] = useState<string | null>(null);

  const [transcribingIds, setTranscribingIds] = useState<Set<string>>(new Set());
  const [transcriptionErrors, setTranscriptionErrors] = useState<Record<string, string>>({});

  const selectedExistingIds = links.filter((link) => selectedLinkIds.has(link.id)).map((link) => link.id);

  function toggleLinkSelection(id: string) {
    if (bulkMoving) return;
    setSelectedLinkIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleBulkDeleted(ids: string[]) {
    const deleted = new Set(ids);
    setLinks((previous) => previous.filter((link) => !deleted.has(link.id)));
    setSelectedLinkIds((previous) => new Set([...previous].filter((id) => !deleted.has(id))));
  }

  function handleBulkMoved(moved: Link[]) {
    const byId = new Map(moved.map((link) => [link.id, link]));
    setLinks((previous) => previous.map((link) => byId.get(link.id) ?? link));
    setSelectedLinkIds((previous) => new Set([...previous].filter((id) => !byId.has(id))));
  }

  function openNewLink() {
    setEditingLink(null);
    setPrefillUrl("");
    setPrefillTitle("");
    setSaveModalOpen(true);
  }

  function handleEditLink(link: Link) {
    setEditingLink(link);
    setSaveModalOpen(true);
  }

  // The bookmarklet opens the app with ?url=...&title=... to save that page.
  // A repaired picture (copied to our storage, or re-read from the page) replaces only the picture field.
  useEffect(
    () =>
      subscribeImageRepair((linkId, metaImage) => {
        setLinks((prev) => prev.map((l) => (l.id === linkId ? { ...l, metaImage } : l)));
      }),
    [],
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const url = params.get("url");
    if (!url) return;
    const title = params.get("title") ?? "";
    window.history.replaceState(window.history.state, "", window.location.pathname);
    queueMicrotask(() => {
      setPrefillUrl(url);
      setPrefillTitle(title);
      setSaveModalOpen(true);
    });
  }, []);

  useEffect(() => {
    void refresh();
  }, []);

  async function refresh() {
    setLoading(true);
    try {
      const [linksRes, catsRes] = await Promise.all([fetch("/api/links"), fetch("/api/categories")]);
      const linksData = await linksRes.json();
      const catsData = await catsRes.json();
      setLinks(linksData.links ?? []);
      setCategories(catsData.categories ?? []);
    } finally {
      setLoading(false);
    }
  }

  const categoriesById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const counts = useMemo(() => countLinks(categories, links), [categories, links]);

  // A saved category that no longer exists falls back to All links.
  const currentView = view === "all" || view === "none" || categoriesById.has(view) || loading ? view : "all";
  const category = categoriesById.get(currentView) ?? null;
  const query = search.trim();

  const baseLinks = useMemo(() => linksInView(currentView, categories, links), [currentView, categories, links]);
  const results = useMemo(() => (query ? baseLinks.filter((l) => linkMatches(l, query)) : baseLinks), [baseLinks, query]);
  const readyInView = baseLinks.filter((l) => transcriptState(l) === "ready").length;

  // A category page is one step on the phone's back button: back closes the menu, the sheet, then the category page, then leaves.
  useModalBackButton(currentView !== "all", () => selectView("all"));

  function selectView(next: string) {
    setView(next);
    setSelectedLinkIds(new Set());
    setSelecting(false);
    window.scrollTo(0, 0);
  }

  // ---- link actions (the handlers the page always had) ----

  async function handleDirectSaveLink(url: string): Promise<Link> {
    const trimmed = url.trim();
    if (!isValidUrl(trimmed)) {
      throw new Error("Please paste a valid http(s) URL");
    }

    let title = trimmed;
    let summary: string | null = null;
    let metaImage: string | null = null;

    try {
      const previewRes = await fetch("/api/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: trimmed }),
      });
      if (previewRes.ok) {
        const preview = await previewRes.json();
        if (preview.title) title = preview.title;
        if (preview.description) summary = preview.description;
        if (preview.image) metaImage = preview.image;
      }
    } catch {
      // Preview is optional; keep the URL as title.
    }

    const res = await fetch("/api/links", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: trimmed, title, summary, metaImage, categoryId: null }),
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error ?? "Failed to save link");
    }

    const data = await res.json();
    const savedLink = { ...data.link, categoryId: null } as Link;
    handleLinkSaved(savedLink);
    setDirectSavedLink(savedLink);
    setDirectAssignError(null);
    return savedLink;
  }

  async function handleDirectAssignCategory(categoryId: string) {
    if (!directSavedLink || assigningDirectCategoryId !== null) return;

    setDirectAssignError(null);
    setAssigningDirectCategoryId(categoryId);
    try {
      const res = await fetch(`/api/links/${directSavedLink.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ categoryId }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "Failed to set category");
      }
      const data = await res.json();
      const movedLink = data.link as Link;
      handleLinkSaved(movedLink);
      setDirectSavedLink(null);
      if (isYouTubeUrl(movedLink.url)) {
        setPendingDirectTranscriptionLink(movedLink);
        setDirectTranscriptionError(null);
      }
    } catch (err) {
      setDirectAssignError(err instanceof Error ? err.message : "Failed to set category");
    } finally {
      setAssigningDirectCategoryId(null);
    }
  }

  async function handleDeleteLink(id: string) {
    setLinks((prev) => prev.filter((l) => l.id !== id));
    setSheetOpen((open) => (open && sheetId === id ? false : open));
    await fetch(`/api/links/${id}`, { method: "DELETE" });
  }

  async function handleToggleChecked(id: string, checked: boolean) {
    setLinks((prev) => prev.map((l) => (l.id === id ? { ...l, checked } : l)));
    const res = await fetch(`/api/links/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ checked }),
    });
    if (!res.ok) {
      setLinks((prev) => prev.map((l) => (l.id === id ? { ...l, checked: !checked } : l)));
    }
  }

  async function handleMoveLink(id: string, categoryId: string | null) {
    setLinks((prev) => prev.map((l) => (l.id === id ? { ...l, categoryId } : l)));
    await fetch(`/api/links/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ categoryId }),
    });
  }

  async function handleRefreshLink(link: Link) {
    try {
      const res = await fetch("/api/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: link.url }),
      });
      if (!res.ok) return;
      const og = await res.json();
      const updates: Record<string, unknown> = {};
      if (og.title) updates.title = og.title;
      if (og.description) updates.summary = og.description;
      if (og.image) {
        updates.metaImage = og.image;
        updates.refreshImage = true; // the Refresh preview action may replace a stored copy
        updates.refreshContext = { finalUrl: og.finalUrl ?? null, ogUrl: og.ogUrl ?? null, canonical: og.canonical ?? null };
      }
      if (Object.keys(updates).length === 0) return;
      const patchRes = await fetch(`/api/links/${link.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });
      if (!patchRes.ok) return;
      const data = await patchRes.json();
      setLinks((prev) => prev.map((l) => (l.id === link.id ? data.link : l)));
    } catch {
      // ignore — refresh is opt-in, user can retry
    }
  }

  const clearTranscriptionError = useCallback((linkId: string) => {
    setTranscriptionErrors((prev) => {
      if (!(linkId in prev)) return prev;
      const { [linkId]: _removed, ...rest } = prev;
      void _removed;
      return rest;
    });
  }, []);

  async function handleTranscribeLink(link: Link) {
    const hasJob =
      Boolean(link.transcriptionJobId) && !["idle", "failed", "error", "cancelled"].includes(link.transcriptionStatus);
    const res = await fetch(`/api/links/${link.id}/transcription`, {
      method: hasJob ? "GET" : "POST",
      headers: { "Content-Type": "application/json" },
    });
    const data = await res.json().catch(() => ({}));
    if (data.link) {
      setLinks((prev) => prev.map((l) => (l.id === link.id ? data.link : l)));
    }
    if (!res.ok) {
      throw new Error(data.error ?? "Failed to transcribe link");
    }
    clearTranscriptionError(link.id); // a start that worked ends any earlier failure, whichever screen started it
    if (data.link) return data.link as Link;
    return link;
  }

  // When a link's own stored state changes to anything but "failed", an old start error must not outlive that.
  // Other links changing (a poll) leaves it alone, so a failed retry keeps its message.
  const seenStates = useRef(new Map<string, string>());
  useEffect(() => {
    const before = seenStates.current;
    const now = new Map(links.map((l) => [l.id, transcriptState(l)]));
    seenStates.current = now;
    setTranscriptionErrors((prev) => {
      const stale = Object.keys(prev).filter((id) => {
        const state = now.get(id);
        return state === undefined || (before.get(id) !== state && state !== "failed");
      });
      if (!stale.length) return prev;
      const next = { ...prev };
      for (const id of stale) delete next[id];
      return next;
    });
  }, [links]);

  // From the action menu and the link sheet: start (or retry) a transcription and show its progress or error.
  async function startTranscription(link: Link) {
    setTranscribingIds((prev) => new Set(prev).add(link.id));
    setTranscriptionErrors((prev) => {
      const { [link.id]: _removed, ...rest } = prev;
      void _removed;
      return rest;
    });
    try {
      await handleTranscribeLink(link);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to transcribe link";
      setTranscriptionErrors((prev) => ({ ...prev, [link.id]: message }));
    } finally {
      setTranscribingIds((prev) => {
        const next = new Set(prev);
        next.delete(link.id);
        return next;
      });
    }
  }

  const pollTranscription = useCallback(async (linkId: string) => {
    try {
      const res = await fetch(`/api/links/${linkId}/transcription`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error ?? "Failed to check transcription status");
      }
      if (data.link) setLinks((prev) => prev.map((l) => (l.id === linkId ? data.link : l)));
      clearTranscriptionError(linkId);
    } catch (err) {
      setTranscriptionErrors((prev) => ({
        ...prev,
        [linkId]: err instanceof Error ? err.message : "Failed to check transcription status",
      }));
    }
  }, [clearTranscriptionError]);

  // While a transcription runs, ask for its status every 8 seconds until it finishes.
  const activeJobIds = links
    .filter((l) => l.transcriptionJobId && isTranscriptionActive(l.transcriptionStatus))
    .map((l) => l.id)
    .sort()
    .join(",");
  useEffect(() => {
    if (!activeJobIds) return;
    const ids = activeJobIds.split(",");
    const timer = window.setInterval(() => ids.forEach((id) => void pollTranscription(id)), 8000);
    return () => window.clearInterval(timer);
  }, [activeJobIds, pollTranscription]);

  async function handleDirectTranscriptionStart() {
    if (!pendingDirectTranscriptionLink || startingDirectTranscription) return;

    setStartingDirectTranscription(true);
    setDirectTranscriptionError(null);
    try {
      await handleTranscribeLink(pendingDirectTranscriptionLink);
      setPendingDirectTranscriptionLink(null);
    } catch (err) {
      setDirectTranscriptionError(err instanceof Error ? err.message : "Failed to start transcription");
    } finally {
      setStartingDirectTranscription(false);
    }
  }

  async function handleDeleteCategory(id: string) {
    setCategories((prev) => prev.filter((c) => c.id !== id));
    setLinks((prev) => prev.map((l) => (l.categoryId === id ? { ...l, categoryId: null } : l)));
    if (currentView === id) selectView("all");
    await fetch(`/api/categories/${id}`, { method: "DELETE" });
  }

  function handleLinkSaved(link: Link) {
    setLinks((prev) => {
      const idx = prev.findIndex((l) => l.id === link.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = link;
        return next;
      }
      return [link, ...prev];
    });
  }

  function handleCategorySaved(cat: Category) {
    setCategories((prev) => [...prev, cat]);
  }

  // ---- sheet, menu and scroll lock ----

  const openSheet = useCallback((id: string) => {
    setSheetId(id);
    setSheetOpen(true);
  }, []);
  // "Transcript ready" in the action menu: open the sheet (or keep it open) and scroll to the transcript.
  const showTranscript = useCallback((id: string) => {
    setSheetId(id);
    setSheetOpen(true);
    setTranscriptScroll((n) => n + 1);
  }, []);
  const closeSheet = useCallback(() => setSheetOpen(false), []);
  const closeMenu = useCallback(() => setMenuTarget(null), []);
  const sheetLink = links.find((l) => l.id === sheetId) ?? null;

  const locked = sheetOpen;
  useEffect(() => {
    document.body.classList.toggle("lv-lock", locked);
    return () => document.body.classList.remove("lv-lock");
  }, [locked]);

  // ---- what to draw ----

  const transcriptionErrorIds = new Set(Object.keys(transcriptionErrors));
  const cards: CardContext = {
    picked: selectedLinkIds,
    selecting,
    query,
    colorOf: (categoryId) => categoryColor(categoryId ? categoriesById.get(categoryId) : null),
    onPick: toggleLinkSelection,
    onOpenSheet: openSheet,
    onOpenMenu: (id) => setMenuTarget({ id, view: "actions" }),
    transcribing: transcribingIds,
    failedIds: transcriptionErrorIds,
  };

  const isCategoryView = category !== null;
  const viewName = currentView === "all" ? "All links" : currentView === "none" ? "Uncategorized" : category ? categoryLabel(category) : "";
  const bandColor = category ? category.color : currentView === "none" ? UNCATEGORIZED_COLOR : "#71717a";
  const parent = category?.parentId ? (categoriesById.get(category.parentId) ?? null) : null;
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

  let sub: React.ReactNode;
  if (query) {
    sub = (
      <>
        <b>{results.length}</b> {results.length === 1 ? "result" : "results"} for “{query}”
        {currentView === "all" ? "" : <> in <span dir="auto">{viewName}</span></>}
      </>
    );
  } else if (currentView === "all") {
    const withTranscript = links.filter((l) => transcriptState(l) === "ready").length;
    sub = (
      <>
        <b>{links.length}</b> links · <b>{categories.length}</b> categories · <b>{withTranscript}</b> with a transcript
      </>
    );
  } else {
    sub = (
      <>
        <b>{baseLinks.length}</b> {baseLinks.length === 1 ? "link" : "links"}
        {readyInView > 0 && (
          <>
            {" "}· <b>{readyInView}</b> with a transcript
          </>
        )}
        {parent && (
          <span className="lv-inpar">
            in{" "}
            <button type="button" className="lv-plink" dir="auto" onClick={() => selectView(parent.id)}>
              {categoryLabel(parent)}
            </button>
          </span>
        )}
      </>
    );
  }

  const kids = category && !query
    ? categoryTree(categories)
        .map((row) => row.category)
        .filter((c) => c.parentId === category.id)
        .map((c) => ({ category: c, count: counts.total.get(c.id) ?? 0 }))
    : [];

  const exportHref = isCategoryView && readyInView > 0 && !query ? `/api/categories/${category!.id}/transcripts.txt` : null;

  let content: React.ReactNode;
  if (loading) {
    content = (
      <div className="lv-loading">
        <Loader2 className="lv-spin" />
      </div>
    );
  } else if (links.length === 0) {
    content = (
      <div className="lv-grid">
        <div className="lv-empty">
          <Bookmark />
          <h2>No links yet</h2>
          <p>Save your first link to get started.</p>
          <button type="button" className="lv-primary" onClick={openNewLink}>
            Save a link
          </button>
        </div>
      </div>
    );
  } else if (currentView === "all" && !query) {
    const shelves = shelfOrder(categories, links, (id) => (counts.own.get(id) ?? 0) > 0);
    content = (
      <div className="lv-shelves">
        {shelves.map(({ id, category: shelfCategory }) => {
          const items = links.filter((l) => (l.categoryId ?? null) === id);
          const total = counts.total.get(id) ?? items.length; // a parent's count includes its children, as in the sidebar
          const drawn = items.slice(0, SHELF_CARDS);
          return (
            <Shelf
              key={id ?? "none"}
              category={shelfCategory}
              parent={shelfCategory?.parentId ? (categoriesById.get(shelfCategory.parentId) ?? null) : null}
              countText={plural(total, "link", "links")}
              links={drawn}
              seeAll={total > drawn.length}
              variant="row"
              cards={cards}
              onOpenCategory={selectView}
            />
          );
        })}
      </div>
    );
  } else if (currentView === "all" && results.length > 0) {
    const byCategory = new Map<string | null, Link[]>();
    for (const l of results) byCategory.set(l.categoryId ?? null, [...(byCategory.get(l.categoryId ?? null) ?? []), l]);
    content = (
      <div className="lv-shelves" aria-live="polite">
        {shelfOrder(categories, links, (id) => byCategory.has(id)).map(({ id, category: shelfCategory }) => {
          const items = byCategory.get(id) ?? [];
          return (
            <Shelf
              key={id ?? "none"}
              category={shelfCategory}
              parent={shelfCategory?.parentId ? (categoriesById.get(shelfCategory.parentId) ?? null) : null}
              countText={plural(items.length, "result", "results")}
              links={items}
              seeAll={false}
              variant="grid"
              cards={cards}
              onOpenCategory={selectView}
            />
          );
        })}
      </div>
    );
  } else {
    content = (
      <LinkGrid
        links={results}
        cards={cards}
        empty={
          query
            ? `No link here matches “${query}”. Clear the search or pick another category.`
            : "No links in this category yet. Paste a link above to save the first one."
        }
      />
    );
  }

  // The hook toggles data-lv-bars on this element itself; it is not rendered here, so React never resets it.
  const rootClass = ["lv-app", sheetOpen && "lv-open", selecting && "lv-selecting"].filter(Boolean).join(" ");

  return (
    <div className={rootClass}>
      <Sidebar
        view={currentView}
        categories={categories}
        totalLinks={links.length}
        counts={counts.total}
        onSelect={selectView}
        onAllCategories={() => setCategoriesOpen(true)}
        onNewCategory={() => setCategoryModalOpen(true)}
        onTheme={() => setThemeOpen(true)}
      />
      <MobileChrome
        view={currentView}
        categories={categories}
        totalLinks={links.length}
        counts={counts.total}
        search={search}
        searchOpen={searchOpen}
        onSearch={setSearch}
        onToggleSearch={() => setSearchOpen((open) => (open && !search ? false : true))}
        onSelect={selectView}
        onAllCategories={() => setCategoriesOpen(true)}
        onMenu={() => setMobileMenuOpen(true)}
      />

      <main className="lv-main">
        <CategoryBand
          title={query ? "Search" : viewName}
          category={query ? null : category}
          color={bandColor}
          sub={sub}
          kids={kids}
          qmode={Boolean(query)}
          exportHref={exportHref}
          selecting={selecting}
          onToggleSelect={() => {
            setSelecting((on) => !on);
            if (selecting) setSelectedLinkIds(new Set());
          }}
          onOpenCategory={selectView}
          onCategoryActions={category && !query ? () => setCategoryActionsOpen(true) : null}
          onSaveLink={handleDirectSaveLink}
        />
        <div className="lv-tools">
          <SearchBar value={search} onChange={setSearch} />
          <span className="lv-hint">Right-click a link for more actions</span>
        </div>
        {content}
      </main>

      {selectedExistingIds.length > 0 && (
        <BulkMoveBar
          selectedIds={selectedExistingIds}
          categories={categories}
          busy={bulkMoving}
          onBusy={setBulkMoving}
          onClear={() => setSelectedLinkIds(new Set())}
          onMoved={handleBulkMoved}
          onDeleted={handleBulkDeleted}
          onCategoryCreated={handleCategorySaved}
        />
      )}

      <LinkSheet
        link={sheetLink}
        open={sheetOpen && sheetLink !== null}
        category={sheetLink?.categoryId ? (categoriesById.get(sheetLink.categoryId) ?? null) : null}
        transcribing={sheetLink ? transcribingIds.has(sheetLink.id) : false}
        transcribeError={sheetLink ? (transcriptionErrors[sheetLink.id] ?? null) : null}
        scrollToTranscript={transcriptScroll}
        onClose={closeSheet}
        onMove={(id) => setMenuTarget({ id, view: "move" })}
        onMenu={(id) => setMenuTarget({ id, view: "actions" })}
        onTranscribe={(link) => void startTranscription(link)}
      />

      <LinkActions
        target={menuTarget}
        links={links}
        categories={categories}
        sheetLinkId={sheetOpen ? sheetId : null}
        transcribingIds={transcribingIds}
        failedIds={transcriptionErrorIds}
        onClose={closeMenu}
        onOpenSheet={openSheet}
        onShowTranscript={showTranscript}
        onDelete={(id) => void handleDeleteLink(id)}
        onEdit={handleEditLink}
        onMove={(id, categoryId) => void handleMoveLink(id, categoryId)}
        onToggleChecked={(id, checked) => void handleToggleChecked(id, checked)}
        onRefresh={handleRefreshLink}
        onTranscribe={(link) => void startTranscription(link)}
        onCategoryCreated={handleCategorySaved}
      />

      {mobileMenuOpen && (
        <MobileMenu
          onClose={() => setMobileMenuOpen(false)}
          onAllCategories={() => setCategoriesOpen(true)}
          onNewCategory={() => setCategoryModalOpen(true)}
          onTheme={() => setThemeOpen(true)}
        />
      )}
      {categoriesOpen && (
        <CategoriesDialog
          view={currentView}
          categories={categories}
          totalLinks={links.length}
          counts={counts.total}
          onSelect={selectView}
          onNewCategory={() => setCategoryModalOpen(true)}
          onClose={() => setCategoriesOpen(false)}
        />
      )}
      {themeOpen && <ThemeDialog onClose={() => setThemeOpen(false)} />}
      {categoryActionsOpen && category && (
        <CategoryActions category={category} onDelete={() => void handleDeleteCategory(category.id)} onClose={() => setCategoryActionsOpen(false)} />
      )}

      <DirectCategoryPicker
        link={directSavedLink}
        categories={categories}
        assigningCategoryId={assigningDirectCategoryId}
        error={directAssignError}
        onAssign={(categoryId) => void handleDirectAssignCategory(categoryId)}
        onCategoryCreated={handleCategorySaved}
        onSkip={() => {
          setDirectSavedLink(null);
          setDirectAssignError(null);
        }}
      />
      <DirectTranscriptionPrompt
        link={pendingDirectTranscriptionLink}
        starting={startingDirectTranscription}
        error={directTranscriptionError}
        onStart={() => void handleDirectTranscriptionStart()}
        onSkip={() => {
          setPendingDirectTranscriptionLink(null);
          setDirectTranscriptionError(null);
        }}
      />

      <SaveLinkModal
        open={saveModalOpen}
        onClose={() => {
          setSaveModalOpen(false);
          setEditingLink(null);
        }}
        categories={categories}
        initialUrl={prefillUrl}
        initialTitle={prefillTitle}
        editLink={editingLink ?? undefined}
        onSaved={handleLinkSaved}
        onCategoryCreated={handleCategorySaved}
      />

      <AddCategoryModal
        open={categoryModalOpen}
        onClose={() => setCategoryModalOpen(false)}
        categories={categories}
        onSaved={handleCategorySaved}
      />
    </div>
  );
}
