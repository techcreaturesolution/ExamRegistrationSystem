// Target pixel sizes keep each upload well inside the server's shape/size rules.
export type ImageKind = 'photo' | 'signature' | 'thumb';

export const TARGETS: Record<ImageKind, { w: number; h: number; label: string; hint: string }> = {
  photo: { w: 240, h: 300, label: 'Photograph', hint: 'Recent passport-size colour photo, face clearly visible, light background' },
  signature: { w: 330, h: 110, label: 'Signature', hint: 'Sign with black/blue pen on white paper, crop closely' },
  thumb: { w: 240, h: 280, label: 'Left thumb impression', hint: 'Left thumb impression in blue/black ink on white paper' },
};

const loadImage = (file: Blob) =>
  new Promise<{ img: HTMLImageElement; url: string }>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => reject(new Error('Not a readable image file'));
    img.src = url;
  });

const toBlob = (canvas: HTMLCanvasElement, q: number) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', q));

async function encodeUnder(canvas: HTMLCanvasElement, maxKb: number): Promise<Blob | null> {
  for (const q of [0.92, 0.85, 0.75, 0.65, 0.55, 0.45, 0.35, 0.25]) {
    const blob = await toBlob(canvas, q);
    if (blob && blob.size <= maxKb * 1024) return blob;
  }
  return null;
}

/** Centre-crops to the target aspect ratio, resizes and JPEG-compresses until under maxKb. */
export async function prepareImage(file: File, kind: ImageKind, maxKb: number): Promise<File> {
  const t = TARGETS[kind];
  const { img, url } = await loadImage(file);
  try {
    const targetRatio = t.w / t.h;
    let sw = img.naturalWidth;
    let sh = img.naturalHeight;
    let sx = 0;
    let sy = 0;
    if (sw / sh > targetRatio) {
      sw = Math.round(sh * targetRatio);
      sx = Math.round((img.naturalWidth - sw) / 2);
    } else {
      sh = Math.round(sw / targetRatio);
      sy = Math.round((img.naturalHeight - sh) / 2);
    }
    const canvas = document.createElement('canvas');
    canvas.width = t.w;
    canvas.height = t.h;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, t.w, t.h);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, t.w, t.h);
    const blob = await encodeUnder(canvas, maxKb);
    if (!blob) throw new Error(`Could not compress below ${maxKb} KB`);
    return new File([blob], `${kind}.jpg`, { type: 'image/jpeg' });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Marksheets: PDFs go as-is (must fit the limit); large images are scaled down to fit. */
export async function prepareMarksheet(file: File, maxKb: number): Promise<File> {
  if (file.type === 'application/pdf') {
    if (file.size > maxKb * 1024) throw new Error(`PDF must be at most ${maxKb} KB (this one is ${Math.ceil(file.size / 1024)} KB)`);
    return file;
  }
  if (!/^image\/(jpeg|png)$/.test(file.type)) throw new Error('Upload a JPG, PNG or PDF file');
  if (file.size <= maxKb * 1024) return file;
  const { img, url } = await loadImage(file);
  try {
    for (const maxSide of [1800, 1400, 1100, 900]) {
      const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.naturalWidth * scale);
      canvas.height = Math.round(img.naturalHeight * scale);
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
      const blob = await encodeUnder(canvas, maxKb);
      if (blob) return new File([blob], 'marksheet.jpg', { type: 'image/jpeg' });
    }
    throw new Error(`Could not compress below ${maxKb} KB`);
  } finally {
    URL.revokeObjectURL(url);
  }
}
