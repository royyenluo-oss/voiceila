"use client";

import type { ReactNode } from "react";
import { H5PageShell } from "@/components/h5/H5PageShell";
import { H5SubpageHeader } from "@/components/h5/H5SubpageHeader";
import "@/components/settings/h5/settings-page-h5.css";

type Props = {
  title: string;
  onBack: () => void;
  right?: ReactNode;
  children: ReactNode;
};

/** 「我的」二级页统一壳：灰底、箭头返回、标题居中、无底栏占位 */
export function SettingsH5Shell({ title, onBack, right, children }: Props) {
  return (
    <H5PageShell hideHeader>
      <div className="settings-h5 settings-h5--subpage">
        <H5SubpageHeader title={title} onBack={onBack} right={right} />
        <div className="settings-h5__sub-body">{children}</div>
      </div>
    </H5PageShell>
  );
}
