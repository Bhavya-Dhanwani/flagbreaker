// A visible version of the demo shop. Every request reads the live flags.
import { createServer } from "node:http";
import { checkout, page } from "./app.mjs";

createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname !== "/") return res.writeHead(404).end();
  const features = await page();
  const dark = features.includes("dark_mode");

  let result = "";
  if (url.searchParams.has("pay")) {
    try {
      result = `<p style="background:#dcfce7;color:#166534">✅ Payment successful: ${await checkout(100)}</p>`;
    } catch (e) {
      console.error(`CHECKOUT CRASHED: ${e.message}`);
      result = `<p style="background:#fee2e2;color:#991b1b">💥 Checkout crashed. Nobody can pay.<br><small>${e.message}</small></p>`;
    }
  }

  const r = await fetch(`${process.env.FLAGSMITH_URL}/api/v1/flags/`, { headers: { "x-environment-key": process.env.FLAGSMITH_ENV_KEY } }).catch(() => null);
  const rows = r?.ok
    ? (await r.json())
        .sort((a, b) => a.feature.id - b.feature.id)
        .map((f) => `<li>${f.feature.name}<b style="background:${f.enabled ? "#16a34a" : "#6b7280"}">${f.enabled ? "ON" : "OFF"}</b></li>`)
        .join("")
    : "<li>Flagsmith is unreachable</li>";

  res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
  res.end(`<!doctype html><meta name="viewport" content="width=device-width"><title>Demo Shop</title>
<style>body{font:18px system-ui;max-width:420px;margin:48px auto;padding:0 16px;text-align:center;${dark ? "background:#111827;color:#f9fafb" : ""}}
.card{border:1px solid #8886;border-radius:16px;padding:32px}button{font:inherit;padding:12px 40px;border:0;border-radius:8px;background:#2563eb;color:#fff;cursor:pointer}
p{border-radius:8px;padding:12px}ul{list-style:none;padding:0;text-align:left}li{display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #8883;font-family:monospace}b{color:#fff;border-radius:99px;padding:2px 12px}</style>
<h1>🛍️ Demo Shop</h1>
${features.includes("promo_banner") ? '<p style="background:#fef3c7;color:#92400e">🎉 Sale today!</p>' : ""}
<div class="card"><div style="font-size:72px">🎧</div><h2>Headphones</h2><h3>₹100</h3>
<form><button name="pay" value="1">Pay ₹100</button></form>${result}</div>
<h3>🚩 Live flags from Flagsmith</h3><ul>${rows}</ul>`);
}).listen(3000, "127.0.0.1", () => console.log("Demo shop: http://localhost:3000"));
