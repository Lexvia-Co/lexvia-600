import "server-only";
import { createHash } from "node:crypto";
import { and, eq, like, lt } from "drizzle-orm";
import type { AssistantProvider } from "../lib/assistant/access";
import { getDatabase } from "../lib/neon/database";
import { applications, assistantUsage } from "../src/db/schema";
import { DAY, ownedDraft, validId, type WorkspaceTransaction } from "./workspace-state";

export const DAILY_ASSISTANT_LIMIT = 50;
export const DAILY_GUEST_LIMIT = 10;
export type AssistantQuota = { reason: "guest" | "account" | "provider"; limit: number; resetsAt: string };
export type AssistantAuthorization = "allowed" | "unavailable" | { reason: "invalid-config" } | AssistantQuota;
type Scope = { userId: string | null; guestKey: string | null; draftId?: string };

export function assistantQuotaKey(ownerId: string) {
  return createHash("sha256").update("vber-assistant-quota:" + ownerId).digest("hex");
}

async function lockCounter(tx: WorkspaceTransaction, key: string, day: string) {
  await tx.insert(assistantUsage).values({ ownerId: key, day, attempts: 0 }).onConflictDoNothing();
  const where = eq(assistantUsage.ownerId, key);
  const [counter] = await tx.select().from(assistantUsage).where(where).for("update");
  return { where, day: counter.day, attempts: counter.attempts };
}

function exhausted(reason: AssistantQuota["reason"], limit: number, day: string): AssistantQuota {
  const resetsAt = new Date(Date.parse(day + "T00:00:00Z") + DAY).toISOString();
  return { reason, limit, resetsAt };
}

// Reserve both counters in one transaction before contacting a paid provider.
export async function authorizeAssistantTurn({ userId, guestKey, draftId }: Scope, provider: AssistantProvider): Promise<AssistantAuthorization> {
  if (draftId !== undefined && (!userId || !validId(draftId))) return "unavailable";
  if (!userId && (!guestKey || !/^[a-f0-9]{64}$/.test(guestKey))) return "unavailable";
  const key = userId ? assistantQuotaKey(userId) : "guest:" + guestKey;
  const personalLimit = userId ? DAILY_ASSISTANT_LIMIT : DAILY_GUEST_LIMIT;
  const globalLimit = Number(process.env.VBER_ASSISTANT_DAILY_PROVIDER_LIMIT ?? 200);
  if (!Number.isSafeInteger(globalLimit) || globalLimit < 1) return { reason: "invalid-config" };
  return getDatabase().transaction(async tx => {
    if (draftId && userId) {
      const [draft] = await tx.select({ expiresAt: applications.expiresAt }).from(applications)
        .where(ownedDraft(userId, draftId)).for("share");
      if (!draft || draft.expiresAt.getTime() <= Date.now()) return "unavailable" as const;
    }

    const total = await lockCounter(tx, "provider:" + provider, new Date().toISOString().slice(0, 10));
    const providerDay = new Date().toISOString().slice(0, 10);
    if (total.day === providerDay && total.attempts >= globalLimit) return exhausted("provider", globalLimit, providerDay);
    const personal = await lockCounter(tx, key, providerDay);
    // Waiting for either lock can span midnight. Use the day once both counters are locked.
    const day = new Date().toISOString().slice(0, 10);
    const attempts = (counter: typeof total) => counter.day === day ? counter.attempts : 0;
    if (attempts(total) >= globalLimit) return exhausted("provider", globalLimit, day);
    if (attempts(personal) >= personalLimit) return exhausted(userId ? "account" : "guest", personalLimit, day);
    for (const counter of [total, personal]) {
      await tx.update(assistantUsage).set({ day, attempts: attempts(counter) + 1 }).where(counter.where);
    }
    return "allowed" as const;
  });
}

export async function expireGuestCounters(now = Date.now()) {
  const yesterday = new Date(now - DAY).toISOString().slice(0, 10);
  await getDatabase().delete(assistantUsage)
    .where(and(like(assistantUsage.ownerId, "guest:%"), lt(assistantUsage.day, yesterday)));
}
