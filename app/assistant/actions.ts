"use server";

import { auth } from "@clerk/nextjs/server";
import { headers } from "next/headers";
import { authorizeAssistantTurn } from "@/data/assistant-usage";
import { assistantRequestAccess } from "@/lib/assistant/access";
import { translateTripStatement } from "@/lib/assistant/trip-wording";
import { suggestItinerary } from "@/lib/assistant/local-conversation";
import { needsOpenDraft } from "@/lib/assistant/draft-answers";
import { redactAssistantQuestion, thirdPartyDataReply } from "@/lib/assistant/privacy";
import { answerPreparationQuestion, validAssistantMessage, type AssistantMessage, type PilotReply } from "@/lib/assistant/pilot";

export async function askOpenAiAssistant(input: AssistantMessage): Promise<PilotReply> {
  if (!validAssistantMessage(input)) return { kind: "invalid", passageIds: [] };
  const { userId } = await auth();
  const { provider, guestKey } = assistantRequestAccess(userId, await headers(), process.env);
  if (!provider) {
    if (!needsOpenDraft(input.question) && !thirdPartyDataReply(input.question)) {
      const writing = translateTripStatement(input.question) ?? suggestItinerary(redactAssistantQuestion(input.question));
      if (writing) return { kind: "answered", text: writing, passageIds: [] };
    }
    return { kind: "unavailable", clarification: "当前环境无法使用 OpenAI 问答。", passageIds: [] };
  }
  return answerPreparationQuestion(input, provider, () =>
    authorizeAssistantTurn({ userId, guestKey, draftId: input.draftId }, provider));
}
