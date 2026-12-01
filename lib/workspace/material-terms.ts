// Use on VBER's Mandarin copy and assistant prose. Applicant-entered text and
// original filenames stay verbatim.
const materialTerms: Record<string, string> = {
  户口本: "household register", 户口簿: "household register",
  结婚证: "marriage certificate", 身份证: "national identity card",
  退休证: "retirement certificate", 在读证明: "proof of enrolment",
  准假信: "leave approval letter", 准假证明: "leave approval letter",
  在职与准假证明: "employment and leave confirmation", 在职证明: "employment certificate",
  护照所有盖章页: "all stamped passport pages", 护照个人资料页: "passport biodata page",
  护照号码: "passport number", 护照: "passport",
  银行对账单: "bank statement", 银行流水: "bank statement",
  存款证明: "deposit certificate", 收入证明: "evidence of income",
  房产或车辆所有权证明: "evidence of property or vehicle ownership",
  房产证明: "evidence of property ownership", 车辆所有权证明: "evidence of vehicle ownership",
  行程单: "travel itinerary", 旅行计划: "travel plans",
  亲友邀请信: "letter of invitation", 邀请信: "letter of invitation",
  主办方邀请函: "invitation from the organiser", 邀请函: "letter of invitation",
  会议报名确认: "conference registration confirmation", 单位出差说明: "business travel letter",
  商务访问材料: "business visitor documents", 他人出资证明: "evidence of financial support",
  旅行资金证明: "evidence of funds", 资金证明: "evidence of funds",
  个人证件照: "passport-style photograph", 出生证明: "birth certificate",
  英文译本: "English translation", 译本: "translation", 原件: "original document",
  材料清单: "document checklist", 证明材料: "supporting documents",
  准签信: "visa grant notification", 机票: "air ticket",
};

// Match compound terms first. An English gloss already supplied by an author
// or the model is part of the match so rendering twice is safe.
const names = Object.keys(materialTerms).sort((a, b) => b.length - a.length);
const pattern = new RegExp(`(${names.join("|")})([（(][A-Za-z][^）)\\n]*[）)])?`, "gu");

export function bilingualMaterialTerms(text: string): string {
  return text.replace(pattern, (match: string, term: string, gloss?: string) =>
    gloss ? match : `${term}（${materialTerms[term]}）`);
}
