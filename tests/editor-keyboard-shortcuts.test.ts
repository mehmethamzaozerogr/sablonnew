import test from "node:test";
import assert from "node:assert/strict";

import {
  isTypingKeyboardTarget,
  resolvePrimaryEditorShortcutIntent,
  shouldHandleEditorKeyboardEvent,
  type KeyboardTargetLike,
} from "../lib/editor/keyboard-shortcuts.ts";

type MockElement = KeyboardTargetLike & {
  attributes?: Record<string, string>;
};

function createElement(
  tagName: string,
  options: {
    parent?: MockElement | null;
    attributes?: Record<string, string>;
    isContentEditable?: boolean;
  } = {},
): MockElement {
  const { parent = null, attributes = {}, isContentEditable = false } = options;

  return {
    nodeType: 1,
    tagName: tagName.toUpperCase(),
    parentElement: parent,
    parentNode: parent,
    isContentEditable,
    attributes,
    getAttribute(name: string) {
      return this.attributes?.[name] ?? null;
    },
    hasAttribute(name: string) {
      return Object.prototype.hasOwnProperty.call(this.attributes ?? {}, name);
    },
  };
}

function createTextNode(parent: MockElement): KeyboardTargetLike {
  return {
    nodeType: 3,
    parentElement: parent,
    parentNode: parent,
  };
}

function createShortcutEvent(
  key: string,
  target: KeyboardTargetLike,
  extra: Partial<{
    ctrlKey: boolean;
    metaKey: boolean;
    shiftKey: boolean;
    altKey: boolean;
    defaultPrevented: boolean;
    isComposing: boolean;
  }> = {},
) {
  return {
    key,
    target,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    defaultPrevented: false,
    isComposing: false,
    ...extra,
  };
}

test("typing surfaces keep Ctrl+Z local to the input", () => {
  const editorRoot = createElement("div", {
    attributes: { "data-editor-keyboard-scope": "true" },
  });
  const input = createElement("input", { parent: editorRoot });
  const event = createShortcutEvent("z", input, { ctrlKey: true });

  assert.equal(isTypingKeyboardTarget(input), true);
  assert.equal(shouldHandleEditorKeyboardEvent(event, editorRoot), false);
  assert.equal(resolvePrimaryEditorShortcutIntent(event, editorRoot), null);
});

test("nested contenteditable targets keep browser undo local", () => {
  const editorRoot = createElement("div", {
    attributes: { "data-editor-keyboard-scope": "true" },
  });
  const editable = createElement("div", {
    parent: editorRoot,
    attributes: { contenteditable: "true" },
    isContentEditable: true,
  });
  const textNode = createTextNode(editable);
  const event = createShortcutEvent("z", textNode, { ctrlKey: true });

  assert.equal(isTypingKeyboardTarget(textNode), true);
  assert.equal(resolvePrimaryEditorShortcutIntent(event, editorRoot), null);
});

test("non-typing editor surfaces still trigger global undo", () => {
  const editorRoot = createElement("div", {
    attributes: { "data-editor-keyboard-scope": "true" },
  });
  const block = createElement("button", { parent: editorRoot });
  const event = createShortcutEvent("z", block, { ctrlKey: true });

  assert.equal(isTypingKeyboardTarget(block), false);
  assert.equal(shouldHandleEditorKeyboardEvent(event, editorRoot), true);
  assert.equal(resolvePrimaryEditorShortcutIntent(event, editorRoot), "undo");
});

test("typing surfaces do not hijack save shortcuts", () => {
  const editorRoot = createElement("div", {
    attributes: { "data-editor-keyboard-scope": "true" },
  });
  const textarea = createElement("textarea", { parent: editorRoot });

  assert.equal(
    resolvePrimaryEditorShortcutIntent(
      createShortcutEvent("s", textarea, { ctrlKey: true }),
      editorRoot,
    ),
    null,
  );
  assert.equal(
    resolvePrimaryEditorShortcutIntent(
      createShortcutEvent("S", textarea, { ctrlKey: true, shiftKey: true }),
      editorRoot,
    ),
    null,
  );
});

test("out-of-scope shortcuts are ignored", () => {
  const editorRoot = createElement("div", {
    attributes: { "data-editor-keyboard-scope": "true" },
  });
  const outside = createElement("div");
  const event = createShortcutEvent("z", outside, { ctrlKey: true });

  assert.equal(shouldHandleEditorKeyboardEvent(event, editorRoot), false);
  assert.equal(resolvePrimaryEditorShortcutIntent(event, editorRoot), null);
});
