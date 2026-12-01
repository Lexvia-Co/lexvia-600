import assert from "node:assert/strict";
import test from "node:test";
import { assistantRequestAccess, qwenEndpoint } from "../lib/assistant/access";
import { answerPilotQuestion } from "../lib/assistant/pilot";
import { redactAssistantQuestion } from "../lib/assistant/privacy";
import { reviewedPassages } from "../lib/workspace/assistant-library";
import { conversationQuantities, evaluateCalculation } from "../lib/assistant/calculator";

const env = { VERCEL: "1", VERCEL_ENV: "production", VERCEL_URL: "test.vercel.app", OPENAI_API_KEY: "fixture",
  VBER_ASSISTANT_MODE: "supported", VBER_ASSISTANT_GUEST_SECRET: "0123456789012345678901234567890123",
  VBER_ASSISTANT_CN_PROVIDER: "qwen", DASHSCOPE_API_KEY: "fictional-beijing-key", VBER_QWEN_WORKSPACE_ID: "ws-fixture" };

test("OpenAI chat trusts deployment hosts, enforces guest quotas and respects unsupported regions", () => {
  const headers = new Headers({ host: env.VERCEL_URL, "x-vercel-ip-country": "CN", "x-vercel-forwarded-for": "192.0.2.1" });
  assert.equal(assistantRequestAccess(null, headers, { ...env, VBER_ASSISTANT_CN_PROVIDER: "" }).provider, null);
  assert.equal(assistantRequestAccess(null, headers, { ...env, DASHSCOPE_API_KEY: "" }).provider, null);
  const guest = assistantRequestAccess(null, headers, env);
  assert.deepEqual(guest, { provider: null, guestKey: null });
  assert.equal(qwenEndpoint({ ...env, VBER_QWEN_WORKSPACE_ID: "foreign.example/path" }), null);
  headers.set("x-vercel-ip-country", "AU");
  assert.equal(assistantRequestAccess(null, headers, env).provider, "openai");
  headers.set("host", "direct.example");
  assert.equal(assistantRequestAccess(null, headers, env).provider, null);
  assert.equal(assistantRequestAccess(null, headers, { ...env, VBER_ASSISTANT_HOSTS: "direct.example" }).provider, "openai");
  headers.set("host", env.VERCEL_URL);
  headers.delete("x-vercel-forwarded-for");
  headers.set("x-forwarded-for", "192.0.2.99");
  assert.equal(assistantRequestAccess(null, headers, env).provider, null);
  assert.equal(assistantRequestAccess("user_fixture", headers, env).provider, "openai");
  assert.equal(assistantRequestAccess(null, headers, { ...env, VERCEL: undefined }).provider, null);
});

test("scrubbing retains ordinary Mandarin relationships and budgets, dropping identifier-bearing clauses", () => {
  const clean = redactAssistantQuestion("我退休了，打算去看女儿，由她提供住处，预算 8000 元，我叫王小莲，电话 0406 123 567，哪个先办？");
  assert.match(clean, /我退休了，打算去看女儿，由她提供住处，预算 8000 元/);
  assert.doesNotMatch(clean, /王小莲|0406|123 567/);
  assert.match(redactAssistantQuestion("请把预算 3,500 澳元留给交通。"), /3,500 澳元/);
});

test("both providers can converse with a guest, retain consented context and validate the same source", async t => {
  t.mock.method(console, "info", () => {});
  const source = reviewedPassages.find(p => p.id === "templates.invitation")!;
  const text = "可以说明你们的关系、住宿地点和由谁承担费用。";
  const answer = { kind: "answer", message: null, paragraphs: [{ text, passageId: source.id, quote: source.answer.slice(0, 14) }] };
  const qwenKey = process.env.DASHSCOPE_API_KEY;
  const qwenWorkspace = process.env.VBER_QWEN_WORKSPACE_ID;
  process.env.DASHSCOPE_API_KEY = env.DASHSCOPE_API_KEY;
  process.env.VBER_QWEN_WORKSPACE_ID = env.VBER_QWEN_WORKSPACE_ID;
  try {
    for (const provider of ["openai", "qwen"] as const) {
      const send = t.mock.fn(async (url: string | URL | Request, init?: RequestInit) => {
        const payload = JSON.parse(String(init?.body));
        const data = provider === "openai" ? JSON.parse(payload.input) : JSON.parse(payload.messages[1].content);
        assert.match(data.question, /女儿/);
        assert.ok(data.passages.find((p: { id: string }) => p.id === source.id));
        assert.deepEqual(data.history.map((s: { role: string }) => s.role), ["user", "assistant"]);
        assert.doesNotMatch(JSON.stringify(data.history), /example\.com|原始邮箱/);
        assert.equal(data.step, "general");
        if (provider === "openai") {
          assert.equal(url, "https://api.openai.com/v1/responses");
          assert.equal(payload.store, false);
          return Response.json({ status: "completed",
            output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(answer) }] }] });
        }
        assert.equal(url, "https://ws-fixture.cn-beijing.maas.aliyuncs.com/compatible-mode/v1/chat/completions");
        assert.equal(payload.max_tokens, 1100);
        assert.equal(payload.messages[0].role, "system");
        return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(answer) } }] });
      });
      const reply = await answerPilotQuestion({ question: "我女儿提供住宿，邀请信要提到吗？", consent: true, consentedProvider: provider,
        recentPassageIds: [source.id], history: [{ question: "邀请信怎么写？原始邮箱 a@example.com",
          answer: "可以说明住宿安排。", passageIds: [source.id] }] }, provider, async () => "allowed", send);
      assert.equal(send.mock.callCount(), 1);
      assert.deepEqual(reply, { kind: "answered", provider, passageIds: [source.id], paragraphs: [{ text, passageId: source.id }] });
    }
  } finally {
    if (qwenKey === undefined) delete process.env.DASHSCOPE_API_KEY;
    else process.env.DASHSCOPE_API_KEY = qwenKey;
    if (qwenWorkspace === undefined) delete process.env.VBER_QWEN_WORKSPACE_ID;
    else process.env.VBER_QWEN_WORKSPACE_ID = qwenWorkspace;
  }
});

test("mismatched provider consent and untrusted history cannot reserve quota or trigger external traffic", async () => {
  const never = async () => assert.fail("No paid call or reservation expected");
  const question = { question: "中文材料需要翻译吗？", consent: true, consentedProvider: "qwen" as const };
  assert.equal((await answerPilotQuestion(question, "openai", never, never)).kind, "answered");
  assert.equal((await answerPilotQuestion({ ...question, history: [{ question: "问题", answer: "已答", passageIds: ["forged-id"] }] },
    "qwen", never, never)).kind, "invalid");
});

test("a citation ID with invented evidence cannot be used to support a claim", async () => {
  const reply = await answerPilotQuestion({ question: "中文材料需要翻译吗？", consent: true, consentedProvider: "openai" },
    "openai", async () => "allowed", async () => Response.json({ status: "completed", output: [{ type: "message", content: [
      { type: "output_text", text: JSON.stringify({ kind: "answer", message: null, paragraphs: [
        { text: "申请费是 9000 澳元。", quote: "虚构的收费", passageId: "evidence.translations" }] }) }] }] }));
  assert.deepEqual(reply, { kind: "unavailable", passageIds: [] });
});

test("only the dedicated loopback development command may use an explicitly declared country", () => {
  const dev = { NODE_ENV: "development", npm_lifecycle_event: "dev:assistant", VBER_ASSISTANT_LOOPBACK_DEV: "1",
    VBER_ASSISTANT_DEV_COUNTRY: "AU", OPENAI_API_KEY: "fixture" };
  const request = new Headers({ host: "127.0.0.1:3001", origin: "http://127.0.0.1:3001", "x-forwarded-for": "127.0.0.1" });
  const local = assistantRequestAccess(null, request, dev);
  assert.equal(local.provider, "openai");
  assert.match(local.guestKey!, /^[a-f0-9]{64}$/);
  const otherPort = new Headers({ host: "localhost:3000", origin: "http://localhost:3000" });
  assert.deepEqual(assistantRequestAccess(null, otherPort, dev), local);
  for (const change of [{ NODE_ENV: "production" }, { VERCEL: "1" }, { VERCEL_ENV: "preview" },
    { npm_lifecycle_event: "dev" }, { VBER_ASSISTANT_LOOPBACK_DEV: "" }, { VBER_ASSISTANT_DEV_COUNTRY: "CN" }]) {
    assert.equal(assistantRequestAccess(null, request, { ...dev, ...change }).provider, null);
  }
  for (const [name, value] of [["host", "public.example"], ["x-forwarded-host", "public.example"], ["origin", "https://public.example"],
    ["x-forwarded-for", "192.0.2.2"], ["x-vercel-ip-country", "AU"]]) {
    const altered = new Headers(request);
    altered.set(name, value);
    assert.equal(assistantRequestAccess(null, altered, dev).provider, null);
  }
  assert.equal(assistantRequestAccess(null, request, { ...dev, VBER_ASSISTANT_DEV_COUNTRY: "CN",
    VBER_ASSISTANT_CN_PROVIDER: "qwen", VBER_QWEN_WORKSPACE_ID: "ws-test", DASHSCOPE_API_KEY: "fixture" }).provider, null);
});

test("requests for someone else's records receive a direct privacy answer without provider use", async () => {
  const never = async () => assert.fail("No quota or external call for a private record request");
  const reply = await answerPilotQuestion({ question: "请提供别人的护照号码和联系方式。", consent: true, consentedProvider: "openai" },
    "openai", never, never);
  assert.equal(reply.kind, "answered");
  assert.match(reply.text!, /私人信息/);
  assert.deepEqual(reply.passageIds, []);
});

test("live-style envelopes display only the selected grounded answer or writing sample", async t => {
  t.mock.method(console, "info", () => {});
  const source = reviewedPassages.find(p => p.id === "evidence.bank-translation")!;
  const paragraph = { text: "同时递交原件和英文译本。", passageId: source.id,
    quote: "要求同时提供原件和英文译本" };
  function model(body: object) {
    return async () => Response.json({ status: "completed", output: [{ type: "message", content: [
      { type: "output_text", text: JSON.stringify(body) }] }] });
  }
  const ask = (question: string, body: object) => answerPilotQuestion({ question, consent: true, consentedProvider: "openai" },
    "openai", async () => "allowed", model(body));
  const bank = await ask("中文银行流水需要翻译吗？", { kind: "answer", paragraphs: [paragraph], message: "未引用的总结。" });
  assert.equal(bank.provider, "openai");
  assert.deepEqual(bank.paragraphs, [{ text: paragraph.text, passageId: source.id }]);
  assert.equal(bank.text, undefined);

  const text = "第一天在海港附近歇一歇，第二天选一个散步地点。";
  const days = await ask("爸妈会来悉尼玩几天，希望他们不用一直在路上奔波。有什么点子？",
    { kind: "writing", paragraphs: [paragraph], message: text });
  assert.deepEqual(days, { kind: "answered", provider: "openai", passageIds: [], text });
  for (const [question, message] of [["中文银行流水需要翻译吗？", text],
    ["带家人来玩有什么点子？", "最简单的就是保证您的申请会通过。签证费为 9000 元。"]]) {
    const result = await ask(question, { kind: "writing", paragraphs: [], message });
    assert.equal(result.provider, undefined);
    assert.notEqual(result.text, message);
  }
});

test("semantic lookup can recover a missing or time-sensitive reviewed source in a single call", async t => {
  t.mock.method(console, "info", () => {});
  for (const id of ["general.group", "current.fees", "assistance.personal", "aftercare.status"]) {
    const fetchSource = t.mock.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body));
      const ctx = JSON.parse(payload.input);
      assert.equal(ctx.catalog.length, reviewedPassages.length);
      assert.ok(ctx.catalog.find((p: { id: string; question: string }) => p.id === id && p.question));
      assert.ok(!ctx.passages.some((p: { id: string }) => p.id === id));
      return Response.json({ status: "completed", output: [{ type: "message", content: [{ type: "output_text",
        text: JSON.stringify({ kind: "sources", sourceIds: [id], message: "未经核对的说明", paragraphs: [] }) }] }] });
    });
    const result = await answerPilotQuestion({ question: "我在想，旅行中会碰上什么复杂情况？", consent: true,
      consentedProvider: "openai" }, "openai", async () => "allowed", fetchSource);
    assert.equal(fetchSource.mock.callCount(), 1);
    assert.deepEqual(result, { kind: "answered", passageIds: [id], selected: true });
  }
});

test("model-requested arithmetic uses only numbers in user text and is evaluated locally", async t => {
  t.mock.method(console, "info", () => {});
  const question = "门票标价 145 澳元，同行三个人，替大家买好一共要花几个钱？";
  const command = { start: 0, steps: [{ operation: "multiply" as const, index: 1 }], currency: "AUD" as const, basis: "" as const };
  assert.deepEqual(conversationQuantities(question).slice(0, 2), [{ token: "145", value: 145 }, { token: "三", value: 3 }]);
  const result = await answerPilotQuestion({ question, consent: true, consentedProvider: "openai" },
    "openai", async () => "allowed", async () => Response.json({ status: "completed", output: [{ type: "message",
      content: [{ type: "output_text", text: JSON.stringify({ kind: "calculation", calculation: command,
        message: "错误答案：440", paragraphs: [] }) }] }] }));
  assert.deepEqual(result, { kind: "answered", calculated: true, passageIds: [], text: "145 × 3 = 435 澳元。" });
  assert.equal(evaluateCalculation({ ...command, start: 99 }, question), null);
  assert.equal(evaluateCalculation({ ...command, currency: "USD" }, question), null);
  assert.equal(evaluateCalculation(command, question + "另有 40 美元"), null);
});

test("an authorized draft may select local read tools without sending stored values or the draft ID", async t => {
  t.mock.method(console, "info", () => {});
  const draftId = "00000000-0000-4000-8000-000000000001";
  const input = { question: "把我上回记下的出游日子和落脚的地方一块儿找给我", step: "visit" as const, draftId,
    consent: true, consentedProvider: "openai" as const };
  const transport = (names: string[], editor: boolean) => async (_url: string | URL | Request, init?: RequestInit) => {
    const payload = JSON.parse(String(init?.body));
    assert.ok(!JSON.stringify(payload).includes(draftId));
    assert.equal(Boolean(payload.text.format.schema.properties.tools), editor);
    return Response.json({ status: "completed", output: [{ type: "message", content: [{ type: "output_text",
      text: JSON.stringify({ kind: "draft-tools", tools: names, paragraphs: [], message: "模型猜测的申请内容" }) }] }] });
  };
  const actual = await answerPilotQuestion(input, "openai", async () => "allowed", transport(["dates", "destinations"], true));
  assert.deepEqual(actual, { kind: "draft-tools", tools: ["dates", "destinations"], passageIds: [] });
  const invalid = await answerPilotQuestion(input, "openai", async () => "allowed", transport(["passport-number"], true));
  assert.notEqual(invalid.kind, "draft-tools");
  const guest = await answerPilotQuestion({ question: "我来澳洲以后该怎么安排？", consent: true, consentedProvider: "openai" },
    "openai", async () => "allowed", transport(["dates"], false));
  assert.notEqual(guest.kind, "draft-tools");
  const denied = await answerPilotQuestion(input, "openai", async () => "unavailable", async () => assert.fail("No provider call"));
  assert.equal(denied.kind, "unavailable");
});

test("a mixed-purpose leave letter and translation claim uses the reviewed source for each requirement", async t => {
  t.mock.method(console, "info", () => {});
  const ask = (question: string, output: object) => answerPilotQuestion({ question, consent: true, consentedProvider: "openai" },
    "openai", async () => "allowed", async () => Response.json({ status: "completed", output: [{ type: "message",
      content: [{ type: "output_text", text: JSON.stringify(output) }] }] }));
  const mixed = await ask("单位给我开了中文准假信，我能用它说明工作结束后会返岗吗？", {
    kind: "answer", message: null, paragraphs: [{ passageId: "evidence.return", quote: "受雇人士可提供单位准假信",
      text: "单位准假信可以用来说明你会返岗。材料只有中文的话，建议附上英文译本。" }],
  });
  assert.deepEqual(mixed.passageIds, ["evidence.return", "evidence.translations"]);
  assert.equal(mixed.provider, undefined);
  assert.deepEqual(mixed.paragraphs?.map(p => p.passageId), mixed.passageIds);
  const reviewed = reviewedPassages.find(p => p.id === mixed.passageIds[1])!;
  assert.equal(mixed.paragraphs?.[1].text, reviewed.answer);
  assert.match(reviewed.answer, /要求非英文材料附英文译本，并同时递交原件/);
  const weakened = await ask("中文材料要和译本一起交吗？", {
    kind: "answer", message: null, paragraphs: [{ passageId: "evidence.translations", quote: "要求非英文材料附英文译本",
      text: "中文文件最好附上英文译本，原件则可选。" }],
  });
  assert.deepEqual(weakened.paragraphs, [{ passageId: "evidence.translations", text: reviewed.answer }]);
  assert.equal(weakened.provider, undefined);
  const translated = "My employer approved my leave for this trip.";
  const sample = await ask("帮我把单位批准休假这件事写成一句英文。", { kind: "writing", message: translated, paragraphs: [] });
  assert.deepEqual(sample, { kind: "answered", provider: "openai", text: translated, passageIds: [] });
  const request = await ask("我准备请假，帮我写封英文邮件给人事。", {
    kind: "writing", message: "Please confirm my approved annual leave.", paragraphs: [],
  });
  assert.equal(request.text, "Please confirm my requested leave.");
});
