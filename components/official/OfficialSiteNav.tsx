import Link from "next/link";

type OfficialSiteNavProps = {
  /** 登录页等浅色背景使用 light 变体（与官网默认一致） */
  variant?: "light" | "minimal";
  /** 官网内页锚点导航；登录页可关闭 */
  showMenu?: boolean;
  /**
   * 右侧操作区：
   * - auth：注册/登录（默认）
   * - home：返回首页（登录页用）
   * - none：不显示，避免空白块
   */
  rightAction?: "auth" | "home" | "none";
};

export function OfficialSiteNav({
  variant = "light",
  showMenu = true,
  rightAction = "auth",
}: OfficialSiteNavProps) {
  return (
    <header className={`official-nav official-nav--${variant}`}>
      <div
        className={`official-nav__inner${showMenu ? " official-nav__inner--menu" : ""}${
          rightAction === "none" ? " official-nav__inner--brand-only" : ""
        }`}
      >
        <Link href="/" className="official-nav__brand" aria-label="Voiceila 官网首页">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/official/logo.png" alt="" className="official-nav__logo" width={36} height={36} />
          <span className="official-nav__name">Voiceila</span>
        </Link>

        {showMenu ? (
          <nav className="official-nav__menu" aria-label="官网导航">
            <a href="/">主页</a>
            <a href="/#features">产品</a>
            <a href="/#about">关于我们</a>
          </nav>
        ) : null}

        {rightAction === "auth" ? (
          <Link href="/login" className="official-nav__auth">
            注册/登录
          </Link>
        ) : null}

        {rightAction === "home" ? (
          <Link href="/" className="official-nav__home">
            返回首页
          </Link>
        ) : null}
      </div>
    </header>
  );
}
