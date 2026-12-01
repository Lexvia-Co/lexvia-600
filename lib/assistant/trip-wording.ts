import { readNumber } from "./quantity";

const places: Record<string, string> = {
  澳大利亚: "Australia", 澳洲: "Australia", 悉尼: "Sydney", 墨尔本: "Melbourne",
  布里斯班: "Brisbane", 珀斯: "Perth", 阿德莱德: "Adelaide", 堪培拉: "Canberra",
  黄金海岸: "the Gold Coast", 凯恩斯: "Cairns", 达尔文: "Darwin", 霍巴特: "Hobart",
};
const relatives: Record<string, string> = {
  姐姐: "older sister", 妹妹: "younger sister", 哥哥: "older brother", 弟弟: "younger brother",
  父母: "parents", 母亲: "mother", 妈妈: "mother", 父亲: "father", 爸爸: "father",
  女儿: "daughter", 儿子: "son", 家人: "family",
};
const activities: Record<string, string> = {
  商务会议: "a business meeting", 行业会议: "an industry conference", 会议: "a meeting",
  展会: "a trade fair", 贸易展: "a trade fair", 研讨会: "a seminar",
};
const payers: Record<string, string> = {
  我: "I", 我自己: "I", 我们: "We", 我们自己: "We", 我的父母: "My parents", 我们的父母: "Our parents",
  我的母亲: "My mother", 我的父亲: "My father", 我的雇主: "My employer", 我的公司: "My company",
  我们的公司: "Our company", 邀请人: "The host", 主办方: "The organiser",
};
const expenses: Record<string, string> = {
  机票: "the airfare", 往返机票: "the round-trip airfare", 住宿: "accommodation", 交通: "transport",
  餐饮: "meals", 旅行费用: "the travel expenses", 全部旅行费用: "all the travel expenses", 旅费: "the travel expenses",
};

function lookup(table: Record<string, string>, word: string) {
  return Object.hasOwn(table, word) ? table[word] : undefined;
}

function statementToTranslate(request: string) {
  const text = request.normalize("NFKC").trim().replace(/[。？！?!]$/u, "");
  const quoted = /“([^“”]+)”|「([^「」]+)」|"([^"]+)"/u.exec(text);
  if (!quoted) return /^(?:请|请帮我|帮我)?(?:翻译|译|翻)(?:为|成)(?:自然的)?英(?:语|文)\s*:\s*(.+)$/u.exec(text)?.[1]
    ?? /^(?:请帮我|帮我|请)?(?:把|将)(.+?)(?:翻译|翻|译)成(?:自然的)?英(?:语|文)$/u.exec(text)?.[1];
  // Recognise the whole instruction as well as the whole quoted statement.
  const command = text.replace(quoted[0], "□").replace(/[\s,，:]/gu, "");
  const direction = /^(?:换个话题|另外)?(?:请帮我|帮我|请)?(?:(?:(?:把|将)?□(?:翻译|译|翻|写)(?:为|成)|翻译□(?:为|成))(?:自然的)?英(?:语|文)|□用英(?:语|文)怎么说)$/u;
  return direction.test(command) ? quoted[1] ?? quoted[2] ?? quoted[3] : undefined;
}

function fundingSentence(clause: string): string | null {
  const passive = /^(.+?)由(.+?)(?:来|负责)?(?:承担|支付|负担)$/u.exec(clause);
  const active = /^(.+?)(?:将会|将|会|负责)?(?:承担|支付|负担)(.+)$/u.exec(clause);
  if (!passive && !active) return null;
  const who = lookup(payers, passive ? passive[2] : active![1]);
  const items = (passive ? passive[1] : active![2]).split(/[和及、]/u).map(item =>
    lookup(expenses, item) ?? lookup(expenses, item.replace(/(?:费用|费)$/u, "")));
  if (!who || !items.every((item): item is string => !!item)) return null;
  return `${who} will cover ${new Intl.ListFormat("en", { type: "conjunction" }).format(items)}.`;
}

function tripSentence(clause: string) {
  const trip = /^(我们|我)(将会|将|会|打算|计划|准备)?(?:在|到|去|赴)(.+?)(探望|看望|探访|参加|出席)(我们的|我的|自己的)?(.+)$/u.exec(clause);
  if (!trip) return null;
  const [, who, intent, place, verb, possessive, object] = trip;
  const destination = lookup(places, place);
  if (!destination) return null;
  const subject = who === "我" ? "I" : "We";
  const plans = /打算|计划|准备/u.test(intent ?? "") ? "plan to" : "will";
  let activity: string;
  if (verb === "参加" || verb === "出席") {
    const event = lookup(activities, object);
    if (possessive || !event) return null;
    activity = "attend " + event;
  } else {
    const relative = lookup(relatives, object);
    if (!relative) return null;
    const owner = possessive === "我的" || (possessive !== "我们的" && who === "我") ? "my" : "our";
    activity = `visit ${owner} ${relative}`;
  }
  const verbPhrase = intent ? `${plans} ${activity}`
    : `${subject === "I" ? "am" : "are"} ${activity.replace(/^(attend|visit)/u, "$1ing")}`;
  return { subject, plans: intent ? plans : undefined, sentence: `${subject} ${verbPhrase} in ${destination}.` };
}

export function translateTripStatement(request: string): string | null {
  const text = statementToTranslate(request);
  if (!text) return null;
  const clauses = text.trim().replace(/[。.]$/u, "").split(/[，,。；;]/u);
  const sentences: string[] = [];
  let traveller: string | undefined;
  let plans: string | undefined;
  for (const raw of clauses) {
    const clause = raw.trim();
    const trip = tripSentence(clause);
    if (trip) {
      sentences.push(trip.sentence);
      traveller = trip.subject;
      plans = trip.plans;
      continue;
    }
    const funding = fundingSentence(clause);
    if (funding) {
      sentences.push(funding);
      traveller = undefined;
      plans = undefined;
      continue;
    }
    const stay = /^(我们|我)?(共计|一共|共)?(?:停留|逗留|住)([1-9]\d{0,2}|[一二两三四五六七八九]?十[一二三四五六七八九]?|[一二两三四五六七八九])(晚|天|周)$/u.exec(clause);
    if (!stay || (!stay[1] && !traveller)) return null;
    if (stay[1]) {
      traveller = stay[1] === "我们" ? "We" : "I";
      plans = undefined;
    }
    const count = readNumber(stay[3]);
    const unit = stay[4] === "晚" ? "night" : stay[4] === "天" ? "day" : "week";
    const verb = plans ? plans + " stay" : traveller === "We" ? "are staying" : "am staying";
    sentences.push(`${traveller} ${verb} for ${count} ${unit}${count === 1 ? "" : "s"}${stay[2] ? " in total" : ""}.`);
  }
  return sentences.join(" ");
}
