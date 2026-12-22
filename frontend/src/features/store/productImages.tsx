import { useEffect, useState } from 'react';
import { Package } from '../../shared/ui/solidGlyphs';
import { catalogApi } from './catalogApi';

// Image bytes come through the authenticated API and are shown as data: URLs (the CSP allows img-src data:).
const cache = new Map<string, Promise<string>>();

export function productImageUrl(productId: string, imageId: string): Promise<string> {
  let pending = cache.get(imageId);
  if (!pending) {
    pending = catalogApi.image(productId, imageId).then((image) => `data:${image.contentType};base64,${image.dataBase64}`);
    pending.catch(() => cache.delete(imageId));
    cache.set(imageId, pending);
  }
  return pending;
}

type ProductImageProps = { productId: string; imageId: string | null; alt: string; className?: string };

export function ProductImage({ productId, imageId, alt, className = '' }: ProductImageProps) {
  const [loaded, setLoaded] = useState<{ id: string; url: string } | null>(null);

  useEffect(() => {
    if (!imageId) return undefined;
    let alive = true;
    productImageUrl(productId, imageId).then((url) => {
      if (alive) setLoaded({ id: imageId, url });
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [productId, imageId]);

  const url = imageId && loaded?.id === imageId ? loaded.url : null;
  return (
    <span className={`grid shrink-0 place-items-center overflow-hidden bg-slate-100 text-slate-400 ${className}`}>
      {url ? <img alt={alt} className="size-full object-cover" src={url} /> : <Package aria-hidden="true" className="h-1/2 w-1/2" />}
    </span>
  );
}

const MAX_EDGE = 1200;
const QUALITY = 0.85;

// Resizes a picked photo in the browser so uploads stay small (longest edge 1200 px, WebP or JPEG).
export async function prepareImage(file: File): Promise<{ contentType: string; dataBase64: string }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not available');
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const encode = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, QUALITY));
  let blob = await encode('image/webp');
  if (!blob || blob.type !== 'image/webp') blob = await encode('image/jpeg');
  if (!blob) throw new Error('Could not read the image');
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the image'));
    reader.readAsDataURL(blob);
  });
  const comma = dataUrl.indexOf(',');
  return { contentType: blob.type, dataBase64: dataUrl.slice(comma + 1) };
}
