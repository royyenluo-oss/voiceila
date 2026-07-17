import Link from "next/link";
import { OfficialSiteNav } from "./OfficialSiteNav";
import "./official-site.css";

const FEATURES = [
  {
    title: "AI智能入库",
    desc: "吊牌OCR识别 + 通义千问智能解析，支持PC/H5/小程序三端上传，自动识别商品信息，入库效率提升10倍",
    icon: "doc",
  },
  {
    title: "多门店管理",
    desc: "省市区三级地址管理，数据隔离与款号聚合，支持门店间调拨，轻松管理多家分店",
    icon: "store",
  },
  {
    title: "销售开单",
    desc: "扫码录入、会员绑定、多支付方式，支持挂单取单、退货退款，让收银更流畅",
    icon: "cart",
  },
  {
    title: "库存管理",
    desc: "实时库存查询、盘点调整、FIFO批次管理、安全库存预警、滞销分析，库存一目了然",
    icon: "cube",
  },
  {
    title: "会员运营",
    desc: "会员标签、优惠券、积分、储值、邀请码，生日提醒、复购提醒，全方位会员运营",
    icon: "users",
  },
  {
    title: "数据统计",
    desc: "销售报表、毛利分析、库存周转、商品排行，AI 经营总结与建议，数据驱动决策",
    icon: "chart",
  },
] as const;

const TECH_POINTS = [
  "PaddleOCR + 通义千问双引擎，吊牌识别准确率行业领先",
  "RBAC 角色权限，老板/店员菜单隔离，数据按门店授权",
  "PC / H5 / 微信小程序三端同步，随时随地管理库存",
  "一键搬家：OCR 截图 + Excel 批量导入，平滑迁移旧系统数据",
] as const;

const METRICS = [
  { label: "AI 识别响应", value: "< 1s" },
  { label: "系统可用性", value: "99.95%" },
  { label: "并发门店", value: "500+" },
  { label: "日处理单据", value: "10万+" },
] as const;

const ABOUT_STATS = [
  { value: "2020", label: "成立年份" },
  { value: "50+", label: "技术团队" },
  { value: "1000+", label: "服务商户" },
  { value: "98%", label: "客户满意度" },
] as const;

function FeatureIcon({ type }: { type: (typeof FEATURES)[number]["icon"] }) {
  switch (type) {
    case "doc":
      return (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden>
          <path
            d="M7 4h7l4 4v12a1 1 0 01-1 1H7a1 1 0 01-1-1V5a1 1 0 011-1z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path d="M14 4v4h4M8 11h8M8 15h6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case "store":
      return (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden>
          <path
            d="M4 10h16l-1 10H5L4 10zM6 6h12l2 4H4l2-4z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "cart":
      return (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden>
          <path
            d="M6 6h15l-1.5 9H8L6 6zM9 20a1 1 0 100-2 1 1 0 000 2zm8 0a1 1 0 100-2 1 1 0 000 2z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "cube":
      return (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden>
          <path
            d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    case "users":
      return (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden>
          <path
            d="M16 11a3 3 0 10-6 0 3 3 0 006 0zM4 20a4 4 0 018 0M14 20a4 4 0 018 0"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      );
    case "chart":
      return (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden>
          <path d="M5 19V9M10 19V5M15 19v-7M20 19V3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    default:
      return null;
  }
}

function CheckIcon() {
  return (
    <svg className="official-tech__check" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="10" fill="currentColor" opacity="0.12" />
      <path
        d="M8 12.5l2.5 2.5L16 9"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function HeroVisual() {
  return (
    <div className="official-hero__visual" aria-hidden>
      <div className="official-hero__visual-frame">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/official/hero.png" alt="" className="official-hero__img" />
      </div>
    </div>
  );
}

export function OfficialSitePage() {
  return (
    <div className="official-site">
      <OfficialSiteNav />

      <section className="official-hero">
        <div className="official-hero__bg" aria-hidden />
        <div className="official-hero__inner">
          <div className="official-hero__copy">
            <h1 className="official-hero__title">
              <span className="official-hero__title-line">AI赋能的</span>
              <span className="official-hero__title-accent">智能进销存系统</span>
            </h1>
            <p className="official-hero__desc">
              吊牌OCR识别、多门店管理、会员运营一体化解决方案
              <strong>让您的零售业务更智能、更高效</strong>
            </p>
            <div className="official-hero__actions">
              <Link href="/login" className="official-btn official-btn--primary">
                立即开始
              </Link>
              <a href="#features" className="official-btn official-btn--ghost">
                查看演示
              </a>
            </div>
            <div className="official-hero__stats" aria-label="产品数据">
              <div>
                <p className="official-hero__stat-value">1000+</p>
                <p className="official-hero__stat-label">商户使用</p>
              </div>
              <div>
                <p className="official-hero__stat-value">99.9%</p>
                <p className="official-hero__stat-label">识别准确率</p>
              </div>
              <div>
                <p className="official-hero__stat-value">24/7</p>
                <p className="official-hero__stat-label">在线支持</p>
              </div>
            </div>
          </div>
          <HeroVisual />
        </div>
      </section>

      <section id="features" className="official-features official-section--white">
        <div className="official-section__inner">
          <div className="official-section__head">
            <h2 className="official-section__title">核心功能</h2>
            <p className="official-section__subtitle">全方位满足您的业务需求</p>
          </div>
          <div className="official-features__grid">
            {FEATURES.map((f) => (
              <article key={f.title} className="official-feature-card">
                <span className="official-feature-card__icon">
                  <FeatureIcon type={f.icon} />
                </span>
                <h3 className="official-feature-card__title">{f.title}</h3>
                <p className="official-feature-card__desc">{f.desc}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="official-tech official-section--surface">
        <div className="official-section__inner official-tech__inner">
          <div className="official-tech__copy">
            <h2 className="official-section__title official-section__title--left">技术优势</h2>
            <p className="official-section__subtitle official-section__subtitle--left">
              企业级架构，稳定可靠
            </p>
            <ul className="official-tech__list">
              {TECH_POINTS.map((text) => (
                <li key={text}>
                  <CheckIcon />
                  <span>{text}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="official-tech__panel">
            <h3 className="official-tech__panel-title">性能指标</h3>
            <ul className="official-tech__metrics">
              {METRICS.map((m) => (
                <li key={m.label}>
                  <span>{m.label}</span>
                  <strong>{m.value}</strong>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="official-cta">
        <div className="official-cta__bg" aria-hidden>
          <div className="official-cta__overlay" aria-hidden />
        </div>
        <div className="official-cta__inner">
          <h2 className="official-cta__title">立即开启智能进销存之旅</h2>
          <p className="official-cta__subtitle">免费试用 30 天，无需信用卡，随时可取消</p>
          <div className="official-cta__actions">
            <Link href="/login" className="official-btn official-btn--white">
              免费试用30天
            </Link>
            <a href="mailto:support@zhihongxuan.com" className="official-btn official-btn--outline-white">
              联系销售
            </a>
          </div>
        </div>
      </section>

      <section id="about" className="official-about official-section--white">
        <div className="official-section__inner official-about__inner">
          <div className="official-about__copy">
            <h2 className="official-section__title official-section__title--left">关于 Voiceila</h2>
            <p>
              Voiceila 致力于为零售商户提供 AI 驱动的智能进销存解决方案。我们深耕服装、鞋帽等行业，通过 OCR
              与大数据技术，帮助商户提升运营效率、降低人工成本。
            </p>
            <p>
              团队拥有多年零售 SaaS 与 AI 研发经验，产品已服务全国 1000+ 商户，持续迭代以满足多门店、多业态的复杂需求。
            </p>
          </div>
          <div className="official-about__stats">
            {ABOUT_STATS.map((s) => (
              <div key={s.label} className="official-about__stat-card">
                <p className="official-about__stat-value">{s.value}</p>
                <p className="official-about__stat-label">{s.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="official-footer">
        <div className="official-footer__inner">
          <div className="official-footer__brand">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/official/logo.png" alt="" width={32} height={32} />
            <span>Voiceila</span>
          </div>
          <div className="official-footer__cols">
            <div>
              <h4>产品</h4>
              <a href="/#features">核心功能</a>
              <a href="/login">立即开始</a>
            </div>
            <div>
              <h4>支持</h4>
              <a href="mailto:support@zhihongxuan.com">联系我们</a>
              <a href="/#about">关于我们</a>
            </div>
            <div>
              <h4>法律</h4>
              <Link href="/terms">服务条款</Link>
              <Link href="/privacy">隐私政策</Link>
            </div>
          </div>
        </div>
        <p className="official-footer__copy">
          ©2026-现在 zhihongxuan.com 版权所有 沪ICP备2026020917号
        </p>
      </footer>
    </div>
  );
}
