#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import { parseArgs } from "node:util";
import { explore } from "./core.mjs";
import { startProxy } from "./proxy.mjs";

const USAGE = `flagbreaker [options] -- <test command>

  --upstream <url>   your Flagsmith (default: $FLAGSMITH_URL or http://localhost:8000)
  --max-runs <n>     stop after n test runs (default 200)
  --random <n>       extra random combinations for 3+ flag bugs (default 10)
  --timeout <sec>    per test run; a hang counts as a failure (default 60)

Your app must send Flagsmith requests to $FLAGSMITH_API_URL while under test.`;

const split = process.argv.indexOf("--");
const { values: opt } = parseArgs({
  args: process.argv.slice(2, split < 0 ? undefined : split),
  options: {
    upstream: { type: "string", default: process.env.FLAGSMITH_URL ?? "http://localhost:8000" },
    "max-runs": { type: "string", default: "200" },
    random: { type: "string", default: "10" },
    timeout: { type: "string", default: "60" },
    help: { type: "boolean" },
  },
});
const command = split < 0 ? "" : process.argv.slice(split + 1).join(" ");
const die = (msg) => { console.error(msg); process.exit(2); };
if (opt.help || !command) die(USAGE);

const proxy = await startProxy(opt.upstream);

const killTree = (child) =>
  process.platform === "win32" ? spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"]) : process.kill(-child.pid, "SIGKILL");

let lastOutput = "";
const runTests = (scenario) =>
  new Promise((resolve) => {
    proxy.scenario = scenario;
    const env = { ...process.env, FLAGSMITH_API_URL: proxy.url };
    delete env.NODE_TEST_CONTEXT;
    const child = spawn(command, { shell: true, env, detached: process.platform !== "win32" });
    let out = "";
    const keep = (d) => (out = (out + d).slice(-4000));
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);
    const timer = setTimeout(() => killTree(child), Number(opt.timeout) * 1000);
    child.on("close", (code) => { clearTimeout(timer); lastOutput = out; resolve(code === 0); });
  });

const describe = (s) => (s.outage ? "Flagsmith is down" : Object.entries(s.changes).map(([n, v]) => `${n}=${v.toUpperCase()}`).join(" + "));

console.log(`Baseline: running your tests against live flags from ${opt.upstream}`);
if (!(await runTests({ changes: {} }))) die(`${lastOutput}\nTests fail with the live flags. Fix that first.`);
const live = proxy.live;
if (!Object.keys(live).length)
  die("Tests passed, but no flags were requested through the proxy.\nPoint your Flagsmith SDK's API URL at $FLAGSMITH_API_URL (see README).");
console.log(`Found ${Object.keys(live).length} flags: ${Object.entries(live).map(([n, v]) => `${n}=${v ? "on" : "off"}`).join(", ")}\n`);

const { findings, runs, truncated } = await explore({ ...live }, runTests, {
  maxRuns: Number(opt["max-runs"]),
  random: Number(opt.random),
  log: (s, ok) => console.log(`  ${ok ? "pass" : "FAIL"}  ${describe(s)}`),
});

// A flaky test suite would produce invented culprits, so re-check the live state at the end.
const stable = await runTests({ changes: {} });
proxy.close();

console.log(`\n${"=".repeat(60)}`);
if (!stable) console.log("WARNING: tests now fail on live flags. Your suite looks flaky; do not trust these results.");
for (const f of findings) {
  if (f.type === "outage") console.log("x  Your app breaks when Flagsmith is DOWN (check your fallback defaults)");
  else if (f.type === "deleted") console.log(`x  Deleting "${Object.keys(f.changes)[0]}" breaks your app`);
  else console.log(`x  Breaks when: ${describe(f)}`);
}
if (!findings.length) console.log("ok No breaking flag state found by these tests.");
if (truncated) console.log(`!  Stopped at --max-runs ${opt["max-runs"]}; the search is incomplete.`);
console.log(`${findings.length} problem(s), ${runs} scenario runs, ${Object.keys(live).length} flags (${2 ** Object.keys(live).length} possible on/off states).`);
process.exit(findings.length || !stable || truncated ? 1 : 0);
