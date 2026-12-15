export async function fetchImageInBackground(url: string): Promise<Blob | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob.type.startsWith('image/') && blob.size === 0) return null;
    return blob;
  } catch {
    return null;
  }
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

export async function captureTabDataUrl(windowId?: number): Promise<string | null> {
  try {
    if (typeof windowId === 'number') {
      return await chrome.tabs.captureVisibleTab(windowId, { format: 'png' });
    }
    return await chrome.tabs.captureVisibleTab({ format: 'png' });
  } catch {
    return null;
  }
}

export async function cropDataUrl(
  dataUrl: string,
  rect: { x: number; y: number; width: number; height: number; devicePixelRatio?: number },
): Promise<Blob | null> {
  try {
    const blob = await dataUrlToBlob(dataUrl);
    if (typeof createImageBitmap !== 'function' || typeof OffscreenCanvas === 'undefined') {
      return blob;
    }
    const bitmap = await createImageBitmap(blob);
    const dpr = rect.devicePixelRatio ?? 1;
    const sx = Math.max(0, Math.round(rect.x * dpr));
    const sy = Math.max(0, Math.round(rect.y * dpr));
    const sw = Math.min(bitmap.width - sx, Math.max(1, Math.round(rect.width * dpr)));
    const sh = Math.min(bitmap.height - sy, Math.max(1, Math.round(rect.height * dpr)));

    const canvas = new OffscreenCanvas(sw, sh);
    const ctx = canvas.getContext('2d');
    if (!ctx) return blob;
    ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);
    bitmap.close();
    return await canvas.convertToBlob({ type: 'image/png' });
  } catch {
    return null;
  }
}
