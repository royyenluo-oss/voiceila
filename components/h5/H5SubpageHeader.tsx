"use client";

import type { ReactNode } from "react";
import "./h5-subpage-header.css";

type Props = {
  title: string;
  onBack: () => void;
  /** 右侧操作（如「新增」） */
  right?: ReactNode;
};

/** 标准 App 二级页顶栏：左箭头、标题居中 */
export function H5SubpageHeader({ title, onBack, right }: Props) {
  return (
    <header className="h5-subpage-header">
      <button type="button" className="h5-subpage-header__back" onClick={onBack} aria-label="返回">
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
          <path
            d="M15.5 4.5 8 12l7.5 7.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      <h1 className="h5-subpage-header__title">{title}</h1>
      <div className="h5-subpage-header__right">{right ?? null}</div>
    </header>
  );
}
