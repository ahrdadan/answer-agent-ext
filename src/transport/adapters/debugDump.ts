import type { WebChatAdapterConfig } from './config';
import type { AdapterDebugDump } from './dumpSchema';

const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const CONV_ID_SEGMENT_RE =
  /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{16,}|[A-Za-z0-9_-]{20,}|\d{5,})/gi;

export function redactUrlForDump(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    const cleanPath = u.pathname.replace(CONV_ID_SEGMENT_RE, ':id');
    return `${u.hostname}${cleanPath}`;
  } catch {
    return '[invalid-url]';
  }
}

export function redactTextPlaceholder(text: string): string {
  const len = text.trim().length;
  return len > 0 ? `«text:${len} chars»` : '';
}

function redactHref(href: string): string {
  if (!href) return href;
  if (href.includes('?') || href.includes('#') || CONV_ID_SEGMENT_RE.test(href)) {
    CONV_ID_SEGMENT_RE.lastIndex = 0;
    return '[redacted-href]';
  }
  return href;
}

export function redactElementOuterHtml(el: Element, maxLen = 1500): string {
  const clone = el.cloneNode(true) as Element;

  const walk = (node: Node) => {
    if (node.nodeType === 3 /* TEXT_NODE */) {
      const raw = node.textContent ?? '';
      const trimmed = raw.trim();
      if (trimmed) {
        node.textContent = `«text:${trimmed.length} chars»`;
      }
      return;
    }
    if (node.nodeType !== 1) return;
    const elem = node as Element;

    if (elem.hasAttribute('value')) {
      elem.setAttribute('value', '«redacted»');
    }
    if (elem.hasAttribute('href')) {
      elem.setAttribute('href', redactHref(elem.getAttribute('href') ?? ''));
    }
    if (elem.hasAttribute('title')) {
      elem.setAttribute('title', (elem.getAttribute('title') ?? '').replace(EMAIL_RE, '[email]'));
    }
    if (elem.hasAttribute('alt')) {
      elem.setAttribute('alt', (elem.getAttribute('alt') ?? '').replace(EMAIL_RE, '[email]'));
    }
    if (elem.hasAttribute('class')) {
      const cls = elem.getAttribute('class') ?? '';
      if (cls.length > 120) {
        elem.setAttribute('class', cls.slice(0, 120) + '…');
      }
    }

    for (let i = 0; i < elem.childNodes.length; i++) {
      const child = elem.childNodes[i];
      if (child) walk(child);
    }
  };

  walk(clone);
  const html = clone.outerHTML.replace(EMAIL_RE, '[email]');
  return html.length > maxLen ? html.slice(0, maxLen) + '…' : html;
}

export interface SkeletonNode {
  tag: string;
  role?: string;
  aria?: Record<string, string>;
  dataTestid?: string;
  contenteditable?: string;
  textPlaceholder?: string;
  children?: SkeletonNode[];
}

export function buildDomSkeleton(
  el: Element | null,
  options: { maxDepth?: number; includeTextPlaceholder?: boolean } = {},
): SkeletonNode | null {
  if (!el) return null;
  const maxDepth = options.maxDepth ?? 6;
  const includeText = options.includeTextPlaceholder ?? false;

  const walk = (node: Element, depth: number): SkeletonNode => {
    const out: SkeletonNode = {
      tag: node.tagName.toLowerCase(),
    };
    const role = node.getAttribute('role');
    if (role) out.role = role;

    const testId = node.getAttribute('data-testid');
    if (testId) out.dataTestid = testId;

    const ce = node.getAttribute('contenteditable');
    if (ce !== null) out.contenteditable = ce;

    const aria: Record<string, string> = {};
    for (let i = 0; i < node.attributes.length; i++) {
      const attr = node.attributes[i];
      if (attr && attr.name.startsWith('aria-')) {
        aria[attr.name] = attr.value.replace(EMAIL_RE, '[email]').slice(0, 80);
      }
    }
    if (Object.keys(aria).length > 0) out.aria = aria;

    if (includeText) {
      let directTextLen = 0;
      for (let i = 0; i < node.childNodes.length; i++) {
        const child = node.childNodes[i];
        if (child?.nodeType === 3) {
          directTextLen += (child.textContent ?? '').trim().length;
        }
      }
      if (directTextLen > 0) {
        out.textPlaceholder = `«text:${directTextLen} chars»`;
      }
    }

    if (depth < maxDepth && node.children.length > 0) {
      const children: SkeletonNode[] = [];
      for (let i = 0; i < Math.min(node.children.length, 25); i++) {
        const c = node.children[i];
        if (c) children.push(walk(c, depth + 1));
      }
      if (children.length > 0) out.children = children;
    }

    return out;
  };

  return walk(el, 0);
}

export function isVolatileClass(cls: string): boolean {
  if (!cls) return true;
  if (/\d{3,}/.test(cls)) return true;
  if (/^(css|sc|jss|emotion|styled)-[a-z0-9]{4,}$/i.test(cls)) return true;
  if (/^_[a-zA-Z0-9]{5,}$/.test(cls)) return true;
  if (/^[a-z]{1,3}[A-Z0-9][a-zA-Z0-9]{5,}$/.test(cls)) return true;
  return false;
}

/**
 * Generates candidate selectors for an element, ordered by stability:
 * data-testid -> aria-label -> role -> name -> contenteditable -> structural.
 */
export function generateStableCandidatesForElement(el: Element): string[] {
  const candidates: string[] = [];
  const tag = el.tagName.toLowerCase();

  const testId = el.getAttribute('data-testid');
  if (testId) {
    candidates.push(`[data-testid='${testId}']`);
  }

  const ariaLabel = el.getAttribute('aria-label');
  if (ariaLabel && !EMAIL_RE.test(ariaLabel)) {
    candidates.push(`${tag}[aria-label='${ariaLabel.replace(/'/g, "\\'")}']`);
  }
  EMAIL_RE.lastIndex = 0;

  const role = el.getAttribute('role');
  if (role) {
    candidates.push(`${tag}[role='${role}']`);
  }

  const name = el.getAttribute('name');
  if (name) {
    candidates.push(`${tag}[name='${name}']`);
  }

  const ce = el.getAttribute('contenteditable');
  if (ce === 'true' || ce === '') {
    candidates.push(`${tag}[contenteditable='true']`);
  }

  // Structural fallback (no volatile classes)
  const stableClasses = Array.from(el.classList).filter((c) => !isVolatileClass(c)).slice(0, 2);
  if (stableClasses.length > 0) {
    candidates.push(`${tag}.${stableClasses.join('.')}`);
  } else if (el.parentElement) {
    const pTag = el.parentElement.tagName.toLowerCase();
    const typeAttr = el.getAttribute('type');
    candidates.push(typeAttr ? `${pTag} > ${tag}[type='${typeAttr}']` : `${pTag} > ${tag}`);
  }

  return Array.from(new Set(candidates));
}

function isElementVisible(el: Element): boolean {
  if (typeof el.getBoundingClientRect !== 'function') return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function probeSelectors(doc: Document, selectors: string[], useLast = false) {
  let matchedSelector: string | null = null;
  let matchedEls: Element[] = [];

  for (const sel of selectors) {
    try {
      const found = Array.from(doc.querySelectorAll(sel));
      if (found.length > 0) {
        matchedSelector = sel;
        matchedEls = found;
        break;
      }
    } catch {
      // Ignore invalid selector
    }
  }

  const target = useLast ? matchedEls[matchedEls.length - 1] ?? null : matchedEls[0] ?? null;

  return {
    probe: {
      selectorsTried: [...selectors],
      matchedSelector,
      count: matchedEls.length,
      firstMatch: target
        ? {
            tag: target.tagName.toLowerCase(),
            role: target.getAttribute('role'),
            ariaLabel: target.getAttribute('aria-label')?.replace(EMAIL_RE, '[email]') ?? null,
            dataTestid: target.getAttribute('data-testid'),
            contentEditable: target.getAttribute('contenteditable'),
            type: target.getAttribute('type'),
            disabled:
              target instanceof HTMLButtonElement ||
              target instanceof HTMLInputElement ||
              target instanceof HTMLTextAreaElement
                ? target.disabled
                : target.getAttribute('aria-disabled') === 'true',
            visible: isElementVisible(target),
            outerHTMLTruncated: redactElementOuterHtml(target, 1500),
          }
        : null,
    },
    element: target,
  };
}

function findNearestCommonAncestor(a: Element | null, b: Element | null): Element | null {
  if (!a) return b?.parentElement ?? null;
  if (!b) return a.parentElement ?? null;
  const ancestors = new Set<Element>();
  let cur: Element | null = a;
  while (cur) {
    ancestors.add(cur);
    cur = cur.parentElement;
  }
  cur = b;
  while (cur) {
    if (ancestors.has(cur)) return cur;
    cur = cur.parentElement;
  }
  return a.parentElement ?? null;
}

function collectCandidates(doc: Document, query: string, existingEl: Element | null): string[] {
  const set = new Set<string>();
  if (existingEl) {
    generateStableCandidatesForElement(existingEl).forEach((c) => set.add(c));
  }
  try {
    doc.querySelectorAll(query).forEach((el) => {
      generateStableCandidatesForElement(el).forEach((c) => set.add(c));
    });
  } catch {
    // Ignore
  }
  return Array.from(set).slice(0, 12);
}

export function collectAdapterDebugDump(
  doc: Document,
  config: WebChatAdapterConfig,
  metaInput: { url: string; userAgent: string; extensionVersion: string },
): AdapterDebugDump {
  const inputProbe = probeSelectors(doc, config.selectors.input);
  const sendProbe = probeSelectors(doc, config.selectors.send);
  const stopProbe = probeSelectors(doc, config.selectors.stop);
  const attachProbe = probeSelectors(doc, config.selectors.attachButton);
  const fileProbe = probeSelectors(doc, config.selectors.fileInput);
  const listProbe = probeSelectors(doc, config.selectors.messagesList);
  const lastMsgProbe = probeSelectors(doc, config.selectors.lastAssistantMessage, true);

  let codeProbeResult = probeSelectors(doc, config.selectors.lastAssistantCode, true);
  if (lastMsgProbe.element) {
    const codes = Array.from(lastMsgProbe.element.querySelectorAll('code'));
    const lastCode = codes[codes.length - 1] ?? null;
    if (lastCode) {
      codeProbeResult = {
        probe: {
          selectorsTried: [...config.selectors.lastAssistantCode],
          matchedSelector: 'lastAssistantMessage code',
          count: codes.length,
          firstMatch: {
            tag: 'code',
            role: lastCode.getAttribute('role'),
            ariaLabel: lastCode.getAttribute('aria-label'),
            dataTestid: lastCode.getAttribute('data-testid'),
            contentEditable: lastCode.getAttribute('contenteditable'),
            type: null,
            disabled: false,
            visible: isElementVisible(lastCode),
            outerHTMLTruncated: redactElementOuterHtml(lastCode, 1500),
          },
        },
        element: lastCode,
      };
    }
  }

  const composerRoot = findNearestCommonAncestor(inputProbe.element, sendProbe.element);

  return {
    meta: {
      provider: config.provider,
      url: redactUrlForDump(metaInput.url),
      userAgent: metaInput.userAgent,
      extensionVersion: metaInput.extensionVersion,
      timestamp: new Date().toISOString(),
    },
    selectors: {
      input: inputProbe.probe,
      send: sendProbe.probe,
      stop: stopProbe.probe,
      attachButton: attachProbe.probe,
      fileInput: fileProbe.probe,
      messagesList: listProbe.probe,
      lastAssistantMessage: lastMsgProbe.probe,
      lastAssistantCode: codeProbeResult.probe,
    },
    composerSkeleton: buildDomSkeleton(composerRoot, {
      maxDepth: 6,
      includeTextPlaceholder: false,
    }),
    lastAssistantMessageSkeleton: buildDomSkeleton(lastMsgProbe.element, {
      maxDepth: 6,
      includeTextPlaceholder: true,
    }),
    candidates: {
      input: collectCandidates(doc, "textarea, div[contenteditable='true'], [role='textbox']", inputProbe.element),
      send: collectCandidates(doc, "button[type='submit'], button[aria-label*='Send' i], button[data-testid*='send' i]", sendProbe.element),
      stop: collectCandidates(doc, "button[aria-label*='Stop' i], button[data-testid*='stop' i]", stopProbe.element),
      attachButton: collectCandidates(doc, "button[aria-label*='Attach' i], button[aria-label*='Upload' i], button[data-testid*='attach' i]", attachProbe.element),
      fileInput: collectCandidates(doc, "input[type='file']", fileProbe.element),
      lastAssistantMessage: collectCandidates(doc, "[data-message-author-role='assistant'], model-response, [data-testid*='assistant' i]", lastMsgProbe.element),
    },
    capabilities: {
      hasFileInput: doc.querySelectorAll("input[type='file']").length > 0,
      hasDropZone:
        doc.querySelectorAll("[ondrop], [data-testid*='drop' i], [aria-label*='drop' i]").length > 0,
      isStopButtonVisible: Boolean(stopProbe.element && isElementVisible(stopProbe.element)),
    },
  };
}
