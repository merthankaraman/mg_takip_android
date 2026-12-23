const MAX_WIDTH = 1200;
const MAX_HEIGHT = 900;
const MAX_DATA_URL = 650_000;
const MAX_FILE_BYTES = 30 * 1024 * 1024;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Görsel okunamadı.'));
    };
    reader.onerror = () => reject(new Error('Görsel okunamadı.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Görsel açılamadı. Desteklenen bir fotoğraf seçin.'));
    image.src = src;
  });
}

function renderScaled(
  image: HTMLImageElement,
  factor: number,
  scanAlpha: boolean,
): { canvas: HTMLCanvasElement; hasAlpha: boolean } {
  const scale = Math.min(
    1,
    (MAX_WIDTH * factor) / image.naturalWidth,
    (MAX_HEIGHT * factor) / image.naturalHeight,
  );
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Görsel işlenemedi.');
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(image, 0, 0, width, height);
  let hasAlpha = false;
  if (scanAlpha) {
    const data = ctx.getImageData(0, 0, width, height).data;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] < 250) {
        hasAlpha = true;
        break;
      }
    }
  }
  return { canvas, hasAlpha };
}

/**
 * Converts a picked photo into a bounded data URL used on the home hero and
 * the home-screen widget. Landscape photos keep their aspect ratio; transparent
 * PNG/WebP cutouts stay transparent; oversized photos are progressively scaled.
 */
export async function fileToVehicleImageDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Lütfen bir görsel dosyası seçin.');
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error('Görsel çok büyük (en fazla 30 MB).');
  }
  const image = await loadImage(await readFileAsDataUrl(file));
  if (!image.naturalWidth || !image.naturalHeight) {
    throw new Error('Görsel okunamadı.');
  }
  const scanAlpha = !/jpe?g/i.test(file.type);
  let last = '';
  for (const factor of [1, 0.78, 0.6, 0.45, 0.35]) {
    const { canvas, hasAlpha } = renderScaled(image, factor, scanAlpha);
    last = hasAlpha
      ? canvas.toDataURL('image/png')
      : canvas.toDataURL('image/jpeg', 0.84);
    if (last.length <= MAX_DATA_URL) return last;
  }
  if (last.length <= 900_000) return last;
  // Last resort: flatten onto the app's dark background as a compact JPEG.
  const { canvas } = renderScaled(image, 0.35, false);
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#05080d';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    last = canvas.toDataURL('image/jpeg', 0.72);
  }
  if (last.length > 900_000) {
    throw new Error('Görsel çok büyük. Daha küçük bir fotoğraf seçin.');
  }
  return last;
}
