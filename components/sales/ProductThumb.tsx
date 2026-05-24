"use client";

type Props = {
  title: string;
  subtitle?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
};

function initials(title: string) {
  const t = title.trim();
  if (!t) return "品";
  return t.slice(0, 2);
}

function hueFromText(text: string) {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) % 360;
  return h;
}

export function ProductThumb({ title, subtitle, size = "sm", className = "" }: Props) {
  const hue = hueFromText(title || subtitle || "x");
  const dim = size === "lg" ? "h-48 w-48 text-2xl" : size === "md" ? "h-16 w-16 text-sm" : "h-10 w-10 text-xs";
  const inner = (
    <div
      className={`flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-gray-200 font-medium text-white shadow-sm ${dim} ${className}`}
      style={{ background: `linear-gradient(135deg, hsl(${hue} 55% 52%), hsl(${(hue + 40) % 360} 50% 42%))` }}
      title={subtitle ? `${title} · ${subtitle}` : title}
    >
      {initials(title)}
    </div>
  );

  if (size === "sm") {
    return (
      <div className="group relative">
        {inner}
        <div className="pointer-events-none absolute left-0 top-0 z-30 hidden group-hover:block">
          <div className="rounded-xl border border-gray-200 bg-white p-1 shadow-2xl">
            <ProductThumb title={title} subtitle={subtitle} size="lg" />
          </div>
        </div>
      </div>
    );
  }
  return inner;
}
