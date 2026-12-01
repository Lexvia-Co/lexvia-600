import Image from "next/image";
import { Button } from "@/components/ui/button";
import sydneyPostcard from "@/public/images/sydney-postcard.webp";
import { HomeStartButton, ScopeCheck } from "./guide/scope-check";
import styles from "./home.module.css";

// https://immi.homeaffairs.gov.au/check-twice-submit-once/visitor-visa (2026-12-01).
const preparationSteps = [
  { title: "填写行程", description: "选择想去的城市、感兴趣的活动和住宿方式，填好日期和费用安排。" },
  { title: "整理材料", description: "按清单上传原件（original document）和对应的英文译本（English translation）。" },
  { title: "核对并递交", description: "核对准备好的内容，再到自己的 ImmiAccount 填写正式申请、上传文件并缴费递交。" },
];

export default function Home() {
  return (
    <main className="grow">
      <section className={`public-shell ${styles.hero}`} aria-labelledby="home-title">
        <div className={styles.heroCopy}>
          <p className="stream-label" lang="en">Visitor visa (subclass 600)</p>
          <h1 id="home-title" className={styles.headline}>准备你的<span>澳大利亚访客签证</span></h1>
          <p className={styles.summary}>
            想去澳大利亚自由行、探亲或参加商务活动？在 VBER 用中文整理行程和证明材料（supporting documents），准备好后再到自己的 <span lang="en">ImmiAccount</span> 递交正式申请。
          </p>
          <div className={styles.actions}>
            <Button asChild size="lg">
              <a href="#guide">查看申请指南 <span aria-hidden="true">↓</span></a>
            </Button>
            <HomeStartButton variant="outline" />
          </div>
        </div>
        <Image
          src={sydneyPostcard}
          alt=""
          sizes="(max-width: 800px) 91vw, (max-width: 1354px) 45vw, 600px"
          loading="eager"
          fetchPriority="high"
          className={styles.postcard}
        />
      </section>

      <ScopeCheck />

      <section className={`public-shell ${styles.process}`} aria-labelledby="process-title">
        <h2 id="process-title" className={styles.sectionTitle}>从准备到递交</h2>
        <ol className={styles.steps} role="list">
          {preparationSteps.map(({ title, description }, index) => (
            <li key={title}>
              <span className={styles.stepNumber} aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
              <div>
                <h3>{title}</h3>
                <p>{description}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section id="workspace-help" className={styles.example} aria-labelledby="example-title">
        <div className={`public-shell ${styles.exampleLayout}`}>
          <div className={styles.exampleCopy}>
            <h2 id="example-title" className={styles.sectionTitle}>材料整理示例</h2>
            <p>亲友邀请信（letter of invitation）可以按原件（original document）和英文译本（English translation）配对保存。</p>
            <p>每个文件最多 4 MB。填好必答问题后，打开「申请文书」即可核对三份中英文草稿。在「核对与递交」检查答案，下载所选材料和双语目录。</p>
            <p>每个账号可准备一份申请，自创建起有效期为 30 天。请在到期前下载材料。到期后，用户资料仍会保留。</p>
            <div className={styles.actions}><HomeStartButton variant="outline" /></div>
          </div>
          <ul className={styles.files} role="list" aria-label="亲友邀请信（letter of invitation）的两份文件">
            <li>
              <div className={styles.fileRow}>
                <span className={styles.fileIcon} aria-hidden="true" />
                <bdi>Invitation-letter.pdf</bdi><small>原件（original document）</small>
              </div>
              <ul className={styles.translation} role="list">
                <li className={styles.fileRow}>
                  <span className={styles.fileIcon} aria-hidden="true" />
                  <bdi lang="en">Invitation-letter-EN.pdf</bdi><small>英文译本（English translation）</small>
                </li>
              </ul>
            </li>
          </ul>
        </div>
      </section>
    </main>
  );
}
