import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { WechatViewportGuard } from "@/components/wechat/WechatViewportGuard";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Voiceila — AI智能进销存",
    template: "%s | Voiceila",
  },
  description: "AI赋能的智能进销存系统：吊牌OCR识别、多门店管理、销售开单、会员运营一体化解决方案",
};

/** 禁止页面缩放，避免微信内置浏览器底部出现 +/- 缩放工具栏遮挡底栏 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  minimumScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <WechatViewportGuard />
        {children}
      </body>
    </html>
  );
}
