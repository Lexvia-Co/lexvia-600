import { auth } from "@clerk/nextjs/server";
import Link from "next/link";
import { listApplications } from "@/data/applications";
import { DraftControls } from "@/components/workspace/dashboard-controls";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/components/workspace/editor-types";
import { applicationTitle } from "@/components/workspace/draft-titles";
import { ACCOUNT_TYPES } from "@/lib/workspace/draft-start";
import { STEP_LABELS } from "@/lib/workspace/model";

export const metadata = { title: "我的申请" };

export default async function ApplicationsPage() {
  const { userId } = await auth.protect();
  const [application] = await listApplications(userId);

  return <div className="workspace-dashboard">
    <header className="workspace-heading"><h1>我的申请</h1></header>
    {application ? <section className="workspace-panel">
      <h2>{applicationTitle(application)}</h2>
      <p>{ACCOUNT_TYPES[application.accountType]}{application.travellerCount !== null && ` · ${application.travellerCount} 人同行`}</p>
      {application.expired ? <p>申请已到期。账号和已填写的信息仍然保留。</p>
        : <p>上次停在「{STEP_LABELS[application.lastStep]}」</p>}
      <p className="workspace-meta">创建于 {formatDate(application.createdAt, true)} · 到期时间 {formatDate(application.expiresAt, true)}（北京时间）</p>
      <DraftControls id={application.id} expired={application.expired} />
    </section> : <section className="workspace-panel">
      <h2>还没有申请</h2>
      <p>每个账号可保有一份申请，自创建起 30 天内可填写和修改。</p>
      <div><Button asChild><Link href="/applications/new" prefetch={false}>创建申请</Link></Button></div>
    </section>}
  </div>;
}
