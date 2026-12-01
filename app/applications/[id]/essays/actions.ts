"use server";

import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { authorizeAssistantTurn } from "@/data/assistant-usage";
import { reserveEssayGeneration, finishEssayGeneration } from "@/data/essay-generation";
import { assistantRequestAccess } from "@/lib/assistant/access";
import { writeOpenAiEssays } from "@/lib/assistant/essays";
import { isDocumentId } from "@/lib/workspace/storage-policy";

export async function prepareEssays(id: string) {
  const { userId } = await auth.protect();
  if (!isDocumentId(id)) return { status: "unavailable" } as const;
  const request = await headers();
  const source = assistantRequestAccess(userId, request, process.env).provider === "openai" ? "openai" : "local";
  try {
    const reservation = await reserveEssayGeneration(userId, id, source);
    if (reservation.status !== "reserved") return reservation;
    const { token, outlines } = reservation;
    let output = outlines;
    let retryAt: number | undefined;
    if (source === "openai") {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const allowance = await authorizeAssistantTurn({ userId, guestKey: null, draftId: id }, "openai");
          if (allowance !== "allowed") {
            retryAt = typeof allowance === "object" && "resetsAt" in allowance
              ? Date.parse(allowance.resetsAt) : Date.now() + 15 * 60_000;
            break;
          }
          output = await writeOpenAiEssays(reservation.providerOutlines);
          break;
        } catch {
          if (attempt === 1) retryAt = Date.now() + 15 * 60_000;
        }
      }
    }
    const status = await finishEssayGeneration(userId, id, token, source, output, retryAt);
    revalidatePath(`/applications/${id}/templates`);
    revalidatePath(`/applications/${id}/review`);
    return { status } as const;
  } catch {
    return { status: "unavailable" } as const;
  }
}
