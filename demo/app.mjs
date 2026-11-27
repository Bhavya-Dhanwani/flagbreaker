// A small shop with realistic, hidden flag bugs. Every path looks fine with the live flags.
import { Flagsmith } from "flagsmith-nodejs";

// Fallbacks used when Flagsmith is unreachable or a flag no longer exists.
const FALLBACK = { legacy_export: true }; // bug: left "on" from before the migration

const flagsmith = new Flagsmith({
  environmentKey: process.env.FLAGSMITH_ENV_KEY,
  apiUrl: process.env.FLAGSMITH_API_URL ?? `${process.env.FLAGSMITH_URL}/api/v1/`,
  retries: 0,
  requestTimeoutSeconds: 5,
  defaultFlagHandler: (name) => ({ enabled: FALLBACK[name] ?? false, value: undefined, isDefault: true }),
});

export async function checkout(price) {
  const flags = await flagsmith.getEnvironmentFlags();
  const order = flags.isFeatureEnabled("new_checkout") ? { summary: { total: price } } : { total: price };
  if (flags.isFeatureEnabled("express_pay")) return `paid ${order.total.toFixed(2)} (express)`; // bug: old order shape
  return `paid ${(order.summary?.total ?? order.total).toFixed(2)}`;
}

export async function exportUsers() {
  const flags = await flagsmith.getEnvironmentFlags();
  const user = { name: "Asha", passwordHash: "x9f..." };
  return flags.isFeatureEnabled("legacy_export") ? [user] : [{ name: user.name }];
}

export async function page() {
  const flags = await flagsmith.getEnvironmentFlags();
  return ["dark_mode", "new_search", "promo_banner"].filter((n) => flags.isFeatureEnabled(n)).join(" ") || "plain";
}
