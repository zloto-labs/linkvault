"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { signOut } from "next-auth/react";
import { Bookmark, FolderPlus, Inbox, Library, ListTree, LogOut, SunMoon } from "lucide-react";
import { categoryTree } from "@/lib/categories";
import type { ViewId } from "@/lib/categories";
import { categoryLabel, UNCATEGORIZED_COLOR } from "./categoryStyle";
import type { Category } from "./types";

type Props = {
  view: ViewId;
  categories: Category[];
  totalLinks: number;
  /** Links per category, a parent counting its children's links (key null: Uncategorized). */
  counts: Map<string | null, number>;
  onSelect: (view: ViewId) => void;
  onAllCategories: () => void;
  onNewCategory: () => void;
  onTheme: () => void;
};

export function Brand({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="lv-brand" onClick={onClick} aria-label="LinkVault, all links">
      <Image src="/logo-mark.png" alt="" width={96} height={96} priority />
      <b>
        <span>Link</span>
        <strong>Vault</strong>
      </b>
    </button>
  );
}

function NavItem({
  active,
  color,
  name,
  count,
  icon,
  depth = 0,
  onClick,
}: {
  active: boolean;
  color: string;
  name: string;
  count: number;
  icon?: React.ReactNode;
  depth?: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={depth ? "lv-item lv-child" : "lv-item"}
      style={{ "--c": color, "--d": depth } as React.CSSProperties}
      aria-current={active}
      onClick={onClick}
    >
      {icon ?? <span className="lv-dot" />}
      <span className="lv-name" dir="auto">
        {name}
      </span>
      <span className="lv-n">{count}</span>
    </button>
  );
}

// The fixed category list on the left (computers). Phones use the chips and the menu instead.
export function Sidebar({ view, categories, totalLinks, counts, onSelect, onAllCategories, onNewCategory, onTheme }: Props) {
  const navRef = useRef<HTMLElement>(null);

  // Fade the bottom of the list while it can scroll further, and keep the selected row in view
  // (scrolling the list only, never the page).
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const fade = () => nav.classList.toggle("lv-more", nav.scrollTop + nav.clientHeight < nav.scrollHeight - 2);
    const active = nav.querySelector<HTMLElement>('.lv-item[aria-current="true"]');
    if (active && nav.clientHeight) {
      const top = active.offsetTop;
      const bottom = top + active.offsetHeight;
      if (top < nav.scrollTop + 6 || bottom > nav.scrollTop + nav.clientHeight - 16) {
        nav.scrollTop = Math.max(0, top - 6);
      }
    }
    fade();
    nav.addEventListener("scroll", fade, { passive: true });
    window.addEventListener("resize", fade);
    return () => {
      nav.removeEventListener("scroll", fade);
      window.removeEventListener("resize", fade);
    };
  }, [view, categories]);

  return (
    <aside className="lv-side" aria-label="Categories">
      <Brand onClick={() => onSelect("all")} />
      <div className="lv-nav-top">
        <NavItem active={view === "all"} color="#71717a" name="All links" count={totalLinks} icon={<Library />} onClick={() => onSelect("all")} />
        <NavItem active={view === "none"} color={UNCATEGORIZED_COLOR} name="Uncategorized" count={counts.get(null) ?? 0} icon={<Inbox />} onClick={() => onSelect("none")} />
        <h6>Categories</h6>
      </div>
      <nav className="lv-nav" ref={navRef} aria-label="Category list">
        {categoryTree(categories).map(({ category, depth }) => (
          <NavItem
            key={category.id}
            active={view === category.id}
            color={category.color}
            name={categoryLabel(category)}
            count={counts.get(category.id) ?? 0}
            depth={depth}
            onClick={() => onSelect(category.id)}
          />
        ))}
      </nav>
      <div className="lv-side-foot">
        <button type="button" className="lv-item" onClick={onAllCategories}>
          <ListTree />
          <span className="lv-name">All categories</span>
        </button>
        <button type="button" className="lv-item" onClick={onNewCategory}>
          <FolderPlus />
          <span className="lv-name">New category</span>
        </button>
        <div className="lv-foot-icons">
          <Link href="/bookmarklet" className="lv-ib" aria-label="Bookmarklet" title="Bookmarklet">
            <Bookmark />
            <span>Bookmarklet</span>
          </Link>
          <button type="button" className="lv-ib" aria-label="Theme" title="Theme" onClick={onTheme}>
            <SunMoon />
            <span>Theme</span>
          </button>
          <button type="button" className="lv-ib" aria-label="Sign out" title="Sign out" onClick={() => signOut({ callbackUrl: "/login" })}>
            <LogOut />
            <span>Sign out</span>
          </button>
        </div>
      </div>
    </aside>
  );
}
