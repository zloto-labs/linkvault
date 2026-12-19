"use client";

import Link from "next/link";
import { signOut } from "next-auth/react";
import { Bookmark, FolderPlus, ListTree, LogOut, SunMoon } from "lucide-react";
import { Dialog } from "./Dialog";

type Props = {
  onClose: () => void;
  onAllCategories: () => void;
  onNewCategory: () => void;
  onTheme: () => void;
};

// The phone's menu, a bottom sheet drawn like the other dialogs.
export function MobileMenu({ onClose, onAllCategories, onNewCategory, onTheme }: Props) {
  const run = (fn: () => void) => () => {
    onClose();
    fn();
  };
  return (
    <Dialog label="Menu" title="Menu" onClose={onClose}>
      <div className="lv-dlg-list">
        <button type="button" onClick={run(onAllCategories)}>
          <ListTree />
          All categories
        </button>
        <button type="button" onClick={run(onNewCategory)}>
          <FolderPlus />
          New category
        </button>
        <Link href="/bookmarklet">
          <Bookmark />
          Bookmarklet
        </Link>
        <button type="button" onClick={run(onTheme)}>
          <SunMoon />
          Theme
        </button>
        <button type="button" onClick={() => signOut({ callbackUrl: "/login" })}>
          <LogOut />
          Sign out
        </button>
      </div>
    </Dialog>
  );
}
