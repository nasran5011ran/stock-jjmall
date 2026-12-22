'use client';

import React, { useEffect, useState } from 'react';
import { Image as ImageIcon, Trash2, Upload } from 'lucide-react';
import {
  ImageUploadStage,
  uploadProductImage,
  validateProductImageFile,
} from '@/lib/image-upload';

interface ProductImageUploadBoxProps {
  imageUrl: string;
  onImageChange: (url: string) => void;
  onUploadingChange?: (uploading: boolean) => void;
  onError?: (message: string) => void;
}

/**
 * Product image upload widget with client-side compression, XHR upload progress bar,
 * and XHR download progress bar when fetching the image from the server.
 */
export default function ProductImageUploadBox({
  imageUrl,
  onImageChange,
  onUploadingChange,
  onError,
}: ProductImageUploadBoxProps) {
  const [uploading, setUploading] = useState(false);
  const [uploadStage, setUploadStage] = useState<ImageUploadStage>('compressing');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [downloadingRemote, setDownloadingRemote] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [downloadedBlobUrl, setDownloadedBlobUrl] = useState<string | null>(null);

  useEffect(() => {
    onUploadingChange?.(uploading);
  }, [uploading, onUploadingChange]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    return () => {
      if (downloadedBlobUrl) URL.revokeObjectURL(downloadedBlobUrl);
    };
  }, [downloadedBlobUrl]);

  // Download remote image via XHR to display a real 0-100% download progress bar
  useEffect(() => {
    if (previewUrl || !imageUrl) {
      setDownloadingRemote(false);
      setDownloadProgress(0);
      setDownloadedBlobUrl(null);
      return;
    }

    if (imageUrl.startsWith('blob:') || imageUrl.startsWith('data:')) {
      setDownloadingRemote(false);
      setDownloadProgress(100);
      setDownloadedBlobUrl(null);
      return;
    }

    let cancelled = false;
    const xhr = new XMLHttpRequest();
    setDownloadingRemote(true);
    setDownloadProgress(0);
    setDownloadedBlobUrl(null);

    xhr.open('GET', imageUrl);
    xhr.responseType = 'blob';

    xhr.onprogress = (event) => {
      if (cancelled) return;
      if (event.lengthComputable && event.total > 0) {
        const percent = Math.min(99, Math.round((event.loaded / event.total) * 100));
        setDownloadProgress(percent);
      } else {
        setDownloadProgress((prev) => (prev < 85 ? prev + 15 : prev));
      }
    };

    xhr.onload = () => {
      if (cancelled) return;
      if (xhr.status >= 200 && xhr.status < 300 && xhr.response) {
        const blobUrl = URL.createObjectURL(xhr.response);
        setDownloadProgress(100);
        setDownloadedBlobUrl(blobUrl);
      }
      setDownloadingRemote(false);
    };

    xhr.onerror = () => {
      if (cancelled) return;
      setDownloadingRemote(false);
    };

    xhr.send();

    return () => {
      cancelled = true;
      xhr.abort();
    };
  }, [imageUrl, previewUrl]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validationError = validateProductImageFile(file);
    if (validationError) {
      if (onError) onError(validationError);
      else alert(validationError);
      e.target.value = '';
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
    setUploading(true);
    setUploadStage('compressing');
    setUploadProgress(0);

    try {
      const uploadedUrl = await uploadProductImage(file, (percent, stage) => {
        setUploadStage(stage);
        setUploadProgress(percent);
      });
      onImageChange(uploadedUrl);
      setPreviewUrl(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการอัปโหลดรูปภาพ';
      if (onError) onError(msg);
      else alert(msg);
      setPreviewUrl(null);
    } finally {
      setUploading(false);
      setUploadProgress(0);
      e.target.value = '';
    }
  };

  const displaySrc = previewUrl || downloadedBlobUrl || imageUrl;
  const isBusy = uploading || downloadingRemote;
  const activePercent = uploading ? uploadProgress : downloadProgress;

  return (
    <div>
      <label className="flex items-center justify-between text-xs font-bold text-slate-700 mb-1.5">
        <span className="flex items-center gap-1">
          <ImageIcon className="w-3 h-3 text-emerald-600" />
          รูปภาพสินค้า
        </span>
        {(previewUrl || imageUrl) && (
          <button
            type="button"
            disabled={uploading}
            onClick={() => {
              onImageChange('');
              setPreviewUrl(null);
              setDownloadedBlobUrl(null);
              setDownloadingRemote(false);
            }}
            className="text-[10px] text-red-500 hover:text-red-700 font-semibold cursor-pointer flex items-center gap-0.5 disabled:opacity-50"
          >
            <Trash2 className="w-3 h-3" /> ลบรูป
          </button>
        )}
      </label>

      {displaySrc ? (
        <div className="relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-50 group flex items-center justify-center p-2 h-32">
          <img
            src={displaySrc}
            alt="Preview"
            className="w-full h-full object-contain rounded-xl"
          />
          {isBusy && (
            <div className="absolute inset-0 z-20 bg-slate-900/75 backdrop-blur-[1px] flex flex-col items-center justify-center text-white text-[11px] font-bold gap-2 px-4 rounded-2xl">
              <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              <span>
                {uploading
                  ? uploadStage === 'compressing'
                    ? 'กำลังย่อขนาดรูปภาพ...'
                    : `กำลังอัปโหลดรูปภาพ... ${activePercent}%`
                  : `กำลังดาวน์โหลดรูปภาพ... ${activePercent}%`}
              </span>
              <div className="w-full max-w-[180px] h-2 bg-white/25 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-400 transition-all duration-150"
                  style={{
                    width: `${uploading && uploadStage === 'compressing' ? 20 : activePercent}%`,
                  }}
                />
              </div>
            </div>
          )}
          {!isBusy && (
            <div className="absolute inset-0 bg-slate-900/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2 rounded-2xl">
              <label className="px-3 py-1.5 rounded-xl bg-white text-slate-800 text-[11px] font-bold shadow-md cursor-pointer hover:bg-slate-100 flex items-center gap-1 transition-colors">
                <Upload className="w-3 h-3 text-emerald-600" />
                <span>เปลี่ยนรูป</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleFileChange}
                  disabled={uploading}
                />
              </label>
            </div>
          )}
        </div>
      ) : (
        <label
          className={`border-2 border-dashed rounded-2xl p-3 flex flex-col items-center justify-center text-center cursor-pointer transition-colors h-28 ${
            uploading
              ? 'border-emerald-400 bg-emerald-50/50 cursor-wait'
              : 'border-slate-300 hover:border-emerald-500 hover:bg-emerald-50/20 bg-slate-50/60'
          }`}
        >
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleFileChange}
            disabled={uploading}
          />
          {uploading ? (
            <div className="flex flex-col items-center gap-1.5 w-full px-4">
              <div className="w-5 h-5 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />
              <span className="text-[10px] font-bold text-emerald-700">
                {uploadStage === 'compressing'
                  ? 'กำลังย่อขนาดรูปภาพ...'
                  : `กำลังอัปโหลด... ${uploadProgress}%`}
              </span>
              <div className="w-full max-w-[160px] h-1.5 bg-emerald-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-600 transition-all duration-150"
                  style={{ width: `${uploadStage === 'compressing' ? 20 : uploadProgress}%` }}
                />
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1">
              <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                <Upload className="w-4 h-4" />
              </div>
              <span className="text-[11px] font-bold text-slate-700">คลิกอัปโหลดรูปภาพ</span>
              <span className="text-[9px] text-slate-400">JPG, PNG, WEBP (ไม่เกิน 10MB)</span>
            </div>
          )}
        </label>
      )}
    </div>
  );
}
