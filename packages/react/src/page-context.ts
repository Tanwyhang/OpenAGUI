import {
  DEFAULT_PAGE_CONTEXT_MAX_CHARS,
  type PageContext,
} from "@openagui/core";

const DEFAULT_EXCLUDED_SELECTORS = [
  "[data-openagui-root]",
  "[data-openagui-private]",
  "[aria-hidden='true']",
  "script",
  "style",
  "noscript",
  "template",
  "svg",
  "canvas",
  "input",
  "textarea",
  "select",
] as const;

export type CapturePageContextOptions = {
  excludedSelectors?: readonly string[];
  maxChars?: number;
  pathname?: string;
  root?: HTMLElement;
  viewportOnly?: boolean;
};

export function capturePageContext(
  options: CapturePageContextOptions = {},
): PageContext | undefined {
  if (typeof document === "undefined" || typeof window === "undefined") {
    return undefined;
  }

  const root = options.root ?? document.body;
  if (!root) return undefined;

  const requestedMaxChars =
    options.maxChars ?? DEFAULT_PAGE_CONTEXT_MAX_CHARS;
  const maxChars = Number.isFinite(requestedMaxChars)
    ? Math.max(1, Math.floor(requestedMaxChars))
    : DEFAULT_PAGE_CONTEXT_MAX_CHARS;
  const excludedSelector = [
    ...DEFAULT_EXCLUDED_SELECTORS,
    ...(options.excludedSelectors ?? []),
  ].join(",");
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const visibleText: string[] = [];
  let totalLength = 0;
  let truncated = false;
  let currentNode = walker.nextNode();

  while (currentNode) {
    const text = currentNode.textContent?.replace(/\s+/g, " ").trim();
    if (
      text &&
      isVisibleTextNode(
        currentNode as Text,
        excludedSelector,
        options.viewportOnly ?? true,
      )
    ) {
      const remaining = maxChars - totalLength;
      if (remaining <= 0) {
        truncated = true;
        break;
      }

      const capturedText = text.slice(0, remaining);
      visibleText.push(capturedText);
      totalLength += capturedText.length + 1;
      if (capturedText.length < text.length) {
        truncated = true;
        break;
      }
    }
    currentNode = walker.nextNode();
  }

  const text = visibleText.join("\n").trim();
  if (!text) return undefined;

  return {
    capturedAt: new Date().toISOString(),
    pathname: options.pathname ?? window.location.pathname,
    text,
    title: document.title,
    truncated,
  };
}

function isVisibleTextNode(
  node: Text,
  excludedSelector: string,
  viewportOnly: boolean,
) {
  const parent = node.parentElement;
  if (!parent || parent.closest(excludedSelector)) return false;

  const style = window.getComputedStyle(parent);
  if (
    style.display === "none" ||
    style.visibility === "hidden" ||
    Number(style.opacity) === 0
  ) {
    return false;
  }

  const range = document.createRange();
  range.selectNodeContents(node);
  const rects = Array.from(range.getClientRects());
  if (!rects.some((rect) => rect.width > 0 && rect.height > 0)) {
    return false;
  }
  if (!viewportOnly) return true;

  return rects.some(
    (rect) =>
      rect.bottom > 0 &&
      rect.right > 0 &&
      rect.top < window.innerHeight &&
      rect.left < window.innerWidth,
  );
}
