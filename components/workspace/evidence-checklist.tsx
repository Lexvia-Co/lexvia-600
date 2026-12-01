import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { EVIDENCE_LABELS, REQUIRED_EVIDENCE_KEYS, evidenceFor, isRequiredEvidence, isUploadCategory, missingRequiredEvidence, type Answers } from "@/lib/workspace/model";
import type { EvidenceFile } from "@/lib/workspace/storage-policy";
import { documentIssues, isReferenceFile } from "@/lib/workspace/document-checks";
import { EvidenceFiles } from "./evidence-files";
import type { FileQueueState } from "./evidence-upload-queue";

export type GroupedFiles = Record<string, EvidenceFile[]>;
export type { FileQueueState } from "./evidence-upload-queue";

export function checklistGroups(answers: Answers, notes: Record<string, string>, files: GroupedFiles) {
  const rules = evidenceFor(answers);
  const inactive = [...new Set([...Object.keys(files), ...Object.keys(notes)])].filter(
    (key) => (files[key]?.length || notes[key]?.trim()) && !rules.some((rule) => rule.key === key),
  );
  return { rules, inactive };
}

export function missingEvidence(files: GroupedFiles, notApplicable: Record<string, boolean>) {
  const originals = Object.keys(files).filter(key => files[key].some(file => file.role === "original" && !file.referenceOnly));
  return missingRequiredEvidence(new Set(originals), notApplicable);
}

export function evidenceStatus(files: EvidenceFile[] = [], note = "", notApplicable = false) {
  if (notApplicable) return "不适用";
  if (files.length) {
    const flagged = files.filter(file => documentIssues(file, files).length > 0).length;
    const reference = files.filter(file => isReferenceFile(file, files)).length;
    return [`已添加 ${files.length} 份文件`, flagged && `${flagged} 份待处理`, reference && `${reference} 份仅供留存`]
      .filter(Boolean).join(" · ");
  }
  return note.trim() ? "仅有说明" : "待整理";
}

export function EvidenceChecklist({ applicationId, answers, files, notes, notApplicable, onApplicabilityChange, onChange, expiry, onFileQueueChange }: {
  applicationId: string; answers: Answers; files: GroupedFiles; notes: Record<string, string>;
  notApplicable: Record<string, boolean>; onApplicabilityChange: (key: string, value: boolean) => void;
  onChange: (key: string, value: string) => void; expiry: string;
  onFileQueueChange?: (key: string, state: FileQueueState) => void;
}) {
  const {rules, inactive} = checklistGroups(answers, notes, files);
  const missing = new Set<string>(missingEvidence(files, notApplicable));
  function contents(key: string) {
    return <>
      <EvidenceFiles applicationId={applicationId} evidenceKey={key} files={files[key] ?? []}
        onMarkNotApplicable={isRequiredEvidence(key) ? value => onApplicabilityChange(key, value) : undefined}
        allowUpload={isUploadCategory(key) && !notApplicable[key]} onFileQueueChange={onFileQueueChange} />
      <Field><FieldLabel htmlFor={`note-${key}`}>补充说明（选填）</FieldLabel>
        <Textarea id={`note-${key}`} name={`note-${key}`} rows={2}
          aria-describedby={`note-help-${key}`} value={notes[key] ?? ""} maxLength={4000}
          onChange={(e) => onChange(key, e.target.value)} />
        <FieldDescription id={`note-help-${key}`}>可以记下还缺什么，以及打算什么时候补上。写好后点「保存申请」。</FieldDescription>
      </Field>
    </>;
  }
  return <div className="workspace-stack">
    <div className="grid gap-2">
      <p>请为 VBER 必填项上传原件（original document），或选择“不适用”。递交时，以你在 ImmiAccount 看到的清单为准。</p>
    </div>
    <p className="workspace-meta">这份申请将于 {expiry} 到期。请在到期前下载需要的文件。</p>
    <p className="workspace-progress-label">VBER 必填项已处理 {REQUIRED_EVIDENCE_KEYS.length - missing.size} / {REQUIRED_EVIDENCE_KEYS.length} 项</p>
    {rules.map((rule) => <details className="workspace-item" key={rule.key}>
      <summary id={`evidence-${rule.key}`}>{rule.title}<span className="workspace-meta">
        {isRequiredEvidence(rule.key) && (missing.has(rule.key) ? "必填 · 待补充 · " : "必填 · ")}
        {evidenceStatus(files[rule.key], notes[rule.key], notApplicable[rule.key])}</span></summary>
      <div className="workspace-stack"><p>{rule.description}</p>
        {contents(rule.key)}
      </div>
    </details>)}
    {inactive.length > 0 && <section className="workspace-stack"><h3>先前保存的材料</h3>
      <p>清单变动前保存的文件和说明都可以在这里查看。</p>
      {inactive.map((key) => <details key={key} className="workspace-item"><summary id={`evidence-${key}`}>{EVIDENCE_LABELS[key] ?? key}<span className="workspace-meta">{evidenceStatus(files[key], notes[key])}</span></summary>
        <div className="workspace-stack">{contents(key)}</div></details>)}
    </section>}
  </div>;
}
