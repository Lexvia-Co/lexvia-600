"use server";

import { auth } from "@clerk/nextjs/server";
import { headers } from "next/headers";
import { authorizeAssistantTurn } from "@/data/assistant-usage";
import { assistantRequestAccess } from "@/lib/assistant/access";
import { answerPreparationQuestion, validAssistantMessage, type AssistantMessage, type PilotReply } from "@/lib/assistant/pilot";

export async function askOpenAiAssistant(input: AssistantMessage): Promise<PilotReply> {
  if (!validAssistantMessage(input)) return { kind: "invalid", passageIds: [] };
  const { userId } = await auth();
  const { provider, guestKey } = assistantRequestAccess(userId, await headers(), process.env);
  if (!provider) return { kind: "unavailable", clarification: "当前环境无法使用 OpenAI 问答。", passageIds: [] };
  return answerPreparationQuestion(input, provider, () =>
    authorizeAssistantTurn({ userId, guestKey, draftId: input.draftId }, provider));
}
