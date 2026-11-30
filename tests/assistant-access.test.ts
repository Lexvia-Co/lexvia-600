import assert from "node:assert/strict";
import test from "node:test";
import { pilotAccessAllowed } from "../lib/assistant/access";

const deployment = {
  VERCEL: "1",
  VERCEL_ENV: "production",
  VERCEL_URL: "vber-deployment.vercel.app",
  VERCEL_PROJECT_PRODUCTION_URL: "vber-site.vercel.app",
  OPENAI_API_KEY: "fixture",
  VBER_ASSISTANT_PILOT_USER_IDS: "user_tester",
};

function request(country: string | null, host = deployment.VERCEL_URL) {
  const headers = new Headers({ host });
  if (country !== null) headers.set("x-vercel-ip-country", country);
  return headers;
}

test("explicit pilot restricts access to the Australian allowlist and unknown modes disable access", () => {
  const env = { ...deployment, VBER_ASSISTANT_MODE: "pilot" };
  assert.equal(pilotAccessAllowed("user_tester", request("AU"), env), true);
  assert.equal(pilotAccessAllowed("user_regular", request("AU"), env), false);
  assert.equal(pilotAccessAllowed("user_tester", request("NZ"), env), false);
  assert.equal(pilotAccessAllowed("user_regular", request("NZ"), deployment), true);
  for (const mode of ["off", "", "public", "SUPPORTED"]) {
    assert.equal(pilotAccessAllowed("user_tester", request("AU"), { ...deployment, VBER_ASSISTANT_MODE: mode }), false);
  }
});

test("supported rollout accepts listed countries and territories and requires an exact verified code", () => {
  const env = { ...deployment, VBER_ASSISTANT_MODE: "supported", VBER_ASSISTANT_PILOT_USER_IDS: undefined };
  for (const country of ["AU", "NZ", "US", "CA", "TW", "JP", "SG", "GB", "FR", "BJ", "BF", "RS", "AX", "KY", "MF", "PS", "SH", "WF"]) {
    assert.equal(pilotAccessAllowed("user_regular", request(country, deployment.VERCEL_PROJECT_PRODUCTION_URL), env), true, country);
  }
  for (const country of [null, "", "CN", "HK", "MO", "RU", "UA", "PR", "SX", "XX", "ZZ", "au", "AU,CN"]) {
    const headers = request(country);
    headers.set("x-vercel-ip-country-region", "30");
    headers.set("cf-ipcountry", "AU");
    assert.equal(pilotAccessAllowed("user_tester", headers, env), false, String(country));
  }
});

test("supported rollout requires authentication, a key, and a direct trusted Vercel deployment", () => {
  const env = { ...deployment, VBER_ASSISTANT_MODE: "supported" };
  assert.equal(pilotAccessAllowed("", request("US"), env), false);
  for (const overrides of [{ VERCEL: undefined }, { VERCEL_ENV: "development" }, { OPENAI_API_KEY: " " }]) {
    assert.equal(pilotAccessAllowed("user_regular", request("US"), { ...env, ...overrides }), false);
  }
  for (const host of ["www.example.com", "foreign.vercel.app"]) {
    const headers = request("US", host);
    headers.set("x-forwarded-host", deployment.VERCEL_URL);
    assert.equal(pilotAccessAllowed("user_regular", headers, env), false);
  }
});
