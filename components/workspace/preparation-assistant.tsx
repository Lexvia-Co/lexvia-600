"use client";

import Link from "next/link";
import { Popover } from "radix-ui";
import { useId, useRef, useState, type FormEvent } from "react";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Button } from "@/components/ui/button";
import { FieldLabel } from "@/components/ui/field";
import { Message, MessageContent, MessageHeader } from "@/components/ui/message";
import { MessageScroller, MessageScrollerButton, MessageScrollerContent, MessageScrollerItem,
  MessageScrollerProvider, MessageScrollerViewport } from "@/components/ui/message-scroller";
import { Textarea } from "@/components/ui/textarea";
import type { AssistantDraft } from "@/components/application-assistant";
import { reviewedPassages, type ReviewedPassage } from "@/lib/workspace/assistant-library";
import { bilingualMaterialTerms } from "@/lib/workspace/material-terms";
import { STEP_LABELS } from "@/lib/workspace/model";
import { assistantQuotaMessage } from "./assistant-quota-message";
import { useAssistantConversation, type Conversation, type GuideReply } from "./assistant-session";
import styles from "./preparation-assistant.module.css";

const passagesById = new Map(reviewedPassages.map(passage => [passage.id, passage]));
const generalStarters = ["怎样开始准备澳大利亚访客签证？", "需要准备哪些材料？", "中文材料需要翻译吗？"];
const draftStarters = ["我的申请还有哪些项目没填？", "我已经上传了哪些材料？", "我填写的抵澳日期是什么？"];
const guideLabels = {
  clarify: "你想了解哪份材料，或哪一个准备步骤？",
  library: "现有资料不足以回答这个问题。",
  unavailable: "OpenAI 暂时无法回复，请稍后再试。",
  invalid: "请把问题写得具体一些，再试一次。",
  "open-draft": "请先打开「我的申请」，再问我已填写的内容。",
  "draft-tools": "请说明你想核对申请中的哪一项。",
};

function ChatIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
    <path strokeLinejoin="round" d="M20 11.4a8.2 8.2 0 0 1-8.4 8.1 9.3 9.3 0 0 1-3.6-.7l-4.4 1.1 1.1-4.1a8 8 0 0 1-1.3-4.4 8.3 8.3 0 0 1 16.6 0Z" />
    <path strokeLinecap="round" d="M8 10.2h7.3M8 13.6h4.5" />
  </svg>;
}

function GuideAnswer({ result, draft, onNavigate, onAsk, pending }: {
  result: GuideReply; draft: AssistantDraft | null; onNavigate: () => void; onAsk: (question: string) => void; pending: boolean;
}) {
  const passages = result.passageIds.flatMap(id => passagesById.get(id) ?? []);
  function source(passage: ReviewedPassage) {
    return <div className={styles.sources}>
      {passage.publisher === "VBER" || passage.kind !== "guide" || passage.id === "aftercare.vevo"
        ? <a href={passage.source} target="_blank" rel="noreferrer">{passage.publisher ?? "Home Affairs"} · {bilingualMaterialTerms(passage.sourceSection)}</a>
        : <span>Home Affairs · {bilingualMaterialTerms(passage.sourceSection)}</span>}
      {draft && passage.kind !== "referral" && <Link prefetch={false}
        href={`/applications/${draft.draftId}/${passage.step}#${passage.anchor}`} onClick={() => {
          onNavigate();
          if (draft.step !== passage.step) return;
          const target = document.getElementById(passage.anchor);
          const details = target?.closest("details");
          if (details) details.open = true;
          target?.focus();
        }}>{bilingualMaterialTerms(passage.action)}</Link>}
    </div>;
  }
  if (result.kind === "answered") {
    if (result.paragraphs?.length) return result.paragraphs.map((paragraph, index) => {
      const passage = passagesById.get(paragraph.passageId);
      return <div key={index}><p>{bilingualMaterialTerms(paragraph.text)}</p>{passage && source(passage)}</div>;
    });
    return <>
      {result.text ? <p>{bilingualMaterialTerms(result.text)}</p> : passages.map(passage => <p key={passage.id}>{bilingualMaterialTerms(passage.answer)}</p>)}
      {passages.map(passage => <div key={passage.id}>{source(passage)}</div>)}
    </>;
  }
  const notice = result.kind === "quota" ? assistantQuotaMessage(result.quota) : result.clarification ?? guideLabels[result.kind];
  return <><p>{bilingualMaterialTerms(notice)}</p>
    {result.suggestedQuestions && <div className="flex flex-wrap gap-2">
      {result.suggestedQuestions.map(question => <Button type="button" variant="outline" size="sm"
        key={question} disabled={pending} onClick={() => onAsk(question)}>{question}</Button>)}
    </div>}
    {result.kind === "open-draft" && <Link href="/applications" className="text-link" onClick={onNavigate}>打开我的申请</Link>}
    {passages.map(passage => <details className={styles.topic} key={passage.id}>
      <summary>{bilingualMaterialTerms(passage.question)}</summary>
      <p>{bilingualMaterialTerms(passage.answer)}</p>{source(passage)}
    </details>)}
  </>;
}

export function PreparationAssistant({ draft, generalConversation }: { draft: AssistantDraft | null; generalConversation: Conversation }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  // Only expose the draft transcript while its owner-checked page is mounted.
  const draftConversation = useAssistantConversation(draft, generalConversation.exchanges);
  const { exchanges, question, setQuestion, pending, submit, clear } = draft ? draftConversation : generalConversation;
  const heading = useRef<HTMLHeadingElement>(null);
  const questionField = useRef<HTMLTextAreaElement>(null);
  const navigation = useRef(false);

  function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !question.trim()) return;
    void submit(question);
    setQuestion("");
    questionField.current?.focus();
  }

  return <Popover.Root open={open} onOpenChange={setOpen}>
    <Popover.Trigger asChild>
      <Button type="button" className={styles.launcher} aria-label="申请准备助手">
        <ChatIcon /><span>助手</span>
      </Button>
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Content side="top" align="start" sideOffset={10} collisionPadding={12}
        className={styles.panel} aria-labelledby={id + "-title"} aria-describedby={id + "-context"}
        onOpenAutoFocus={event => { event.preventDefault(); heading.current?.focus(); }}
        onCloseAutoFocus={event => { if (navigation.current) event.preventDefault(); navigation.current = false; }}>
        <header className={styles.header}>
          <div>
            <h2 id={id + "-title"} ref={heading} tabIndex={-1}>申请准备助手</h2>
            <p id={id + "-context"}>{draft ? "当前申请 · " + STEP_LABELS[draft.step] : "访客签证 · 通用指引"}</p>
          </div>
          <div className={styles.headerActions}>
            {exchanges.length > 0 && <Button type="button" variant="ghost" size="sm" onClick={() => {
              clear(); questionField.current?.focus();
            }}>清除对话</Button>}
            <Popover.Close asChild><Button type="button" variant="ghost" size="icon" aria-label="收起助手">
              <span aria-hidden="true" className={styles.close}>×</span>
            </Button></Popover.Close>
          </div>
        </header>
        {!exchanges.length ? <div className={styles.starters}>
            <p>{draft ? "你可以查询已填写的内容，也可以询问签证准备方法。" : "关于申请准备，你可以这样问。"}</p>
            {(draft ? draftStarters : generalStarters).map(text => <Button type="button" variant="outline"
              className={styles.starter} key={text} onClick={event => {
                (event.detail === 0 ? questionField : heading).current?.focus({ preventScroll: true });
                void submit(text);
              }}>{text}<span aria-hidden="true">→</span></Button>)}
          </div> : <MessageScrollerProvider autoScroll defaultScrollPosition="last-anchor">
          <MessageScroller className={styles.thread}>
            <MessageScrollerViewport aria-label="对话记录">
              <MessageScrollerContent role="log" aria-label="本次问答" className={styles.messages} aria-live="polite" aria-relevant="additions text">
                {exchanges.map(({ question: asked, result, sentToOpenAI }, index) => <MessageScrollerItem key={index} messageId={String(index)} scrollAnchor>
                  <Message align="end"><Bubble variant="secondary" align="end"><BubbleContent asChild>
                    <p className={styles.question}><span className="sr-only">你的问题：</span>{asked}</p>
                  </BubbleContent></Bubble></Message>
                  <Message className={styles.reply} data-result-kind={result?.kind}><MessageContent>
                    <MessageHeader className={styles.byline}>{result?.kind === "draft" ? "申请中已保存的信息"
                      : result?.provider ? "OpenAI · AI 回复" : sentToOpenAI ? "OpenAI" : result ? "VBER 准备助手" : "申请准备助手"}</MessageHeader>
                    <div className={styles.answer}>{!result ? <p>正在准备回复…</p> : result.kind === "draft" ? <p>{result.text}</p>
                  : <GuideAnswer result={result} draft={draft} pending={pending} onAsk={submit} onNavigate={() => {
                    navigation.current = true; setOpen(false);
                  }} />}</div>
                  </MessageContent></Message>
                </MessageScrollerItem>)}
              </MessageScrollerContent>
            </MessageScrollerViewport>
            <MessageScrollerButton aria-label="跳至最新回复" />
          </MessageScroller>
        </MessageScrollerProvider>}
        <form onSubmit={ask} className={styles.form} aria-labelledby={id + "-title"}>
          <FieldLabel htmlFor={id + "-question"} className={styles.note}>你的问题 <span aria-hidden="true">*</span></FieldLabel>
          <div className={styles.composer}>
            <Textarea ref={questionField} id={id + "-question"} required rows={1} maxLength={500} value={question}
              aria-describedby={id + "-privacy"} placeholder={draft ? "查询已填信息或询问材料准备方法…" : "输入关于申请准备的问题…"}
              onChange={event => setQuestion(event.target.value)} onKeyDown={event => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }} />
            <Button type="submit" size="icon" aria-label="发送问题" disabled={pending || !question.trim()}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 19V5m-6 6 6-6 6 6" />
              </svg>
            </Button>
          </div>
          <p id={id + "-privacy"} className={styles.note}>使用 OpenAI 时，你的问题和最近最多三轮通用问答会先脱敏，再发送给 OpenAI。请勿填写证件号码或联系方式。</p>
        </form>
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
}
