// Creates a demo account, project and flags on a LOCAL Flagsmith, and writes .env
import { randomBytes } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";

const BASE = process.env.FLAGSMITH_URL ?? "http://localhost:8000";
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) throw new Error("seed only runs against a local Flagsmith");
if (existsSync(".env")) { console.log(".env already exists - delete it to seed again"); process.exit(0); }

let token;
const post = async (path, body) => {
  const r = await fetch(`${BASE}/api/v1${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token && { authorization: `Token ${token}` }) },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`${path} -> ${r.status} ${await r.text()}`);
  return r.json();
};

const email = `demo-${randomBytes(4).toString("hex")}@flagbreaker.local`;
const password = `${randomBytes(12).toString("hex")}Aa1!`;
await post("/auth/users/", { email, password, re_password: password, first_name: "Demo", last_name: "User" });
token = (await post("/auth/login/", { email, password })).key;
const org = await post("/organisations/", { name: "Flagbreaker Demo" });
const project = await post("/projects/", { name: "shop", organisation: org.id });
const environment = await post("/environments/", { name: "Production", project: project.id });
for (const name of ["new_checkout", "express_pay", "legacy_export", "dark_mode", "new_search", "promo_banner"])
  await post(`/projects/${project.id}/features/`, { name, default_enabled: name === "dark_mode" });

writeFileSync(".env", `FLAGSMITH_URL=${BASE}\nFLAGSMITH_ENV_KEY=${environment.api_key}\nDEMO_EMAIL=${email}\nDEMO_PASSWORD=${password}\n`);
console.log("seeded 6 flags; .env written (dashboard login is in it)");
