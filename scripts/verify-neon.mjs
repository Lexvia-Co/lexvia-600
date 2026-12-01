import { randomUUID } from "node:crypto";
import { checkDatabase, checkRealtime, checkWorkspace } from "../data/diagnostics.ts";
import { checkFunction, checkStorage } from "../lib/neon/services.mjs";

const productionBuild = process.argv.includes("--production-build");
if (productionBuild && process.env.VERCEL_ENV !== "production") process.exit(0);

// A production build only needs the read-only queries its workspace will serve.
const services = productionBuild ? { workspace: checkWorkspace } : {
  postgres: checkDatabase,
  workspace: checkWorkspace,
  "object-storage": checkStorage,
  functions: checkFunction,
  realtime: checkRealtime,
};

// Driver and upstream error messages can include connection URLs or credentials.
function failureDetail(error) {
  const code = error?.cause?.code;
  if (code === "42P01" || code === "42703") {
    return `Postgres ${code}. Check the migrations on the target database branch.`;
  }
  const message = error instanceof Error ? error.message : "";
  const missing = /^Missing [A-Z][A-Z0-9_]*$/.exec(message);
  const status = /\bHTTP ([45]\d{2})\b/.exec(message);
  return missing?.[0] ?? status?.[0] ?? "Service check failed";
}

const runId = randomUUID();
console.log(`Checking Neon services (run ${runId})`);
const checks = await Promise.all(Object.entries(services).map(async ([service, check]) => {
  try {
    return { service, ok: true, detail: await check(runId) };
  } catch (error) {
    return { service, ok: false, detail: failureDetail(error) };
  }
}));
for (const { service, ok, detail } of checks) {
  console.log(`${ok ? "PASS" : "FAIL"} ${service} — ${detail}`);
}
if (checks.some(check => !check.ok)) process.exitCode = 1;
