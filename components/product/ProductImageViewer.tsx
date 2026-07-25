"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { resolveProductImageUrl, resolveProductImageUrls } from "@/lib/product-images/resolve-url";

type Props = {
  storeId?: string | null;
  productCode?: string;
  imageUrls?: string[];
  title?: string;
  subtitle?: string;
  size?: "sm" | "md";
  className?: string;
  brandPlaceholder?: boolean;
};

function initials(title: string) {
  const t = title.trim();
  return t ? t.slice(0, 2) : "品";
}

function hueFromText(text: string) {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) % 360;
  return h;
}

function PlaceholderThumb({
  title,
  subtitle,
  size,
  className,
  brandPlaceholder,
}: {
  title: string;
  subtitle?: string;
  size: "sm" | "md";
  className?: string;
  brandPlaceholder?: boolean;
}) {
  const hue = hueFromText(title || subtitle || "x");
  const dim = size === "md" ? "h-16 w-16 text-sm" : "h-10 w-10 text-xs";
  const bg = brandPlaceholder
    ? "linear-gradient(135deg, #e0e7ff 0%, #ffd4b8 100%)"
    : `linear-gradient(135deg, hsl(${hue} 55% 52%), hsl(${(hue + 40) % 360} 50% 42%))`;
  const textColor = brandPlaceholder ? "text-[#6366f1]" : "text-white";
  return (
    <div
      className={`flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-indigo-100 font-medium shadow-sm ${textColor} ${dim} ${className ?? ""}`}
      style={{ background: bg }}
      title={subtitle ? `${title} · ${subtitle}` : title}
    >
      {initials(title)}
    </div>
  );
}

export function ProductImageViewer({
  storeId,
  productCode,
  imageUrls,
  title = "",
  subtitle,
  size = "sm",
  className = "",
  brandPlaceholder = false,
}: Props) {
  const [urls, setUrls] = useState<string[]>(() => resolveProductImageUrls(imageUrls ?? []));
  const [loadFailed, setLoadFailed] = useState(false);
  const [hoverOpen, setHoverOpen] = useState(false);
  const [hoverPos, setHoverPos] = useState({ x: 0, y: 0 });
  const [modalOpen, setModalOpen] = useState(false);
  const [modalIndex, setModalIndex] = useState(0);
  const [isMobile, setIsMobile] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setIsMobile(window.matchMedia("(max-width: 767px)").matches);
    const mq = window.matchMedia("(max-width: 767px)");
    const fn = () => setIsMobile(mq.matches);
    mq.addEventListener("change", fn);
    return () => mq.removeEventListener("change", fn);
  }, []);

  useEffect(() => {
    setLoadFailed(false);
    if (imageUrls?.length) {
      setUrls(resolveProductImageUrls(imageUrls));
      return;
    }
    if (!storeId || !productCode) {
      setUrls([]);
      return;
    }
    void fetch(
      `/api/product-images?storeId=${encodeURIComponent(storeId)}&productCode=${encodeURIComponent(productCode)}`,
      { credentials: "include" }
    )
      .then((r) => r.json())
      .then((j: { ok?: boolean; images?: { image_path: string; image_url?: string }[] }) => {
        if (!j.ok || !j.images?.length) {
          setUrls([]);
          return;
        }
        setUrls(
          j.images.map((x) => x.image_url || resolveProductImageUrl(x.image_path)).filter(Boolean)
        );
      })
      .catch(() => setUrls([]));
  }, [storeId, productCode, imageUrls]);

  const firstUrl = urls[0];
  const dim = size === "md" ? "h-16 w-16" : "h-10 w-10";

  const openModal = useCallback(() => {
    if (urls.length === 0 || loadFailed) return;
    setModalIndex(0);
    setModalOpen(true);
  }, [urls.length, loadFailed]);

  const showHoverPreview = useCallback(() => {
    if (isMobile || !btnRef.current || loadFailed) return;
    const rect = btnRef.current.getBoundingClientRect();
    setHoverPos({ x: rect.left, y: rect.top - 8 });
    setHoverOpen(true);
  }, [isMobile, loadFailed]);

  const onImgError = useCallback(() => {
    setLoadFailed(true);
    setHoverOpen(false);
  }, []);

  if (!firstUrl || loadFailed) {
    if (!title && !subtitle) return null;
    return (
      <PlaceholderThumb
        title={title}
        subtitle={subtitle}
        size={size}
        className={className}
        brandPlaceholder={brandPlaceholder}
      />
    );
  }

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`block shrink-0 overflow-hidden rounded-lg border border-gray-200 bg-gray-100 ${dim} ${className}`}
        onClick={() => {
          if (isMobile) openModal();
        }}
        onMouseEnter={showHoverPreview}
        onMouseLeave={() => setHoverOpen(false)}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={firstUrl}
          alt={title || "商品图"}
          className="h-full w-full object-cover"
          loading="lazy"
          decoding="async"
          onError={onImgError}
        />
      </button>
      {!isMobile && hoverOpen ? (
        <div
          className="pointer-events-none fixed z-[9999] rounded-xl border border-gray-200 bg-white p-1 shadow-2xl"
          style={{ left: hoverPos.x, top: hoverPos.y, transform: "translateY(-100%)" }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={firstUrl} alt="" className="h-48 w-48 object-contain" onError={onImgError} />
        </div>
      ) : null}
      {modalOpen ? (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 p-4"
          onClick={() => setModalOpen(false)}
        >
          <div className="relative max-h-full max-w-full" onClick={(e) => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={urls[modalIndex]} alt="" className="max-h-[80vh] max-w-full rounded-lg object-contain" onError={onImgError} />
            {urls.length > 1 ? (
              <>
                <button
                  type="button"
                  className="absolute left-0 top-1/2 -translate-y-1/2 rounded-full bg-white/90 px-3 py-2 text-lg shadow"
                  onClick={() => setModalIndex((i) => (i - 1 + urls.length) % urls.length)}
                >
                  ‹
                </button>
                <button
                  type="button"
                  className="absolute right-0 top-1/2 -translate-y-1/2 rounded-full bg-white/90 px-3 py-2 text-lg shadow"
                  onClick={() => setModalIndex((i) => (i + 1) % urls.length)}
                >
                  ›
                </button>
                <p className="mt-2 text-center text-sm text-white">
                  {modalIndex + 1} / {urls.length}
                </p>
              </>
            ) : null}
            <button
              type="button"
              className="absolute -right-2 -top-10 rounded-full bg-white px-3 py-1 text-sm text-gray-800 shadow"
              onClick={() => setModalOpen(false)}
            >
              关闭
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
