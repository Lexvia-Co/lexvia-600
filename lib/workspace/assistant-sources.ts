import type { ReviewedPassage } from "./assistant-library";
import { OFFICIAL } from "./model";

const checked = "2026-11-30";
const aftercare = { step: "aftercare", anchor: "aftercare-immi", action: "查看递交后的安排" } as const;
const evidence = { step: "evidence", anchor: "evidence-passport", action: "打开证明材料" } as const;
const visit = { step: "visit", anchor: "arrivalDate", action: "查看赴澳安排" } as const;
const afterApply = "https://immi.homeaffairs.gov.au/help-support/applying-online-or-on-paper/online/after-you-apply";

export const additionalSources: readonly ReviewedPassage[] = [
  {
    id: "workspace.uploads", question: "VBER 单个文件最大可以多大？",
    answer: "原件和英文译本每份最多 4 MB，可以上传 PDF、JPEG 或 PNG。请按类别上传，不适用于自己的项目可以选「不适用」。ImmiAccount 为每位申请人列出正式递交的要求。",
    source: "/#workspace-help", publisher: "VBER", sourceSection: "材料整理示例", reviewed: "2026-12-01", kind: "guide",
    ...evidence, keywords: ["VBER上传限制", "单个文件", "每个文件", "4MB", "4 MB", "VBER文件大小", "文件最大", "材料不适用"],
  },
  {
    id: "workspace.essays", question: "怎样生成三份双语申请文书？",
    answer: "填好个人信息、赴澳安排和费用与回国安排的必答题后，打开「申请文书」。VBER 会按已保存的回答准备双语行程单、亲友邀请信和在职与准假证明。页面会标出文稿来源。你可以核对、修改、复制或打印每份文稿。",
    source: "/#workspace-help", publisher: "VBER", sourceSection: "材料整理示例", reviewed: "2026-12-01", kind: "guide",
    step: "templates", anchor: "itinerary", action: "查看双语文稿", keywords: ["生成文书", "双语申请文书", "双语文书", "三份文书", "文书模板", "自动起草"],
  },
  {
    id: "workspace.refusal", question: "拒签记录在哪里填？",
    answer: "打开「赴澳安排」，在「你是否曾被拒签？」选择「是」或「否」。选择「是」后，请简要说明拒签情况。",
    source: "/#workspace-help", publisher: "VBER", sourceSection: "填写行程", reviewed: "2026-12-01", kind: "guide",
    step: "visit", anchor: "visaRefusal", action: "填写拒签记录", keywords: ["拒签记录在哪", "在哪里填拒签", "填写拒签记录", "拒签记录怎么填"],
  },
  {
    id: "workspace.accounts", question: "在 VBER 应该注册哪种账号？",
    answer: "可以选择个人账号、家庭账号或团体账号。在首页申请指南填写年龄、同行人数和赴澳目的后，会看到适合这次行程的账号建议，你也可以自行更改。每个账号可以准备一份申请。",
    source: "/#guide", publisher: "VBER", sourceSection: "首页申请指南 · 选择账号", reviewed: "2026-12-01", kind: "guide",
    step: "identity", anchor: "givenNames", action: "填写个人信息", keywords: ["哪个账号", "哪种账号", "用什么账号", "推荐账号", "账号类型", "个人账号", "团体账号", "家庭账号", "注册账号", "几份申请", "第二份申请", "多个申请"],
  },
  {
    id: "visit.business", question: "赴澳参加商务会议可以整理哪些材料？",
    answer: "在「赴澳安排」选择「商业」，在「证明材料」整理与活动有关的文件，例如主办方邀请函、会议报名确认或单位出差说明。正式申请时，请按 Business Visitor stream 对商务访问活动的说明和你在 ImmiAccount 看到的清单填写。",
    source: OFFICIAL.business, sourceSection: "Business Visitor stream · Business visitor documents", reviewed: "2026-12-01", kind: "guide",
    step: "visit", anchor: "purpose", action: "填写商务访问安排", keywords: ["商业", "商务", "商务访问", "会议报名", "商务会议", "商务考察", "商务邀请", "展会", "贸易展", "business visitor"],
  },
  {
    id: "evidence.translator", question: "在中国找人翻译，需要提供哪些译者信息？",
    answer: "在澳大利亚境外翻译时，请译者用英文写上全名、地址、电话号码，以及所译语言的资质和经验。在澳大利亚境内翻译时，请填写译者的 NAATI practitioner number。申请中同时附上原件和英文译本。",
    source: OFFICIAL.stream, sourceSection: "Gather your documents · Translate", reviewed: checked, kind: "guide", ...evidence,
    keywords: ["译者", "翻译资质", "翻译资格", "翻译机构", "翻译公司", "谁翻译", "找谁翻译", "NAATI", "认证翻译", "译员"],
  },
  {
    id: "evidence.scans", question: "多页材料怎样扫描或拍照？",
    answer: "把每一页清晰地彩色扫描或拍照。同一份文件有多页时，把它的所有页面存成一个文件。放大看一遍，确认字迹清楚、页面齐全，再上传。",
    source: OFFICIAL.stream, sourceSection: "Gather your documents · Scan or photograph", reviewed: checked, kind: "guide", ...evidence,
    keywords: ["多页", "彩色", "扫描件", "黑白", "逐页", "拍照", "好几页", "一页一张"],
  },
  {
    id: "evidence.file-error", question: "ImmiAccount 提示附件无法上传，怎么检查？",
    answer: "先检查文件大小和格式是否符合 Home Affairs 当前列出的要求，并确认文件未加密。可以重新上传；仍有问题时，可换一种接受的文件格式或浏览器再试。",
    source: "https://immi.homeaffairs.gov.au/help-support/applying-online-or-on-paper/online/common-issues-and-error-messages",
    sourceSection: "Common attachment issues", reviewed: checked, kind: "guide", ...evidence,
    keywords: ["上传失败", "传不上", "传不了", "附件报错", "密码保护", "加密文件", "格式不支持", "文件太大", "文件过大"],
  },
  {
    id: "evidence.sponsor", question: "亲友负担费用时，怎样说明他们的支持？",
    answer: "请邀请人在邀请信中说明会承担哪些费用或提供什么帮助，并附上能说明这项支持的材料，例如邀请人近期的银行对账单。请核对自己的 ImmiAccount 材料清单。",
    source: OFFICIAL.visitor, sourceSection: "Provide details if you are visiting family or friends", reviewed: checked, kind: "guide",
    step: "funding", anchor: "payer", action: "填写旅行费用安排", keywords: ["亲友出资", "邀请人出资", "家人出钱", "对方付钱", "父母资助", "亲友付费", "赞助证明", "对方承担费用"],
  },
  {
    id: "visit.tickets", question: "签证决定前可以先订机票吗？",
    answer: "可以准备预计城市、日期和活动，作为行程说明。Home Affairs 提醒境外申请人在收到书面获签通知后再安排赴澳旅行。请把这个时间点考虑进订票和订房安排。",
    source: OFFICIAL.stream, sourceSection: "After you apply · Travel", reviewed: checked, kind: "guide", ...visit,
    keywords: ["买机票", "订机票", "先订票", "预订机票", "已出票", "不可退款", "机票酒店", "订酒店", "先买票"],
  },
  {
    id: "visit.permissions", question: "这个 Tourist stream 对工作有什么规定？",
    answer: "Visitor visa (subclass 600) Tourist stream 允许旅游和探访亲友，不能在澳大利亚工作。如果赴澳的主要目的是工作，请查看 Home Affairs 的签证类别说明。",
    source: OFFICIAL.stream, sourceSection: "About this visa · What you can do", reviewed: checked, kind: "guide", ...visit,
    keywords: ["打零工", "找工作", "兼职", "打工", "工作许可", "挣工资", "能不能工作", "边玩边工作"],
  },
  {
    id: "general.group", question: "几位家人一起出行可以关联申请吗？",
    answer: "部分签证可以在 ImmiAccount 的 Manage groups 创建小组，把 group ID 给同行人填写。Home Affairs 会分别评估每份申请。请在自己的在线申请中查看小组选项。",
    source: OFFICIAL.visitor, sourceSection: "Apply as a group if you are travelling together", reviewed: checked, kind: "guide", ...visit,
    keywords: ["同行申请", "全家一起", "一起申请", "家庭组", "家庭一起", "团组", "小组", "group id", "manage groups"],
  },
  {
    id: "general.children", question: "孩子的访客签证材料从哪里开始看？",
    answer: "未满 18 岁的申请人需要额外文件，具体取决于监护和同行安排。先查看 Home Affairs 的未成年人申请说明及个人材料清单。",
    source: OFFICIAL.visitor, sourceSection: "Applications for children", reviewed: checked, kind: "guide", ...evidence,
    keywords: ["未成年", "儿童", "小朋友", "小孩", "孩子", "监护人", "父母同意", "未满18", "未满十八"],
  },
  {
    id: "aftercare.biometrics", question: "递交之后怎样知道是否需要采集生物识别信息？",
    answer: "Home Affairs 会通知需要提供 biometrics 的申请人。请查看自己收到的通知，按信中说明和期限办理。",
    source: OFFICIAL.stream, sourceSection: "After you apply · Biometrics", reviewed: checked, kind: "guide", ...aftercare,
    keywords: ["指纹", "生物识别", "生物信息", "采集指模", "biometrics", "生物采集"],
  },
  {
    id: "aftercare.health", question: "我什么时候安排体检？",
    answer: "境外 Tourist stream 的说明列出了体检安排。可以先查看可能需要的检查；如果递交前没有做体检，请在 Home Affairs 通知你需要体检时按指示办理。",
    source: OFFICIAL.stream, sourceSection: "Before you apply / After you apply · Health examinations", reviewed: checked, kind: "guide", ...aftercare,
    keywords: ["体检", "健康检查", "体格检查", "医院检查", "health examination", "指定医院", "检查身体"],
  },
  {
    id: "aftercare.passport", question: "递交后换了护照，在哪里更新？",
    answer: "拿到新护照后，请通知 Home Affairs。在 ImmiAccount 打开对应申请，从 Update details 选择 Change of passport details，填入新证件资料并提交。遇到官网列出的特殊情形时按该页指引办理。",
    source: "https://immi.homeaffairs.gov.au/change-in-situation/passport-details", sourceSection: "You have a new passport · Update details",
    reviewed: checked, kind: "guide", ...aftercare, keywords: ["换护照", "新护照", "新办护照", "换发护照", "护照换发", "更新护照", "护照号码变", "换了护照"],
  },
  {
    id: "aftercare.correction", question: "正式递交后发现答案填错了怎么办？",
    answer: "请尽快在 ImmiAccount 打开已递交的申请，选择 Update details，再选 Notification of incorrect answer(s)，按提示更正。只改 VBER 申请不会更新已递交给 Home Affairs 的答案。",
    source: afterApply, sourceSection: "Tell us if you made a mistake", reviewed: checked, kind: "guide", ...aftercare,
    keywords: ["填错了", "写错了", "信息有误", "错误答案", "递交后更正", "提交后更正", "提交后改", "递交后改", "incorrect answer"],
  },
  {
    id: "aftercare.vevo", question: "已经获签，我怎样确认停留期限和签证条件？",
    answer: "Visa Entitlement Verification Online (VEVO) 可以查询当前生效签证的条件、停留期限、到期日和最后入境日。请打开 Home Affairs 的 VEVO 入口核对自己的签证记录。",
    source: "https://immi.homeaffairs.gov.au/visas/already-have-a-visa/check-visa-details-and-conditions/overview",
    sourceSection: "Check visa details and conditions · VEVO", reviewed: checked, kind: "guide", ...aftercare,
    keywords: ["VEVO", "已获签", "获签后", "停留期限", "签证条件", "最后入境日", "停留多久", "允许停多久"],
  },
  {
    id: "workspace.bundle", question: "VBER 下载的材料包里有什么？",
    answer: "在「核对与递交」选好需要的文件后，下载的材料包包含这些文件和一份双语目录。解压后可以按目录找原件和对应的英文译本，再到 ImmiAccount 按清单逐份上传。",
    source: "/#workspace-help", publisher: "VBER", sourceSection: "申请指南 · 下载材料和双语目录", reviewed: checked, kind: "guide",
    step: "review", anchor: "handoff", action: "打开双语递交材料包", keywords: ["双语目录", "材料包里有什么", "压缩包包含", "材料包里有哪些", "只导出选中的", "选择哪些文件下载"],
  },
  {
    id: "workspace.retention", question: "VBER 的申请能保留多久、怎样继续准备？",
    answer: "每个账号可以准备一份申请，自创建起有效期为 30 天。请在「我的申请」中查看到期日期，并在到期前下载所需材料。申请到期后，用户资料仍会保留。",
    source: "/#workspace-help", publisher: "VBER", sourceSection: "申请指南 · 准备与递交", reviewed: "2026-12-01", kind: "guide",
    step: "identity", anchor: "givenNames", action: "打开个人信息", keywords: ["保留多久", "保管多久", "三十天", "30天", "续期", "删除申请", "申请过期", "继续申请", "申请保留", "保存多久"],
  },
];
