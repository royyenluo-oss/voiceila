import Link from "next/link";
import { MERCHANT_BRAND } from "@/lib/merchant-nav-icons";

type Props = {
  title?: string;
  backHref?: string;
  backLabel?: string;
};

/** 登录后壳外页（选店/绑手机）轻量顶栏 */
export function MerchantAuthHeader({ title, backHref, backLabel = "返回" }: Props) {
  return (
    <header className="merchant-auth-header">
      <Link href="/" className="merchant-auth-header__brand">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={MERCHANT_BRAND.logo} alt="" width={32} height={32} />
        <span>{MERCHANT_BRAND.title}</span>
      </Link>
      {title ? <p className="merchant-auth-header__title">{title}</p> : null}
      {backHref ? (
        <Link href={backHref} className="merchant-auth-header__back">
          {backLabel}
        </Link>
      ) : (
        <span className="merchant-auth-header__spacer" aria-hidden />
      )}
    </header>
  );
}
