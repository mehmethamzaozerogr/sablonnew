"use client";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type ShortcutRow = {
  keys: string[];
  label: string;
};

const SHORTCUT_GROUPS: { title: string; rows: ShortcutRow[] }[] = [
  {
    title: "History",
    rows: [
      { keys: ["Ctrl", "Z"], label: "Undo" },
      { keys: ["Ctrl", "Y"], label: "Redo" },
      { keys: ["Ctrl", "Shift", "Z"], label: "Redo (alternate)" },
    ],
  },
  {
    title: "File",
    rows: [
      { keys: ["Ctrl", "S"], label: "Save draft" },
      { keys: ["Ctrl", "Shift", "S"], label: "Save version snapshot" },
    ],
  },
  {
    title: "Block",
    rows: [
      { keys: ["Ctrl", "D"], label: "Duplicate selected block" },
      { keys: ["Del"], label: "Delete selected block" },
      { keys: ["Alt", "↑"], label: "Move block up" },
      { keys: ["Alt", "↓"], label: "Move block down" },
    ],
  },
  {
    title: "View",
    rows: [
      { keys: ["Ctrl", "P"], label: "Toggle preview" },
      { keys: ["Esc"], label: "Exit edit mode / Deselect" },
      { keys: ["?"], label: "Show keyboard shortcuts" },
    ],
  },
];

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex h-6 min-w-[24px] items-center justify-center rounded border border-slate-200 bg-slate-100 px-1.5 font-mono text-[11px] font-medium text-slate-700">
      {children}
    </kbd>
  );
}

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function KeyboardShortcutsDialog({ open, onOpenChange }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Keyboard Shortcuts</DialogTitle>
        </DialogHeader>

        <div className="mt-2 space-y-5">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title}>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {group.title}
              </p>
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-100">
                {group.rows.map((row) => (
                  <div
                    key={row.label}
                    className="flex items-center justify-between px-3 py-2"
                  >
                    <span className="text-sm text-slate-700">{row.label}</span>
                    <div className="flex items-center gap-1">
                      {row.keys.map((k, i) => (
                        <span key={i} className="flex items-center gap-1">
                          {i > 0 && (
                            <span className="text-[10px] text-slate-400">+</span>
                          )}
                          <Kbd>{k}</Kbd>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
