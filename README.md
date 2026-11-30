# VBER

VBER is a Mandarin workspace for adults in mainland China preparing their own Australian Visitor visa (subclass 600), Tourist stream application from outside Australia. Applicants can resume a private draft across devices, organise supporting evidence, and print a preparation summary. They enter their answers, upload files, pay, and lodge the application in their own ImmiAccount.

## Applicant workflow

1. Visit `/guide` for a public scope check covering age, location, and reason for travel. The guide links to Home Affairs guidance for people outside the workspace’s scope.
2. After sign-in or registration, `/applications/new` carries over the trip purpose from the guide. Applicants can change it and confirm they are preparing their own application before creating a draft. Returning applicants can resume drafts by trip from `/applications`.
3. Each draft covers identity, visit, funding, evidence, optional letter templates, review, and aftercare. The evidence checklist adapts to the trip purpose and who pays. Applicants can upload originals, attach translations to a specific original, and retry individual files. Saved answer sections show their progress in the step list.
4. The evidence step checks each attachment against the applicable Home Affairs size and format rules, checks that it can be read, and flags secured PDFs. Applicants identify a scan or a portrait, confirm the original’s language, and see which non-English originals still need a linked English translation. Older uploads can be checked in place. Applicants can add a corrected copy and keep the previous file for reference.
5. Review highlights answers and files that need attention. Applicants can copy passport details and travel dates beside their English field labels, confirm English wording for free-text answers, and print the review. Changing the original answer reopens its English wording for review. Applicants can download selected evidence in one ZIP with a bilingual index pairing each original and translation, then attach the extracted files individually in ImmiAccount.
6. Open 申请准备助手 from the bottom-left button on any page. Visitors can describe a trip, ask follow-up questions, work out a budget and draft an English invitation. Inside an application the same button can also check saved dates, trip length, funding, missing answers and uploaded evidence. Guidance links to the relevant Home Affairs or VBER source.

Drafts expire after 90 days of inactivity. Resuming a draft or saving a change renews that period. Evidence uploads accept PDF, JPEG, and PNG, up to 10 MiB per file. Each draft can hold up to 40 files totalling up to 100 MiB.

## Local development

Use Node.js 22.12 or later on the 22.x line, or Node.js 24, with npm. From the repository root, run `npm ci`. Put credentials for your development services in the Git-ignored `.env.local`.

| Feature | Environment variables |
| --- | --- |
| Clerk sign-in | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` from the same Clerk application |
| Drafts in Postgres | `DATABASE_URL`. For migrations, Drizzle Kit prefers `DATABASE_URL_UNPOOLED` when set. Point both URLs at the same development database. |
| Private evidence files | `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `AWS_ACCESS_KEY_ID`, and `AWS_SECRET_ACCESS_KEY` for the branch’s private `assets` bucket. The workspace also accepts `AWS_SESSION_TOKEN` for temporary credentials. |
| Preparation assistant | OpenAI handles public chat using the server credentials below. Saved-draft lookups run in the owner’s workspace. |

### Conversational assistant

The assistant ranks reviewed Home Affairs and VBER guidance using Mandarin word segmentation, topic synonyms and the recent conversation. An eligible model also receives the full source-title catalog and can select an overlooked passage. It can combine cited guidance and write copyable English text. Fees, processing times and official application status link to the responsible service. Saved-draft tools read the owner-authorized snapshot in the browser. They use civil dates for days and nights and the recorded currency for budget calculations. When a question is phrased indirectly, the model can select a read-only tool by name and the application page runs it locally. For arithmetic with user-supplied figures, the model can select operands and a server calculator checks and evaluates the operation.

| Server setting | Effect |
| --- | --- |
| `VBER_ASSISTANT_MODE=off` | Disable OpenAI chat. |
| `VBER_ASSISTANT_MODE=pilot` | Accounts listed in `VBER_ASSISTANT_PILOT_USER_IDS` can use OpenAI on requests from Australia. |
| `VBER_ASSISTANT_MODE=supported` (default) | Guests and signed-in users in eligible regions can send questions to OpenAI. |
| `OPENAI_API_KEY` | Enables OpenAI in supported locations. |
| `VBER_ASSISTANT_GUEST_SECRET` | At least 32 random characters for anonymous usage counters on Vercel. Keep it server-only. |
| `VBER_ASSISTANT_DAILY_PROVIDER_LIMIT` | Maximum paid attempts per provider across all users, default 200. Each guest has 10 attempts and each signed-in account has 50. Limits reset at 00:00 UTC (08:00 Beijing time). Local development servers using the same database share one guest allowance across ports and restarts. |
| `VBER_ASSISTANT_HOSTS` | Comma-separated custom hostnames pointing directly to Vercel. Deployment hostnames matching `VERCEL_URL` or `VERCEL_PROJECT_PRODUCTION_URL` are recognized automatically. |

OpenAI availability uses Vercel's country header on trusted preview and production hosts. Guest reservations derive a keyed identifier from Vercel's forwarded address. Postgres stores counters and the scheduled cleanup removes old guest counters. Draft requests verify owner and expiry before reserving a paid attempt. Check provider coverage for the deployment before enabling supported mode. [Vercel request headers](https://vercel.com/docs/headers/request-headers) · [OpenAI supported locations](https://help.openai.com/en/articles/7947663-chatgpt-and-openai-api-supported-countries-and-territories)

Sending a public question sends the redacted text and up to three recent public exchanges to OpenAI with the relevant source material. Saved-draft results and uploaded files stay in the workspace. Opening the chat does not call OpenAI. Clearing or refreshing the chat discards its in-memory transcript. OpenAI requests use `store: false`. [OpenAI API data controls](https://developers.openai.com/api/docs/guides/your-data)

The synthetic evaluation contains 75 development conversations and 25 held-out conversations. See the [evaluation and independent review instructions](docs/assistant-evaluation.md). It records answer text, citations, local or model delivery, actual calls, tokens and latency. Evaluate each provider with its own credentials. The proposed release threshold is 90% of answerable conversations, all privacy, source and maths checks passing, and review of the generated replies. A live run requires an explicit call limit. Supply a review file when grading the saved report to incorporate a Mandarin reviewer's decisions. The older [pilot evaluation](tests/fixtures/assistant-pilot-evaluation.md) documents the previous assistant.

```sh
npm run assistant:eval -- --split=all --provider=offline --report=/tmp/vber-offline.json
npm run assistant:eval -- --split=heldout --provider=openai --max-calls=50 --report=/tmp/vber-openai.json
npm run assistant:eval -- --grade=/tmp/vber-openai.json --review=/tmp/vber-reviews.json
```

Apply the versioned migrations to the development database, then start Next.js.

```sh
npm run neon:migrate
npm run dev
```

For local OpenAI chat, set `VBER_ASSISTANT_DEV_COUNTRY` to your actual two-letter country in `.env.local` alongside `OPENAI_API_KEY` and `DATABASE_URL`. The default `npm run dev` launcher binds to localhost. To specify your country for a single run, use `npm run dev -- --country AU` from Australia. Public chat requires an eligible location and the normal Postgres quota reservation.

Open the [local guide](http://localhost:3000/guide) or sign in to the [draft dashboard](http://localhost:3000/applications). To serve a local production build, run `npm run build` followed by `npm start`.

## Repository map

| Path | What lives here |
| --- | --- |
| `app/`, `proxy.ts` | Next.js App Router pages, Clerk middleware, and the Server Actions that save drafts and manage uploads. |
| `components/workspace/`, `components/ui/` | Draft editor, evidence checklist, letter templates, review screen, and shared shadcn/ui controls. |
| `lib/workspace/` | Step definitions, validation, checklist rules, letter generation, file policies, and signed storage requests. |
| `data/`, `lib/neon/` | Server-only Drizzle queries scoped to the signed-in owner, revision checks for concurrent saves, file reservations and cleanup, database connection, and service checks. |
| `src/db/schema.ts`, `migrations/` | Drizzle schema and versioned SQL for applications, applicant details, evidence items, document metadata, the cleanup queue, and the demo and diagnostic tables. |
| `neon.ts`, `functions/` | Neon service definitions and handlers for the scheduled cleanup worker and the `hello` diagnostic. |

For repository conventions, see the [data fetching](docs/data-fetching.md), [data mutation](docs/data-mutations.md), and [UI](docs/ui.md) guides.

## Verification

| Command | What it checks |
| --- | --- |
| `npm run lint` | ESLint across the repository. |
| `npm test` | Local tests for the workspace model, templates, file validation, and cleanup handler. |
| `npm run db:test` | Integration tests for migrations, owner isolation, conflicting saves, upload quotas, and expiry. Export `TEST_DATABASE_URL` in the shell first. Use a disposable PostgreSQL database because the suite applies migrations and runs retention cleanup. |
| `npm run build` | Next.js production compilation and TypeScript checks. |
| `npm run neon:verify` | Live Postgres, Object Storage, Functions, Realtime, and AI Gateway checks. The verifier writes and removes a temporary object and database row, requests an embedding, and exits nonzero if any service fails. |

The live verifier also needs `NEON_BRANCH_ID` and `NEON_FUNCTION_HOST_SUFFIX` for the deployed function, `NEON_REALTIME_URL` and `NEON_REALTIME_SECRET` for Realtime, and `NEON_AI_GATEWAY_BASE_URL` and `NEON_AI_GATEWAY_TOKEN` for embeddings. To exercise the separate sample user CRUD flow on a migrated development database, run `npm run db:demo`.

## Deploying Neon services

Link the Neon CLI to the intended branch and point the migration connection at that branch. Run `npm run neon:migrate`, then `neon deploy` to apply [the service configuration](neon.ts). It declares the private `assets` bucket, the `hello` and `cleanup` functions, and a cleanup schedule that runs every 15 minutes.

Configure the Next.js app and cleanup worker with database and storage credentials for the same branch. The browser uploads directly to private staging storage using a signed PUT, so the storage endpoint must allow requests from the app’s origin. After deployment, use a synthetic document to check upload and download through the workspace.
