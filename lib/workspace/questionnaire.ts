import { answerDisplay, choicesFor, countryFromLegacy, isMultiChoice, type MultiChoiceKey } from "./answer-choices";
import type { Step } from "./model";
export { answerDisplay, answerEnglish, choicesFor, isMultiChoice } from "./answer-choices";

export const ANSWER_LABELS = {
  givenNames: "护照（passport）上的名", familyName: "护照（passport）上的姓", birthDate: "出生日期",
  citizenshipCountry: "国籍", citizenshipOther: "国籍名称", residenceCountry: "常住国家或地区", residenceOther: "常住国家或地区名称",
  email: "联系邮箱", passportExpiry: "护照（passport）到期日期",
  purpose: "赴澳目的", arrivalDate: "抵澳日期", departureDate: "离澳日期",
  cities: "想去的地方", activities: "想做的事", stays: "住宿安排", visaRefusal: "你是否曾被拒签？", refusalDetails: "拒签情况说明",
  hostName: "邀请人姓名", relationshipType: "邀请人是你的哪位亲友？", relationshipOther: "你和邀请人的关系", hostAddress: "邀请人在澳大利亚的地址",
  payer: "这次旅行谁付费", fundingAmount: "预计总花费", fundingCurrency: "预算币种", currencyOther: "其他币种",
  fundingSources: "旅行资金来源", fundingOther: "其他资金来源", employmentStatus: "目前的工作或学习情况",
  occupationDetails: "工作或学习情况说明", returnPlans: "回国后的安排", returnOther: "其他回国安排",
  // Earlier versions stored individual narratives under these keys. Keep their original wording.
  citizenship: "国籍", residence: "常住国家或地区", destinations: "想去的地方和想做的事",
  accommodation: "住宿安排", travelHistory: "以往出境记录", hostRelationship: "你和邀请人的关系",
  fundingDetails: "预计花费和资金来源", occupation: "工作或学习情况", returnTies: "回国后的安排",
} as const;

export type AnswerKey = keyof typeof ANSWER_LABELS;
export type Answers = Record<Exclude<AnswerKey, MultiChoiceKey>, string> & Record<MultiChoiceKey, string[]>;
export const STEP_FIELDS: Record<Step, AnswerKey[]> = {
  identity: ["givenNames", "familyName", "birthDate", "citizenshipCountry", "citizenshipOther", "residenceCountry", "residenceOther", "email", "passportExpiry"],
  visit: ["purpose", "arrivalDate", "departureDate", "cities", "activities", "stays", "visaRefusal", "refusalDetails",
    "hostName", "relationshipType", "relationshipOther", "hostAddress"],
  funding: ["payer", "fundingAmount", "fundingCurrency", "currencyOther", "fundingSources", "fundingOther", "employmentStatus", "occupationDetails", "returnPlans", "returnOther"],
  evidence: [], templates: [], review: [], aftercare: [],
};
const oldFields: Partial<Record<Step, AnswerKey[]>> = {
  identity: ["citizenship", "residence"], visit: ["destinations", "accommodation", "travelHistory", "hostRelationship"],
  funding: ["fundingDetails", "occupation", "returnTies"],
};

export function legacyFields(step: Step, answers: Answers) {
  return (oldFields[step] ?? []).filter(key => answerDisplay(key, answers[key]).trim());
}

export function validAnswerValue(key: AnswerKey, value: unknown) {
  const options = choicesFor(key);
  if (options && isMultiChoice(key)) {
    return Array.isArray(value) && value.length <= Object.keys(options).length &&
      new Set(value).size === value.length && value.every(id => typeof id === "string" && Object.hasOwn(options, id));
  }
  return typeof value === "string" && value.length <= 4000 && (!options || value === "" || Object.hasOwn(options, value));
}

export function normalizeAnswers(input: unknown): Answers {
  const record = input && typeof input === "object" ? input as Record<string, unknown> : {};
  const answers = {} as Answers;
  for (const key of Object.keys(ANSWER_LABELS) as AnswerKey[]) {
    const value = record[key];
    if (isMultiChoice(key)) {
      // Canonical order makes selections stable across devices and generation fingerprints.
      answers[key] = Array.isArray(value) ? Object.keys(choicesFor(key)!).filter(id => value.includes(id)) : [];
    } else {
      answers[key] = typeof value === "string" && validAnswerValue(key, value) ? value : "";
    }
  }
  for (const [oldKey, choice, details] of [
    ["citizenship", "citizenshipCountry", "citizenshipOther"], ["residence", "residenceCountry", "residenceOther"],
  ] as const) {
    if (!(choice in record) && answers[oldKey]) {
      answers[choice] = countryFromLegacy(answers[oldKey]);
      if (answers[choice] === "other") answers[details] = answers[oldKey];
    }
  }
  if (answers.visaRefusal !== "yes") answers.refusalDetails = "";
  return answers;
}

export function emptyAnswers(): Answers {
  return normalizeAnswers(null);
}

export function visibleFields(step: Step, answers: Answers) {
  return STEP_FIELDS[step].filter(key => {
    switch (key) {
      case "refusalDetails": return answers.visaRefusal === "yes";
      case "hostName": case "hostAddress": case "relationshipType": return answers.purpose === "visit";
      case "relationshipOther": return answers.purpose === "visit" && answers.relationshipType === "other";
      case "citizenshipOther": return answers.citizenshipCountry === "other";
      case "residenceOther": return answers.residenceCountry === "other";
      case "currencyOther": return answers.fundingCurrency === "other";
      case "fundingOther": return answers.fundingSources.includes("other");
      case "returnOther": return answers.returnPlans.includes("other");
      case "occupationDetails": return ["employed", "selfEmployed", "student", "other"].includes(answers.employmentStatus);
      default: return true;
    }
  });
}

export function isRequiredAnswer(key: AnswerKey, answers: Answers) {
  if (key === "occupationDetails") return answers.employmentStatus === "other";
  return !["cities", "activities", "stays", "givenNames", "familyName"].includes(key);
}

export function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

const missing: Partial<Record<AnswerKey, string>> = {
  birthDate: "请填写你的出生日期。", email: "请填写你的联系邮箱。", passportExpiry: "请填写护照（passport）的到期日期。",
  purpose: "请选择赴澳目的。", arrivalDate: "请填写你计划抵达澳大利亚的日期。", departureDate: "请填写你计划离开澳大利亚的日期。",
  visaRefusal: "请选择是否曾被拒签。", refusalDetails: "请说明曾在哪个国家或地区被拒签、大致时间及当时告知的原因。",
};

export function validateStep(step: Step, answers: Answers, today = new Date()): Partial<Record<AnswerKey, string>> {
  const errors: Partial<Record<AnswerKey, string>> = {};
  for (const key of visibleFields(step, answers)) {
    const value = answers[key];
    if (!validAnswerValue(key, value) || (isRequiredAnswer(key, answers) && !answerDisplay(key, value).trim())) {
      errors[key] = missing[key] ?? (choicesFor(key) ? "请选择" : "请填写") + ANSWER_LABELS[key].replace(/？$/, "") + "。";
    }
  }
  if (step === "funding" && answers.fundingAmount && !/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(answers.fundingAmount.trim())) {
    errors.fundingAmount = "请输入有效的金额，最多保留两位小数。";
  }
  if (step === "identity") {
    const localDate = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
    }).format(today);
    if (!answers.givenNames.trim() && !answers.familyName.trim()) errors.familyName = "请按护照（passport）填写姓名。";
    if (answers.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(answers.email.trim())) errors.email = "请填写完整的邮箱地址，例如 name@example.com。";
    if (answers.birthDate) {
      if (!validDate(answers.birthDate)) errors.birthDate = "请输入有效的出生日期。";
      else if (answers.birthDate > localDate) errors.birthDate = "出生日期不能晚于今天。";
    }
    if (answers.passportExpiry) {
      if (!validDate(answers.passportExpiry)) errors.passportExpiry = "请输入有效的护照（passport）到期日期。";
      else if (validDate(answers.birthDate) && answers.passportExpiry < answers.birthDate) {
        errors.passportExpiry = "护照（passport）到期日期早于出生日期，请核对这两个日期。";
      } else if (answers.passportExpiry < localDate) {
        errors.passportExpiry = "这本护照（passport）已过期，请核对有效护照（passport）上的到期日期。";
      }
    }
  }
  if (step === "visit") {
    for (const key of ["arrivalDate", "departureDate"] as const) {
      if (answers[key] && !validDate(answers[key])) errors[key] = "请输入有效的日期。";
    }
    if (validDate(answers.arrivalDate) && validDate(answers.departureDate) && answers.departureDate < answers.arrivalDate) {
      errors.departureDate = "离澳日期不能早于抵澳日期。";
    }
  }

  return errors;
}
