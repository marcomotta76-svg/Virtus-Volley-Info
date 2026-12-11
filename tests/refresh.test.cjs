"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const app=fs.readFileSync("app.js","utf8");
const html=fs.readFileSync("index.html","utf8");
const css=fs.readFileSync("style.css","utf8");
const workflow=fs.readFileSync(".github/workflows/pages.yml","utf8");
const sw=fs.readFileSync("sw.js","utf8");
const cfg=JSON.parse(fs.readFileSync("refresh-api.json","utf8"));

test("Pannello pubblico: aggiornamento normale e forzato senza login",()=>{
 assert.match(html,/id="refresh-overlay"/);
 assert.match(html,/id="refresh-check"/);
 assert.match(html,/id="refresh-force"/);
 assert.match(html,/id="refresh-public-state"/);
 assert.match(app,/\$\("#refresh-force"\)\.addEventListener\("click",forceFipavRefresh\)/);
 assert.match(css,/\.refresh-admin\[hidden\]\{display:none!important\}/);
 assert.doesNotMatch(html,/\bPIN\b|password|registrazione obbligatoria/i);
});
test("Solo il backend invia workflow_dispatch: nessuna credenziale nel frontend",()=>{
 assert.match(workflow,/^\s+workflow_dispatch:\s*$/m);
 assert.match(workflow,/cp index\.html app\.js week\.js style\.css sw\.js manifest\.webmanifest refresh-api\.json public\//);
 assert.match(app,/method:"POST",mode:"cors",cache:"no-store",credentials:"omit"/);
 assert.doesNotMatch(html+app,/api\.github\.com\/repos\/[^" ]+\/dispatches/);
 assert.doesNotMatch(html+app,/(?:Authorization:\s*Bearer|github_pat_[A-Za-z0-9]|ghp_[A-Za-z0-9]|GITHUB_(?:ACTIONS_)?TOKEN)/);
 assert.ok(["","https://virtus-volley-refresh.marco-motta76.workers.dev"].includes(cfg.endpoint));
});
test("Gestione blocchi globali 15 min e stato pubblicazione",()=>{
 assert.match(app,/function pollPublicRefreshStatus\(\)/);
 assert.match(app,/response\.status===429/);
 assert.match(app,/response\.status===409/);
 assert.match(app,/refreshCountdown\(result\.remainingSeconds\)/);
 assert.match(app,/data\.lastOutcome==="success"/);
 assert.match(app,/result=await loadData\(true,true\)/);
 assert.doesNotMatch(app,/Su GitHub premi Run workflow e conferma/);
});
test("Frontend PWA cambia versione con aggiornamento e mantiene il fallback fino al deploy",()=>{
 assert.match(html,/style\.css\?v=18/);
 assert.match(html,/app\.js\?v=18/);
 assert.match(sw,/virtus-volley-info-refresh-v18/);
 assert.match(html,/id="refresh-legacy"/);
 assert.match(app,/function startLegacyMonitor\(\)/);
 assert.match(html,/id="refresh-stop"/);
 assert.match(html,/refresh-public" class="refresh-admin" hidden/);
});
