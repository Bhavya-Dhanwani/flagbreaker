// A "scenario" is { outage: true } or { changes: { flagName: "on" | "off" | "deleted" } }.

/** Rewrite one Flagsmith flag list according to the scenario. */
export function mutate(flags, changes = {}) {
  return flags
    .filter((f) => changes[f.feature.name] !== "deleted")
    .map((f) => (f.feature.name in changes ? { ...f, enabled: changes[f.feature.name] === "on" } : f));
}

/** Delta debugging (Zeller's ddmin): smallest subset of `items` for which `fails` is still true. */
export async function ddmin(items, fails) {
  let n = 2;
  while (items.length >= 2) {
    const size = Math.ceil(items.length / n);
    const chunks = [];
    for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
    let reduced = false;
    for (const chunk of chunks) {
      if (await fails(chunk)) { items = chunk; n = 2; reduced = true; break; }
    }
    if (!reduced && chunks.length > 2) {
      for (const chunk of chunks) {
        const rest = items.filter((x) => !chunk.includes(x));
        if (await fails(rest)) { items = rest; n = Math.max(n - 1, 2); reduced = true; break; }
      }
    }
    if (!reduced) {
      if (n >= items.length) break;
      n = Math.min(items.length, n * 2);
    }
  }
  return items;
}

/**
 * Find which flag states break the app.
 * live: { flag: boolean }. run(scenario) resolves true when the user's tests pass.
 *
 * 2-way guarantee: baseline + single flips cover three of the four on/off combinations of every pair.
 * The fourth (both flipped) is covered by flipping everything at once, splitting around known culprits
 * so one bug cannot hide another.
 */
export async function explore(live, run, { maxRuns = 200, random = 10, seed = 1, log = () => {} } = {}) {
  const cache = new Map();
  let runs = 0;
  let truncated = false;
  const passes = async (scenario) => {
    const key = JSON.stringify(scenario.outage ? "outage" : Object.entries(scenario.changes).sort());
    if (!cache.has(key)) {
      if (runs >= maxRuns) { truncated = true; return true; }
      runs++;
      const ok = await run(scenario);
      log(scenario, ok);
      cache.set(key, ok);
    }
    return cache.get(key);
  };

  const names = Object.keys(live).sort();
  const flip = (n) => (live[n] ? "off" : "on");
  const flips = (set) => ({ changes: Object.fromEntries(set.map((n) => [n, flip(n)])) });
  const findings = [];

  if (!(await passes({ outage: true }))) findings.push({ type: "outage" });
  for (const n of names) {
    if (!(await passes({ changes: { [n]: "deleted" } }))) findings.push({ type: "deleted", changes: { [n]: "deleted" } });
    if (!(await passes(flips([n])))) findings.push({ type: "combo", changes: flips([n]).changes });
  }

  const culprits = findings.filter((f) => f.type === "combo").map((f) => Object.keys(f.changes));
  const search = async (set) => {
    const min = await ddmin(set, async (s) => !(await passes(flips(s))));
    culprits.push(min);
    findings.push({ type: "combo", changes: flips(min).changes });
  };

  const queue = [names];
  const seen = new Set();
  while (queue.length && !truncated) {
    const set = queue.shift();
    if (set.length < 2 || seen.has(set.join())) continue;
    seen.add(set.join());
    let hit = culprits.find((c) => c.every((n) => set.includes(n)));
    if (!hit) {
      if (await passes(flips(set))) continue;
      await search(set);
      hit = culprits.at(-1);
    }
    for (const n of hit) queue.push(set.filter((x) => x !== n));
  }

  // Random subsets, to catch bugs that need 3+ flags in a mixed state. Seeded, so runs are repeatable.
  let state = seed;
  const coin = () => (state = (state * 48271) % 2147483647) % 2 === 0;
  for (let i = 0; i < random && !truncated; i++) {
    const set = names.filter(coin);
    if (set.length < 2 || culprits.some((c) => c.every((n) => set.includes(n)))) continue;
    if (!(await passes(flips(set)))) await search(set);
  }

  return { findings, runs, truncated };
}
