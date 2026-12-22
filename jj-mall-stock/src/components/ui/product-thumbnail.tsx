'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Coffee } from 'lucide-react';

interface ProductThumbnailProps {
  src?: string | null;
  alt: string;
}

/**
 * Displays a 48x48 product thumbnail with loading spinner and fallback icon.
 */
export default function ProductThumbnail({ src, alt }: ProductThumbnailProps) {
  const [hasError, setHasError] = useState(false);
  const [isLoading, setIsLoading] = useState(Boolean(src));
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setHasError(false);
    if (!src) {
      setIsLoading(false);
      return;
    }
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setIsLoading(false);
    } else {
      setIsLoading(true);
    }
  }, [src]);

  if (!src || hasError) {
    return (
      <div className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 mx-auto">
        <Coffee className="w-5 h-5 text-slate-300" />
      </div>
    );
  }

  return (
    <div className="relative w-12 h-12 rounded-xl overflow-hidden border border-slate-200 shadow-2xs bg-slate-50 mx-auto flex items-center justify-center">
      {isLoading && (
        <div
          className="absolute inset-0 flex items-center justify-center bg-slate-100/90 z-10"
          title="กำลังดาวน์โหลดรูปภาพ..."
        >
          <div className="w-4 h-4 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
        </div>
      )}
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        className={`w-full h-full object-cover transition-opacity duration-200 ${
          isLoading ? 'opacity-0' : 'opacity-100'
        }`}
        onLoad={() => setIsLoading(false)}
        onError={() => {
          setIsLoading(false);
          setHasError(true);
        }}
      />
    </div>
  );
}
