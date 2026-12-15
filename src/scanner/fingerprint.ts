import { hashString } from '../shared/hash';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NUMERIC_RE = /^\d+$/;
const LONG_TOKEN_RE = /^[a-zA-Z0-9_-]{20,}$/;

export function normalizePathPattern(pathname: string): string {
  const segments = pathname.split('/').filter(Boolean);
  if (segments.length === 0) return '/';
  const normalized = segments.map((seg) => {
    if (NUMERIC_RE.test(seg) || UUID_RE.test(seg) || LONG_TOKEN_RE.test(seg)) {
      return ':id';
    }
    return seg;
  });
  return '/' + normalized.join('/');
}

const IGNORED_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'META', 'LINK', 'BR', 'HR']);

/**
 * Serializes DOM structure without text content or ephemeral IDs/classes.
 */
export function serializeDomStructure(root: Element, maxNodes = 250): string {
  const parts: string[] = [];
  let count = 0;

  const walk = (el: Element, depth: number) => {
    if (count >= maxNodes || depth > 10) return;
    if (IGNORED_TAGS.has(el.tagName)) return;
    count++;

    const tag = el.tagName.toLowerCase();
    const role = el.getAttribute('role');
    const type = el.getAttribute('type');
    const attrs: string[] = [];
    if (role) attrs.push(`r=${role}`);
    if (type) attrs.push(`t=${type}`);
    if (el.hasAttribute('contenteditable')) attrs.push('ce');

    parts.push(`${depth}:${tag}${attrs.length ? `[${attrs.join(',')}]` : ''}`);

    for (let i = 0; i < el.children.length; i++) {
      const child = el.children[i];
      if (child) walk(child, depth + 1);
    }
  };

  walk(root, 0);
  return parts.join('|');
}

export interface TemplateFingerprint {
  host: string;
  pathPattern: string;
  signature: string;
  skillId: string;
}

export function computeTemplateFingerprint(url: URL, root: Element): TemplateFingerprint {
  const host = url.hostname.toLowerCase();
  const pathPattern = normalizePathPattern(url.pathname);
  const structure = serializeDomStructure(root);
  const signature = hashString(structure);
  return {
    host,
    pathPattern,
    signature,
    skillId: `${host}|${pathPattern}|${signature}`,
  };
}
