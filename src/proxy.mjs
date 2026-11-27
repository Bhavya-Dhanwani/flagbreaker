import { createServer } from "node:http";
import { mutate } from "./core.mjs";

/** A lying Flagsmith: forwards to the real one, then rewrites flag responses per `scenario`. */
export async function startProxy(upstream) {
  const proxy = { scenario: { changes: {} }, live: {} };

  const server = createServer(async (req, res) => {
    const send = (status, body, type = "application/json") => { res.writeHead(status, { "content-type": type }); res.end(body); };
    try {
      if (proxy.scenario.outage) return send(503, '{"detail":"flagbreaker: simulated outage"}');
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const headers = { ...req.headers };
      for (const h of ["host", "connection", "content-length", "accept-encoding"]) delete headers[h];
      const r = await fetch(upstream.replace(/\/$/, "") + req.url, {
        method: req.method,
        headers,
        body: chunks.length ? Buffer.concat(chunks) : undefined,
      });
      const text = await r.text();
      const path = req.url.split("?")[0];
      const isFlags = /\/api\/v1\/(flags|identities)\/?$/.test(path);
      if (!r.ok || !isFlags) return send(r.status, text, r.headers.get("content-type") ?? "text/plain");

      const data = JSON.parse(text);
      const flags = Array.isArray(data) ? data : data.flags;
      if (!Array.isArray(flags)) return send(r.status, text);
      for (const f of flags) proxy.live[f.feature.name] ??= f.enabled;
      const out = mutate(flags, proxy.scenario.changes);
      send(r.status, JSON.stringify(Array.isArray(data) ? out : { ...data, flags: out }));
    } catch (e) {
      console.error(`proxy error: ${e.message}`);
      send(502, "{}");
    }
  });

  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  proxy.url = `http://127.0.0.1:${server.address().port}/api/v1/`;
  proxy.close = () => { server.closeAllConnections(); server.close(); };
  return proxy;
}
