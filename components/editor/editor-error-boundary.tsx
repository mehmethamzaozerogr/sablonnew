"use client";

import React from "react";
import { AlertTriangle, RefreshCw, RotateCcw } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  clearLoggedEditorErrors,
  logEditorError,
  type EditorErrorContext,
} from "@/lib/editor/editor-error-logging";
import { cn } from "@/lib/utils";

type BoundaryRenderProps = {
  error: Error;
  reset: () => void;
};

type RecoverableBoundaryProps = {
  children: React.ReactNode;
  context: EditorErrorContext;
  onReset?: () => void;
  resetKeys?: unknown[];
  renderFallback: (props: BoundaryRenderProps) => React.ReactNode;
};

type RecoverableBoundaryState = {
  error: Error | null;
};

function areResetKeysEqual(a?: unknown[], b?: unknown[]) {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;

  return a.every((value, index) => Object.is(value, b[index]));
}

class RecoverableBoundary extends React.Component<
  RecoverableBoundaryProps,
  RecoverableBoundaryState
> {
  state: RecoverableBoundaryState = {
    error: null,
  };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    logEditorError(error, info, this.props.context);
  }

  componentDidUpdate(prevProps: RecoverableBoundaryProps) {
    if (
      this.state.error &&
      !areResetKeysEqual(prevProps.resetKeys, this.props.resetKeys)
    ) {
      this.reset();
    }
  }

  reset = () => {
    clearLoggedEditorErrors();
    this.setState({ error: null });
    this.props.onReset?.();
  };

  render() {
    if (this.state.error) {
      return this.props.renderFallback({
        error: this.state.error,
        reset: this.reset,
      });
    }

    return this.props.children;
  }
}

type GlobalEditorBoundaryProps = {
  children: React.ReactNode;
  templateId?: string | null;
  onReset?: () => void;
  onRestoreLastSafeDraft?: () => void | Promise<void>;
  onReloadTemplateState?: () => void | Promise<void>;
};

export function GlobalEditorBoundary({
  children,
  templateId,
  onReset,
  onRestoreLastSafeDraft,
  onReloadTemplateState,
}: GlobalEditorBoundaryProps) {
  return (
    <RecoverableBoundary
      context={{
        scope: "global",
        component: "EditorShell",
        templateId,
      }}
      onReset={onReset}
      resetKeys={[templateId]}
      renderFallback={({ error, reset }) => (
        <div className="flex h-full min-h-[640px] items-center justify-center bg-[linear-gradient(180deg,#f3f5f8_0%,#f7f8fa_24%,#ffffff_100%)] px-6 py-10">
          <div className="w-full max-w-[560px] rounded-[32px] border border-slate-200/80 bg-white p-8 shadow-[0_28px_80px_-42px_rgba(15,23,42,0.3)]">
            <div className="flex items-start gap-4">
              <div className="rounded-2xl bg-rose-50 p-3 text-rose-600">
                <AlertTriangle className="h-6 w-6" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-rose-600">
                  Editor Safeguard
                </p>
                <h2 className="mt-2 text-2xl font-semibold tracking-tight text-slate-950">
                  This editing session ran into a problem.
                </h2>
                <p className="mt-3 text-sm leading-7 text-slate-600">
                  Your work may still be recoverable. Retry the editor first to
                  reopen the latest local state, or reload the page if you want
                  to start a fresh recovery attempt.
                </p>
                <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                    Error
                  </p>
                  <p className="mt-2 break-words text-sm text-slate-700">
                    {error.message || "Unknown editor error"}
                  </p>
                </div>
                <div className="mt-6 flex flex-wrap gap-3">
                  <Button type="button" onClick={reset}>
                    <RotateCcw className="h-4 w-4" />
                    Retry editor
                  </Button>
                  {onRestoreLastSafeDraft ? (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        reset();
                        void onRestoreLastSafeDraft();
                      }}
                    >
                      Restore last safe draft
                    </Button>
                  ) : null}
                  {onReloadTemplateState ? (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        reset();
                        void onReloadTemplateState();
                      }}
                    >
                      Reload template state
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      reset();
                      window.location.reload();
                    }}
                  >
                    <RefreshCw className="h-4 w-4" />
                    Reload page
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    >
      {children}
    </RecoverableBoundary>
  );
}

type EditorBlockBoundaryProps = {
  blockId: string;
  blockType: string;
  children: React.ReactNode;
  onRemove?: () => void;
};

export function EditorBlockBoundary({
  blockId,
  blockType,
  children,
  onRemove,
}: EditorBlockBoundaryProps) {
  const [resetNonce, setResetNonce] = React.useState(0);

  return (
    <RecoverableBoundary
      context={{
        scope: "block",
        component: "TemplateBlockRenderer",
        blockId,
        blockType,
      }}
      resetKeys={[blockId, blockType, resetNonce]}
      renderFallback={({ error, reset }) => (
        <div
          className={cn(
            "rounded-2xl border border-dashed border-rose-300 bg-rose-50/80 px-5 py-4",
            "text-slate-900 shadow-[0_1px_3px_-1px_rgba(0,0,0,0.06)]",
          )}
        >
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-rose-700">
            Block Render Issue
          </p>
          <p className="mt-2 text-sm font-medium text-slate-900">
            {blockType}
          </p>
          <p className="mt-1 text-sm leading-6 text-slate-600">
            This block could not be rendered, but the rest of the editor is
            still available.
          </p>
          <p className="mt-2 break-words text-xs text-slate-500">
            {error.message || "Unknown block error"}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setResetNonce((current) => current + 1);
                reset();
              }}
            >
              <RotateCcw className="h-4 w-4" />
              Retry block
            </Button>
            {onRemove ? (
              <Button type="button" size="sm" variant="outline" onClick={onRemove}>
                Remove block
              </Button>
            ) : null}
          </div>
        </div>
      )}
    >
      {children}
    </RecoverableBoundary>
  );
}
