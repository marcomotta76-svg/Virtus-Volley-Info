"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const importer=fs.readFileSync("importer/direct.py","utf8");
const workflow=fs.readFileSync(".github/workflows/pages.yml","utf8");
const docs=fs.readFileSync("README.md","utf8");
test("Registro FIPAV Caserta include U14 Maschile Interritoriale ufficiale",()=>{
 assert.match(importer,/94865:\s*\("Under 14 Maschile Interritoriale",\s*"Unico"\)/);
 assert.match(importer,/STAGIONE_ID\s*=\s*2399/);
 assert.match(importer,/SOCIETA_ID\s*=\s*5150/);
});
test("Numero competizioni validato dal registro, non da costante obsoleta",()=>{
 assert.match(importer,/len\(c\.comps\)!=len\(GIRONI_CE\)\+len\(GIRONI_CR\)/);
 assert.doesNotMatch(importer,/len\(c\.comps\)!=9/);
 assert.match(workflow,/len\(p\["competitions"\]\)==10/);
});
test("Pubblicazione richiede calendario, classifica e riconoscimento Virtus U14M",()=>{
 assert.match(workflow,/c\["id"\]=="ce-94865"/);
 assert.match(workflow,/league and league\["standings"\]/);
 assert.match(workflow,/m\["competitionId"\]=="ce-94865"/);
 assert.match(workflow,/t\["isVirtus"\] and "ce-94865" in t\["competitionIds"\]/);
});
test("Documentazione identifica il nuovo campionato ufficiale",()=>{
 assert.match(docs,/Under 14 Maschile Interritoriale/);
 assert.match(docs,/94865/);
});
