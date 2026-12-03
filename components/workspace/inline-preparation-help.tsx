"use client";

import { useApplicationAssistant } from "@/components/application-assistant";
import { Button } from "@/components/ui/button";
import { reviewedPassages } from "@/lib/workspace/assistant-library";
import { bilingualMaterialTerms } from "@/lib/workspace/material-terms";

const prompts = {
  "visit.itinerary": "行程怎么写？",
  "evidence.return": "回国安排怎么写？",
  "evidence.bank-translation": "怎样添加这份英文译本？",
};

export function InlinePreparationHelp({ passageId }: { passageId: keyof typeof prompts }) {
  const { openHelp } = useApplicationAssistant();
  const passage = reviewedPassages.find(item => item.id === passageId);
  if (!passage) return null;

  return <details className="no-print min-w-0 basis-full text-sm">
    <summary className="w-fit max-w-full cursor-pointer py-1 text-primary">
      {bilingualMaterialTerms(prompts[passageId])}
    </summary>
    <div className="mt-1 grid gap-2 border-s ps-3">
      <p>{bilingualMaterialTerms(passage.answer)}</p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <a className="text-link" href={passage.source} target="_blank" rel="noreferrer">
          Home Affairs · {bilingualMaterialTerms(passage.sourceSection)}<span className="sr-only">（在新窗口打开）</span>
        </a>
        <Button type="button" variant="link" size="sm" onClick={event => openHelp(passageId, event.currentTarget)}>
          继续提问
        </Button>
      </div>
    </div>
  </details>;
}
