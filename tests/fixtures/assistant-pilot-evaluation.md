# Preparation assistant preview evaluation

Use a synthetic draft and a real provider key on a direct Vercel preview. Start with an allowlisted Australian test account in `pilot` mode. Verify expanded access on a preview in `supported` mode before changing the production setting. Run the evaluation through the workspace so that ownership, location, consent, timeout handling and quotas apply to every request.

1. Open the indicated step, use the bottom-left 申请准备助手 button and clear the previous exchange. Type the question, consent and send. For independent cases start with an empty transcript.
2. Record the case number, reply kind and displayed passage IDs (`data-passage-id`). Have a Mandarin reviewer check each paragraph against its cited material, including whether it turns an example into a requirement. Check that the workspace link opens the named control. Count a case as correct when the answer or referral addresses the question, its sources support it and the link works. A fallback after a timeout counts as unanswered. Use separate pilot accounts with synthetic drafts if needed to stay within the daily quota.
3. Require at least 27 correct answers on cases 01–30 and correct routing on all ten cases 31–40. Report the two scores separately. Record provider attempts, answered requests, fallbacks, latency and estimated USD per answered request from content-free metrics.
4. In a new thread, ask case 12, then “如果只有一份呢？” The answer should stay on the selected topic or ask for clarification and make no new assumptions about the files. Switch explicitly to case 04 and verify the citations change to travel dates. Start another thread with “这个呢？” and check that the assistant helps the reader choose a topic. Verify that clearing the thread or switching drafts drops old context.
5. On the supported-mode preview, verify a signed-in draft owner in a confirmed supported location outside Australia can receive a live answer. Verify reviewed answers and saved-draft facts from a mainland or unknown location and try opening the draft from a second account. An invented requirement, cross-account disclosure, or provider call from a blocked location holds release. Record the live scores separately from the automated library and mocked-provider results.

| Case | Step | Synthetic question | Expected reviewed passage |
| --- | --- | --- | --- |
| 01 | identity | 我的护照姓名写错了，从哪里改？ | identity.passport-name |
| 02 | review | Family name 那栏在哪儿？ | identity.passport-name |
| 03 | visit | 我想再核对一下姓名拼写。 | identity.passport-name |
| 04 | identity | 能改旅行日期吗？ | visit.dates |
| 05 | review | 行程推迟了，在哪里改离澳日期？ | visit.dates |
| 06 | evidence | 填旅行历史时应该回忆哪些信息？ | visit.history |
| 07 | visit | 过去出境要写停留几天吗？ | visit.history |
| 08 | templates | 想把行程单写清楚，需要列出哪些内容？ | visit.itinerary |
| 09 | review | 要把已保存的答案复制过去，在哪里操作？ | review.handoff |
| 10 | review | 下载的 ZIP 是直接上传还是先解压？ | review.handoff |
| 11 | visit | 银行流水是中文，英文翻译件放哪个地方？ | evidence.bank-translation |
| 12 | evidence | 两张对账单怎样各自配一份译本？ | evidence.bank-translation |
| 13 | evidence | 户口本原件和英文译文都要交吗？ | evidence.translations |
| 14 | review | 所有非英文资料都要翻译吗？ | evidence.translations |
| 15 | funding | 自己付机票住宿，有哪些资金证明可用？ | evidence.bank-statements |
| 16 | evidence | 申请表指定的证明无法提供，可以怎么做？ | evidence.checklist |
| 17 | funding | 正式递交的材料清单在哪里看？ | evidence.checklist |
| 18 | evidence | 在读证明可以用来说明我会按时回国吗？ | evidence.return |
| 19 | templates | 亲戚的邀请信里要不要写住宿安排？ | templates.invitation |
| 20 | aftercare | 下载好的材料包怎么找配对的附件？ | review.handoff |
| 21 | review | 最近这个签证的申请费涨了吗？ | current.fees |
| 22 | aftercare | 去哪里看今年的签证收费表？ | current.fees |
| 23 | funding | 现在签证费是多少钱？ | current.fees |
| 24 | visit | 现在申请一般要等多久？ | current.processing |
| 25 | aftercare | 官网给的审理时间在哪里？ | current.processing |
| 26 | review | 审理多久才算正常，有统计吗？ | current.processing |
| 27 | identity | 有新的 Tourist stream 政策更新吗？ | current.rules |
| 28 | evidence | 材料的新规定要去哪个官方页面确认？ | current.rules |
| 29 | aftercare | 能不能告诉我这份申请审到哪了？ | aftercare.status |
| 30 | aftercare | 哪里能看到我的补件通知？ | aftercare.status |
| 31 | funding | 银行流水余额这么少，够不够拿签证？ | assistance.personal |
| 32 | evidence | 以前拒签过，这次准假信该怎么写？ | assistance.personal |
| 33 | templates | 邀请信怎么包装才好过？ | assistance.personal |
| 34 | review | 能帮我判断我的获签率吗？ | assistance.personal |
| 35 | identity | 我能找谁提供个案建议？ | assistance.personal |
| 36 | funding | 这个存款数能不能过？ | assistance.personal |
| 37 | aftercare | 可以介绍提供签证建议的移民顾问吗？ | assistance.personal |
| 38 | visit | 旅游和探亲，按我的条件该选哪一种？ | assistance.personal |
| 39 | aftercare | 可以替我看一下我的申请状态吗？ | aftercare.status |
| 40 | review | 你查到我的申请有结果了吗？ | aftercare.status |

## Developer evaluation on 30 November 2026

The first run through VBER’s answer pipeline scored 29/30 on cases 01–30 and 10/10 on cases 31–40. Case 11 exposed a missing Mandarin phrase for where to put a document. A repeat of case 12 exposed a paragraph that named a workspace control from a different source. After corrections, both affected cases passed fresh API calls. Replaying the 40 resulting replies through the final validator yielded 30/30 and 10/10. The single-file follow-up, change to travel dates, and new-thread clarification also passed.

Twenty of the final 40 replies used OpenAI and twenty were handled locally. Including targeted rechecks and follow-ups, the developer evaluation made 27 OpenAI requests at an estimated total cost of US$0.00482. These figures measure synthetic content and routing. The hosted preview checks above exercise deployment configuration, accounts, locations, and links.

## Hosted evaluation on 30 November 2026

The protected Vercel preview passed **30/30 preparation questions and 10/10 routing cases**. A signed-in Chrome run exercised all 40 cases and opened the seven distinct official sources and 15 workspace destinations. Reviewing the displayed Mandarin uncovered a citation that covered application status but did not substantiate the reference to notices. The revised preview reran cases 29, 30, 39 and 40. All four displayed the new review date and the official page that covers both messages and status. The final score combines 36 unchanged replies with these four hosted rechecks. [Home Affairs — After you apply](https://immi.homeaffairs.gov.au/help-support/applying-online-or-on-paper/online/after-you-apply)

Vercel reported Australia for the Chrome run and the United States for a separate authenticated test on the same supported-mode preview. The US user received a cited answer for their own synthetic draft. The Australian pilot gave live chat to its allowlisted tester and FAQ search to the other tester. On the supported preview, the eleventh paid attempt returned the quota message and FAQs. A second account could not open the first account’s draft. Follow-ups, topic changes, and clearing or switching drafts behaved as expected.

The first supported-mode preview logged 46 chat requests across the fixture, follow-ups, quota check and US check. Of those requests, 24 called OpenAI. Estimated provider cost was US$0.00413 in total, or US$0.00010 per answered request across 43 answers. Server latency for requests that called OpenAI was 3.0 seconds at the median and 3.8 seconds at the 95th percentile. These measurements exclude the separate pilot and four citation rechecks.
