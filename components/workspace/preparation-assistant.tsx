"use client";

import Link from "next/link";
import { useId, useLayoutEffect, useRef, useSyncExternalStore, type FormEvent } from "react";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Button } from "@/components/ui/button";
import { FieldLabel } from "@/components/ui/field";
import { Message, MessageContent, MessageHeader } from "@/components/ui/message";
import { MessageScroller, MessageScrollerButton, MessageScrollerContent, MessageScrollerItem,
  MessageScrollerProvider, MessageScrollerViewport } from "@/components/ui/message-scroller";
import { Textarea } from "@/components/ui/textarea";
import type { AssistantDraft } from "@/components/application-assistant";
import { reviewedTopic } from "@/lib/assistant/conversation";
import type { ReviewedPassage } from "@/lib/workspace/assistant-library";
import { bilingualMaterialTerms } from "@/lib/workspace/material-terms";
import { STEP_LABELS } from "@/lib/workspace/model";
import { assistantQuotaMessage } from "./assistant-quota-message";
import { useAssistantConversation, type Conversation, type GuideReply } from "./assistant-session";
import styles from "./preparation-assistant.module.css";

const generalStarters = ["general.start", "general.materials", "evidence.translations"]
  .map(id => reviewedTopic(id)!.question);
const draftStarters = ["这一步还有哪些项目没填？", "我已经上传了哪些材料？", "我填写的抵澳日期是什么？"];
const guideLabels = {
  clarify: "你想了解哪份材料，或哪一个准备步骤？",
  library: "现有资料不足以回答这个问题。",
  unavailable: "AI 问答暂时无法使用。你可以继续查看常见问题。",
  invalid: "请把问题写得具体一些，再试一次。",
  "open-draft": "请先打开「我的申请」，再查询已填写的内容。",
  "draft-tools": "请说明你想核对申请中的哪一项。",
};

const wideLayout = "(min-width: 72rem)";

function subscribeToWidth(onChange: () => void) {
  const media = window.matchMedia(wideLayout);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function PassageSources({ passage, draft, onNavigate }: {
  passage: ReviewedPassage; draft: AssistantDraft | null; onNavigate: () => void;
}) {
  return <div className={styles.sources}>
    <a href={passage.source} target="_blank" rel="noreferrer">
      {passage.publisher ?? "Home Affairs"} · {bilingualMaterialTerms(passage.sourceSection)}<span className="sr-only">（在新窗口打开）</span>
    </a>
    {draft && passage.kind !== "referral" && <Link prefetch={false}
      href={`/applications/${draft.draftId}/${passage.step}#${passage.anchor}`} onNavigate={() => {
        onNavigate();
        if (draft.step === passage.step) {
          requestAnimationFrame(() => {
            const target = document.getElementById(passage.anchor);
            const details = target?.closest("details");
            if (details) details.open = true;
            target?.focus();
            target?.scrollIntoView({ block: "nearest" });
          });
        }
      }}>{bilingualMaterialTerms(passage.action)}</Link>}
  </div>;
}

function GuideAnswer({ result, draft, onNavigate }: {
  result: GuideReply; draft: AssistantDraft | null; onNavigate: () => void;
}) {
  const passages = result.passageIds.flatMap(id => reviewedTopic(id) ?? []);
  const source = (passage: ReviewedPassage) =>
    <PassageSources key={passage.id} passage={passage} draft={draft} onNavigate={onNavigate} />;
  if (result.kind === "answered") {
    if (result.paragraphs?.length) return result.paragraphs.map((paragraph, index) => {
      const passage = reviewedTopic(paragraph.passageId);
      return <div key={index}><p>{bilingualMaterialTerms(paragraph.text)}</p>{passage && source(passage)}</div>;
    });
    return <>
      {result.text ? <p>{bilingualMaterialTerms(result.text)}</p> : passages.map(passage => <p key={passage.id}>{bilingualMaterialTerms(passage.answer)}</p>)}
      {passages.map(source)}
    </>;
  }
  const notice = result.kind === "quota" ? assistantQuotaMessage(result.quota) : result.clarification ?? guideLabels[result.kind];
  return <><p>{bilingualMaterialTerms(notice)}</p>
    {result.kind === "open-draft" && <Link href="/applications" className="text-link" onNavigate={onNavigate}>打开我的申请</Link>}
    {passages.map(passage => <details className={styles.topic} key={passage.id}>
      <summary>{bilingualMaterialTerms(passage.question)}</summary>
      <p>{bilingualMaterialTerms(passage.answer)}</p>{source(passage)}
    </details>)}
  </>;
}

function replyLabel(result?: Conversation["exchanges"][number]["result"]) {
  if (result?.kind === "draft") return "申请中已保存的信息";
  if (result?.provider) return result.provider === "qwen" ? "通义千问 · AI 回复" : "OpenAI · AI 回复";
  if (result?.calculated) return "计算结果";
  if (result?.kind === "answered" && result.passageIds.length && !result.text) return "VBER 已核对的指引";
  return "VBER 申请帮助";
}

function QuestionChoices({ questions, onAsk, disabled = false }: {
  questions: readonly string[]; onAsk: (question: string) => void; disabled?: boolean;
}) {
  return <div className={styles.choices}>{questions.map(question =>
    <Button type="button" variant="outline" className={styles.choice} key={question}
      onClick={() => onAsk(question)} disabled={disabled}>
      {bilingualMaterialTerms(question)}<span aria-hidden="true">→</span>
    </Button>)}</div>;
}

type PreparationAssistantProps = {
  draft: AssistantDraft | null;
  generalConversation: Conversation;
  open: boolean;
  onClose: () => void;
  onNavigate: () => void;
  topic: { passageId: string; activation: number } | null;
};

export function PreparationAssistant({ draft, generalConversation, open, onClose, onNavigate, topic }: PreparationAssistantProps) {
  const id = useId();
  const wide = useSyncExternalStore(subscribeToWidth, () => window.matchMedia(wideLayout).matches, () => false);
  // Keep the draft transcript scoped to the owner-checked workspace while the panel is closed.
  const draftConversation = useAssistantConversation(draft, generalConversation.exchanges);
  const { exchanges, question, setQuestion, pending, submit, clear, selectTopic } = draft ? draftConversation : generalConversation;
  const heading = useRef<HTMLHeadingElement>(null);
  const questionField = useRef<HTMLTextAreaElement>(null);
  const sheet = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    if (open && topic) {
      selectTopic(topic.passageId, topic.activation);
      heading.current?.focus({ preventScroll: true });
    }
  }, [open, topic, selectTopic]);

  useLayoutEffect(() => {
    if (!open) return;
    const dialog = sheet.current;
    if (dialog && !dialog.open) dialog.showModal();
    heading.current?.focus({ preventScroll: true });

    // Mobile keyboards can resize only the visual viewport, leaving fixed UI underneath.
    const viewport = window.visualViewport;
    if (!dialog || !viewport) return;
    function fitSheet() {
      if (!dialog || !viewport) return;
      dialog.style.setProperty("--visible-height", viewport.height + "px");
      const inset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      dialog.style.setProperty("--keyboard-inset", inset + "px");
    }
    fitSheet();
    viewport.addEventListener("resize", fitSheet);
    viewport.addEventListener("scroll", fitSheet);
    return () => {
      viewport.removeEventListener("resize", fitSheet);
      viewport.removeEventListener("scroll", fitSheet);
    };
  }, [open, wide]);

  if (!open) return null;

  function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !question.trim()) return;
    void submit(question);
    setQuestion("");
    questionField.current?.focus();
  }

  function chooseQuestion(text: string) {
    heading.current?.focus({ preventScroll: true });
    void submit(text);
  }

  const titleId = id + "-title";
  const content = <>
    <header className={styles.header}>
      <div>
        <h2 id={titleId} ref={heading} tabIndex={-1}>申请帮助</h2>
        <p>{draft ? "当前申请 · " + STEP_LABELS[draft.step] : "访客签证 · 通用指引"}</p>
      </div>
      <div className={styles.headerActions}>
        {exchanges.length > 0 && <Button type="button" variant="ghost" size="sm" onClick={() => {
          clear(); heading.current?.focus();
        }}>清除对话</Button>}
        <Button type="button" variant="ghost" size="icon" aria-label="关闭申请帮助" onClick={onClose}>
          <span aria-hidden="true" className={styles.close}>×</span>
        </Button>
      </div>
    </header>
    {!exchanges.length ? <div className={styles.starters}>
      {draft && <><h3>查询这份申请</h3><QuestionChoices questions={draftStarters} onAsk={chooseQuestion} /></>}
      <h3>常见问题</h3>
      <QuestionChoices questions={generalStarters} onAsk={chooseQuestion} />
    </div> : <MessageScrollerProvider key={topic?.activation} autoScroll defaultScrollPosition="last-anchor">
      <MessageScroller className={styles.thread}>
        <MessageScrollerViewport aria-label="对话记录">
          <MessageScrollerContent role="log" aria-label="本次问答" className={styles.messages} aria-live="polite" aria-relevant="additions text">
            {exchanges.map(({ question: asked, result, reviewedTopicId }, index) => {
              const suggestions = result && result.kind !== "draft" && (result.suggestedQuestions ??
                (result.kind === "unavailable" || result.kind === "quota" ? generalStarters : undefined));
              return <MessageScrollerItem key={index} messageId={String(index)} scrollAnchor>
                <Message align="end"><Bubble variant="secondary" align="end"><BubbleContent asChild>
                  <p className={styles.question}><span className="sr-only">你的问题：</span>{reviewedTopicId ? bilingualMaterialTerms(asked) : asked}</p>
                </BubbleContent></Bubble></Message>
                <Message className={styles.reply} data-result-kind={result?.kind}><MessageContent>
                  <MessageHeader className={styles.byline}>{replyLabel(result)}</MessageHeader>
                  <div className={styles.answer}>{!result ? <p>正在准备回复…</p> : result.kind === "draft" ? <p>{result.text}</p>
                    : <GuideAnswer result={result} draft={draft} onNavigate={onNavigate} />}</div>
                  {suggestions && suggestions.length > 0 && index === exchanges.length - 1 && <div className={styles.related}>
                    <p>相关问题</p><QuestionChoices questions={suggestions} onAsk={chooseQuestion} disabled={pending} />
                  </div>}
                </MessageContent></Message>
              </MessageScrollerItem>;
            })}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton aria-label="跳至最新回复" />
      </MessageScroller>
    </MessageScrollerProvider>}
    <form onSubmit={ask} className={styles.form}>
      <FieldLabel htmlFor={id + "-question"}>你的问题</FieldLabel>
      <div className={styles.composer}>
        <Textarea ref={questionField} id={id + "-question"} required rows={1} maxLength={500} value={question}
          aria-describedby={id + "-privacy"} placeholder="输入想了解的问题…"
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
      <p id={id + "-privacy"} className={styles.note}>使用 OpenAI 时，你的问题和最近最多三轮通用问答会先脱敏，再发送给 OpenAI。请勿输入证件号码或联系方式。</p>
    </form>
  </>;

  if (wide) return <aside id="application-help-panel" data-application-help-open="" className={styles.panel}
    aria-labelledby={titleId} onKeyDown={event => {
      if (event.key === "Escape" && !event.defaultPrevented && !event.nativeEvent.isComposing) {
        event.preventDefault();
        onClose();
      }
    }}>{content}</aside>;

  return <dialog ref={sheet} id="application-help-panel" data-application-help-open="" className={styles.sheet}
    closedby="any" aria-labelledby={titleId} onCancel={event => { event.preventDefault(); onClose(); }}>
    {content}
  </dialog>;
}
