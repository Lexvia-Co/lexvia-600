import { ArrowRight, BookOpen, ChevronRight, ClipboardList, Compass, ExternalLink, FileStack, FileText, FolderOpen, Headphones, MapPin, Route, Send } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { ApplicationHelpButton } from "@/components/application-assistant";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import harbour from "@/public/images/sydney-harbour.webp";
import { GuideFilm } from "./guide-film";
import { ScopeCheck } from "./guide/scope-check";
import styles from "./home.module.css";

// Reviewed 2026-12-03 against Home Affairs' visitor application guidance.
const homeAffairsGuide = "https://immi.homeaffairs.gov.au/check-twice-submit-once/visitor-visa";

const services = [
  { title: "申请指南", detail: "选择出行情况", href: "#guide", icon: Compass, tone: styles.jade },
  { title: "我的申请", detail: "继续填写草稿", href: "/applications", icon: ClipboardList, tone: styles.blue },
  { title: "文件示例", detail: "查看上传示例", href: "#workspace-help", icon: FolderOpen, tone: styles.ochre },
];

const steps = [
  { title: "填写行程", detail: "选择目的地、活动和住宿方式，填写日期及费用安排。", icon: Route },
  { title: "整理文件", detail: "按类别上传原件（original document）和对应的英文译本（English translation）。", icon: FileStack },
  { title: "核对并递交", detail: "核对已填内容，再到自己的 ImmiAccount 填写正式申请、上传文件并缴费递交。", icon: Send },
];

export default function Home() {
  return (
    <main className={styles.home}>
      <section className={`public-shell ${styles.hero}`} aria-labelledby="home-title">
        <div className={styles.heroPhoto}>
          <Image src={harbour} alt="" fill sizes="(max-width: 600px) 96vw, (max-width: 1280px) 66vw, 870px"
            loading="eager" fetchPriority="high" />
        </div>
        <div className={styles.heroCopy}>
          <p className={styles.visaType}><BookOpen aria-hidden="true" /><span lang="en">Visitor visa (subclass 600)</span></p>
          <h1 id="home-title">澳大利亚<span>访客签证准备指南</span></h1>
          <p className={styles.summary}>用中文填写行程、核对申请，准备好后到自己的 <span lang="en">ImmiAccount</span> 正式递交。</p>
          <div className={styles.actions}>
            <Button asChild size="lg" variant="cover">
              <a href="#guide">查看申请指南 <ArrowRight aria-hidden="true" data-icon="inline-end" /></a>
            </Button>
            <GuideFilm />
          </div>
        </div>
        <span className={styles.location}><MapPin aria-hidden="true" /> 悉尼港，澳大利亚</span>
      </section>

      <section className={`public-shell ${styles.shortcuts}`} aria-labelledby="services-title">
        <h2 id="services-title" className={styles.sectionTitle}>常用服务</h2>
        <div className={styles.serviceGrid}>
          {services.map(({ title, detail, href, icon: Icon, tone }) => {
            const content = <>
              <span className={`${styles.serviceIcon} ${tone}`}><Icon aria-hidden="true" /></span>
              <span><strong>{title}</strong><small>{detail}</small></span>
              <ChevronRight className={styles.chevron} aria-hidden="true" />
            </>;
            return href.startsWith("#")
              ? <a key={href} href={href} className={styles.serviceLink}>{content}</a>
              : <Link key={href} href={href} prefetch={false} className={styles.serviceLink}>{content}</Link>;
          })}
          <ApplicationHelpButton id="home-help-shortcut" className={styles.serviceLink}>
            <span className={`${styles.serviceIcon} ${styles.violet}`}><Headphones aria-hidden="true" /></span>
            <span><strong>申请帮助</strong><small>向助手提问</small></span>
            <ChevronRight className={styles.chevron} aria-hidden="true" />
          </ApplicationHelpButton>
        </div>
      </section>

      <ScopeCheck />

      <div className={`public-shell ${styles.resources}`}>
        <section aria-labelledby="process-title">
          <Card className={styles.resourceCard}>
            <CardHeader><CardTitle><h2 id="process-title">从准备到递交</h2></CardTitle></CardHeader>
            <CardContent>
              <ol className={styles.steps} role="list">
                {steps.map(({ title, detail, icon: Icon }) => (
                  <li key={title}>
                    <span className={styles.stepIcon}><Icon aria-hidden="true" /></span>
                    <div><h3>{title}</h3><p>{detail}</p></div>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        </section>
        <section id="workspace-help" className={styles.example} aria-labelledby="example-title">
          <Card className={styles.resourceCard}>
            <CardHeader>
              <CardTitle><h2 id="example-title">材料整理示例</h2></CardTitle>
              <CardDescription>以亲友邀请信（letter of invitation）为例，可以配对上传 PDF、JPEG 或 PNG，每份最多 4 MB。</CardDescription>
            </CardHeader>
            <CardContent>
              <ul className={styles.fileList} role="list">
                <li><FileText aria-hidden="true" /><div><strong>原件（original document）</strong><small lang="en">Invitation-letter.pdf</small></div></li>
                <li><FileText aria-hidden="true" /><div><strong>英文译本（English translation）</strong><small lang="en">Invitation-letter-EN.pdf</small></div></li>
              </ul>
              <details className={styles.fileDetails}>
                <summary>准备好的内容在哪里下载？</summary>
                <p>填完必答题后，在「申请文书」核对三份中英文草稿。进入「核对与递交」，选好文件，即可下载文件和双语目录。</p>
              </details>
              <p className={styles.fileNote}>每个账号可准备一份申请，自创建起可修改 30 天。请在到期前下载所需文件。到期后，已填资料仍会保留。</p>
            </CardContent>
          </Card>
        </section>
      </div>
      <footer className={`public-shell ${styles.footer}`}>
        <span>VBER · 赴澳签证准备</span>
        <a href={homeAffairsGuide}>澳大利亚内政部访客签证指南 <ExternalLink aria-hidden="true" /></a>
      </footer>
    </main>
  );
}
