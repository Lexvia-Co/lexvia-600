import { answerDisplay, answerEnglish, MAX_TEMPLATE_LENGTH, type Answers, type TemplateKind } from "./model";
import type { SavedTemplate } from "../../src/db/schema";

export const essayKinds = ["itinerary", "invitation", "employment"] as const;
export type EssaySource = "openai" | "local";
export type EssayPair = { mandarin: string; body: string };
export type EssaySet = Record<TemplateKind, EssayPair>;
export type SavedEssays = Partial<Record<TemplateKind, SavedTemplate>>;
export type EssayEdit = Partial<EssayPair> & { fingerprint?: string; mandarinFingerprint?: string };
export type EssayEdits = Partial<Record<TemplateKind, EssayEdit>>;

export type EssayLanguage = keyof EssayPair;

export function essayVersion(entry: SavedTemplate, language: EssayLanguage) {
  if (language === "body") {
    return { text: entry.body, source: entry.source, fingerprint: entry.fingerprint, edited: !entry.source || entry.edited };
  }
  return { text: entry.mandarin, source: entry.mandarinSource, fingerprint: entry.mandarinFingerprint, edited: entry.mandarinEdited };
}

export function essaySourceLabel(entry: SavedTemplate) {
  const zh = essayVersion(entry, "mandarin"), en = essayVersion(entry, "body");
  if (zh.source && zh.source === en.source && !zh.edited && !en.edited) {
    return zh.source === "local" ? "VBER 本地双语模板" : "OpenAI 双语草稿";
  }
  const describe = (v: typeof en | typeof zh) =>
    v.source ? (v.source === "local" ? "VBER 本地模板" : "OpenAI 草稿") + (v.edited ? "（已修改或核对）" : "") : "先前保存的文稿";
  return (zh.text !== undefined ? "中文：" + describe(zh) + " · " : "") + "英文：" + describe(en);
}

// Identifying values are inserted locally after drafting, on either provider path.
const noteFields = {
  CURRENCY: "currencyOther", RELATIONSHIP: "relationshipOther", FUNDING: "fundingOther", WORK: "occupationDetails",
  RETURN: "returnOther", PREVIOUS_PLAN: "destinations", PREVIOUS_STAY: "accommodation",
} as const;
export const noteMarkers = Object.entries(noteFields);

function insertPrivateFacts(text: string, answers: Answers, lang: EssayLanguage) {
  const zh = lang === "mandarin";
  const values: Record<string, string> = {
    APPLICANT: [answers.givenNames, answers.familyName].map(v => v.trim()).filter(Boolean).join(" ") || (zh ? "[申请人姓名]" : "[Applicant name]"),
    HOST: (answers.purpose === "visit" && answers.hostName.trim()) || (zh ? "[邀请人姓名]" : "[Host name]"),
    ADDRESS: (answers.purpose === "visit" && answers.hostAddress.trim()) || (zh ? "[邀请人地址]" : "[Host address]"),
  };
  for (const [marker, field] of noteMarkers) {
    const value = answers[field].trim();
    values[marker] = !zh && /\p{Script=Han}/u.test(value) ? `[English translation to confirm: ${value}]` : value;
  }
  return text.replace(/\[\[([A-Z_]+)\]\]/g, (token: string, name: string) => values[name] ?? token);
}

// Build matching outlines from active answers. Optional narrative fields and identifiers
// have named slots so local rendering can preserve them and the provider can receive a minimal input.
export function essayOutlines(a: Answers): EssaySet {
  function outline(kind: TemplateKind, lang: EssayLanguage) {
    const zh = lang === "mandarin";
    const value = (key: keyof Answers) => {
      const raw = a[key];
      if (!raw.length) return "";
      return zh ? answerDisplay(key, raw) : answerEnglish(key, raw);
    };
    const payer = zh && a.payer === "self" ? "申请人本人" : zh && a.payer === "host" ? "邀请人" : value("payer");
    const purpose = value("purpose");
    const dates = zh ? `${a.arrivalDate} 至 ${a.departureDate}` : `${a.arrivalDate} to ${a.departureDate}`;
    const cities = value("cities");
    const activities = value("activities");
    const stays = value("stays");
    const currency = a.fundingCurrency === "other" ? "[[CURRENCY]]" : value("fundingCurrency");
    const amount = a.fundingAmount.trim();
    const budget = /^[\d.]+$/.test(amount) ? [amount, currency].filter(Boolean).join(" ") : "";
    const source = [value("fundingSources"), a.fundingSources.includes("other") && a.fundingOther && "[[FUNDING]]"].filter(Boolean).join(" · ");
    const afterTrip = [value("returnPlans"), a.returnPlans.includes("other") && a.returnOther && "[[RETURN]]"].filter(Boolean).join(" · ");
    const priorStay = !stays && a.accommodation && (zh ? "之前填写的住宿计划（请核对）：[[PREVIOUS_STAY]]" : "Previously recorded accommodation, for review: [[PREVIOUS_STAY]]");
    if (kind === "itinerary") return [
      zh ? "行程单（travel itinerary）" : "Travel itinerary",
      zh ? `申请人：[[APPLICANT]]\n计划出行日期：${dates}。赴澳目的：${purpose}。` : `Applicant: [[APPLICANT]]\nProposed travel dates: ${dates}. Purpose of visit: ${purpose}.`,
      cities && (zh ? "计划前往：" + cities : "Planned destinations: " + cities),
      activities && (zh ? "感兴趣的活动：" + activities : "Planned activities: " + activities),
      !cities && !activities && a.destinations && (zh ? "之前填写的计划（请核对）：[[PREVIOUS_PLAN]]" : "Previously recorded travel plan, for review: [[PREVIOUS_PLAN]]"),
      stays && (zh ? "住宿安排：" + stays : "Accommodation plans: " + stays),
      priorStay,
      zh ? "旅行费用由以下人员承担：" + payer : "Who will pay for the trip: " + payer,
      budget && (zh ? "预计费用：" + budget : "Estimated budget: " + budget),
      source && (zh ? "资金来源：" + source : "Funding sources: " + source),
      afterTrip && (zh ? "申请人计划回国后：" + afterTrip : "The applicant’s plans after returning home: " + afterTrip),
    ].filter(Boolean).join("\n\n");
    if (kind === "invitation") return [
      zh ? "亲友邀请信（letter of invitation）" : "Letter of invitation",
      zh ? "邀请人：[[HOST]]\n在澳地址：[[ADDRESS]]\n致签证官：" : "Host: [[HOST]]\nAddress in Australia: [[ADDRESS]]\nDear Visa Officer,",
      a.purpose === "visit"
        ? (zh ? `我拟邀请 [[APPLICANT]] 于 ${dates} 来澳探访。` : `I would like to invite [[APPLICANT]] to visit Australia from ${dates}.`)
        : (zh ? `申请人 [[APPLICANT]] 计划于 ${dates} 赴澳。邀请事由：[如适用，请邀请人填写]。` : `[[APPLICANT]] plans to visit Australia from ${dates}. Reason for the invitation: [Host to complete, if applicable].`),
      a.purpose === "visit" && value("relationshipType") && (zh ? "邀请人与申请人的关系：" + value("relationshipType") : "Host’s relationship to the applicant: " + value("relationshipType")),
      a.purpose === "visit" && a.relationshipType === "other" && a.relationshipOther && (zh ? "关系说明：[[RELATIONSHIP]]" : "Relationship described by the applicant: [[RELATIONSHIP]]"),
      stays && (zh ? "申请人计划的住宿方式：" + stays : "Accommodation planned by the applicant: " + stays),
      priorStay,
      zh ? "按申请人的计划，旅行费用由以下人员承担：" + payer : "According to the applicant, the trip costs will be paid by: " + payer,
      zh ? "邀请人联系方式：[请邀请人填写]\n核对后签名及日期：[请邀请人签署]" : "Host contact details: [Host to complete]\nSignature and date: [Host to review and sign]",
    ].filter(Boolean).join("\n\n");
    return [
      zh ? "在职与准假证明（employment and leave confirmation）" : "Employment and leave confirmation",
      zh ? `申请人：[[APPLICANT]]\n计划出行日期：${dates}` : `Applicant: [[APPLICANT]]\nProposed travel dates: ${dates}`,
      value("employmentStatus") && (zh ? "申请人填写的工作或学习状态：" + value("employmentStatus") : "Work or study status reported by the applicant: " + value("employmentStatus")),
      ["employed", "selfEmployed", "student", "other"].includes(a.employmentStatus) && a.occupationDetails && (zh ? "申请人的补充说明：[[WORK]]" : "Work or study details reported by the applicant: [[WORK]]"),
      afterTrip && (zh ? "申请人陈述的回国计划：" + afterTrip : "Plans upon return, as reported by the applicant: " + afterTrip),
      zh ? "如适用，请单位核实并填写以下内容。\n单位及联系方式：[由单位填写]\n职务：[由单位核实]\n获准休假日期：[由单位核实]\n预计返岗日期：[由单位核实]" : "If applicable, the employer should verify and complete the following details.\nEmployer and contact details: [Employer to complete]\nPosition: [Employer to confirm]\nApproved leave dates: [Employer to confirm]\nExpected return to work: [Employer to confirm]",
      zh ? "授权代表姓名、职务、签名及日期：[由单位签署]" : "Authorised representative’s name, position, signature and date: [Employer to complete and sign]",
    ].filter(Boolean).join("\n\n");
  }
  const pair = (kind: TemplateKind) => ({ mandarin: outline(kind, "mandarin"), body: outline(kind, "body") });
  return { itinerary: pair("itinerary"), invitation: pair("invitation"), employment: pair("employment") };
}

export function personalizeEssays(outlines: EssaySet, answers: Answers): EssaySet {
  function pair(kind: TemplateKind) {
    return { mandarin: insertPrivateFacts(outlines[kind].mandarin, answers, "mandarin"),
      body: insertPrivateFacts(outlines[kind].body, answers, "body") };
  }
  return { itinerary: pair("itinerary"), invitation: pair("invitation"), employment: pair("employment") };
}

export function essayFingerprints(answers: Answers) {
  const records = personalizeEssays(essayOutlines(answers), answers);
  function fingerprint(kind: TemplateKind) {
    const content = JSON.stringify(records[kind]);
    let hash = 2166136261;
    for (let i = 0; i < content.length; i++) hash = Math.imul(hash ^ content.charCodeAt(i), 16777619);
    return "bilingual-v1-" + (hash >>> 0).toString(16);
  }
  return { itinerary: fingerprint("itinerary"), invitation: fingerprint("invitation"), employment: fingerprint("employment") };
}

function needsLanguage(entry: SavedTemplate | undefined, language: EssayLanguage, fingerprint: string, source: EssaySource) {
  if (!entry) return true;
  const part = essayVersion(entry, language);
  if (part.text === undefined) return true;
  if (part.edited) return false;
  return part.fingerprint !== fingerprint || (source === "openai" && part.source === "local");
}

export function needsEssay(entry: SavedTemplate | undefined, fingerprint: string, source: EssaySource) {
  return needsLanguage(entry, "body", fingerprint, source) || needsLanguage(entry, "mandarin", fingerprint, source);
}

export function completedEssays(saved: SavedEssays, generated: EssaySet, fingerprints: Record<TemplateKind, string>, source: EssaySource): SavedEssays {
  const result = { ...saved };
  for (const kind of essayKinds) {
    const existing = saved[kind], fingerprint = fingerprints[kind];
    const next = existing ? { ...existing } : { body: "", fingerprint };
    if (needsLanguage(existing, "body", fingerprint, source)) {
      next.body = generated[kind].body;
      next.source = source;
      next.fingerprint = fingerprint;
    }
    if (needsLanguage(existing, "mandarin", fingerprint, source)) {
      next.mandarin = generated[kind].mandarin;
      next.mandarinSource = source;
      next.mandarinFingerprint = fingerprint;
    }
    result[kind] = next;
  }
  return result;
}

export function validEssayEdits(value: unknown): value is EssayEdits {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.entries(value).every(([kind, entry]) => essayKinds.includes(kind as TemplateKind) &&
    entry && typeof entry === "object" && !Array.isArray(entry) &&
    (entry.body === undefined || typeof entry.body === "string" && entry.body.length <= MAX_TEMPLATE_LENGTH) &&
    (entry.mandarin === undefined || typeof entry.mandarin === "string" && entry.mandarin.length <= MAX_TEMPLATE_LENGTH) &&
    (entry.fingerprint === undefined || typeof entry.fingerprint === "string" && entry.fingerprint.length <= 128) &&
    (entry.mandarinFingerprint === undefined || typeof entry.mandarinFingerprint === "string" && entry.mandarinFingerprint.length <= 128) &&
    (entry.fingerprint !== undefined || entry.mandarinFingerprint !== undefined) &&
    (entry.body === undefined || entry.fingerprint !== undefined) &&
    (entry.mandarin === undefined || entry.mandarinFingerprint !== undefined) &&
    Object.keys(entry).every(key => ["body", "mandarin", "fingerprint", "mandarinFingerprint"].includes(key)));
}

export function mergeEssayEdits(saved: SavedEssays, edits: EssayEdits | undefined): SavedEssays {
  const result = { ...saved };
  for (const kind of essayKinds) {
    const edit = edits?.[kind], existing = saved[kind];
    if (!edit) continue;
    const next = { ...existing, body: existing?.body ?? "", fingerprint: existing?.fingerprint ?? "" };
    if (edit.fingerprint !== undefined && (edit.fingerprint !== next.fingerprint || edit.body !== undefined && edit.body !== next.body)) {
      next.body = edit.body ?? next.body;
      next.fingerprint = edit.fingerprint;
      next.edited = true;
    }
    if (edit.mandarinFingerprint !== undefined && (edit.mandarinFingerprint !== next.mandarinFingerprint ||
        edit.mandarin !== undefined && edit.mandarin !== next.mandarin)) {
      next.mandarin = edit.mandarin ?? next.mandarin ?? "";
      next.mandarinFingerprint = edit.mandarinFingerprint;
      next.mandarinEdited = true;
    }
    result[kind] = next;
  }
  return result;
}
