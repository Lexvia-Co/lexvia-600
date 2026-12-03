"use client";

import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import { Button } from "@/components/ui/button";

export function SiteNavLinks({ segment }: { segment?: string | null }) {
  return (
    <>
      <Link className="nav-link" href="/" aria-current={segment === null ? "page" : undefined}>首页</Link>
      <Link className="nav-link" href="/#guide">申请指南</Link>
      <Link className="nav-link" href="/applications" prefetch={false} aria-current={segment === "applications" ? "location" : undefined}>我的申请</Link>
    </>
  );
}

export function ActiveSiteNavLinks() {
  return <SiteNavLinks segment={useSelectedLayoutSegment()} />;
}

export function SiteSignIn() {
  const segment = useSelectedLayoutSegment();
  if (segment === "sign-in" || segment === "sign-up") return null;
  if (segment === null) return <>
    <Button size="sm" variant="ghost" type="submit" form="home-start" formAction="/sign-in">登录</Button>
    <Button size="sm" type="submit" form="home-start">注册</Button>
  </>;
  return <Button asChild size="sm" variant="secondary"><Link href="/sign-in">登录</Link></Button>;
}
