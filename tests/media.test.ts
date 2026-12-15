import { describe, it, expect, vi } from 'vitest';
import { resolveQuestionMedia, type MediaFetcher } from '../src/scanner/mediaPipeline';

function makeBlob(label: string): Blob {
  return new Blob([label], { type: 'image/png' });
}

describe('Media Pipeline (3 strategies + supportsImages)', () => {
  it('uses image_src when img URL is fetchable', async () => {
    const fetcher: MediaFetcher = {
      fetchImage: vi.fn(async () => makeBlob('img-bytes')),
      captureElementScreenshot: vi.fn(async () => null),
      captureFullScreenshot: vi.fn(async () => null),
    };

    const res = await resolveQuestionMedia({
      questionText: 'Perhatikan gambar berikut.',
      detectedMedia: [{ kind: 'img', src: 'https://example.com/a.png', alt: null, selector: 'img' }],
      supportsImages: true,
      fetcher,
    });

    expect(res.strategyUsed).toBe('image_src');
    expect(res.images).toHaveLength(1);
    expect(res.warning).toBeNull();
  });

  it('falls back to element_screenshot when image_src fails (e.g. canvas)', async () => {
    const fetcher: MediaFetcher = {
      fetchImage: vi.fn(async () => null),
      captureElementScreenshot: vi.fn(async () => makeBlob('el-shot')),
      captureFullScreenshot: vi.fn(async () => makeBlob('full-shot')),
    };

    const res = await resolveQuestionMedia({
      questionText: 'Perhatikan diagram di bawah:',
      detectedMedia: [{ kind: 'canvas', src: null, alt: null, selector: 'canvas.chart' }],
      supportsImages: true,
      fetcher,
    });

    expect(res.strategyUsed).toBe('element_screenshot');
    expect(res.images).toHaveLength(1);
    expect(fetcher.captureElementScreenshot).toHaveBeenCalledWith('canvas.chart');
  });

  it('falls back to full_screenshot when question references image with no detected selector', async () => {
    const fetcher: MediaFetcher = {
      fetchImage: vi.fn(async () => null),
      captureElementScreenshot: vi.fn(async () => null),
      captureFullScreenshot: vi.fn(async () => makeBlob('full-shot')),
    };

    const res = await resolveQuestionMedia({
      questionText: 'Perhatikan gambar di atas, berapa luasnya?',
      detectedMedia: [],
      supportsImages: true,
      fetcher,
    });

    expect(res.strategyUsed).toBe('full_screenshot');
    expect(res.images).toHaveLength(1);
  });

  it('warns user instead of failing silently when supportsImages is false', async () => {
    const fetcher: MediaFetcher = {
      fetchImage: vi.fn(async () => makeBlob('x')),
      captureElementScreenshot: vi.fn(async () => null),
      captureFullScreenshot: vi.fn(async () => null),
    };

    const res = await resolveQuestionMedia({
      questionText: 'Perhatikan gambar berikut.',
      detectedMedia: [{ kind: 'img', src: 'https://example.com/a.png', alt: null, selector: 'img' }],
      supportsImages: false,
      fetcher,
    });

    expect(res.images).toHaveLength(0);
    expect(res.warning).toContain('tidak mendukung gambar');
    expect(fetcher.fetchImage).not.toHaveBeenCalled();
  });
});
