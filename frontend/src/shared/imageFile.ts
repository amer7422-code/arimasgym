// A picture the user picks is read as a data: URL, not a blob: URL. The console's Content-Security-Policy allows
// images only from 'self' and data:, so a blob: URL is refused by the browser and the picture never loads.

export function fileToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => (typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('unreadable')));
    reader.onerror = () => reject(new Error('unreadable'));
    reader.readAsDataURL(file);
  });
}

export async function loadImageFile(file: Blob): Promise<HTMLImageElement> {
  const src = await fileToDataUrl(file);
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('unreadable'));
    image.src = src;
  });
}
