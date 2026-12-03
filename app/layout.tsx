import { ClerkProvider, Show, UserButton } from "@clerk/nextjs";
import { zhCN } from "@clerk/localizations/zh-CN";
import type { Metadata } from "next";
import Link from "next/link";
import { Send } from "lucide-react";
import { Suspense } from "react";
import { ApplicationAssistantProvider, ApplicationHelpButton } from "@/components/application-assistant";
import { ActiveSiteNavLinks, SiteNavLinks, SiteSignIn } from "@/components/site-nav-links";
import "./globals.css";

const localization = {
  ...zhCN,
  signUp: {
    ...zhCN.signUp,
    start: {
      ...zhCN.signUp?.start,
      actionLink__use_email: "改用邮箱",
      actionLink__use_phone: "改用手机号",
    },
  },
  formFieldInputPlaceholder__emailAddress_username: "输入邮箱或用户名",
  formFieldInputPlaceholder__username: "输入用户名",
  formFieldInputPlaceholder__phoneNumber: "输入手机号",
  formFieldInputPlaceholder__password: "输入密码",
  formFieldInputPlaceholder__signUpPassword: "设置密码",
};

export const metadata: Metadata = {
  applicationName: "VBER",
  title: { default: "准备澳大利亚访客签证申请 | VBER", template: "%s | VBER" },
  description: "在 VBER 用中文填写赴澳行程、整理证明材料（supporting documents）、准备中英双语文书，再到自己的 ImmiAccount 递交申请。",
};

export default function RootLayout({ children }: Readonly<{children: React.ReactNode}>) {
  return (
    <html lang="zh-CN" className="min-h-full antialiased">
      <body className="flex min-h-screen flex-col bg-background font-sans text-foreground">
        <ClerkProvider localization={localization} signInUrl="/sign-in" signUpUrl="/sign-up"
          signInFallbackRedirectUrl="/applications" signUpFallbackRedirectUrl="/applications/new">
          <ApplicationAssistantProvider>
            <a className="skip-link" href="#page-content">跳至主要内容</a>
            <header className="site-header">
              <div className="public-shell header-inner">
                <Link href="/" aria-label="VBER 赴澳签证准备 首页" className="site-brand">
                  <span aria-hidden="true" className="brand-symbol"><Send /></span>
                  <span className="wordmark">VBER</span>
                  <span className="brand-description">赴澳签证准备</span>
                </Link>
                <nav className="site-nav" aria-label="主导航">
                  <Suspense fallback={<SiteNavLinks />}>
                    <ActiveSiteNavLinks />
                  </Suspense>
                  <ApplicationHelpButton />
                </nav>
                <div className="site-account">
                  <Suspense>
                    <Show when="signed-out"><SiteSignIn /></Show>
                    <Show when="signed-in"><UserButton /></Show>
                  </Suspense>
                </div>
              </div>
            </header>
            <div id="page-content" tabIndex={-1} className="flex flex-1 flex-col">{children}</div>
          </ApplicationAssistantProvider>
        </ClerkProvider>
      </body>
    </html>
  );
}
