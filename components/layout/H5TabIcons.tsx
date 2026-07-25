type IconProps = {
  active?: boolean;
  className?: string;
  /** 未选中色：白底场景用近黑；选中蓝紫 */
  size?: number;
};

const INACTIVE = "#111827";
const ACTIVE = "#6366f1";

function strokeColor(active?: boolean) {
  return active ? ACTIVE : INACTIVE;
}

/** 开单 / 首页 */
export function H5TabIconSales({ active, className, size = 24 }: IconProps) {
  const c = strokeColor(active);
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M4 7.5h16v11.2A1.8 1.8 0 0 1 18.2 20.5H5.8A1.8 1.8 0 0 1 4 18.7V7.5Z"
        stroke={c}
        strokeWidth={1.7}
        strokeLinejoin="round"
      />
      <path d="M8 7.5V6.2A4 4 0 0 1 12 2.2 4 4 0 0 1 16 6.2v1.3" stroke={c} strokeWidth={1.7} strokeLinecap="round" />
      <path d="M9 12.5h6" stroke={c} strokeWidth={1.7} strokeLinecap="round" />
    </svg>
  );
}

/** 入库 */
export function H5TabIconInbound({ active, className, size = 24 }: IconProps) {
  const c = strokeColor(active);
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M4 8.5V18a1.5 1.5 0 0 0 1.5 1.5H18A1.5 1.5 0 0 0 19.5 18V8.5"
        stroke={c}
        strokeWidth={1.7}
        strokeLinecap="round"
      />
      <path
        d="M3 8.5h18L18.5 5.5A1.5 1.5 0 0 0 17.2 5H6.8A1.5 1.5 0 0 0 5.5 5.5L3 8.5Z"
        stroke={c}
        strokeWidth={1.7}
        strokeLinejoin="round"
      />
      <path d="M12 11.2v5.2" stroke={c} strokeWidth={1.7} strokeLinecap="round" />
      <path d="M9.6 13.8 12 11.2l2.4 2.6" stroke={c} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** 数据 / 图表 */
export function H5TabIconData({ active, className, size = 24 }: IconProps) {
  const c = strokeColor(active);
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M4.5 19.5h15" stroke={c} strokeWidth={1.7} strokeLinecap="round" />
      <path d="M7 16.5V11" stroke={c} strokeWidth={1.7} strokeLinecap="round" />
      <path d="M12 16.5V7.5" stroke={c} strokeWidth={1.7} strokeLinecap="round" />
      <path d="M17 16.5v-3.2" stroke={c} strokeWidth={1.7} strokeLinecap="round" />
      <path
        d="M7 11c1.6-1.8 3.2-2.8 5-3.5 1.8.8 3.4 1.8 5 3.5"
        stroke={c}
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** 我的 */
export function H5TabIconMine({ active, className, size = 24 }: IconProps) {
  const c = strokeColor(active);
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx={12} cy={8} r={3.4} stroke={c} strokeWidth={1.7} />
      <path
        d="M5.2 19.2c.9-3.2 3.4-4.9 6.8-4.9s5.9 1.7 6.8 4.9"
        stroke={c}
        strokeWidth={1.7}
        strokeLinecap="round"
      />
    </svg>
  );
}

/** 对话 / 话筒（底栏中心） */
export function H5TabIconMic({ active, className, size = 28 }: IconProps) {
  const c = strokeColor(active);
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x={9} y={2.5} width={6} height={11} rx={3} stroke={c} strokeWidth={1.7} />
      <path
        d="M5.5 11.5a6.5 6.5 0 0 0 13 0"
        stroke={c}
        strokeWidth={1.7}
        strokeLinecap="round"
      />
      <path d="M12 18v3.2" stroke={c} strokeWidth={1.7} strokeLinecap="round" />
      <path d="M8.5 21.2h7" stroke={c} strokeWidth={1.7} strokeLinecap="round" />
    </svg>
  );
}

/** 语音模式入口：喇叭 */
export function H5IconSpeaker({ active = true, className, size = 22 }: IconProps) {
  const c = strokeColor(active);
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M4.5 9.2h3.2L12.5 5.5v13L7.7 14.8H4.5V9.2Z"
        stroke={c}
        strokeWidth={1.7}
        strokeLinejoin="round"
      />
      <path d="M16 9.2a3.2 3.2 0 0 1 0 5.6" stroke={c} strokeWidth={1.7} strokeLinecap="round" />
      <path d="M18.2 7a5.6 5.6 0 0 1 0 10" stroke={c} strokeWidth={1.7} strokeLinecap="round" />
    </svg>
  );
}

/** 切回打字：键盘 */
export function H5IconKeyboard({ active = true, className, size = 22 }: IconProps) {
  const c = strokeColor(active);
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x={3} y={6} width={18} height={12} rx={2} stroke={c} strokeWidth={1.7} />
      <path
        d="M7 10h.01M10.5 10h.01M14 10h.01M17.5 10h.01M7 13.5h.01M10.5 13.5h.01M14 13.5h.01M17.5 13.5h.01M8.5 16.5h7"
        stroke={c}
        strokeWidth={1.7}
        strokeLinecap="round"
      />
    </svg>
  );
}

/** 相机 / 扫一扫 */
export function H5IconCamera({ active, className, size = 28 }: IconProps) {
  const c = strokeColor(active);
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M4.5 8.2A1.7 1.7 0 0 1 6.2 6.5h2.1l1.1-1.6A1.2 1.2 0 0 1 10.4 4.5h3.2c.4 0 .8.2 1 .5l1.1 1.6h2.1a1.7 1.7 0 0 1 1.7 1.7v9.1a1.7 1.7 0 0 1-1.7 1.7H6.2a1.7 1.7 0 0 1-1.7-1.7V8.2Z"
        stroke={c}
        strokeWidth={1.7}
        strokeLinejoin="round"
      />
      <circle cx={12} cy={12.4} r={3.2} stroke={c} strokeWidth={1.7} />
    </svg>
  );
}

/** 相册 */
export function H5IconAlbum({ active = true, className, size = 28 }: IconProps) {
  const c = strokeColor(active);
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x={3.5} y={4.5} width={17} height={15} rx={2} stroke={c} strokeWidth={1.7} />
      <circle cx={9} cy={10} r={1.6} stroke={c} strokeWidth={1.5} />
      <path d="M3.8 16.2 8.5 12l3.2 2.6 2.8-3.4 5.7 5" stroke={c} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Excel / 表格 */
export function H5IconExcel({ active = true, className, size = 28 }: IconProps) {
  const c = strokeColor(active);
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M7 3.5h7.2L19.5 9v11.5A1.5 1.5 0 0 1 18 22H7a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 7 3.5Z"
        stroke={c}
        strokeWidth={1.7}
        strokeLinejoin="round"
      />
      <path d="M14 3.5V9h5.5" stroke={c} strokeWidth={1.7} strokeLinejoin="round" />
      <path d="M8.2 13.2h7.6M8.2 16.5h7.6M8.2 19.8h4.5" stroke={c} strokeWidth={1.7} strokeLinecap="round" />
    </svg>
  );
}
