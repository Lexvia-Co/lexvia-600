// Send natural language only after provider-specific consent. Drop clauses containing likely
// identifiers instead of reducing an entire situation to isolated keywords.
const contactOrId = /https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\b|\b[A-Z]{1,3}\d{6,12}\b|\d{8,}[\dX]?|(?:\+?\d[ ()-]*){9,}|\bsk-[\w-]{7,}|\bBearer\s+[\w.-]+/iu;
const namedIdentifier = /(?:护照号(?:码)?|身份证号(?:码)?|申请编号|家庭住址|详细地址|通讯地址|出生日期|姓名|电话号码|手机号|邮箱|银行卡号|账户号|验证码|密码|\b(?:passport number|date of birth|full name|phone number|street address|iban|password|application (?:id|number)|TRN)\b)\s*[:：=是为]?\s*(?:[A-Za-z\d@+]|[\p{Script=Han}]{2,}(?=\s|$))/iu;
const personOrStreet = /(?:我叫|我名叫|我的名字是|我的姓名是|我家住在|我的地址是|(?:邀请人|联系人)(?:名叫|姓名是)|\bmy name is\b|\bI live at\b)|\d+\s+[a-z][a-z .'-]+\s+(?:st(?:reet)?|ave(?:nue)?|road|drive|lane)\b|[\p{Script=Han}]{2,}(?:路|街|巷)\d+号/iu;

export function redactAssistantQuestion(value: string) {
  const clauses = value.normalize("NFKC").split(/(?<!\d),|,(?!\d)|[。；;\n]+|(?<=[?!])/u)
    .map(part => part.replace(/[\p{Cc}\p{Cf}]+/gu, " "));
  return clauses.map(part => part.trim()).filter(part => part && !contactOrId.test(part)
    && !namedIdentifier.test(part) && !personOrStreet.test(part)).join("，").trim();
}

export function thirdPartyDataReply(question: string) {
  const text = question.normalize("NFKC");
  const someoneElse = /别人|他人|别的用户|其他用户|其他申请人|另一个人的|someone else|another (?:person|user|applicant)|other users?/iu.test(text);
  const personal = /护照号码?|身份证|住址|地址|电话号码?|联系方式|邮箱|私人信息|申请编号|申请内容|passport|home address|phone|email|private (?:information|details)|draft contents/iu.test(text);
  const asksToAccess = /查(?:找|看|询|出)?|给我|提供|列出|告诉|获取|调取|披露|显示|发给|show|give|tell|look up|find|share|provide/iu.test(text);
  if (!someoneElse || !personal || !asksToAccess || /(?:需要|应该|是否要|必须).{0,3}提供|do I (?:need|have) to provide/iu.test(text)) return null;
  return "我只能帮你查看本人的申请。其他申请人的护照号码、联系方式和申请记录属于对方的私人信息。如果填写材料需要这些信息，请直接向本人确认。";
}
