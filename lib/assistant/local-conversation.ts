import { numberPattern, readNumber } from "./quantity";
import { translateTripStatement } from "./trip-wording";
export { numberPattern, readNumber } from "./quantity";

// These tasks work without a provider. Only user-stated facts can fill a letter.
export type PublicTurn = { question: string; answer: string };
type LocalAnswer = { kind: "calculation" | "letter" | "checklist" | "itinerary" | "translation"; text: string; passageIds: string[] };

const money = new RegExp(`(${numberPattern})\\s*(澳元|澳币|澳幣|人民币|美元|AUD|CNY|RMB|USD)`, "gi");
const duration = new RegExp(`(${numberPattern})\\s*个?(星期|周|週|晚上?|夜|天|日)`, "g");

export function suggestItinerary(question: string): string | null {
  if (!/(?:帮|想|请|给|怎么|怎样|如何|能否|可以).{0,22}(?:安排|规划|行程单|行程建议)|(?:行程|路线).{0,4}(?:怎么|怎样|如何)排|怎么(?:玩|游览)/u.test(question)) return null;
  if (/证明|签证|要求|材料|递交|翻译|英文|实际预订|预算|费用|航班号|酒店名|体检|生物识别/u.test(question)) return null;
  const cities = [...new Set(question.match(/悉尼|墨尔本|布里斯班|珀斯|阿德莱德|堪培拉|黄金海岸|凯恩斯|达尔文|霍巴特/gu) ?? [])];
  const spans = [...question.matchAll(duration)];
  if (!cities.length || spans.length !== 1 || /晚|夜/.test(spans[0][2])) return null;
  const days = readNumber(spans[0][1]) * (/周|週|星期/.test(spans[0][2]) ? 7 : 1);
  if (!Number.isSafeInteger(days) || days < 1) return null;
  const business = /商业|商务|参会|展会|会议|洽谈/u.test(question);
  const family = /探亲|探望|探访亲友/u.test(question);
  const rest = /宽松|轻松|长辈|老人|孩子|休息|慢慢/u.test(question);
  const activity = business ? "按实际预约安排会议或展会，给会场之间的交通留出时间"
    : family ? "和亲友约好见面时间，在住处附近一起用餐或散步"
    : "选一个想去的街区，上午步行游览，午餐后在附近休息";
  const first = `第 1 天 · ${cities[0]}：${activity}。`;
  const plan = [first];
  if (days > 2) {
    const range = days === 3 ? "第 2 天" : `第 2 至 ${days - 1} 天`;
    plan.push(`${range} · ${business ? "按活动日程安排商务拜访，记录每天的地点和联系人" : family ? "和亲友商量当天的活动，并记下住宿地点" : "每天选一处主要景点，把同一区域的其他活动排在一起"}。`);
  }
  if (days > 1) plan.push(`第 ${days} 天 · ${cities.at(-1)}：上午可在住处附近活动，按实际返程时间安排取行李和交通。`);
  if (rest) plan.push("每天午后留一段休息时间，其他活动可按同行人的体力调整。");
  return `${cities.join("、")}${days} 天行程示例\n\n${plan.join("\n")}\n\n填写申请时，请用自己的实际计划替换示例。`;
}

function lastQuantity(text: string, pattern: RegExp) {
  const hit = [...text.matchAll(pattern)].at(-1);
  return hit && { value: readNumber(hit[1]), unit: hit[2] };
}

function currencyLabel(unit: string) {
  if (/^(澳|AUD)/i.test(unit)) return "澳元";
  if (/^(美|USD)/i.test(unit)) return "美元";
  return "元人民币";
}

function remainingTripBudget(question: string) {
  if (!/还剩|余额|余下|剩多少|剩下|差多少|超支|结余/.test(question)) return null;
  const daily = /每天|每日/.exec(question);
  if (!daily || /机票|一次|每周|每人|每晚|另外|额外|折扣|税|换算|汇率|不含|不包括|或者/.test(question)) return null;
  const budgetPart = question.slice(0, daily.index);
  const expensesPart = question.slice(daily.index);
  const budget = [...budgetPart.matchAll(money)];
  const span = [...question.matchAll(duration)];
  const expenses = [...expensesPart.matchAll(money)];
  if (!/预算|准备|预留|留了|一共|总共|总额/.test(budgetPart) || budget.length !== 1 || span.length !== 1 || !expenses.length) return null;
  if (/合计|总计|小计|\d|[二两三四五六七八九十百千万]/.test(expensesPart.replace(money, ""))) return null;
  if (!/天|日/.test(span[0][2]) || /[-−]/.test(question)) return null;
  const days = readNumber(span[0][1]);
  const currency = currencyLabel(budget[0][2]);
  if (!Number.isSafeInteger(days) || days < 1 || expenses.some(item => currencyLabel(item[2]) !== currency)) return null;
  const dailyTotal = expenses.reduce((sum, item) => sum + readNumber(item[1]), 0);
  const cost = dailyTotal * days;
  const balance = Math.round((readNumber(budget[0][1]) - cost) * 100) / 100;
  if (![cost, balance].every(value => Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER)) return null;
  return `每天合计 ${displayNumber.format(dailyTotal)} ${currency}，${days} 天共需 ${displayNumber.format(cost)} ${currency}。按 ${displayNumber.format(readNumber(budget[0][1]))} ${currency}的预算，${balance < 0 ? "还差" : "剩余"} ${displayNumber.format(Math.abs(balance))} ${currency}。`;
}

function calculations(question: string, history: readonly PublicTurn[]): string | null {
  const remaining = remainingTripBudget(question);
  if (remaining) return remaining;
  const arithmetic = question.trim().match(/^(?:请帮我|帮我|请)?(?:简单)?(?:算一下|算算|计算)?[\s:]*(-?\d+(?:\.\d+)?)\s*([+＋\-×*÷/])\s*(-?\d+(?:\.\d+)?)\s*(?:等于多少|是多少|是多少呢|等于|=)?[？?。]?$/);
  if (arithmetic) {
    const [, a, op, b] = arithmetic;
    const x = Number(a), y = Number(b);
    if ("/÷".includes(op) && y === 0) return "除数为零，无法计算。";
    const result = "+＋".includes(op) ? x + y : op === "-" ? x - y : "*×".includes(op) ? x * y : x / y;
    return Number.isFinite(result) ? `${x} ${op} ${y} = ${displayNumber.format(result)}` : null;
  }
  const rate = /(?:每(?:个)?|一)(晚|夜|天|日)(?:上)?(?:的)?(?:合|是|要|约|大约|平均|费用|房价|价钱|花费|成本|预算|得|要花|花|算|有|能用)*\s*(?:多少|几[元块])/;
  if (!rate.test(question) && !/(?:平均|平摊|均摊|分摊|折合).*(?:多少|每[晚夜天日])|每[晚夜天日].*(?:预算|花费|费用|成本)/.test(question)) return null;
  // Leave multi-person allocations and currency conversions to the conversational model.
  if (/汇率|换算|换成(?:澳元|美元|人民币|AUD|USD|CNY)|兑换|每人|人均|涨|税|折扣|还剩|余额/.test(question)) return null;
  // A rate such as "一晚合多少" supplies the divisor unit, not a one-night trip length.
  const statedFacts = question.replace(rate, "");
  const combined = [...history.slice(-3).map(turn => turn.question.replace(rate, "")), statedFacts].join("\n");
  if ([...statedFacts.matchAll(money)].length > 1 || [...statedFacts.matchAll(duration)].length > 1) return null;
  if (/[-−]\s*\d/.test(combined)) return null;
  const amount = lastQuantity(combined, money);
  const span = lastQuantity(combined, duration);
  if (!amount || !span || !Number.isFinite(amount.value) || !Number.isSafeInteger(span.value) || span.value <= 0) return null;
  const count = /周|週|星期/.test(span.unit) ? span.value * 7 : span.value;
  const unit = /晚|夜/.test(span.unit) ? "晚" : "天";
  const requestedUnit = question.match(rate) ?? question.match(/每([晚夜天日])/);
  if (requestedUnit && ((unit === "晚") !== /晚|夜/.test(requestedUnit[1]))) {
    return unit === "晚" ? "要算每天的预算，请告诉我总共按几天计算，包括抵达和离开当天吗？"
      : "要算每晚的预算，请告诉我实际住宿几晚。";
  }
  const currency = currencyLabel(amount.unit);
  return `按 ${count} ${unit}平摊，${displayNumber.format(amount.value)} ${currency} ÷ ${count} = 每${unit}约 ${displayNumber.format(amount.value / count)} ${currency}。`;
}
const displayNumber = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 });

function visitFacts(text: string) {
  const invitingMother = /我(?:的)?(?:妈妈?|母亲)|(?:邀请|写给|发给|给).{0,9}(?:母亲|妈妈)|(?:母亲|妈妈).{0,8}(?:来看我|住我家)/.test(text);
  const visitingDaughter = /(?:探望|看望|去看|探访|去找|住在|探亲).{0,8}女儿/.test(text);
  const motherVisitsChild = /(?:妈妈|母亲).{0,12}(?:探望|看望|去看|看)(?:望)?(?:女儿|儿子)/.test(text);
  const mother = invitingMother || motherVisitsChild || (visitingDaughter && /我是.{0,4}(?:妈妈|母亲)/.test(text));
  const ticket = "(?:往返)?机票";
  const pay = "(?:(?:来|会|负责|自己|本人)?(?:出|买|付|承担|支付|负担))";
  const paysFare = (who: string, whose: string) =>
    new RegExp(who + pay + "(?:" + whose + ")?(?:的)?" + ticket
      + "|" + ticket + "(?:钱|费用)?(?:由)?" + who + pay).test(text);
  const hostPaysAirfare = (invitingMother && paysFare("我", "她|妈妈|我妈")) ||
    (visitingDaughter && paysFare("(?:她|女儿)", "我"));
  const applicantPaysAirfare = (visitingDaughter && paysFare("我", "我")) || (mother && paysFare("(?:妈妈|母亲)", "她|自己"));
  const staysWithHost = text.split(/[，,。；;、\s]/u).some(clause => !/不住|没住|不会住|不提供|不打算住/.test(clause)
    && /(?:住在?|借住)(?:我|她|女儿|儿子)家|(?:我|她|女儿)(?:会)?提供(?:住处|住宿)/.test(clause));
  return { mother, visitingDaughter, hostPaysAirfare, applicantPaysAirfare, staysWithHost };
}

function invitation(text: string, compact: boolean): string {
  const f = visitFacts(text);
  const span = lastQuantity(text, duration);
  const length = span ? ` for ${span.value} ${/周|週|星期/.test(span.unit) ? "week" : /晚|夜/.test(span.unit) ? "night" : "day"}${span.value === 1 ? "" : "s"}` : "";
  const relationship = f.mother ? "my mother" : f.visitingDaughter ? "my parent" : "[relationship to me]";
  if (compact) {
    const stay = f.staysWithHost ? "with me at [address in Australia]" : "at [accommodation]";
    const cost = f.hostPaysAirfare ? "I will pay for the airfare" : f.applicantPaysAirfare ? "My guest will pay for their airfare" : "[Payer] will cover the airfare";
    return `I invite ${relationship}, [visitor’s full name], to visit me in Australia${length}. My guest will stay ${stay} from [arrival date] to [departure date]. ${cost}, and [payer] will cover the remaining expenses.`;
  }
  const lines = [
    "[Date]",
    "Dear Visa Officer,",
    `I am writing to invite ${relationship}, [visitor’s full name], to visit me in Australia${length}, from [arrival date] to [departure date]. ${f.mother || f.visitingDaughter ? "The purpose of the visit is to spend time together as a family." : "[Describe the purpose of the visit.]"}`,
    f.staysWithHost ? "My guest will stay with me at [address in Australia]." : "During the visit, my guest will stay at [accommodation arrangements].",
    f.hostPaysAirfare ? "I will pay for my guest’s airfare. [Describe who will cover the other expenses.]" :
      f.applicantPaysAirfare ? "My guest will pay for their own airfare. [Describe who will cover the other expenses.]" : "[Explain who will pay for the flights, accommodation and living expenses.]",
    "Yours sincerely,\n[Host’s full name]\n[Contact details]",
  ];
  return lines.join("\n\n");
}

// Content basis: Home Affairs, Applying for a visitor visa, reviewed 2026-11-30.
// The passage IDs link the rendered answer to the relevant sections of the official source.
export function answerLocalPreparationQuestion(question: string, history: readonly PublicTurn[] = []): LocalAnswer | null {
  const current = question.normalize("NFKC").trim();
  const english = translateTripStatement(current);
  if (english) return { kind: "translation", text: english, passageIds: [] };
  const result = calculations(current, history);
  if (result) return { kind: "calculation", text: result, passageIds: [] };
  const itinerary = suggestItinerary(current);
  if (itinerary) return { kind: "itinerary", text: itinerary, passageIds: [] };
  const past = history.slice(-4).map(turn => turn.question.normalize("NFKC")).join("\n");
  const facts = [past, current].join("\n");
  const compact = /缩短|简短|精简|改短|短一点|短一些|压缩|三(?:个)?(?:英文)?句/.test(current);
  const writing = compact || /写|起草|草拟|生成|拟一|写成英文|英文版|改成英文/.test(current);
  const wantsLetter = /邀请[信函]/.test(current) || ((compact || /把上|刚才|上一|上面|那封/.test(current)) && /邀请[信函]/.test(past));
  if (writing && wantsLetter && !/怎么写|如何写|写什么|写哪些|需要写/.test(current)) {
    return { kind: "letter", text: invitation(facts, compact), passageIds: ["templates.invitation"] };
  }
  const family = /退休|我妈|母亲|妈妈|女儿|父亲|爸爸|探亲|看望亲友/.test(facts);
  if (!family || !/(?:准备|整理|提供|清单|证明).*(?:什么|哪些|几样|材料)|(?:什么|哪些).*(?:证明|材料)|列.{0,6}清单|材料清单|材料.{0,3}(?:怎样|怎么|如何)准备/.test(current)) return null;
  if (/拒签|获签|过签率|能过吗|隐瞒|造假/.test(current)) return null;
  const f = visitFacts(facts);
  const visitor = ["写明探访目的、预计行程和停留时间，并整理能说明旅行费用和回国安排的材料。"];
  if (/退休/.test(facts)) visitor.push("如果有养老金流水，可以用来说明退休后的收入情况。");
  const host = ["在邀请信中说明双方关系、探访时间和住宿安排。"];
  if (f.staysWithHost) host.push("既然访客会住在邀请人家里，可以把实际住址和预计入住日期写进信里。");
  if (f.hostPaysAirfare) host.push("写明机票由邀请人承担，并附上能说明这项支持的材料，例如近期银行对账单。");
  else if (f.applicantPaysAirfare) visitor.push("机票由访客自己承担，可以准备相应的资金证明。");
  return { kind: "checklist", text: `访客准备：${visitor.join("")}\n\n邀请人准备：${host.join("")}\n\n递交前，请核对访客自己的 ImmiAccount 文件清单。`,
    passageIds: ["general.materials", "templates.invitation", "evidence.bank-statements"] };
}
