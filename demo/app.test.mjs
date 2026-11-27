// Invariants: things that must be true under ANY flag state.
import assert from "node:assert";
import { test } from "node:test";
import { checkout, exportUsers, page } from "./app.mjs";

test("customers can always pay", async () => assert.match(await checkout(100), /^paid 100\.00/));
test("exports never leak password hashes", async () => assert.ok((await exportUsers()).every((u) => !u.passwordHash)));
test("the page always renders", async () => assert.ok(await page()));
