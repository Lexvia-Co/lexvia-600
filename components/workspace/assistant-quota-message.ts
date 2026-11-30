import type { AssistantQuota } from "@/data/assistant-usage";
import { formatDate } from "./editor-types";

export function assistantQuotaMessage(quota?: AssistantQuota) {
  if (!quota) return "AI 提问次数已达上限。";

  const limits = {
    guest: `今天的访客 AI 提问额度（${quota.limit} 次）已用完。`,
    account: `你的账号已用完今天的 ${quota.limit} 次 AI 提问额度。`,
    provider: "VBER 今天在这家 AI 服务商的总提问额度已用完。",
  };
  return `${limits[quota.reason]}北京时间 ${formatDate(quota.resetsAt, true)} 恢复。`;
}
