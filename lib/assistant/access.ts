import "server-only";
import { createHash, createHmac } from "node:crypto";
import { isIP } from "node:net";
import { isSupportedAssistantCountry } from "./supported-locations";

export type AssistantProvider = "openai" | "qwen";
type Env = Readonly<Record<string, string | undefined>>;

export function qwenEndpoint(env: Env) {
  const workspace = env.VBER_QWEN_WORKSPACE_ID?.trim();
  if (!workspace || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(workspace)) return null;
  return `https://${workspace}.cn-beijing.maas.aliyuncs.com/compatible-mode/v1/chat/completions`;
}

const loopbackHost = /^(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/u;

function loopbackDevelopment(request: Pick<Headers, "get">, env: Env) {
  const host = request.get("host");
  if (env.NODE_ENV !== "development" || env.VERCEL || env.VERCEL_ENV || env.VERCEL_URL || env.VBER_ASSISTANT_LOOPBACK_DEV !== "1"
      || env.npm_lifecycle_event !== "dev:assistant" || !host || !loopbackHost.test(host)
      || request.get("forwarded") || request.get("x-vercel-forwarded-for") || request.get("x-vercel-ip-country")) return false;
  const forwardedHost = request.get("x-forwarded-host");
  const forwardedIp = request.get("x-forwarded-for");
  const origin = request.get("origin");
  return (!forwardedHost || forwardedHost === host)
    && (!forwardedIp || ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(forwardedIp))
    && (!origin || origin === "http://" + host);
}

export function assistantRequestAccess(userId: string | null, request: Pick<Headers, "get">, env: Env) {
  const disabled = { provider: null, guestKey: null } as const;
  const host = request.get("host");
  // A listed custom hostname must route directly to Vercel so the edge sees the visitor's IP.
  const canonical = host?.endsWith(".vercel.app") && [env.VERCEL_URL, env.VERCEL_PROJECT_PRODUCTION_URL].includes(host);
  const custom = host && /^(?:[a-z0-9-]+\.)+[a-z]{2,}$/u.test(host)
    && env.VBER_ASSISTANT_HOSTS?.split(",").some(domain => domain.trim().toLowerCase() === host);
  const trusted = env.VERCEL === "1" && (env.VERCEL_ENV === "production" || env.VERCEL_ENV === "preview")
    && (canonical || custom);
  const local = loopbackDevelopment(request, env);
  if (!trusted && !local) return disabled;

  const country = local ? env.VBER_ASSISTANT_DEV_COUNTRY ?? null : request.get("x-vercel-ip-country");
  const mode = env.VBER_ASSISTANT_MODE ?? "supported";
  if (mode !== "supported" && mode !== "pilot") return disabled;
  const isPilot = mode === "pilot" && country === "AU" && !!userId
    && env.VBER_ASSISTANT_PILOT_USER_IDS?.split(",").some(id => id.trim() === userId);
  if (!local && mode !== "supported" && !isPilot) return disabled;

  if (!isSupportedAssistantCountry(country) || !env.OPENAI_API_KEY?.trim()) return disabled;
  const provider = "openai" as const;
  if (userId) return { provider, guestKey: null };
  // A loopback-only instance shares one anonymous development allowance across restarts.
  if (local) return { provider, guestKey: createHash("sha256").update("vber:loopback-dev-guest").digest("hex") };
  const secret = env.VBER_ASSISTANT_GUEST_SECRET;
  const ip = request.get("x-vercel-forwarded-for");
  if (!secret || secret.trim().length < 32 || !ip || !isIP(ip)) return disabled;
  // Keep the rate-limit counter stable without storing addresses or creating a cross-site identifier.
  const guestKey = createHmac("sha256", secret).update("vber-assistant-guest:" + ip).digest("hex");
  return { provider, guestKey };
}

export function pilotAccessAllowed(userId: string, request: Pick<Headers, "get">, env: Env) {
  return Boolean(userId && assistantRequestAccess(userId, request, env).provider);
}
