import { bilingualMaterialTerms } from "./material-terms";
import type { Answers } from "./questionnaire";

export const GUIDE_VERSION = "2026-11-27";
export const OFFICIAL = {
  stream: "https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-listing/visitor-600/tourist-stream-overseas",
  business: "https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-listing/visitor-600/business-visitor-stream",
  visitor: "https://immi.homeaffairs.gov.au/check-twice-submit-once/visitor-visa",
  attachments: "https://immi.homeaffairs.gov.au/help-support/applying-online-or-on-paper/online/attach-documents-to-your-application",
  immi: "https://online.immi.gov.au/lusc/login",
  onshore: "https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-listing/visitor-600/tourist-stream-onshore",
  finder: "https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-finder",
} as const;

export const STEPS = ["identity", "visit", "funding", "evidence", "templates", "review", "aftercare"] as const;
export type Step = typeof STEPS[number];
export const STEP_LABELS: Record<Step, string> = {
  identity: "个人信息", visit: "赴澳安排", funding: "费用与回国安排",
  evidence: "证明材料（supporting documents）", templates: "申请文书", review: "核对与递交", aftercare: "递交之后",
};

export * from "./questionnaire";

const evidence = {
  passport: { title: "护照个人资料页", description: "请上传当前有效护照（passport）的个人资料页（biodata page）。请确认照片、个人资料和有效期清晰可见。", source: OFFICIAL.stream },
  trip: { title: "旅行计划", description: "可以用行程单（travel itinerary）说明旅行目的、想去的地点和预计停留时间。", source: OFFICIAL.visitor },
  householdRegister: { title: "户口本", description: "请上传能显示本人户籍信息的页面。", source: OFFICIAL.visitor },
  marriageCertificate: { title: "结婚证", description: "请上传能显示双方姓名和登记信息的页面。", source: OFFICIAL.visitor },
  nationalId: { title: "身份证", description: "请上传本人的正反面。", source: OFFICIAL.visitor },
  retirementCertificate: { title: "退休证", description: "请上传能显示本人退休情况的页面。", source: OFFICIAL.visitor },
  enrolment: { title: "在读证明", description: "请上传学校出具的、能显示本人当前在读情况的文件。", source: OFFICIAL.visitor },
  leaveLetter: { title: "准假信", description: "请上传单位出具的、能显示批准休假日期的文件。", source: OFFICIAL.visitor },
  passportStamps: { title: "护照所有盖章页", description: "请上传所有盖章页，可以分成多个文件。", source: OFFICIAL.visitor },
  bankStatements: { title: "银行对账单", description: "请上传近期记录，确保账户持有人及交易信息清晰可见。", source: OFFICIAL.visitor },
  assetOwnership: { title: "房产或车辆所有权证明", description: "房产、车辆或两者均可。请上传能显示产权人信息的页面。", source: OFFICIAL.visitor },
  invitation: { title: "亲友邀请信", description: "请亲友写明双方关系、探访原因、住宿安排，以及会提供什么帮助。", source: OFFICIAL.visitor },
  business: { title: "商务访问材料", description: "可以提供主办方邀请函（letter of invitation）、会议报名确认（conference registration confirmation）或单位出具的出差说明（employer letter about the business visit）。", source: OFFICIAL.business },
  support: { title: "他人出资证明", description: "请写清谁会帮你支付哪些费用。如果邀请人出钱，可以附上对方近期的银行对账单（bank statement）。", source: OFFICIAL.visitor },
} as const;

export const REQUIRED_EVIDENCE_KEYS = [
  "householdRegister", "marriageCertificate", "nationalId", "retirementCertificate", "enrolment",
  "leaveLetter", "passportStamps", "bankStatements", "assetOwnership",
] as const satisfies readonly (keyof typeof evidence)[];
export type EvidenceKey = keyof typeof evidence;
export type EvidenceRule = { key: EvidenceKey; title: string; description: string; source: string; reviewed: string };

export const EVIDENCE_LABELS: Record<string, string> = {
  // Retain the labels for existing uploads, notes and ZIPs.
  finances: "旅行资金（travel funds）", return: "回国安排（return arrangements）", history: "以往旅行记录（travel history）",
  ...Object.fromEntries(Object.entries(evidence).map(([key, rule]) => [key, bilingualMaterialTerms(rule.title)])),
};

export function isUploadCategory(key: string): key is EvidenceKey {
  return Object.hasOwn(evidence, key);
}

export function isRequiredEvidence(key: string) {
  return REQUIRED_EVIDENCE_KEYS.some(item => item === key);
}

export function missingRequiredEvidence(
  originalKeys: ReadonlySet<string>,
  notApplicable: Readonly<Record<string, boolean>>,
) {
  return REQUIRED_EVIDENCE_KEYS.filter(key => !notApplicable[key] && !originalKeys.has(key));
}

export function evidenceFor(answers: Answers): EvidenceRule[] {
  const keys: EvidenceKey[] = ["passport", "trip", ...REQUIRED_EVIDENCE_KEYS];
  if (answers.purpose === "visit") keys.push("invitation");
  if (answers.purpose === "business") keys.push("business");
  if (["host", "shared", "other"].includes(answers.payer)) keys.push("support");
  return keys.map(key => ({ key, ...evidence[key], title: EVIDENCE_LABELS[key], reviewed: "2026-12-01" }));
}

export const TEMPLATE_LABELS = { itinerary: "行程单（travel itinerary）", invitation: "亲友邀请信（letter of invitation）",
  employment: "在职与准假证明（employment and leave confirmation）" } as const;
export type TemplateKind = keyof typeof TEMPLATE_LABELS;
export const MAX_TEMPLATE_LENGTH = 40_000;
export const TEMPLATE_REVIEW_NOTICE = "请对照最新的申请信息，看看这份文稿里有没有需要改的地方。";
