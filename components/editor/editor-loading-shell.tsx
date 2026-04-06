"use client";

import type { ReactNode } from "react";
import { AlertTriangle, LoaderCircle, ShieldAlert } from "lucide-react";

import { cn } from "@/lib/utils";

type EditorLoadingShellProps = {
  eyebrow: string;
  title: string;
  description: string;
  detail?: string;
  tone?: "loading" | "warning" | "error";
  actions?: ReactNode;
};

function getToneStyles(tone: NonNullable<EditorLoadingShellProps["tone"]>) {
  if (tone === "error") {
    return {
      panel: "border-rose-200/80 bg-rose-50/80 shadow-[0_18px_60px_-42px_rgba(244,63,94,0.45)]",
      eyebrow: "text-rose-700",
      iconWrap: "bg-rose-100 text-rose-700",
      icon: AlertTriangle,
    };
  }

  if (tone === "warning") {
    return {
      panel: "border-amber-200/80 bg-amber-50/80 shadow-[0_18px_60px_-42px_rgba(245,158,11,0.45)]",
      eyebrow: "text-amber-700",
      iconWrap: "bg-amber-100 text-amber-700",
      icon: ShieldAlert,
    };
  }

  return {
    panel: "border-sky-200/80 bg-sky-50/80 shadow-[0_18px_60px_-42px_rgba(14,165,233,0.45)]",
    eyebrow: "text-sky-700",
    iconWrap: "bg-sky-100 text-sky-700",
    icon: LoaderCircle,
  };
}

export function EditorLoadingShell({
  eyebrow,
  title,
  description,
  detail,
  tone = "loading",
  actions,
}: EditorLoadingShellProps) {
  const toneStyles = getToneStyles(tone);
  const ToneIcon = toneStyles.icon;

  return (
    <div className="flex h-full min-h-[640px] flex-col bg-[linear-gradient(180deg,#f3f5f8_0%,#f7f8fa_24%,#ffffff_100%)]">
      <div className="border-b border-slate-200/80 bg-white/90 px-6 py-4 backdrop-blur">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="h-5 w-40 animate-pulse rounded-full bg-slate-200" />
            <div className="h-3 w-72 animate-pulse rounded-full bg-slate-100" />
          </div>
          <div className="h-10 w-36 animate-pulse rounded-full bg-slate-100" />
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-5 p-6 xl:flex-row">
        <div
          className={cn(
            "w-full rounded-[28px] border p-5 xl:max-w-[320px]",
            toneStyles.panel,
          )}
        >
          <div
            className={cn(
              "inline-flex rounded-2xl p-3",
              toneStyles.iconWrap,
            )}
          >
            <ToneIcon
              className={cn(
                "h-6 w-6",
                tone === "loading" && "animate-spin",
              )}
            />
          </div>

          <p
            className={cn(
              "mt-4 text-xs font-semibold uppercase tracking-[0.16em]",
              toneStyles.eyebrow,
            )}
          >
            {eyebrow}
          </p>
          <h2 className="mt-2 text-xl font-semibold tracking-tight text-slate-950">
            {title}
          </h2>
          <p className="mt-3 text-sm leading-7 text-slate-600">{description}</p>

          {detail ? (
            <div className="mt-4 rounded-2xl border border-white/60 bg-white/80 px-4 py-3">
              <p className="text-sm leading-6 text-slate-600">{detail}</p>
            </div>
          ) : null}

          {actions ? <div className="mt-5 flex flex-wrap gap-3">{actions}</div> : null}
        </div>

        <div className="flex min-h-0 flex-1 gap-5">
          <div className="hidden w-[240px] shrink-0 rounded-[28px] border border-slate-200/80 bg-white p-5 shadow-[0_24px_70px_-48px_rgba(15,23,42,0.35)] lg:block">
            <div className="space-y-3">
              <div className="h-4 w-28 animate-pulse rounded-full bg-slate-200" />
              <div className="h-10 animate-pulse rounded-2xl bg-slate-100" />
              <div className="h-10 animate-pulse rounded-2xl bg-slate-100" />
              <div className="h-10 animate-pulse rounded-2xl bg-slate-100" />
              <div className="h-10 animate-pulse rounded-2xl bg-slate-100" />
            </div>
          </div>

          <div className="flex min-h-0 flex-1 flex-col rounded-[28px] border border-slate-200/80 bg-white p-6 shadow-[0_28px_80px_-42px_rgba(15,23,42,0.3)]">
            <div className="space-y-3">
              <div className="h-5 w-52 animate-pulse rounded-full bg-slate-200" />
              <div className="h-4 w-72 animate-pulse rounded-full bg-slate-100" />
            </div>
            <div className="mt-8 space-y-4">
              <div className="h-24 animate-pulse rounded-[24px] bg-slate-100" />
              <div className="h-24 animate-pulse rounded-[24px] bg-slate-100" />
              <div className="h-24 animate-pulse rounded-[24px] bg-slate-100" />
            </div>
          </div>

          <div className="hidden w-[320px] shrink-0 rounded-[28px] border border-slate-200/80 bg-white p-5 shadow-[0_24px_70px_-48px_rgba(15,23,42,0.35)] xl:block">
            <div className="space-y-3">
              <div className="h-4 w-28 animate-pulse rounded-full bg-slate-200" />
              <div className="h-20 animate-pulse rounded-2xl bg-slate-100" />
              <div className="h-20 animate-pulse rounded-2xl bg-slate-100" />
              <div className="h-20 animate-pulse rounded-2xl bg-slate-100" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
