import { spawn } from "node:child_process";
import { lookup } from "node:dns/promises";
import { createRequire } from "node:module";
import { parseArgs } from "node:util";

const args = process.argv.slice(2);
const { values, tokens } = parseArgs({ args, tokens: true, strict: false, allowPositionals: true,
  options: { country: { type: "string" }, hostname: { type: "string", short: "H" } } });
if (process.env.VERCEL || process.env.NODE_ENV === "production") throw new Error("Use this command only for local development.");
if (values.country !== undefined && !/^[A-Z]{2}$/.test(values.country)) throw new Error("Pass your actual two-letter country.");
const excluded = new Set();
for (const token of tokens) {
  if (token.kind === "option" && token.name === "country") {
    excluded.add(token.index);
    if (!token.inlineValue) excluded.add(token.index + 1);
  }
}
const nextArgs = args.filter((_, index) => !excluded.has(index));
if (!values.hostname) nextArgs.unshift("--hostname", "localhost");
const loopback = tokens.every(token => token.kind !== "option" || token.name !== "hostname"
  || ["localhost", "127.0.0.1"].includes(token.value));
if (loopback) {
  const addresses = await lookup("localhost", { all: true });
  if (!addresses.length || addresses.some(({ address }) => !["127.0.0.1", "::ffff:127.0.0.1", "::1"].includes(address))) {
    throw new Error("The assistant developer command requires localhost to resolve exclusively to loopback.");
  }
}

const require = createRequire(import.meta.url);
const child = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "dev", ...nextArgs], {
  stdio: "inherit",
  env: { ...process.env, NODE_ENV: "development", VBER_ASSISTANT_LOOPBACK_DEV: loopback ? "1" : "0",
    ...(values.country && { VBER_ASSISTANT_DEV_COUNTRY: values.country }) },
});
child.on("error", error => { console.error(error.message); process.exitCode = 1; });
child.on("exit", code => { process.exitCode = code ?? 1; });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
