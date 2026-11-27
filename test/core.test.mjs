import assert from "node:assert";
import { test } from "node:test";
import { ddmin, explore, mutate } from "../src/core.mjs";

const live = Object.fromEntries("abcdefgh".split("").map((n) => [n, false]));
const on = (s, n) => s.changes?.[n] === "on";

test("mutate flips and deletes", () => {
  const flags = [{ feature: { name: "a" }, enabled: false }, { feature: { name: "b" }, enabled: true }];
  assert.deepStrictEqual(mutate(flags, { a: "on", b: "deleted" }), [{ feature: { name: "a" }, enabled: true }]);
});

test("ddmin isolates the guilty pair", async () => {
  const min = await ddmin([1, 2, 3, 4, 5, 6, 7, 8], async (s) => s.includes(3) && s.includes(7));
  assert.deepStrictEqual(min.sort(), [3, 7]);
});

test("explore finds overlapping and independent pair bugs without masking", async () => {
  const bugs = [["a", "b"], ["a", "c"], ["f", "g"]];
  const { findings, runs } = await explore(live, async (s) => !bugs.some(([x, y]) => on(s, x) && on(s, y)));
  assert.deepStrictEqual(findings.map((f) => Object.keys(f.changes).sort().join()).sort(), ["a,b", "a,c", "f,g"]);
  assert.ok(runs < 100, `used ${runs} runs`);
});

test("explore reports outage and deletion", async () => {
  const { findings } = await explore(live, async (s) => !s.outage && s.changes.d !== "deleted");
  assert.deepStrictEqual(findings.map((f) => f.type), ["outage", "deleted"]);
});

test("a healthy app has no findings", async () => {
  const { findings, truncated } = await explore(live, async () => true);
  assert.deepStrictEqual([findings, truncated], [[], false]);
});

test("hitting the run limit is reported", async () => {
  const { truncated, runs } = await explore(live, async () => true, { maxRuns: 3 });
  assert.deepStrictEqual([truncated, runs], [true, 3]);
});
