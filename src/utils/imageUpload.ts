const MAX_RAW_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_DATA_URL_LENGTH = 1_800_000;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Không thể đọc file ảnh đã chọn.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Tệp không phải ảnh hợp lệ hoặc bị hỏng.'));
    img.src = src;
  });
}

export async function compressImageFile(
  file: File,
  maxDimension = 1000,
  quality = 0.78
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Vui lòng chọn tệp hình ảnh (JPG, PNG, WebP...).');
  }
  if (file.size > MAX_RAW_IMAGE_BYTES) {
    throw new Error('Ảnh gốc vượt quá 15 MB. Vui lòng chọn ảnh nhẹ hơn.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(rawDataUrl);

  const longest = Math.max(img.width, img.height, 1);
  const scale = longest > maxDimension ? maxDimension / longest : 1;
  const targetW = Math.max(1, Math.round(img.width * scale));
  const targetH = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Trình duyệt không hỗ trợ xử lý ảnh.');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  let out = canvas.toDataURL('image/jpeg', quality);
  if (out.length > MAX_DATA_URL_LENGTH) {
    out = canvas.toDataURL('image/jpeg', 0.6);
  }
  if (out.length > MAX_DATA_URL_LENGTH) {
    throw new Error('Ảnh sau nén vẫn quá lớn. Vui lòng chọn ảnh nhỏ hơn hoặc dán link Google Drive.');
  }
  return out;
}
