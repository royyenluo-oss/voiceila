"use client";

import type { ReactNode } from "react";
import { H5StoreDropdown } from "@/components/sales/h5/H5StoreDropdown";
import "./h5-page.css";

type Props = {
  children: ReactNode;
  /** 搜索模式等场景可隐藏店名行 */
  hideHeader?: boolean;
};

/** 移动端注入开单页同款店名顶栏；桌面端仅渲染 children */
export function H5PageShell({ children, hideHeader = false }: Props) {
  return (
    <>
      {!hideHeader ? (
        <header className="h5-page__header md:hidden">
          <H5StoreDropdown />
        </header>
      ) : null}
      {children}
    </>
  );
}
