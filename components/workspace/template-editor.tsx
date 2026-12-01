"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { prepareEssays } from "@/app/applications/[id]/essays/actions";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { essayFingerprints, essayKinds, essaySourceLabel, essayVersion, type EssayEdit, type SavedEssays } from "@/lib/workspace/essays";
import { MAX_TEMPLATE_LENGTH, STEP_LABELS, TEMPLATE_LABELS, TEMPLATE_REVIEW_NOTICE, validateStep,
  type Answers, type TemplateKind } from "@/lib/workspace/model";
import { ANSWER_STEPS } from "@/lib/workspace/step-progress";
import { CopyButton } from "./copy-button";

const languages = [{ field: "mandarin", label: "中文", lang: "zh-CN" }, { field: "body", label: "英文", lang: "en" }] as const;

export function TemplateEditor({ applicationId, answers, templates, onChange }: {
  applicationId: string; answers: Answers; templates: SavedEssays;
  onChange: (kind: TemplateKind, edit: EssayEdit) => void;
}) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [preview, setPreview] = useState<{ kind: TemplateKind; field: "mandarin" | "body" } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const fingerprints = essayFingerprints(answers);
  const incomplete = ANSWER_STEPS.filter(step => Object.keys(validateStep(step, answers)).length);
  const key = incomplete.length ? "" : essayKinds.map(kind => fingerprints[kind]).join("|");
  const previewLanguage = languages.find(item => item.field === preview?.field);

  useEffect(() => {
    if (preview) dialog.current?.showModal();
  }, [preview]);

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    let retries = 0;
    let timer: ReturnType<typeof setTimeout>;
    async function prepare() {
      try {
        const result = await prepareEssays(applicationId);
        if (cancelled) return;
        if (result.status === "ready" || result.status === "fallback" || result.status === "changed" || result.status === "incomplete") {
          setMessage(result.status === "fallback" ? "OpenAI 暂时无法准备文稿。已保留可编辑的本地双语模板。" : "");
          router.refresh();
          if (result.status === "changed") timer = setTimeout(prepare, 1000);
        } else if (result.status === "pending") {
          setMessage("正在准备双语文稿…");
          timer = setTimeout(prepare, 3500);
        } else {
          setMessage("暂时无法完成双语文稿。请稍后再进入本页，系统会自动重试。");
        }
      } catch {
        if (!cancelled) {
          if (retries++ < 2) timer = setTimeout(prepare, 8000);
          setMessage("暂时无法连接文稿服务。系统会自动重试，也可以稍后再次进入本页。");
        }
      }
    }
    timer = setTimeout(() => {
      setMessage("正在根据已保存的回答准备中英文文稿…");
      void prepare();
    }, 0);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [applicationId, key, router]);

  return <div className="workspace-stack">
    <p>VBER 根据已保存的回答自动准备三份中英文文稿。请按实际情况核对。亲友邀请信（letter of invitation）和在职与准假证明（employment and leave confirmation）中的签署内容分别交给邀请人和单位确认。</p>
    {incomplete.length > 0 && <div className="workspace-notice">
      <p>完成以下步骤的必填问题后，再回到本页准备文稿。</p>
      <ul>{incomplete.map(step => <li key={step}><Link href={`/applications/${applicationId}/${step}`}>{STEP_LABELS[step]}</Link></li>)}</ul>
    </div>}
    {key && <p role="status" className="workspace-meta">{message}</p>}
    {essayKinds.map(kind => {
      const entry = templates[kind];
      if (!entry) return null;
      const stale = languages.some(({field}) => {
        const version = essayVersion(entry, field);
        return version.text !== undefined && version.fingerprint !== fingerprints[kind];
      });
      return <details key={kind} className="workspace-item">
        <summary>{TEMPLATE_LABELS[kind]} · {essaySourceLabel(entry)}{stale ? " · 待核对" : ""}</summary>
        <div className="workspace-stack">
          <FieldGroup>{languages.map(({ field, label, lang }) => {
            const version = essayVersion(entry, field);
            if (version.text === undefined) return null;
            const target = field === "body" ? kind : kind + "-mandarin";
            const fingerprintField = field === "body" ? "fingerprint" : "mandarinFingerprint";
            const needsReview = version.fingerprint !== fingerprints[kind];
            return <Field key={field}><FieldLabel htmlFor={target}>{label}文稿</FieldLabel>
              {needsReview && <div className="workspace-notice">
                <p id={target + "-review"}>{TEMPLATE_REVIEW_NOTICE}</p>
                <Button type="button" variant="outline" onClick={() => onChange(kind, { [fingerprintField]: fingerprints[kind] })}>已核对，保留{label}版</Button>
              </div>}
              <Textarea id={target} lang={lang} rows={8} maxLength={MAX_TEMPLATE_LENGTH} value={entry[field] ?? ""}
                aria-describedby={needsReview ? target + "-review" : undefined}
                onChange={e => onChange(kind, { [field]: e.target.value, [fingerprintField]: version.fingerprint ?? "" })} />
              <FieldDescription>最多可输入 {MAX_TEMPLATE_LENGTH.toLocaleString("zh-CN")} 个字符。</FieldDescription>
              <div className="workspace-actions">
                <CopyButton text={entry[field] ?? ""} targetId={target} label={TEMPLATE_LABELS[kind] + label + "文稿"}>复制{label}</CopyButton>
                <Button type="button" variant="outline" onClick={() => setPreview({kind, field})}>预览与打印{label}</Button>
              </div>
            </Field>;
          })}</FieldGroup>
        </div>
      </details>;
    })}
    <dialog ref={dialog} data-print-template className="template-preview" aria-labelledby="template-preview-title" onClose={() => setPreview(null)}>
      {preview && <>
        <h2 id="template-preview-title" className="no-print">{TEMPLATE_LABELS[preview.kind]} · {previewLanguage?.label}</h2>
        {templates[preview.kind] && essayVersion(templates[preview.kind]!, preview.field).fingerprint !== fingerprints[preview.kind] &&
          <p><strong>{TEMPLATE_REVIEW_NOTICE}</strong></p>}
        <p className="template-paper" lang={previewLanguage?.lang}>{templates[preview.kind]?.[preview.field]}</p>
        <div className="workspace-actions no-print">
          <Button type="button" onClick={() => window.print()}>打印或存为 PDF</Button>
          <Button type="button" variant="outline" onClick={() => dialog.current?.close()}>关闭预览</Button>
        </div>
      </>}
    </dialog>
  </div>;
}
