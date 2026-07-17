type IconProps = {
  active?: boolean;
  className?: string;
};

const inactive = "#6b7280";
const activeColor = "#6366f1";

export function H5TabIconInbound({ active, className }: IconProps) {
  const stroke = active ? activeColor : inactive;
  return (
    <svg className={className} width={24} height={24} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M4 8.5V18a1.5 1.5 0 0 0 1.5 1.5H18A1.5 1.5 0 0 0 19.5 18V8.5"
        stroke={stroke}
        strokeWidth={1.6}
        strokeLinecap="round"
      />
      <path
        d="M3 8.5h18L18.5 5.5A1.5 1.5 0 0 0 17.2 5H6.8A1.5 1.5 0 0 0 5.5 5.5L3 8.5Z"
        stroke={stroke}
        strokeWidth={1.6}
        strokeLinejoin="round"
      />
      <path d="M9.5 12h5" stroke={stroke} strokeWidth={1.6} strokeLinecap="round" />
    </svg>
  );
}

export function H5TabIconData({ active, className }: IconProps) {
  const stroke = active ? activeColor : inactive;
  return (
    <svg className={className} width={24} height={24} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx={12} cy={12} r={8.5} stroke={stroke} strokeWidth={1.6} />
      <path d="M12 3.5v17" stroke={stroke} strokeWidth={1.6} strokeLinecap="round" />
      <path d="M12 12c2.8-2.2 5.5-2.2 8.5 0" stroke={stroke} strokeWidth={1.6} strokeLinecap="round" />
      <path d="M12 12c-2.8 2.2-5.5 2.2-8.5 0" stroke={stroke} strokeWidth={1.6} strokeLinecap="round" />
    </svg>
  );
}
