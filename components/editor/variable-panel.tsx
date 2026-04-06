"use client";

import { useMemo, useState } from "react";
import { ArrowRight, Database, Search } from "lucide-react";

import { getBindingPathOptions } from "@/lib/bindings/introspection";
import { cn } from "@/lib/utils";

type VariablePanelProps = {
  sourceData: unknown;
  targetLabel: string;
  actionLabel: string;
  canInsert: boolean;
  emptyStateDetail: string;
  onInsertVariable: (path: string) => void;
};

type VariableItem = {
  path: string;
  label: string;
  description?: string;
  group?: string;
  sample?: string;
};

function normalizeText(value: string) {
  return value.toLowerCase();
}

export function VariablePanel({
  sourceData,
  targetLabel,
  actionLabel,
  canInsert,
  emptyStateDetail,
  onInsertVariable,
}: VariablePanelProps) {
  const [query, setQuery] = useState("");

  const groupedVariables = useMemo(() => {
    const normalizedQuery = normalizeText(query.trim());
    const options = getBindingPathOptions(sourceData)
      .filter((option) => option.kind !== "array" && option.kind !== "object")
      .map<VariableItem>((option) => ({
        path: option.displayPath,
        label: option.label,
        description: option.description,
        group: option.group ?? "General",
        sample: option.sample,
      }))
      .filter((option) => {
        if (!normalizedQuery) return true;
        const haystack = normalizeText(
          [option.label, option.path, option.description, option.group, option.sample]
            .filter(Boolean)
            .join(" "),
        );
        return haystack.includes(normalizedQuery);
      });

    const groups = new Map<string, VariableItem[]>();
    for (const option of options) {
      const key = option.group ?? "General";
      const current = groups.get(key) ?? [];
      current.push(option);
      groups.set(key, current);
    }

    return Array.from(groups.entries());
  }, [query, sourceData]);

  return (
    <div className="flex h-full flex-col overflow-hidden bg-white">
      <div className="border-b border-slate-200 px-4 py-4">
        <p className="text-sm font-semibold text-slate-950">Variables</p>
        <p className="mt-1 text-xs text-slate-500">
          Browse the data you can bind into content fields and Custom HTML regions.
        </p>
        <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
            Insert target
          </p>
          <p className="mt-1 text-sm font-medium text-slate-950">{targetLabel}</p>
          <p className="mt-1 text-xs leading-5 text-slate-500">
            {canInsert
              ? "Choose a variable to apply it directly to the current selection."
              : emptyStateDetail}
          </p>
        </div>

        <div className="relative mt-4">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Find a variable..."
            className="h-10 w-full rounded-2xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-slate-300 focus:bg-white"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-3 scrollbar-thin">
        {groupedVariables.length ? (
          <div className="grid gap-3">
            {groupedVariables.map(([groupName, items]) => (
              <section
                key={groupName}
                className="rounded-2xl border border-slate-200 bg-slate-50"
              >
                <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
                  <Database className="h-4 w-4 text-slate-400" />
                  <p className="text-xs font-semibold uppercase tracking-[0.08em] text-slate-500">
                    {groupName}
                  </p>
                </div>
                <div className="grid gap-2 p-3">
                  {items.map((item) => (
                    <div
                      key={item.path}
                      className="rounded-2xl border border-white bg-white px-3 py-3 shadow-[0_8px_24px_-20px_rgba(15,23,42,0.25)]"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-950">
                            {item.label}
                          </p>
                          <p className="mt-1 break-all font-mono text-[11px] text-slate-500">
                            {item.path}
                          </p>
                        </div>
                        <span
                          className={cn(
                            "shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600",
                          )}
                        >
                          Variable
                        </span>
                      </div>
                      {item.description ? (
                        <p className="mt-2 text-xs leading-5 text-slate-500">
                          {item.description}
                        </p>
                      ) : null}
                      {item.sample ? (
                        <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                          <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                            Example value
                          </p>
                          <p className="mt-1 text-xs text-slate-700">{item.sample}</p>
                        </div>
                      ) : null}
                      <div className="mt-3 flex items-center justify-between gap-3">
                        <p className="text-[11px] text-slate-500">
                          {canInsert
                            ? "Apply this variable to the active selection."
                            : emptyStateDetail}
                        </p>
                        <button
                          type="button"
                          disabled={!canInsert}
                          onClick={() => onInsertVariable(item.path)}
                          className={cn(
                            "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition",
                            canInsert
                              ? "border-primary/20 bg-primary/5 text-primary hover:bg-primary/10"
                              : "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400",
                          )}
                        >
                          {actionLabel}
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center">
            <p className="text-sm font-medium text-slate-900">No matching variable</p>
            <p className="mt-1 text-xs text-slate-500">
              Try a broader search term.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
