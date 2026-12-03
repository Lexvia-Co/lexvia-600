# VBER UI guidelines

## Questions throughout the app

**Default to multiple-choice options or clearly labeled answer buttons for every question.** Let users select one answer or several, as the question requires. Show a free-text field only when the answer requires typing, such as a full name or an explanation in the user’s own words.

## App name and language

Use **VBER** wherever the app name appears. Write user-facing text in **Mandarin Chinese**, including navigation, buttons, form labels, help text, and error messages. Keep legal terms and other specialized terminology in their original language, and write any surrounding explanation in Mandarin.

**Every term related to application materials must appear in both Simplified Chinese and English wherever it appears in the app.** Show the Chinese term followed by the English term in parentheses, for example 银行对账单（bank statement）. Use the official English wording when available. Apply this rule throughout checklists, upload prompts, questions, help text, and chat replies.

## UI component decisions

**Use the [repository shadcn/ui skill](../.agents/skills/shadcn/SKILL.md) whenever a task involves a UI component decision.** This applies during planning, design, implementation, and review, including when selecting a form control, composing a page, or changing how a component looks or behaves.

shadcn/ui is the project's only UI design framework. Reuse existing project components first. If a component is missing, check the shadcn/ui registry and compose its primitives using the project's variants and theme tokens.

Before implementing a UI change, also consult [Modern Web Guidance](../.agents/skills/modern-web-guidance/SKILL.md) for the relevant browser behavior and accessibility requirements.

## Registration

Applicants can register with a username or an email address. In each Clerk instance, enable both identifiers for sign-up and sign-in and turn off **Require at sign-up** for each. Keep passwords required and **Verify at sign-up** enabled for email. Clerk’s prebuilt form handles email verification and social sign-up.
