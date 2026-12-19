"use client";

import { Dialog } from "./Dialog";
import { ThemeSwitcher } from "./ThemeSwitcher";

// The theme choice (System, Light, Dark), opened from the sidebar and the phone menu.
export function ThemeDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog label="Theme" title="Theme" onClose={onClose}>
      <div className="lv-dlg-body">
        <ThemeSwitcher />
      </div>
    </Dialog>
  );
}
