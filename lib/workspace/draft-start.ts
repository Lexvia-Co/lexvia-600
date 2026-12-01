export const TRIP_PURPOSES = { holiday: "自由行", visit: "探亲", business: "商业" } as const;
export type TripPurpose = keyof typeof TRIP_PURPOSES;

export function isTripPurpose(value: unknown): value is TripPurpose {
  return typeof value === "string" && Object.hasOwn(TRIP_PURPOSES, value);
}

export const ACCOUNT_TYPES = { individual: "个人账号", family: "家庭账号", group: "团体账号" } as const;
export type RegistrationMode = keyof typeof ACCOUNT_TYPES;

export function isRegistrationMode(value: unknown): value is RegistrationMode {
  return typeof value === "string" && Object.hasOwn(ACCOUNT_TYPES, value);
}

export const MAX_AGE = 120;
export const MAX_TRAVELLERS = 2_147_483_647;

export function isValidAge(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= MAX_AGE;
}

export function isValidCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= MAX_TRAVELLERS;
}

export function recommendAccountType(age: number, count: number, purpose: TripPurpose): RegistrationMode {
  if (count === 1) return age < 18 ? "family" : "individual";
  return purpose === "business" || count >= 5 ? "group" : "family";
}

export function applicationStartPath(query: URLSearchParams) {
  return query.size ? `/applications/new?${query}` : "/applications/new";
}

// Carry only the guide's known fields into a forced redirect. Other return URLs
// (for example an application opened before login) follow Clerk's normal flow.
export function guideParams(target: string | null) {
  if (!target || !(target === "/applications/new" || target.startsWith("/applications/new?"))) return null;
  const source = new URLSearchParams(target.split("?")[1]);
  const clean = new URLSearchParams();
  const age = source.get("age");
  const count = source.get("count");
  const purpose = source.get("purpose");
  const mode = source.get("mode");
  if (age && /^\d+$/.test(age) && isValidAge(Number(age))) clean.set("age", age);
  if (count && /^\d+$/.test(count) && isValidCount(Number(count))) clean.set("count", count);
  if (isTripPurpose(purpose)) clean.set("purpose", purpose);
  if (isRegistrationMode(mode)) clean.set("mode", mode);
  return clean;
}
