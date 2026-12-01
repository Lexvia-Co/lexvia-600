import type { Answers, Step } from "@/lib/workspace/model";
import type { EssayEdits, SavedEssays } from "@/lib/workspace/essays";
import type { EnglishWording } from "@/lib/workspace/handoff";

export type SavedTemplates = SavedEssays;
export type AnswerErrors = Partial<Record<keyof Answers, string>>;
export type SaveInput = {
  id: string;
  revision: number;
  step: Step;
  destination: Step;
  continue: boolean;
  answers?: Partial<Answers>;
  notes?: Record<string, string>;
  notApplicable?: Record<string, boolean>;
  templates?: EssayEdits;
  englishWording?: EnglishWording;
};
export type SaveResult =
  | { ok: true; revision: number; updatedAt: string; expiresAt: string }
  | { ok: false; message: string; errors?: AnswerErrors; conflict?: boolean; evidenceKey?: string };

export function formatDate(value: string | Date, withTime = false) {
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    dateStyle: "medium",
    ...(withTime ? { timeStyle: "short" as const } : {}),
  }).format(new Date(value));
}
