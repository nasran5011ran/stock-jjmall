export type ImageUploadStage = 'compressing' | 'uploading';

const VALID_IMAGE_EXTS = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'jfif', 'bmp'];
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const DEFAULT_MAX_DIMENSION = 1000;
const SKIP_COMPRESS_BYTES = 150 * 1024;

/**
 * Validates that the selected file is a supported image under 10 MB.
 */
export function validateProductImageFile(file: File): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const isImage = (file.type && file.type.startsWith('image/')) || VALID_IMAGE_EXTS.includes(ext);
  if (!isImage) {
    return 'กรุณาเลือกไฟล์รูปภาพเท่านั้น (JPG, PNG, WEBP, GIF)';
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return 'ขนาดไฟล์ภาพต้องไม่เกิน 10 MB';
  }
  return null;
}

/**
 * Compresses and resizes raster images client-side before upload to speed up transfers.
 */
export async function compressImageForUpload(
  file: File,
  maxDimension = DEFAULT_MAX_DIMENSION,
  quality = 0.82
): Promise<File> {
  if (
    file.type === 'image/gif' ||
    file.type === 'image/svg+xml' ||
    file.size <= SKIP_COMPRESS_BYTES
  ) {
    return file;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
      el.src = objectUrl;
    });

    const { naturalWidth: w, naturalHeight: h } = img;
    if (!w || !h) return file;

    const scale = Math.min(1, maxDimension / Math.max(w, h));
    const targetW = Math.max(1, Math.round(w * scale));
    const targetH = Math.max(1, Math.round(h * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.drawImage(img, 0, 0, targetW, targetH);

    const tryExport = (mime: string) =>
      new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, quality));

    let blob = await tryExport('image/webp');
    let outExt = 'webp';
    if (!blob || blob.type !== 'image/webp') {
      blob = await tryExport('image/jpeg');
      outExt = 'jpg';
    }

    if (!blob || blob.size >= file.size) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'product';
    return new File([blob], `${baseName}.${outExt}`, {
      type: blob.type,
      lastModified: Date.now(),
    });
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Compresses an image if beneficial and uploads it to /api/upload with XHR progress events.
 */
export async function uploadProductImage(
  file: File,
  onProgress?: (percent: number, stage: ImageUploadStage) => void
): Promise<string> {
  onProgress?.(0, 'compressing');
  const preparedFile = await compressImageForUpload(file);

  onProgress?.(0, 'uploading');
  const formData = new FormData();
  formData.append('file', preparedFile);

  return new Promise<string>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/upload');

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        const percent = Math.min(100, Math.round((event.loaded / event.total) * 100));
        onProgress?.(percent, 'uploading');
      }
    };

    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300 && data.success && data.url) {
          onProgress?.(100, 'uploading');
          resolve(data.url);
        } else {
          reject(new Error(data.message || 'อัปโหลดรูปภาพไม่สำเร็จ'));
        }
      } catch {
        reject(new Error('เกิดข้อผิดพลาดในการอ่านผลลัพธ์จากเซิร์ฟเวอร์'));
      }
    };

    xhr.onerror = () => {
      reject(new Error('เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'));
    };

    xhr.send(formData);
  });
}
