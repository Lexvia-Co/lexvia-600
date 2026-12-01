import { TRIP_PURPOSES, isTripPurpose } from "../workspace/draft-start";
import { searchPassages } from "../workspace/assistant-library";
import { ANSWER_LABELS, answerDisplay, EVIDENCE_LABELS, STEP_LABELS, missingRequiredEvidence, validateStep, validDate,
  type AnswerKey, type Answers, type Step } from "../workspace/model";
import { ANSWER_STEPS } from "../workspace/step-progress";
import { numberPattern, readNumber } from "./local-conversation";

type DraftSource = {
  answers: Answers;
  documents: readonly { evidenceKey: string; kind: "original" | "translation"; referenceOnly: boolean }[];
  notApplicable?: Record<string, boolean>;
  expiresAt: Date;
};

const payerLabels: Readonly<Record<string, string>> = {
  self: "自己付费", host: "邀请人付费", other: "其他人付费", shared: "几个人共同付费",
};

// Derived in the owner-checked draft page. Only these saved facts reach the assistant.
export function buildAssistantDraftSnapshot({ answers, documents, expiresAt, notApplicable = {} }: DraftSource) {
  const steps = ANSWER_STEPS.map(step => ({
    step,
    pending: (Object.keys(validateStep(step, answers)) as AnswerKey[]).map(key =>
      key === "familyName" && !answers.familyName && !answers.givenNames ? "护照（passport）姓名" : ANSWER_LABELS[key]),
  }));
  const counts = new Map<string, number>();
  const originals = new Set<string>();
  for (const file of documents) {
    counts.set(file.evidenceKey, (counts.get(file.evidenceKey) ?? 0) + 1);
    if (file.kind === "original" && !file.referenceOnly) originals.add(file.evidenceKey);
  }
  const funding = [
    answers.fundingAmount && "总预算 " + answers.fundingAmount + " " +
      (answers.fundingCurrency === "other" ? answers.currencyOther : answerDisplay("fundingCurrency", answers.fundingCurrency)),
    answerDisplay("fundingSources", answers.fundingSources),
    answers.fundingSources.includes("other") && answers.fundingOther,
  ].filter(Boolean).join("，");
  return {
    purpose: isTripPurpose(answers.purpose) ? TRIP_PURPOSES[answers.purpose] : "",
    payer: Object.hasOwn(payerLabels, answers.payer) ? payerLabels[answers.payer] : "",
    arrival: validDate(answers.arrivalDate) ? answers.arrivalDate : "",
    departure: validDate(answers.departureDate) ? answers.departureDate : "",
    destinations: answerDisplay("cities", answers.cities) || answers.destinations.trim(),
    funding: funding || answers.fundingDetails.trim(),
    expires: new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" }).format(expiresAt),
    steps,
    uploads: Array.from(counts, ([key, count]) => ({ title: EVIDENCE_LABELS[key] ?? "其他材料", count })),
    categoriesWithoutFiles: missingRequiredEvidence(originals, notApplicable).map(key => EVIDENCE_LABELS[key]),
  };
}

export type AssistantDraftSnapshot = ReturnType<typeof buildAssistantDraftSnapshot>;

const missingFiles = /(?:还缺|缺少|还差|尚缺|还要(?:上传|补)|还需要(?:上传|补)|未上传|没(?:有)?上传|没(?:有)?传|没(?:有)?交).{0,8}(?:材料|附件|文件|证明)|(?:材料|附件|文件|证明).{0,10}(?:没传|没上传|未上传|还缺|没交|没准备|还差)|我的材料齐了|申请.*还需要哪些材料/;
const uploadedFiles = /(?:已(?:经)?上传|(?:上传|传)[了过])(?:哪几|哪些|几份|多少|什么)|(?:列出|查看|看看|统计|有哪些|多少份|几份).{0,8}(?:已传|上传的|上传过的)|(?:材料|文件|附件).{0,5}(?:传了几|上传了几|有多少|有几份)|(?:申请里?|我).{0,5}有(?:哪些|几份|多少).{0,3}(?:文件|附件)|(?:已传|上传的|上传过的)(?:材料|文件|附件)(?:都有|有)?(?:哪些|几份|多少)/;

export const draftToolNames = ["dates", "duration", "budget", "nightly-budget", "daily-budget", "destinations", "expiry",
  "missing-files", "uploads", "progress", "purpose", "payer"] as const;
export type DraftTopic = (typeof draftToolNames)[number];

const savedReference = /(?:VBER|我的|这份|当前|刚才那份|按|从|看看|退出了?|进入)申请|申请(?:里|中|上|的|当时|保存|预算)|已保存|保存的|存下|上次填|之前填|填过|填报|录入|记录的|登记的|我.{0,10}(?:填|写|存|记下|登记|上传过|已经上传)|(?:填|写|存|记)(?:的|了)(?:是)?多少/;
const amountField = /预算|预计.{0,3}(?:开支|支出|花费|费用|花多少|花多少钱)|(?:总|旅行|旅程|行程)(?:的)?费用|经费|开销|开支|支出|花费|旅费|资金来源|花销|预估.{0,3}(?:支出|费用|花费)/;
const travelDates = /旅行日期|行程日期|往返日期|起止日期|起止时间|出行日期|计划日期|行程时间|旅行时间|(?:哪天|几月几[号日]|几号|哪一天|什么时候).{0,3}(?:抵达|到达|到澳|返程|离开|抵澳|离澳|出发|飞去|飞回|去澳)|什么时候(?:去|到)|抵澳|离澳|(?:抵达|到达|到澳|入境|出境|回程|出发|启程|返程|返回|离开)(?:的)?(?:那天|日子|日期|日|时间|是几号|是哪天)/;
const whichDates = /日期|起止时间|(?:行程|旅行|出行|往返)(?:时段|时间)|哪几天|哪两天|哪天(?:去|走|到|来|回)|几号(?:去|走|到|来|回)|什么时候|何时|从哪天到哪天|(?:和|及|与|跟)(?:时间|日子)/;
const whichPlace = /目的地|哪(?:一?[个座]|几[座个]|些)城市|(?:去|到)(?:哪里|哪儿|哪座|哪一?个地方|什么地方)|去哪(?:$|和|及|与|跟|哪|什么时候)|想去的地方|(?:去|写|填|保存|登记)(?:的|了)(?:城市|地点)|城市(?:和|及|与|跟)|(?:写|填|保存|记录)(?:的|了)(?:是)?(?:哪里|哪儿|哪个城市)/;
const publicInstructions = /审理|出签|下签|ImmiAccount|移民局|(?:签证|递交后|已递交).{0,7}(?:进度|状态)|怎么填|如何填|怎么改|如何改|哪里改|在哪.{0,2}改|应该填|怎么上传|如何上传|怎么办理|(?:去哪里|去哪|哪里|何处).{0,4}(?:递交|提交|申请签证|办理)/i;

function savedTopic(q: string, step?: Step, previous?: DraftTopic, inheritedTrip = false): DraftTopic | null {
  const unit = q.match(/(?:每|一)(晚|夜|天|日)|(?:按|除以)(晚|夜|天|日)数?/);
  const askingAboutBudget = /预算|花费|费用|平均|平摊|均摊|摊到|分摊|多少钱/.test(q);
  const tripContext = previous && ["dates", "duration", "budget", "daily-budget", "nightly-budget"].includes(previous);
  const advice = /够不够|是否够|够吗|合理|合适|签证费|申请费|签证有效|获签|拒签|移民局|获批|允许停留|最多.{0,3}(?:天|晚)|至少.{0,3}(?:钱|天)|建议.{0,4}(?:准备|安排|住)/.test(q);
  // If the user supplied new figures or dates, their hypothetical belongs to the conversation calculator.
  const hypothetical = /\d|假如|假设|如果/.test(q) && !/按申请|用申请|按已保存/.test(q);
  const asksDuration = !q.includes("哪几天") && /(?:几|多少|共|一共|总共)(?:个)?(?:晚上|晚|夜|天)|停留(?:时长|多久)|(?:行程|旅程|这趟)(?:有)?多长/.test(q);
  if (hypothetical && (asksDuration || unit && askingAboutBudget)) return null;
  if (!advice && !hypothetical) {
    if (unit && (askingAboutBudget || tripContext)) return /晚|夜/.test(unit[0]) ? "nightly-budget" : "daily-budget";
    if (asksDuration && (tripContext || /我|行程|旅行|申请|住|停留|抵澳|离澳|旅程|这趟/.test(q))) return "duration";
    if (previous === "uploads" && /还缺哪些|还差什么|还有哪些没/.test(q)) return "missing-files";
    if (previous === "missing-files" && /有了哪些|已经有的|已经有哪/.test(q)) return "uploads";
    if (previous === "progress" && /这一(?:步|项)|这步|当前步骤|个人信息|赴澳安排|费用与回国安排/.test(q)
        && /呢|还有|没填|未填/.test(q)) return "progress";
  }
  // In a draft “准备进度” means our checks. Government status and advice have their own reviewed sources.
  const draftProgress = /(?:申请|准备).{0,5}(?:进度|状态|情况)|(?:进度|状态|情况).{0,5}申请/.test(q);
  if (publicInstructions.test(q)) return null;
  const refersToSaved = savedReference.test(q);
  const ownTrip = inheritedTrip || refersToSaved || /我的|我们(?:的)?|本人|这次|这趟|本次/.test(q);
  if (/申请.{0,12}(?:过期|到期|保留|保存到)|(?:过期|到期).{0,4}申请/.test(q)) {
    const asksPolicy = /(?:能|可以|一般)?(?:保留|保存)(?:多长时间|多久|几天|多少天)|不用.{0,4}(?:多久|保留)|保留期限/.test(q);
    return asksPolicy ? null : "expiry";
  }
  if (ownTrip && /谁.{0,5}(?:付|出资|承担|支付)|(?:费用|旅费).{0,6}谁|付费人|出资人|谁出钱/.test(q)) return "payer";
  const budgetAdvice = /(?:签证|申请|审理|政府|官方)(?:的)?(?:费用?|收费)|签证.{0,5}(?:花多少|多少钱)|(?:要|需|该|建议).{0,4}(?:准备|预留|多少)|是否|是不是|能否|足够|应[该当]|合适/.test(q);
  // An explicit record lookup refers to the applicant's own trip, even if a guide also mentions dates or fees.
  if (!advice && !budgetAdvice) {
    if (amountField.test(q) && (ownTrip || step && /多少|几[块元]|是什么/.test(q))) return "budget";
    if ((ownTrip || q.includes("我")) && (travelDates.test(q) || whichDates.test(q)
        && (whichPlace.test(q) || /行程|旅行|出行|往返|起止|旅程|哪几天|哪天(?:去|走|到|来|回)/.test(q)))) return "dates";
  }
  const guide = searchPassages(q, step)[0];
  if (guide && guide.kind !== "guide" && !(guide.id === "aftercare.status" && draftProgress)) return null;

  if (missingFiles.test(q)) return "missing-files";
  if (uploadedFiles.test(q)) return "uploads";
  if (draftProgress || /没填|未填|漏填|待填|还差哪些|还缺什么|还有哪些.{0,5}(要填|要改)|填(完|好)了|填到哪|做到哪|完成了哪些|下一步/.test(q)) return "progress";
  if (!ownTrip && !q.includes("我")) return null;
  if (whichPlace.test(q) || /保存的行程|填写的行程|计划去|(?:打算|准备|写的|填的)去哪/.test(q)) return "destinations";
  if (/赴澳目的|旅行目的|出行目的|来澳目的|旅游还是探亲|探亲还是旅游/.test(q)) return "purpose";
  return null;
}

function lookupText(question: string) {
  // Earlier versions used a different name for the same saved application.
  return question.normalize("NFKC").replace(/\s/gu, "").replaceAll("草稿", "VBER申请");
}

export function needsOpenDraft(question: string) {
  const q = lookupText(question);
  if (/(?:没有|还没|未|尚无|无)(?:有|建|创建|新建|建立|开始|填过|任何|自己的|过|一份)*(?:VBER)?申请/.test(q)) return false;
  const recorded = savedReference.test(q) || /(?:我|本人)的.{0,5}(?:日期|抵澳日|抵达日)/.test(q);
  if (!recorded) return false;
  if (/(?:退出|离开|关[闭掉]).{0,5}申请/.test(q)
      && /刚才|上次|那(?:个|笔|项)|(?:复述|重复|告诉我).{0,8}(?:金额|日期|城市|答案)/.test(q)) return true;
  if (savedTopic(q)) return true;
  if (publicInstructions.test(q) || /怎么|如何|能不能|支持|可以(?:保存|存储|输入|填写)|限制|规则|政策|含义|什么意思|代表什么/.test(q)) return false;
  // A user may point back to a private value before naming its field.
  return /(?:申请|我之前填的|我上次填的|我保存的).{0,18}(?:那个数|这个数|那项|那笔|那条|数字|数值|数额|金额|填了多少|写了什么|填了什么|存了什么|当时填的|之前填的|记录的内容)|(?:那个数|那笔金额|那项记录|那个值).{0,12}(?:申请|我保存的|我(?:之前|上次)填的)/.test(q);
}

function describeProgress(q: string, step: Step, draft: AssistantDraftSnapshot) {
  const namedStep = draft.steps.find(item => q.includes(STEP_LABELS[item.step]));
  const selectedStep = namedStep?.step ?? (/这一步|当前步骤|这步|本步骤/.test(q) ? step : undefined);
  const selected = draft.steps.filter(item => item.step === selectedStep);
  const steps = selected.length ? selected : draft.steps;
  const pending = steps.filter(item => item.pending.length);
  if (!pending.length) return `${steps.map(item => "「" + STEP_LABELS[item.step] + "」").join("、")}中的已保存答案都已通过申请的填写检查。可以继续核对证明材料和文书。`;
  return "按这份申请已保存的答案，以下项目需要填写或核对：\n" +
    pending.map(item => `「${STEP_LABELS[item.step]}」${item.pending.join("、")}`).join("\n");
}

export function answerSavedDraftQuestion(question: string, step: Step, draft: AssistantDraftSnapshot): string | null {
  return answerSavedDraftTurn(question, step, draft)?.text ?? null;
}

function tripNights(draft: AssistantDraftSnapshot) {
  if (!draft.arrival || !draft.departure) return null;
  // ISO civil dates are midnight UTC, so crossing a daylight-saving transition still counts each night once.
  const nights = (Date.parse(draft.departure) - Date.parse(draft.arrival)) / 86_400_000;
  return Number.isInteger(nights) && nights >= 0 ? nights : null;
}

function budgetTotal(funding: string) {
  const value = funding.normalize("NFKC").trim().replace(/(\d)\s+([千万])/gu, "$1$2");
  const amount = new RegExp(`(AUD|CNY|RMB|USD|A\\$|人民币|澳元|澳币|美元|￥|¥)?\\s*(${numberPattern})\\s*(澳元|澳币|人民币|美元|元|AUD|CNY|RMB|USD)?`, "giu");
  const numbers = [...value.matchAll(amount)];
  const labeledTotals = numbers.filter(item => /(?:总预算|总共|总计|合计|总费用|预计总花费|旅行预算|预算)(?:为|是|约|大约|共|约为|大概|人民币|澳元|澳币)?[\s:约]*$/i.test(value.slice(0, item.index)));
  const selected = labeledTotals.length === 1 ? labeledTotals[0] : numbers.length === 1 ? numbers[0] : null;
  if (!selected || /(?:\d|[一二三四五六七八九十万])\s*(?:至|到|[-–~～])\s*(?:\d|[一二三四五六七八九十万])/u.test(value)) return null;
  const [, prefix, valueText, suffix] = selected;
  const before = value.slice(0, selected.index).trim();
  const after = value.slice(selected.index + selected[0].length).trim();
  if (/[-−]|(?:每[晚天日人]|月薪|年薪|存款|收入|工资|余额)\s*[:约为]?$/.test(before)
      || /^(?:\/|每[天日夜晚人]|一[天晚人]|起|以[上下])/.test(after)) return null;
  if (!labeledTotals.length && ((!prefix && !suffix) || (before && !/^预计花费[:约为]*$/.test(before)))) return null;
  const number = valueText.replace(/,$/, "");
  if (number.includes(",") && !/^\d{1,3}(?:,\d{3})+(?:\.\d+)?[千万]?$/.test(number)) return null;
  const numeric = readNumber(number);
  if (!Number.isFinite(numeric) || numeric <= 0 || numeric > Number.MAX_SAFE_INTEGER) return null;
  const currency = (prefix || suffix || "").toUpperCase();
  const labels: Record<string, string> = { AUD: "澳元", "A$": "澳元", 澳币: "澳元", CNY: "人民币元", RMB: "人民币元", 人民币: "人民币元", USD: "美元" };
  return { amount: numeric, unit: labels[currency] ?? currency };
}

function describeCalculation(topic: DraftTopic, draft: AssistantDraftSnapshot) {
  const nights = tripNights(draft);
  if (nights === null) return "要计算这趟行程，请先在「赴澳安排」保存有效的抵澳和离澳日期。离澳日期应在抵澳当天或之后。";
  const days = nights + 1;
  if (topic === "duration") return `按已保存的行程，从 ${draft.arrival} 到 ${draft.departure}，含抵达和离开当天，共 ${days} 天、${nights} 晚。`;
  const nightly = topic === "nightly-budget";
  if (nightly && !nights) return "申请中的抵澳和离澳日期是同一天，共 1 天、0 晚。可以按天分摊预算。";
  const total = budgetTotal(draft.funding);
  if (!total) return "要算平均花费，请在「费用与回国安排」保存一个明确的总预算和币种，例如「总预算 4,000 澳元」。";
  const count = nightly ? nights : days;
  const unit = nightly ? "晚" : "天";
  const amount = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 });
  return `旅行总预算 ${amount.format(total.amount)}${total.unit} ÷ ${count} ${unit}，平均每${unit}约 ${amount.format(total.amount / count)}${total.unit}。${total.unit ? "" : "金额单位沿用申请记录。"}`;
}

export function answerSavedDraftTurn(question: string, step: Step, draft: AssistantDraftSnapshot, previous?: DraftTopic) {
  const q = lookupText(question);
  const clauses = q.split(/,(?!\d)|[、;。!?]|以及|另外|并且|顺便(?:看看|查下)?/u)
    .filter(clause => clause && !/^(?:根据|按(?:照)?|基于|结合|参考).+(?:申请|行程|预算|记录|日期|材料|安排|答案|信息|数据|情况)$/.test(clause));
  const tripPlaces = whichPlace.test(q);
  const tripMentioned = savedReference.test(q) || /我的|我们|本次|这趟|这次|我(?:计划|打算|安排)/.test(q)
    || tripPlaces && /旅行|行程|出行|往返|抵达|落脚|停留|起止|目的地/.test(q);
  if (clauses.length > 1 || whichPlace.test(q) && whichDates.test(q)) {
    const answers = new Map<DraftTopic, string>();
    let last = previous;
    let unmatched = false;
    for (const clause of clauses) {
      const implicitTravelDate = tripMentioned && tripPlaces && /^(?:是|那|大约|具体|我)?(?:什么时候|哪天|何时|几号)(?:过去|过去的|动身|出行|成行|呢|去|回|走)?$/.test(clause);
      const topic = implicitTravelDate ? "dates" : savedTopic(clause, step, last, tripMentioned);
      const place = whichPlace.exec(clause);
      const when = whichDates.exec(clause) ?? travelDates.exec(clause);
      let topics: DraftTopic[] = topic ? [topic] : [];
      // A single shared verb can ask for two separate fields, e.g. “列出申请的目的地和日期”.
      if ((topic === "dates" || topic === "destinations") && place && when
          && /和|及|跟|与|分别|还有|又|哪.+哪/.test(clause)) {
        topics = place.index < when.index ? ["destinations", "dates"] : ["dates", "destinations"];
      }
      if (topics.length) {
        for (const field of topics) {
          answers.set(field, describeSavedTopic(field, clause, step, draft));
          last = field;
        }
      } else if (!/^(?:请帮我看看|看看我的申请|按(?:这份)?申请|请问)$/.test(clause)) {
        unmatched = true;
      }
    }
    if (last && (answers.size > 1 || answers.size > 0 && unmatched)) {
      const parts = [...answers.values()];
      if (unmatched) parts.push("你还想查询申请中的哪一项，或了解哪条申请要求？可以单独问我。");
      return { topic: last, text: parts.join("\n\n") };
    }
  }
  const topic = savedTopic(q, step, previous);
  return topic ? { topic, text: describeSavedTopic(topic, q, step, draft) } : null;
}

function describeSavedTopic(topic: DraftTopic, q: string, step: Step, draft: AssistantDraftSnapshot): string {
  switch (topic) {
    case "duration":
    case "nightly-budget":
    case "daily-budget":
      return describeCalculation(topic, draft);
    case "expiry":
      return `当前 VBER 申请有效期至 ${draft.expires}（北京时间）。`;
    case "missing-files":
      return draft.categoriesWithoutFiles.length
        ? `以下 VBER 必填项仍需上传原件（original document）或选择“不适用”：${draft.categoriesWithoutFiles.join("、")}。递交时请核对自己 ImmiAccount 里要求的材料。`
        : "VBER 必填项均已上传原件（original document）或标记为不适用。请在自己的 ImmiAccount 核对递交要求。";
    case "uploads": {
      if (!draft.uploads.length) return "这份申请还没有已上传的文件。你可以在「证明材料（supporting documents）」按类别添加原件（original document）和英文译本（English translation）。";
      const total = draft.uploads.reduce((sum, group) => sum + group.count, 0);
      return `这份申请已上传 ${total} 份文件：${draft.uploads.map(group => `${group.title} ${group.count} 份`).join("、")}。可以在「证明材料（supporting documents）」查看文件名。`;
    }
    case "progress":
      return describeProgress(q, step, draft);
    case "dates":
      return `申请中的抵澳日期：${draft.arrival || "尚未填写"}。离澳日期：${draft.departure || "尚未填写"}。可以在「赴澳安排」核对。`;
    case "destinations":
      return draft.destinations ? `申请中保存的目的地是：${draft.destinations}` : "这份申请还没有选择目的地。可以到「赴澳安排」补充。";
    case "purpose":
      return draft.purpose ? `这份申请保存的赴澳目的是「${draft.purpose}」。` : "这份申请还没有选择赴澳目的。可以到「赴澳安排」填写。";
    case "payer":
      return draft.payer ? `这份申请的旅行付费方式是「${draft.payer}」。` : "这份申请还没有填写由谁支付旅行费用。可以到「费用与回国安排」选择。";
    case "budget":
      return draft.funding ? `申请中保存的旅行预算和资金来源是：${draft.funding}` : "这份申请还没有填写预计花费和资金来源。可以到「费用与回国安排」补充。";
  }
}

export function answerRequestedDraftTools(names: readonly string[], question: string, step: Step, draft: AssistantDraftSnapshot) {
  if (!Array.isArray(names) || !names.length || names.length > 3 || new Set(names).size !== names.length) return null;
  const valid = names.filter((name): name is DraftTopic => draftToolNames.some(allowed => allowed === name));
  if (valid.length !== names.length) return null;
  return { topic: valid[valid.length - 1], text: valid.map(topic => describeSavedTopic(topic, question, step, draft)).join("\n\n") };
}
