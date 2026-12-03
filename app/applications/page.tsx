import { auth } from "@clerk/nextjs/server";
import { FolderOpen, FolderPlus } from "lucide-react";
import Link from "next/link";
import { listApplications } from "@/data/applications";
import { DraftControls } from "@/components/workspace/dashboard-controls";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { formatDate } from "@/components/workspace/editor-types";
import { applicationTitle } from "@/components/workspace/draft-titles";
import { ACCOUNT_TYPES } from "@/lib/workspace/draft-start";
import { STEP_LABELS, STEPS } from "@/lib/workspace/model";

export const metadata = { title: "我的申请" };

export default async function ApplicationsPage() {
  const { userId } = await auth.protect();
  const [application] = await listApplications(userId);

  return <div className="workspace-dashboard">
    <header className="workspace-heading"><h1>我的申请</h1></header>
    {application ? <Card>
      <CardHeader>
        <CardTitle><h2>{applicationTitle(application)}</h2></CardTitle>
        <CardDescription>{ACCOUNT_TYPES[application.accountType]}{application.travellerCount !== null && ` · 共 ${application.travellerCount} 人出行`}</CardDescription>
      </CardHeader>
      <CardContent className="workspace-stack">
        {application.expired ? <p className="workspace-notice">申请已到期。账号和已填写的信息仍然保留。</p>
          : <div className="workspace-checkpoint">
              <FolderOpen aria-hidden="true" />
              <div><p>上次停在第 {STEPS.indexOf(application.lastStep) + 1} 步，共 {STEPS.length} 步</p>
                <h3>{STEP_LABELS[application.lastStep]}</h3></div>
            </div>}
        <dl className="workspace-dates">
          <div><dt>创建时间</dt><dd>{formatDate(application.createdAt, true)}</dd></div>
          <div><dt>上次保存</dt><dd>{formatDate(application.updatedAt, true)}</dd></div>
          <div><dt>到期时间</dt><dd>{formatDate(application.expiresAt, true)}</dd></div>
        </dl>
        <p className="workspace-meta">以上均为北京时间。</p>
      </CardContent>
      <CardFooter><DraftControls id={application.id} expired={application.expired} /></CardFooter>
    </Card> : <Card>
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon"><FolderPlus aria-hidden="true" /></EmptyMedia>
          <EmptyTitle><h2>还没有申请</h2></EmptyTitle>
          <EmptyDescription>每个账号可保有一份申请，创建后的 30 天内可随时回来继续填写。</EmptyDescription>
        </EmptyHeader>
        <EmptyContent><Button asChild size="lg"><Link href="/applications/new" prefetch={false}>创建申请</Link></Button></EmptyContent>
      </Empty>
    </Card>}
  </div>;
}
