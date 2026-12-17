import { afterEach, describe, expect, it, vi } from 'vitest';
import { fileToDataUrl, loadImageFile } from './imageFile';

const PNG_BYTES = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));

describe('picked picture files', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reads a picked file as a data: URL, which the console policy allows', async () => {
    const url = await fileToDataUrl(new File([PNG_BYTES], 'photo.png', { type: 'image/png' }));
    expect(url.startsWith('data:image/png;base64,')).toBe(true);
  });

  it('loads the picture from a data: URL and never from a blob: URL', async () => {
    const original = URL.createObjectURL;
    const createObjectURL = vi.fn(() => 'blob:refused-by-policy');
    URL.createObjectURL = createObjectURL;
    const sources: string[] = [];
    class FakeImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(value: string) {
        sources.push(value);
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal('Image', FakeImage);
    try {
      await loadImageFile(new File([PNG_BYTES], 'photo.png', { type: 'image/png' }));
    } finally {
      URL.createObjectURL = original;
    }
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(sources).toHaveLength(1);
    expect(sources[0]?.startsWith('data:image/png;base64,')).toBe(true);
  });

  it('reports a picture the browser cannot open as unreadable', async () => {
    class BrokenImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => this.onerror?.());
      }
    }
    vi.stubGlobal('Image', BrokenImage);
    await expect(loadImageFile(new File([PNG_BYTES], 'photo.heic', { type: 'image/heic' }))).rejects.toThrow('unreadable');
  });
});
