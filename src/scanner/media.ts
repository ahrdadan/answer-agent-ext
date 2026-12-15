export interface DetectedMedia {
  kind: 'img' | 'canvas' | 'svg' | 'background';
  src: string | null;
  alt: string | null;
  selector: string;
}

const IMAGE_REF_PATTERNS = [
  /perhatikan\s+gambar/i,
  /lihat\s+gambar/i,
  /gambar\s+(di\s+bawah|berikut|di\s+atas)/i,
  /diagram/i,
  /grafik/i,
  /figure/i,
  /image\s+below/i,
  /shown\s+in\s+the\s+(image|picture|diagram)/i,
];

export function questionReferencesImage(questionText: string): boolean {
  return IMAGE_REF_PATTERNS.some((re) => re.test(questionText));
}

function buildQuickSelector(el: Element): string {
  if (el.id) return `#${CSS.escape(el.id)}`;
  const tag = el.tagName.toLowerCase();
  const cls = Array.from(el.classList).slice(0, 2).map((c) => `.${CSS.escape(c)}`).join('');
  return `${tag}${cls}`;
}

function extractBgUrl(bgValue: string): string | null {
  const match = bgValue.match(/url\(["']?([^"')]+)["']?\)/i);
  return match?.[1] ?? null;
}

export function detectMediaInContainer(root: Element): DetectedMedia[] {
  const results: DetectedMedia[] = [];

  root.querySelectorAll('img').forEach((img) => {
    const src = img.getAttribute('src') ?? img.currentSrc ?? null;
    if (src) {
      results.push({
        kind: 'img',
        src,
        alt: img.getAttribute('alt'),
        selector: buildQuickSelector(img),
      });
    }
  });

  root.querySelectorAll('canvas').forEach((canvas) => {
    results.push({
      kind: 'canvas',
      src: null,
      alt: canvas.getAttribute('aria-label'),
      selector: buildQuickSelector(canvas),
    });
  });

  root.querySelectorAll('svg').forEach((svg) => {
    const w = Number(svg.getAttribute('width') ?? 0);
    const h = Number(svg.getAttribute('height') ?? 0);
    // Skip tiny UI icons
    if ((w > 0 && w < 24) || (h > 0 && h < 24)) return;
    results.push({
      kind: 'svg',
      src: null,
      alt: svg.getAttribute('aria-label'),
      selector: buildQuickSelector(svg),
    });
  });

  const allEls = [root, ...Array.from(root.querySelectorAll('*'))];
  for (const el of allEls) {
    const inlineBg = (el as HTMLElement).style?.backgroundImage ?? '';
    const computedBg =
      typeof getComputedStyle === 'function' ? getComputedStyle(el).backgroundImage : '';
    const bgUrl = extractBgUrl(inlineBg) ?? extractBgUrl(computedBg);
    if (bgUrl && bgUrl !== 'none') {
      results.push({
        kind: 'background',
        src: bgUrl,
        alt: el.getAttribute('aria-label'),
        selector: buildQuickSelector(el),
      });
    }
  }

  return results;
}
