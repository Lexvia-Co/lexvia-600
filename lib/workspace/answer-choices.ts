type Labels = readonly [mandarin: string, english: string];
export type ChoiceList = Readonly<Record<string, Labels>>;

// ISO 3166-1 alpha-2 values. Keep a manual-entry option for other passport wordings.
const regions = (
  "CN AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ " +
  "CA CC CD CF CG CH CI CK CL CM CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR " +
  "GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT " +
  "JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN " +
  "MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT " +
  "PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL " +
  "TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW"
).split(" ");
const chineseNames = new Intl.DisplayNames(["zh-CN"], { type: "region" });
const englishNames = new Intl.DisplayNames(["en"], { type: "region" });
const countries: ChoiceList = Object.fromEntries(regions.map(code =>
  [code, [chineseNames.of(code)!, englishNames.of(code)!]]));
const other = ["其他", "Other"] as const;

export const multiChoices = {
  cities: {
    sydney: ["悉尼", "Sydney"], melbourne: ["墨尔本", "Melbourne"], brisbane: ["布里斯班", "Brisbane"],
    perth: ["珀斯", "Perth"], adelaide: ["阿德莱德", "Adelaide"], hobart: ["霍巴特", "Hobart"],
  },
  activities: { culture: ["文化", "Culture"], food: ["美食", "Food"], scenery: ["风景", "Scenery"] },
  stays: { friend: ["朋友家", "Staying with friends"], hotel: ["酒店", "Hotel"] },
  fundingSources: {
    savings: ["个人储蓄", "Personal savings"], salary: ["工资收入", "Salary"], pension: ["退休金", "Pension"],
    family: ["亲友资助", "Support from family or friends"], employer: ["单位资助", "Employer funding"], other,
  },
  returnPlans: {
    work: ["回去工作", "Return to work"], study: ["继续学业", "Continue studies"],
    family: ["照顾家人", "Care for family"], home: ["回家生活", "Return home"], other,
  },
} as const satisfies Record<string, ChoiceList>;

export const singleChoices = {
  purpose: { holiday: ["自由行", "Holiday"], visit: ["探亲", "Visiting family or friends"], business: ["商业", "Business visit"] },
  payer: { self: ["我自己", "The applicant"], host: ["邀请我去澳大利亚的人", "The host"],
    other: ["其他人", "Another person"], shared: ["几个人一起付", "Shared costs"] },
  visaRefusal: { yes: ["是", "Yes"], no: ["否", "No"] },
  employmentStatus: { employed: ["在职", "Employed"], selfEmployed: ["自雇", "Self-employed"],
    student: ["在读", "Student"], retired: ["已退休", "Retired"], unemployed: ["未就业", "Unemployed"], other },
  relationshipType: { parent: ["父母", "Parent"], child: ["子女", "Child"], partner: ["配偶或伴侣", "Spouse or partner"],
    relative: ["其他亲属", "Other relative"], friend: ["朋友", "Friend"], other },
  citizenshipCountry: { ...countries, stateless: ["无国籍", "Stateless"], other },
  residenceCountry: { ...countries, other },
  fundingCurrency: { AUD: ["澳元", "AUD"], CNY: ["人民币", "CNY"], USD: ["美元", "USD"], other },
} as const satisfies Record<string, ChoiceList>;

export type MultiChoiceKey = keyof typeof multiChoices;
export function isMultiChoice(key: string): key is MultiChoiceKey {
  return Object.hasOwn(multiChoices, key);
}

export function choicesFor(key: string): ChoiceList | undefined {
  if (isMultiChoice(key)) return multiChoices[key];
  if (Object.hasOwn(singleChoices, key)) return singleChoices[key as keyof typeof singleChoices];
}

export function answerDisplay(key: string, value: string | string[], language: "zh" | "en" = "zh") {
  const options = choicesFor(key);
  const index = language === "zh" ? 0 : 1;
  const labels = (Array.isArray(value) ? value : [value]).map(id =>
    options && Object.hasOwn(options, id) ? options[id][index] : id);
  return labels.join(language === "zh" ? "、" : ", ");
}

export function answerEnglish(key: string, value: string | string[]) {
  return answerDisplay(key, value, "en");
}

export function countryFromLegacy(text: string) {
  const name = text.trim().toLowerCase();
  if (!name) return "";
  if (name === "中国大陆" || name === "中华人民共和国" || name === "mainland china") return "CN";
  return regions.find(code => code.toLowerCase() === name ||
    countries[code].some(label => label.toLowerCase() === name)) ?? "other";
}
