"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const code=fs.readFileSync("app.js","utf8").replace(/events\(\);loadData\(\);\s*$/,"");
function setup(){
 const ctx=vm.createContext({Intl,Date,Map,console});
 vm.runInContext(code,ctx);
 const data=JSON.parse(fs.readFileSync("data.json","utf8"));
 ctx.data=data;
 vm.runInContext('S.data=data;S.teamMap=new Map(data.teams.map(t=>[t.id,t]));S.compMap=new Map(data.competitions.map(c=>[c.id,c]));S.matchMap=new Map(data.matches.map(m=>[m.id,m]));',ctx);
 return {ctx,data};
}
test("Colori da prospettiva Virtus, sia in casa sia in trasferta",()=>{
 const {ctx}=setup();
 vm.runInContext('S.teamMap=new Map([["v",{isVirtus:true}],["x",{}],["v2",{isVirtus:true}]]);',ctx);
 for(const home of [true,false]){
  for(const won of [true,false]){
   ctx.fixture={homeId:home?"v":"x",awayId:home?"x":"v",status:"played",score:home===won?[3,1]:[1,3]};
   assert.equal(vm.runInContext('matchTone(fixture)',ctx),won?"virtus-win":"virtus-loss");
  }
 }
 for(const score of [null,[],[3],[3,"1"],[-1,3],[2,2]]){
  ctx.fixture={homeId:"v",awayId:"x",status:"played",score};
  assert.equal(vm.runInContext('matchTone(fixture)',ctx),"virtus-pending");
 }
 ctx.fixture={homeId:"x",awayId:"x",status:"played",score:[3,0]};
 assert.equal(vm.runInContext('matchTone(fixture)',ctx),"");
 ctx.fixture={homeId:"v",awayId:"v2",status:"played",score:[3,0]};
 assert.equal(vm.runInContext('matchTone(fixture)',ctx),"virtus-pending");
});
test("Gare Virtus reali con lo stesso esito in elenchi e dettaglio, altre gare neutre",()=>{
 const {ctx,data}=setup();
 for(const match of data.matches){
  ctx.fixture=match;
  const tone=vm.runInContext('matchTone(fixture)',ctx);
  const card=vm.runInContext('matchRow(fixture)',ctx);
  const detail=vm.runInContext('matchPage(fixture.id)',ctx);
  if(tone){
   assert.ok(card.includes('match-row '+tone));
   if(tone==='virtus-pending')assert.doesNotMatch(detail,/virtus-pending/);
   else assert.ok(detail.includes('hero '+tone));
   const badge=vm.runInContext('matchBadge(matchTone(fixture))',ctx);
   assert.ok(card.includes(badge)&&detail.includes(badge));
  }else{
   assert.doesNotMatch(card,/virtus-win|virtus-loss|virtus-pending|match-outcome/);
   assert.doesNotMatch(detail,/virtus-win|virtus-loss|virtus-pending|match-outcome/);
  }
 }
});

test("Home colora solo vittorie e sconfitte, altre pagine evidenziano anche le gare future",()=>{
 const {ctx,data}=setup();
 for(const match of data.matches){
  ctx.fixture=match;
  const tone=vm.runInContext('matchTone(fixture)',ctx);
  const html=vm.runInContext('matchRow(fixture,true,true)',ctx);
  if(tone==="virtus-pending"){
   assert.doesNotMatch(html,/virtus-pending/);
   assert.match(vm.runInContext('matchRow(fixture)',ctx),/virtus-pending/);
  }else if(tone){
   assert.ok(html.includes(tone));
  }
 }
 const home=code.slice(code.indexOf("function home(){"),code.indexOf("function compSelect("));
 assert.doesNotMatch(home,/matchTone\(next\)/);
});

test("Pagina squadra senza ambra, risultati sempre evidenziati e calendario misto con ambra",()=>{
 const {ctx,data}=setup();
 for(const t of data.teams){
  ctx.id=t.id;
  const html=vm.runInContext('teamPage(id)',ctx);
  assert.doesNotMatch(html,/virtus-pending/);
  const matches=data.matches.filter(m=>m.homeId===t.id||m.awayId===t.id);
  for(const m of matches){
   ctx.fixture=m;
   const tone=vm.runInContext('matchTone(fixture)',ctx);
   if(tone==="virtus-win"||tone==="virtus-loss")assert.ok(html.includes(tone));
  }
 }
 ctx.id=data.matches.find(m=>data.teams.some(t=>t.isVirtus&&(m.homeId===t.id||m.awayId===t.id))&&m.status!=="played").competitionId;
 assert.match(vm.runInContext('S.calendar.comp=id;calendar()',ctx),/virtus-pending/);
});
