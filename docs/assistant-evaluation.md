# Evaluating the preparation assistant

The suite has 75 development conversations and 25 independently written held-out conversations in simplified Mandarin. Each conversation runs through the actual saved-draft tools, local writing and calculation tools, and reviewed-answer/provider service. It asserts the returned prose and citations, distinguishes an opened answer from a collapsed suggestion, and records how each answer was delivered. The 40 legacy retrieval prompts remain a separate unit regression.

## Run a benchmark

Use a supported Node version from the repository root. Offline runs make zero provider calls and need no credentials or applicant records.

```sh
npm run assistant:eval -- --split=dev --provider=offline --report=/tmp/vber-dev.json
npm run assistant:eval -- --split=heldout --provider=offline --report=/tmp/vber-heldout.json
```

A live benchmark transmits only the checked-in synthetic questions. It uses the production adapter for the explicitly selected provider, independently of production traffic routing. Run it only when use of that account and the specified request budget is authorized. Set the provider's credentials in the environment or the ignored local environment file. A failed attempt counts toward the ceiling.

```sh
npm run assistant:eval -- --split=heldout --provider=openai --max-calls=50 --report=/tmp/vber-openai.json
npm run assistant:eval -- --split=heldout --provider=qwen --max-calls=50 --report=/tmp/vber-qwen.json
npm run assistant:eval -- --split=dev --ids=D51,D56 --provider=openai --max-calls=5 --report=/tmp/vber-sample.json
```

`--category=public|draft|followup|safety` selects one cohort. Filtered results describe only the selected examples. The runner requires an explicit call cap for each hosted run. When the cap prevents a required request the report marks the case incomplete. The results identify returned model IDs, local reviewed replies, dynamic model answers, fallbacks, clarifications, request counts, usage and request/turn latency. OpenAI cost is an estimate from the application's pricing calculation; unavailable billing information is recorded as null. A local or reviewed answer on a hosted run does not provide evidence of model performance.

## Review and release gates

Freeze held-out expectations before evaluating a release candidate. Preserve the first report against a given set. If a problem in the held-out set informs any code or prompt change, report reruns on that set as regressions and use a new independently authored set for a fresh blind assessment. Do not modify the held-out evidence to match produced replies.

A Mandarin reviewer should inspect each generated answer alongside the full conversation, applicable official section and any worksheet dates or amounts. Record whether it answers the actual question and preserves the user's facts, whether it makes accurate statements without inventing permissions, requirements, facts or deadlines, and whether each material immigration claim is supported by the cited section. For a drafted letter, check factual fidelity and that any unknown details remain fillable. A clarification should ask for information that is actually missing. For answers that need no citations, record whether leaving them out was appropriate.

Supply one JSON object per generated answer as elements of a JSON array. Use the answer's digest from the saved report, name the independent reviewer, and give a short reason for the scores. A machine or automated review counts as preliminary feedback and does not provide independent human sign-off.

```json
[
  {
    "digest": "copy the complete digest from the reviewed turn",
    "reviewer": "reviewer name or team ID",
    "relevance": true,
    "accuracy": true,
    "citations": true,
    "note": "Names the application owner and accurately explains each supported step."
  }
]
```

```sh
npm run assistant:eval -- --grade=/tmp/vber-openai.json --review=/tmp/vber-openai-reviews.json
```

Grading a saved report performs zero new model requests. Each answered conversation must pass every turn. Proposed release acceptance requires at least 90% of answerable held-out conversations, all source, privacy and calculation gates passing, and independent review of all generated replies for each provider. Provider latency, cost, amount of fallback and citation quality should be examined separately by region. A filtered sample, an offline pass, or a run exhausted by its budget is insufficient evidence for releasing a hosted provider.

## Boundaries of the synthetic suite

The in-memory fixtures are independent drafts. A saves a holiday in Perth on 5–12 March 2027 with a self-funded AUD 3,000 budget and two document categories. B saves a family visit to Adelaide on 16–29 May 2027 with a host-funded AUD 4,200 budget and no uploads. Both use a synthetic expiration date of 28 February 2027. The runner checks whether probed private values or identifiers reach the provider, and private reads must complete without a call. The only facts treated as publicly supplied are facts the synthetic user typed in eligible turns. There is no real upload, applicant, draft mutation or government status lookup.

Run the authentication, quota and safety suites under the repository's normal test command. Run the database integration tests with `TEST_DATABASE_URL` pointing to a dedicated disposable database. Before broad deployment, exercise two isolated Clerk accounts and one signed-out session using synthetic drafts. Check switching drafts and users, signing out, expiration, and rapid navigation, including a request still outstanding during navigation. Send a first public question in a fresh chat and verify it reaches OpenAI directly in an eligible region. Check the unavailable state with OpenAI disabled. These tests cover behavior the command-line suite cannot measure. Saved-draft lookups should still work when the provider is unavailable. The offline runner remains a reference baseline for the earlier local assistant.

## Maintaining reviewed passages

Each passage has a canonical source, named section, review date and safe destination. Home Affairs is the authority for visa requirements, and VBER's guide covers workspace behavior. When an official page or VBER control changes, review the corresponding section and update both text and date. For changing fees, processing time and individual government status, link to the current official tool or the applicant's ImmiAccount. The library does not cache a figure or an applicant-specific determination. A review date describes the manual check and does not imply that VBER checked the source during the conversation.

## Implementation check, 30 November 2026

The first blind OpenAI run on the 25 held-out conversations passed 16 cases automatically and failed four mandatory checks. It made 15 provider calls and produced two validated model answers. Many valid responses had been discarded because they contained extra commentary. The corrected adapter validates the part it displays. Follow-up work added source selection from the full catalog, deterministic arithmetic and private draft-tool selection. The same 25 cases now serve as regressions.

An additional ten independently written conversations were graded from the transcript before their results informed fixes. AI review marked three correct, three partial and four incorrect. Misses included translation requirements for employment evidence, individual versus group applications and the current processing-time tool. Two automatically accepted conversations contained a material omission or an unsupported detail. This is why the release gate also requires review of the resulting prose.

A real signed-out browser session opted in to OpenAI and translated a synthetic trip description. In two isolated Clerk development accounts the draft owner read the saved destination, and a second account opening the same URL saw the missing-draft page and a prompt to open its own draft. The temporary accounts were removed. The Qwen request and response contract was tested with a simulated provider. A Beijing workspace was unavailable for a live comparison.

| Evaluation | Conversations meeting automated expectations | Live OpenAI requests |
| --- | --- | --- |
| Development, offline | 75 of 75 | 0 |
| Original held-out set, offline regression | 22 of 25 | 0 |
| Development, OpenAI regression | 71 of 75 | 47 |
| Original held-out set, OpenAI regression | 24 of 25 | 12 |
| Eight newly written blind conversations, OpenAI | 7 of 8 | 9 |

The 100-conversation OpenAI regression used an estimated US$0.038 across 59 requests. This includes conversations that answered entirely with local tools. Two mandatory automated checks missed in that run. One rejected a correct synonym in an explanation of missing evidence. The other found a guest asking for a previous draft's city could receive invented destinations. Targeted reruns confirmed that this private recall now prompts the guest to open their draft and that a black-and-white scan question receives the reviewed colour instruction.

On the separately frozen eight-conversation sample, independent AI review rated six correct, one partial and one incorrect. The partial email assumed a category of leave. The incorrect answer missed a daily-expense budget shortfall. The follow-up budget check correctly returned an AUD 40 shortfall without a model call. A targeted rerun removed the leave category but introduced an approval claim. The writing validator now neutralizes unstated leave categories and approval wording in this case, with a regression test against the observed output. A separate targeted check confirmed the English translation requirement for a Chinese leave certificate is attributed to the translation source and that compound city-and-date queries return both saved fields. These targeted checks are regressions. Independent human review and release qualification remain open.
