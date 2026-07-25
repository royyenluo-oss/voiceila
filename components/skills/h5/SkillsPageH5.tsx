"use client";

import { useRouter } from "next/navigation";
import { merchantNavigate } from "@/lib/miniprogram-bridge";
import "./skills-page-h5.css";

type Skill = {
  id: string;
  name: string;
  desc: string;
  href?: string;
  icon: "analytics" | "cross" | "trade" | "video";
  soon?: boolean;
};

const SKILLS: Skill[] = [
  {
    id: "ai-analytics",
    name: "AI 数据分析",
    desc: "分析店铺销售与运营情况，生成总结并给出营销建议。",
    href: "/analytics",
    icon: "analytics",
  },
  {
    id: "cross-border",
    name: "跨境",
    desc: "跨境开店、平台规则与资料清单（即将开放）。",
    icon: "cross",
    soon: true,
  },
  {
    id: "trade",
    name: "外贸",
    desc: "外贸询盘、客户跟进与订单协同（即将开放）。",
    icon: "trade",
    soon: true,
  },
  {
    id: "ai-video",
    name: "AI 视频",
    desc: "带货口播脚本与短视频分镜（即将开放）。",
    icon: "video",
    soon: true,
  },
];

function SkillIcon({ kind }: { kind: Skill["icon"] }) {
  const common = { width: 28, height: 28, viewBox: "0 0 24 24", fill: "none" as const, "aria-hidden": true };
  if (kind === "analytics") {
    return (
      <svg {...common}>
        <path d="M4 19.5h16" stroke="#6366f1" strokeWidth="1.7" strokeLinecap="round" />
        <path d="M7 16V11M12 16V7.5M17 16v-3.5" stroke="#6366f1" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === "cross") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="8" stroke="#0ea5e9" strokeWidth="1.7" />
        <path d="M4.5 12h15M12 4.5c2.2 2.4 2.2 12.6 0 15M12 4.5c-2.2 2.4-2.2 12.6 0 15" stroke="#0ea5e9" strokeWidth="1.5" />
      </svg>
    );
  }
  if (kind === "trade") {
    return (
      <svg {...common}>
        <path d="M4 16.5 12 5l8 11.5H4Z" stroke="#10b981" strokeWidth="1.7" strokeLinejoin="round" />
        <path d="M9 16.5v2.5h6v-2.5" stroke="#10b981" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <rect x="4" y="6" width="16" height="12" rx="2" stroke="#f59e0b" strokeWidth="1.7" />
      <path d="M10 10.5v5l5-2.5-5-2.5Z" fill="#f59e0b" />
    </svg>
  );
}

export function SkillsPageH5() {
  const router = useRouter();

  return (
    <div className="skills-h5 md:hidden">
      <header className="skills-h5__header">
        <h1 className="skills-h5__title">技能</h1>
        <p className="skills-h5__sub">点选技能，让 Voiceila 帮你办事</p>
      </header>

      <ul className="skills-h5__list">
        {SKILLS.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              className="skills-h5__row"
              disabled={s.soon}
              onClick={() => {
                if (s.href) merchantNavigate(s.href, router);
              }}
            >
              <span className={`skills-h5__icon skills-h5__icon--${s.icon}`}>
                <SkillIcon kind={s.icon} />
              </span>
              <span className="skills-h5__body">
                <span className="skills-h5__name">
                  {s.name}
                  {s.soon ? <em className="skills-h5__soon">即将开放</em> : null}
                </span>
                <span className="skills-h5__desc">{s.desc}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>

      <section className="skills-h5__section">
        <h2 className="skills-h5__section-title">经营</h2>
        <p className="skills-h5__hint">更多技能持续上线。完整图表与导出请使用「AI 数据分析」。</p>
      </section>
    </div>
  );
}
