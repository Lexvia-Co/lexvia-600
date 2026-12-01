"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { FieldDescription, FieldGroup, FieldLegend, FieldSet } from "@/components/ui/field";
import { createDraft, removeDraft, resumeDraft } from "@/app/applications/actions";
import { ACCOUNT_TYPES, TRIP_PURPOSES, type RegistrationMode, type TripPurpose } from "@/lib/workspace/draft-start";

export function NewApplication({ registeredType, initialType, initialPurpose, age, travellerCount }: {
  registeredType?: RegistrationMode;
  initialType: RegistrationMode;
  initialPurpose?: TripPurpose;
  age: number | null;
  travellerCount: number | null;
}) {
  const [accountType, setAccountType] = useState(registeredType ?? initialType);
  const [purpose, setPurpose] = useState(initialPurpose);
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  return <form method="post" className="workspace-panel" onSubmit={(event) => {
    event.preventDefault();
    if (!purpose) return;
    start(async () => {
      try {
        const result = await createDraft({ accountType, purpose, age, travellerCount });
        if (result.ok) router.replace(`/applications/${result.id}/${result.lastStep}`);
        else setMessage(result.message);
      } catch { setMessage("未能创建申请，请重试。"); }
    });
  }}>
    <FieldGroup>
      {registeredType ? <p>账号类型 · {ACCOUNT_TYPES[registeredType]}</p> : <FieldSet>
        <FieldLegend variant="label">账号类型 *</FieldLegend>
        <div className="workspace-choices">{(Object.keys(ACCOUNT_TYPES) as RegistrationMode[]).map(value =>
          <label key={value} className="workspace-choice">
            <input type="radio" name="accountType" value={value} checked={accountType === value} required
              onChange={() => setAccountType(value)} /> {ACCOUNT_TYPES[value]}
          </label>)}</div>
      </FieldSet>}
      <FieldSet>
        <FieldLegend variant="label">赴澳目的 *</FieldLegend>
        <div className="workspace-choices">{(Object.keys(TRIP_PURPOSES) as TripPurpose[]).map(value =>
          <label key={value} className="workspace-choice">
            <input type="radio" name="purpose" value={value} checked={purpose === value} required
              onChange={() => setPurpose(value)} /> {TRIP_PURPOSES[value]}
          </label>)}</div>
      </FieldSet>
      {age !== null && travellerCount !== null && <p>申请人 {age} 岁，出行人数共 {travellerCount} 人。</p>}
      <FieldDescription>每个账号可保有一份申请，自创建起 30 天内可填写和修改。到期后，账号和申请信息仍会保留。</FieldDescription>
    </FieldGroup>
    <div><Button type="submit" disabled={pending}>{pending ? "正在创建…" : "创建申请"}</Button></div>
    {message && <p role="alert">{message}</p>}
  </form>;
}

export function DraftControls({ id, expired }: { id: string; expired: boolean }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  function run(action: "resume" | "delete") {
    start(async () => {
      try {
        const result = action === "delete" ? await removeDraft(id) : await resumeDraft(id);
        if (!result.ok) return setMessage(result.message);
        if ("lastStep" in result) router.push(`/applications/${id}/${result.lastStep}`);
        else router.refresh();
      } catch { setMessage("操作未能完成，请重试。"); }
    });
  }
  return <div className="workspace-stack">
    {confirm && <p>删除后，申请及其文件将无法找回。</p>}
    <div className="workspace-actions">
      {confirm ? <>
        <Button type="button" variant="destructive" disabled={pending} onClick={() => run("delete")}>确认删除申请和文件</Button>
        <Button type="button" variant="outline" disabled={pending} onClick={() => setConfirm(false)}>取消</Button>
      </> : <>
        {!expired && <Button type="button" disabled={pending} onClick={() => run("resume")}>继续准备</Button>}
        <Button type="button" variant="ghost" disabled={pending} onClick={() => setConfirm(true)}>删除</Button>
      </>}
    </div>
    {message && <p role="alert">{message}</p>}
  </div>;
}
