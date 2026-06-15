type Props = {
  feature: string;
};

/** 移动端复杂功能页：提示建议使用 PC */
export function MerchantMobilePcHint({ feature }: Props) {
  return (
    <p className="merchant-mobile-pc-hint md:hidden" role="status">
      「{feature}」功能较复杂，建议在 PC 端（屏幕宽度 ≥768px）操作。
    </p>
  );
}
