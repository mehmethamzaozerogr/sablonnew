export type KeyboardTargetLike = {
  nodeType?: number;
  parentElement?: KeyboardTargetLike | null;
  parentNode?: KeyboardTargetLike | null;
  tagName?: string;
  isContentEditable?: boolean;
  getAttribute?: (name: string) => string | null;
  hasAttribute?: (name: string) => boolean;
};

export type KeyboardEventLike = {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  defaultPrevented?: boolean;
  isComposing?: boolean;
  target: EventTarget | KeyboardTargetLike | null;
};

export type PrimaryEditorShortcutIntent =
  | "undo"
  | "redo"
  | "save"
  | "save-version";

const ELEMENT_NODE = 1;
const TEXT_NODE = 3;

function getAttributeValue(
  target: KeyboardTargetLike,
  name: string,
): string | null {
  if (typeof target.getAttribute === "function") {
    return target.getAttribute(name);
  }

  return null;
}

function hasAttribute(target: KeyboardTargetLike, name: string) {
  if (typeof target.hasAttribute === "function") {
    return target.hasAttribute(name);
  }

  return getAttributeValue(target, name) !== null;
}

function getParentTarget(
  target: KeyboardTargetLike | null,
): KeyboardTargetLike | null {
  if (!target) return null;
  return target.parentElement ?? target.parentNode ?? null;
}

function isKeyboardTargetLike(value: unknown): value is KeyboardTargetLike {
  return Boolean(value) && typeof value === "object";
}

export function getKeyboardEventElement(
  target: EventTarget | KeyboardTargetLike | null,
): KeyboardTargetLike | null {
  if (!isKeyboardTargetLike(target)) {
    return null;
  }

  if (target.nodeType === TEXT_NODE) {
    return getKeyboardEventElement(getParentTarget(target));
  }

  if (
    target.nodeType === ELEMENT_NODE ||
    typeof target.tagName === "string" ||
    typeof target.getAttribute === "function" ||
    typeof target.isContentEditable === "boolean"
  ) {
    return target;
  }

  return getKeyboardEventElement(getParentTarget(target));
}

function isContentEditableTarget(target: KeyboardTargetLike) {
  if (target.isContentEditable) {
    return true;
  }

  const contentEditable = getAttributeValue(target, "contenteditable");
  return Boolean(contentEditable && contentEditable.toLowerCase() !== "false");
}

function isTypingSurfaceElement(target: KeyboardTargetLike) {
  const tagName = target.tagName?.toLowerCase() ?? "";
  if (tagName === "input" || tagName === "textarea" || tagName === "select") {
    return true;
  }

  if (isContentEditableTarget(target)) {
    return true;
  }

  const role = getAttributeValue(target, "role");
  if (role?.toLowerCase() === "textbox") {
    return true;
  }

  return hasAttribute(target, "data-editor-typing-surface");
}

export function isTypingKeyboardTarget(
  target: EventTarget | KeyboardTargetLike | null,
) {
  let current = getKeyboardEventElement(target);

  while (current) {
    if (isTypingSurfaceElement(current)) {
      return true;
    }

    current = getKeyboardEventElement(getParentTarget(current));
  }

  return false;
}

export function isWithinKeyboardScope(
  target: EventTarget | KeyboardTargetLike | null,
  scopeRoot: EventTarget | KeyboardTargetLike | null,
) {
  if (!scopeRoot) {
    return true;
  }

  const resolvedScope = getKeyboardEventElement(scopeRoot);
  if (!resolvedScope) {
    return false;
  }

  let current = getKeyboardEventElement(target);
  while (current) {
    if (current === resolvedScope) {
      return true;
    }

    current = getKeyboardEventElement(getParentTarget(current));
  }

  return false;
}

export function shouldHandleEditorKeyboardEvent(
  event: KeyboardEventLike,
  scopeRoot: EventTarget | KeyboardTargetLike | null,
) {
  if (event.defaultPrevented || event.isComposing) {
    return false;
  }

  if (!isWithinKeyboardScope(event.target, scopeRoot)) {
    return false;
  }

  if (isTypingKeyboardTarget(event.target)) {
    return false;
  }

  return true;
}

export function resolvePrimaryEditorShortcutIntent(
  event: KeyboardEventLike,
  scopeRoot: EventTarget | KeyboardTargetLike | null,
): PrimaryEditorShortcutIntent | null {
  if (!shouldHandleEditorKeyboardEvent(event, scopeRoot)) {
    return null;
  }

  const ctrl = Boolean(event.ctrlKey || event.metaKey);
  if (!ctrl || event.altKey) {
    return null;
  }

  const key = event.key.toLowerCase();
  if (key === "z" && !event.shiftKey) {
    return "undo";
  }

  if (key === "y" || (key === "z" && event.shiftKey)) {
    return "redo";
  }

  if (key === "s" && !event.shiftKey) {
    return "save";
  }

  if (key === "s" && event.shiftKey) {
    return "save-version";
  }

  return null;
}
