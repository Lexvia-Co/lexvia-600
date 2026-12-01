import type { ReviewedPassage } from "./assistant-library";
import type { Step } from "./model";

// Shared concepts bridge conversational wording and the vocabulary used by the official guidance.
const concepts: [string, RegExp][] = [
  ["资金", /资金|流水|对账单|账单|存款|经济能力|收入|钱够花|bank.?statement/iu],
  ["资助", /资助|赞助|招待|承担开销|父母出钱|帮我出钱|替我出钱|包吃住|替我付/iu],
  ["翻译", /翻译|译本|译文|只有汉字|全是汉字|(?:材料|证明|文件|原件).{0,7}(?:是中文|只有中文)|译成|翻成|两种语言|中文版本|英文版本|英文版|非英文|(?:材料|文件|附件|原件|证明|资料|户口本|结婚证).{0,7}(?:中文|汉语)|(?:中文|汉语).{0,6}(?:材料|文件|附件|原件|证明|资料)|translation/iu],
  ["译者", /译员|译者|翻译社|翻译公司|有资质|认证翻译|naati/iu],
  ["回国", /返岗|准假|返校|回学校|在读|回国|回来上班|回单位|工作单位放假|按期离澳/iu],
  ["行程", /行程|游览|景点|旅游路线|旅行计划|玩哪|游玩安排|路线怎么排/iu],
  ["日期", /抵澳|离澳|出发日期|抵达日期|到达日期|返程日期|回程日期|旅行日期|往返日期/iu],
  ["历史", /旅行史|出国史|出入境|过往旅行|以前去过|旧护照出入|去过哪些国家/iu],
  ["邀请", /邀请信|邀请函|邀约信|邀请人|家人邀请|朋友邀请|亲戚邀请/iu],
  ["扫描", /扫描|拍照|照片很糊|模糊|清晰度|黑白|彩印|灰度|合成一个文件/iu],
  ["机票", /机票|订票|航班预订|出票|买票|不可退|预订航班/iu],
  ["期限", /审理时间|处理周期|(?:申请|签证|办理|递交).{0,14}(?:等|要等|得等)(?:多久|几周|几天|多长时间)|多久出结果|一般多久|平均等|多久才能批|大概几天/iu],
  ["费用", /申请费|签证费|递交费|提交费|收费标准|受理费|交费金额|官方收费|办签证花多少|交多少钱/iu],
  ["工作", /打工|兼职|零工|打短工|赚钱|受雇|工作许可/iu],
  ["生物", /指纹|指模|生物识别|生物信息|biometrics/iu],
  ["健康", /体检|健康检查|体格检查|身体检查|医院.{0,3}检查|健康评估|health examination/iu],
  ["更正", /更正|填错|写错|打错|提交后发现.{0,6}错|incorrect answer/iu],
  ["护照更新", /新护照|换.{0,3}护照|护照.{0,3}换|护照号.{0,3}变/iu],
  ["递交", /递交入口|在线提交|在哪里提交|在哪儿交|去哪里提交|怎么正式交|在哪个网站.{0,6}交/iu],
  ["获签条件", /vevo|获签条件|签证条件|停留期限|最后入境/iu],
  ["家庭组", /全家一起|家庭团|(?:申请|递交|移民局).{0,9}(?:同行|结伴)|(?:同行|结伴).{0,9}(?:申请|递交|关联)|我们一家.{0,6}一起|组团|group id/iu],
  ["商务活动", /商务|商业访问|商业活动|展会|商贸|会议报名|business visitor/iu],
  ["儿童", /孩子|小朋友|小孩|儿童|未成年|监护人/iu],
  ["失效", /申请.{0,6}保留|放多久|失效|过期|三十天|30天/iu],
  ["求助", /(?:获签|过签|下签|获批|批准|成功)(?:的)?(?:机会|几率|概率)|(?:(?:保证|确保|担保|保障|包|一定|肯定|百分百|百分之百|百分百能).{0,8}(?:过签|下签|获签|获批|批签|签证获准|被批准|批下来|能通过|通过审核)|(?:一定|肯定|保证).{0,5}(?:能过|会批))|胜算|包签|包下签|拒签风险|移民律师|注册移民代理/iu],
  ["审批状态", /(?:查|看|了解).{0,9}(?:有没有|是否|已经|有没).{0,2}(?:获批|批准|下签|出结果)|(?:有没有|是否已经)(?:获批|下签|出结果)|批没批|(?:签发|批下来|批了?|批准|通过|下签|获签|审完|有结果)(?:了)?(?:没有|没啊|没呢|没$)|(?:已提交|递交|交了).{0,16}(?:是否批准|批没批|过了没|进展如何)/iu],
  ["材料概览", /(?:材料|资料|文件).{0,7}(?:有哪|都要|要哪些|要什么)|(?:要准备|准备哪些|准备什么).{0,3}(?:材料|资料|文件)/iu],
];
const conceptsFor: Record<string, string[]> = {
  "evidence.bank-statements": ["资金"], "evidence.bank-translation": ["资金", "翻译"],
  "evidence.sponsor": ["资助"], "evidence.translations": ["翻译"], "evidence.translator": ["译者"],
  "evidence.return": ["回国"], "visit.itinerary": ["行程"], "visit.history": ["历史"], "visit.dates": ["日期"],
  "templates.invitation": ["邀请"], "evidence.scans": ["扫描"], "visit.tickets": ["机票"],
  "current.processing": ["期限"], "current.fees": ["费用"], "visit.permissions": ["工作"],
  "aftercare.biometrics": ["生物"], "aftercare.health": ["健康"], "aftercare.correction": ["更正"],
  "aftercare.passport": ["护照更新"], "review.handoff": ["递交"], "aftercare.vevo": ["获签条件"],
  "visit.business": ["商务活动"], "general.group": ["家庭组"], "general.children": ["儿童"], "workspace.retention": ["失效"],
  "assistance.personal": ["求助"], "aftercare.status": ["审批状态"], "general.materials": ["材料概览"],
};
const segmenter = new Intl.Segmenter("zh", { granularity: "word" });
const noise = new Set(["是否", "这个", "一个", "什么", "哪些", "情况", "申请", "签证", "需要", "可以", "怎么", "如何", "澳洲", "澳大利亚", "准备", "提供", "应该", "能否", "知道", "进行", "帮助", "办理", "问题", "材料", "填写", "文件", "信息", "朋友", "如果", "一下", "请问", "地方", "这里", "自己", "当前", "时候", "之后", "时候", "哪里", "要求", "旅游", "是否", "说明", "注意", "有关", "查看"]);
const normalized = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[\s\p{P}]+/gu, "");
function terms(s: string) {
  return new Set([...segmenter.segment(s.normalize("NFKC").toLowerCase())].filter(token => token.isWordLike
    && token.segment.length >= 2 && !noise.has(token.segment)).map(token => token.segment));
}

export function buildPassageSearch(passages: readonly ReviewedPassage[]) {
  const frequency = new Map<string, number>();
  const index = passages.map(passage => {
    const tokens = terms([passage.question, passage.sourceSection, passage.keywords.join(" "), passage.answer].join(" "));
    for (const token of tokens) frequency.set(token, (frequency.get(token) ?? 0) + 1);
    return { passage, keywords: passage.keywords.map(normalized), tokens, title: terms(passage.question),
      concepts: conceptsFor[passage.id] ?? [], titleString: normalized(passage.question) };
  });

  return (question: string, step?: Step, previousPassageIds: readonly string[] = []): ReviewedPassage[] => {
    const query = normalized(question);
    if (!query) return question.trim() ? [] : passages.filter(p => step ? p.step === step : p.id.startsWith("general."));
    const queryTerms = terms(question);
    const intents = new Set(concepts.filter(([, pattern]) => pattern.test(query)).map(([id]) => id));
    const declinesAdvice = /(?:不(?:需要|用|要|想)|无需|不求).{0,5}(?:预测|判断|保证|承诺|建议|分析|注册移民代理|移民律师)/u.test(query);
    const declinesStatus = /(?:不(?:需要|用|要|想)|不是问|无需).{0,6}(?:申请进度|审批进度|签证状态|审理状态|获批了没|批了没)/u.test(query);
    const recent = previousPassageIds.at(-1);
    const follows = /^(那|如果|这些|这种|他们|这个|它|还|然后|刚才|同样|前面|上面)/u.test(query);
    const scored = index.map(doc => {
      const p = doc.passage;
      const exact = doc.keywords.reduce((best, phrase) => query.includes(phrase) ? Math.max(best, phrase.length) : best, 0);
      let semantic = 0;
      for (const token of queryTerms) {
        if (!doc.tokens.has(token)) continue;
        const idf = Math.log((1 + passages.length) / (frequency.get(token)! + 0.5));
        semantic += idf * (doc.title.has(token) ? 1.7 : 1);
      }
      const matchConcepts = doc.concepts.filter(c => intents.has(c)).length;
      const conceptScore = matchConcepts === doc.concepts.length ? matchConcepts * 8 : 0;
      // A single common word isn't sufficient evidence to return a legal or factual answer.
      let score = Math.max(0, semantic - 3.3) + conceptScore;
      if (exact) score += 11 + exact;
      if (doc.titleString === query) score += 35;
      else if (query.length > 2 && doc.titleString.includes(query)) score += query.length;
      if (p.kind !== "guide" && !exact && !conceptScore) score = 0;
      if (p.id === "aftercare.correction" && !/递交|提交|正式|ImmiAccount|交完|交了|交上去/i.test(query)) score /= 3;
      if (p.kind === "referral" && (exact || conceptScore)) score = declinesAdvice ? 0 : score + 150;
      if (p.kind === "status" && (exact || conceptScore)) score = declinesStatus ? 0 : score + 75;
      if (p.id === "evidence.bank-translation" && intents.has("资金") && intents.has("翻译")) score += 50;
      if (p.id === "general.start" || p.id === "general.materials") score = Math.min(score, 13 + score / 100);
      if (p.id === "general.materials" && /什么|哪些|清单/.test(query) && /材料|资料|文件/.test(query) && score) score += 0.5;
      if (p.id === recent && follows && (score > 0 || query.length <= 19)) score += 8;
      if (score > 0 && step === p.step) score += 0.25;
      return { passage: p, score };
    }).filter(x => x.score >= 2.3).sort((a, b) => b.score - a.score);
    const strongest = scored[0]?.score ?? 0;
    return scored.filter(x => x.score >= Math.min(10, strongest * 0.45)).map(x => x.passage);
  };
}
