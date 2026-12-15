import type { DetectedMedia } from './media';
import { questionReferencesImage } from './media';

export type MediaStrategy = 'image_src' | 'element_screenshot' | 'full_screenshot';

export interface MediaResolution {
  images: Blob[];
  strategyUsed: MediaStrategy;
  warning: string | null;
}

export interface MediaFetcher {
  fetchImage(url: string): Promise<Blob | null>;
  captureElementScreenshot(selector: string): Promise<Blob | null>;
  captureFullScreenshot(): Promise<Blob | null>;
}

export async function resolveQuestionMedia(opts: {
  questionText: string;
  detectedMedia: DetectedMedia[];
  preferredStrategy?: MediaStrategy;
  preferredSelector?: string;
  supportsImages: boolean;
  fetcher: MediaFetcher;
}): Promise<MediaResolution> {
  const needsMedia =
    opts.detectedMedia.length > 0 || questionReferencesImage(opts.questionText);

  if (!needsMedia) {
    return { images: [], strategyUsed: 'image_src', warning: null };
  }

  if (!opts.supportsImages) {
    return {
      images: [],
      strategyUsed: opts.preferredStrategy ?? 'image_src',
      warning: 'Provider aktif tidak mendukung gambar; soal bergambar dikirim tanpa lampiran media.',
    };
  }

  const strategyOrder: MediaStrategy[] = opts.preferredStrategy
    ? [
        opts.preferredStrategy,
        ...(['image_src', 'element_screenshot', 'full_screenshot'] as MediaStrategy[]).filter(
          (s) => s !== opts.preferredStrategy,
        ),
      ]
    : ['image_src', 'element_screenshot', 'full_screenshot'];

  for (const strategy of strategyOrder) {
    if (strategy === 'image_src') {
      const urlMedia = opts.detectedMedia.filter(
        (m) => (m.kind === 'img' || m.kind === 'background') && Boolean(m.src),
      );
      const fetched: Blob[] = [];
      for (const m of urlMedia) {
        if (!m.src) continue;
        const blob = await opts.fetcher.fetchImage(m.src);
        if (blob) fetched.push(blob);
      }
      if (fetched.length > 0) {
        return { images: fetched, strategyUsed: 'image_src', warning: null };
      }
    }

    if (strategy === 'element_screenshot') {
      const targetSel =
        opts.preferredSelector ||
        opts.detectedMedia.find((m) => m.selector)?.selector ||
        '';
      if (targetSel) {
        const blob = await opts.fetcher.captureElementScreenshot(targetSel);
        if (blob) {
          return { images: [blob], strategyUsed: 'element_screenshot', warning: null };
        }
      }
    }

    if (strategy === 'full_screenshot') {
      const blob = await opts.fetcher.captureFullScreenshot();
      if (blob) {
        return { images: [blob], strategyUsed: 'full_screenshot', warning: null };
      }
    }
  }

  return {
    images: [],
    strategyUsed: 'full_screenshot',
    warning: 'Gambar terdeteksi di soal, tetapi gagal diambil lewat fetch maupun screenshot.',
  };
}
