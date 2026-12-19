"use client";

import { useState } from "react";
import {
  Trash2,
  Pencil,
  Share2,
  ClipboardCopy,
  CircleCheck,
  FolderInput,
  RefreshCw,
  Loader2,
  FileText,
  ExternalLink,
  Info,
  type LucideIcon,
} from "lucide-react";
import { transcriptionMenuLabel } from "@/lib/links";
import { AddCategoryModal } from "./AddCategoryModal";
import { Dialog } from "./Dialog";
import { MoveList } from "./MoveList";
import type { Category, Link } from "./types";

type Props = {
  link: Link;
  categories: Category[];
  /** "move" opens the Move list straight away (from the link sheet), without a menu to go back to. */
  initialView: "actions" | "move";
  /** Adds a first row, "Details", that opens the link sheet. Left out when the sheet is already open. */
  onDetails?: () => void;
  /** "Transcript ready": opens the link sheet scrolled to the transcript. */
  onShowTranscript: () => void;
  onClose: () => void;
  onEdit: () => void;
  onOpenExternalApp: () => void;
  onCopyLink: () => void;
  onShare: () => void;
  onDelete: () => void;
  onPickCategory: (categoryId: string | null) => void;
  onCategoryCreated: (category: Category) => void;
  onToggleChecked: () => void;
  onRefresh: () => void;
  onTranscribe: () => void;
  canTranscribe: boolean;
  /** The last start for this link failed before the server returned a link. */
  startFailed?: boolean;
  transcribing: boolean;
};

// The link's action menu: the same actions and labels as before, plus Details.
export function LinkActionsMenu({
  link,
  categories,
  initialView,
  onDetails,
  onShowTranscript,
  onClose,
  onEdit,
  onOpenExternalApp,
  onCopyLink,
  onShare,
  onDelete,
  onPickCategory,
  onCategoryCreated,
  onToggleChecked,
  onRefresh,
  onTranscribe,
  canTranscribe,
  startFailed = false,
  transcribing,
}: Props) {
  const [view, setView] = useState<"actions" | "move" | "create">(initialView);
  const ready = link.transcriptionStatus.toLowerCase() === "completed" && Boolean(link.transcriptText);

  if (view === "create") {
    return (
      <AddCategoryModal
        open
        categories={categories}
        onClose={() => setView("move")}
        onSaved={(category) => {
          onCategoryCreated(category);
          onPickCategory(category.id);
        }}
      />
    );
  }

  if (view === "move") {
    return (
      <Dialog
        label="Move to category"
        title="Move to category"
        onClose={onClose}
        onBack={initialView === "actions" ? () => setView("actions") : undefined}
      >
        <MoveList
          categories={categories}
          activeId={link.categoryId ?? null}
          onPick={onPickCategory}
          onNew={() => setView("create")}
        />
      </Dialog>
    );
  }

  return (
    <Dialog label="Link actions" title={link.title} subtitle={link.url} onClose={onClose}>
      <div className="lv-dlg-list">
        {onDetails && <MenuItem icon={Info} label="Details" onClick={onDetails} />}
        <MenuItem icon={ExternalLink} label="Open in external app" onClick={onOpenExternalApp} />
        <MenuItem icon={Pencil} label="Edit" onClick={onEdit} />
        <MenuItem icon={ClipboardCopy} label="Copy link" onClick={onCopyLink} />
        <MenuItem
          icon={CircleCheck}
          label={link.checked ? "Mark as not done" : "Mark as done"}
          onClick={onToggleChecked}
        />
        <MenuItem icon={FolderInput} label="Move to category" onClick={() => setView("move")} />
        <MenuItem icon={RefreshCw} label="Refresh preview" onClick={onRefresh} />
        {canTranscribe && (
          <MenuItem
            icon={transcribing ? Loader2 : FileText}
            label={transcribing ? "Starting transcription…" : transcriptionMenuLabel(link, startFailed)}
            // A finished transcript is read in the link sheet; anything else starts or checks the job, as before.
            onClick={ready ? onShowTranscript : onTranscribe}
          />
        )}
        <MenuItem icon={Share2} label="Share" onClick={onShare} />
        <MenuItem icon={Trash2} label="Delete" onClick={onDelete} destructive />
      </div>
    </Dialog>
  );
}

function MenuItem({
  icon: Icon,
  label,
  onClick,
  destructive,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  destructive?: boolean;
}) {
  return (
    <button type="button" className={destructive ? "lv-danger" : undefined} onClick={onClick}>
      <Icon className={Icon === Loader2 ? "lv-spin" : undefined} />
      {label}
    </button>
  );
}
