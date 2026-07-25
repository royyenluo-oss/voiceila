/** 商户端品牌 Logo（橙色圆角 + 声波图标，与销售开单页一致） */
export function MerchantLogo({ size = 40, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden
    >
      <rect width="40" height="40" rx="12" fill="url(#merchant-logo-grad)" />
      <rect x="11" y="14" width="3" height="12" rx="1.5" fill="white" />
      <rect x="16" y="11" width="3" height="18" rx="1.5" fill="white" />
      <rect x="21" y="13" width="3" height="14" rx="1.5" fill="white" />
      <rect x="26" y="10" width="3" height="20" rx="1.5" fill="white" />
      <defs>
        <linearGradient id="merchant-logo-grad" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop stopColor="#818cf8" />
          <stop offset="1" stopColor="#6366f1" />
        </linearGradient>
      </defs>
    </svg>
  );
}
