# Flagbreaker

**Which flag change will break your app? Find out before production does.**

Six on/off flags are 64 possible states. You test one or two. Flagbreaker sits between your app and your [Flagsmith](https://github.com/Flagsmith/flagsmith), deliberately changes the answers while your tests run, and narrows every failure down to the smallest flag change that causes it.

```
$ npm run demo
Found 6 flags: new_checkout=off, express_pay=off, legacy_export=off, dark_mode=on, ...
  FAIL  Flagsmith is down
  ...
x  Your app breaks when Flagsmith is DOWN (check your fallback defaults)
x  Deleting "legacy_export" breaks your app
x  Breaks when: legacy_export=ON
x  Breaks when: express_pay=ON + new_checkout=ON
4 problem(s), 20 scenario runs, 6 flags (64 possible on/off states).
```

Your real Flagsmith is only read from. No flag is changed, so it never affects real users.

## How it works

```
your tests -> your app -> Flagbreaker proxy -> your Flagsmith
                           (rewrites flag responses)
```

1. **Baseline** with live flags, which also discovers the flags your app asks for.
2. **Outage**: Flagsmith answers 503.
3. **Deletion**: each flag disappears, so your fallback default is used.
4. **Flips**: each flag alone, then all together, splitting around known culprits so one bug cannot hide another.
5. **Delta debugging** ([ddmin](https://www.st.cs.uni-saarland.de/dd/)) shrinks a failing mix to the minimal set of flags.
6. Seeded random mixes look for bugs needing three or more flags, then the baseline is re-run to detect flaky tests.

**Coverage:** every on/off *pair* of flags is exercised (baseline and single flips give three of the four combinations, the split "flip everything" search gives the fourth). Bugs needing three or more flags in a specific mix are only searched for randomly.

## How Flagsmith is used

- Self-hosted open-source Flagsmith supplies the live flag states that every scenario starts from.
- The proxy speaks the Flagsmith SDK API (`/api/v1/flags/`, `/api/v1/identities/`), so the official SDKs work unchanged.
- The demo app uses the official `flagsmith-nodejs` SDK, including its `defaultFlagHandler`.
- No admin token is needed: your app's own environment key is passed through.

## Try the demo

Needs Docker and Node 20.6+.

```bash
npm install
docker compose up -d     # Flagsmith at http://localhost:8000 (first start takes a minute)
npm run seed             # demo flags; writes .env
npm run demo             # exits 1 because the demo app has 4 planted problems
npm test                 # tests of the search itself
```

## Use it on your app

1. Make the Flagsmith API URL configurable:
   ```js
   new Flagsmith({ environmentKey, apiUrl: process.env.FLAGSMITH_API_URL ?? PRODUCTION_URL })
   ```
2. Run your tests through it:
   ```bash
   git clone https://github.com/Bhavya-Dhanwani/flagbreaker
   # then, from your own project folder (the tool has no runtime dependencies):
   node path/to/flagbreaker/src/cli.mjs --upstream https://flagsmith.example.com -- npm test
   ```

Exit code: `0` nothing found, `1` problems (or flaky/incomplete run), `2` could not start. That makes it a CI gate.

### Write invariant tests

Assert things that must hold under **any** flag state ("customers can always pay", "exports never leak password hashes"). A test that expects one specific variant will fail as soon as that flag is flipped, and be reported.

## Limits

- It only finds what your tests check.
- Remote evaluation only: server-side *local* evaluation and Edge/realtime modes are not rewritten.
- On/off state only; multivariate values and per-segment differences are not varied.
- SDK caches that survive between test runs would hide changes.
- Scenarios run one at a time, so slow test suites take `runs x suite time`.

MIT License.
