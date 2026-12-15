const STRIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'IFRAME']);

const ALLOWED_ATTRS = new Set([
  'id',
  'class',
  'role',
  'name',
  'type',
  'value',
  'placeholder',
  'contenteditable',
  'for',
  'src',
  'alt',
  'href',
  'disabled',
  'checked',
  'aria-label',
  'aria-labelledby',
  'aria-multiline',
]);

const PAYMENT_AUTOCOMPLETE_PREFIXES = ['cc-', 'card-', 'cvv', 'cvc'];

function isSensitiveElement(el: Element): boolean {
  if (el.tagName === 'INPUT') {
    const type = (el.getAttribute('type') ?? '').toLowerCase();
    if (type === 'password') return true;
    const ac = (el.getAttribute('autocomplete') ?? '').toLowerCase();
    if (PAYMENT_AUTOCOMPLETE_PREFIXES.some((p) => ac.startsWith(p))) return true;
    const name = (el.getAttribute('name') ?? '').toLowerCase();
    if (name.includes('password') || name.includes('card') || name.includes('cvv')) {
      return true;
    }
  }
  return false;
}

function isGeneratedClass(cls: string): boolean {
  // Heuristic for hashed CSS-in-JS / CSS module classes like css-1x2y3z or sc-aBcDeF
  return /^(css|sc|jss|emotion)-[a-z0-9]{4,}$/i.test(cls) || /^[a-z]{1,3}[A-Z0-9]{5,}$/.test(cls);
}

export interface SnapshotOptions {
  rootSelector?: string;
  maxLength?: number;
  maxTextPerNode?: number;
}

export function getCleanDomSnapshot(
  doc: Document,
  options: SnapshotOptions = {},
): string {
  const maxLength = options.maxLength ?? 14000;
  const maxTextPerNode = options.maxTextPerNode ?? 600;

  let target: Element | null = doc.body ?? doc.documentElement;
  if (options.rootSelector) {
    try {
      const matched = doc.querySelector(options.rootSelector);
      if (matched) target = matched;
    } catch {
      // Invalid selector falls back to body
    }
  }
  if (!target) return '';

  const chunks: string[] = [];
  let totalLen = 0;
  let truncated = false;

  const push = (str: string): boolean => {
    if (totalLen + str.length > maxLength) {
      truncated = true;
      return false;
    }
    chunks.push(str);
    totalLen += str.length;
    return true;
  };

  const walk = (node: Node): void => {
    if (truncated) return;

    if (node.nodeType === 3 /* TEXT_NODE */) {
      const text = (node.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (!text) return;
      const clipped =
        text.length > maxTextPerNode ? text.slice(0, maxTextPerNode) + '…' : text;
      push(clipped);
      return;
    }

    if (node.nodeType !== 1 /* ELEMENT_NODE */) return;
    const el = node as Element;

    if (STRIP_TAGS.has(el.tagName)) return;
    if (el.id === 'answer-agent-panel' || el.tagName.toLowerCase() === 'answer-agent-panel') {
      return;
    }
    if (isSensitiveElement(el)) {
      push('<input type="redacted" />');
      return;
    }

    const tag = el.tagName.toLowerCase();

    if (tag === 'svg') {
      const w = el.getAttribute('width') ?? '';
      const h = el.getAttribute('height') ?? '';
      const aria = el.getAttribute('aria-label') ?? '';
      push(`<svg${w ? ` width="${w}"` : ''}${h ? ` height="${h}"` : ''}${aria ? ` aria-label="${aria}"` : ''} />`);
      return;
    }

    const attrParts: string[] = [];
    for (let i = 0; i < el.attributes.length; i++) {
      const attr = el.attributes[i];
      if (!attr) continue;
      const name = attr.name.toLowerCase();
      if (!ALLOWED_ATTRS.has(name) && !name.startsWith('data-') && !name.startsWith('aria-')) {
        continue;
      }
      let val = attr.value;
      if (name === 'class') {
        const filtered = val
          .split(/\s+/)
          .filter((c) => c && !isGeneratedClass(c))
          .slice(0, 6);
        if (filtered.length === 0) continue;
        val = filtered.join(' ');
      }
      if (val.length > 100) {
        val = val.slice(0, 100) + '…';
      }
      attrParts.push(`${name}="${val.replace(/"/g, '&quot;')}"`);
    }

    const open = `<${tag}${attrParts.length ? ' ' + attrParts.join(' ') : ''}>`;
    if (!push(open)) return;

    for (let i = 0; i < el.childNodes.length; i++) {
      const child = el.childNodes[i];
      if (child) walk(child);
      if (truncated) break;
    }

    push(`</${tag}>`);
  };

  walk(target);
  if (truncated) {
    chunks.push('<!-- truncated -->');
  }
  return chunks.join('');
}
