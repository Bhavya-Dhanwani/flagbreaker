// "Production": one customer buys something, using whatever the flags are right now.
import { checkout } from "./app.mjs";

try {
  console.log(`Customer pays 100 -> OK: ${await checkout(100)}`);
} catch (e) {
  console.log(`Customer pays 100 -> CHECKOUT CRASHED: ${e.message}`);
  process.exitCode = 1;
}
