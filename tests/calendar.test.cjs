const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const code=fs.readFileSync("app.js","utf8").replace(/events\(\);loadData\(\);\s*$/,"");
test("Ogni campionato mostra tutte le gare per giornata e data, anche fra avversarie",()=>{
 const data=JSON.parse(fs.readFileSync("data.json","utf8"));
 const ctx=vm.createContext({Intl,Date,Map,console});
 vm.runInContext(code,ctx);
 ctx.data=data;
 vm.runInContext('S.data=data;S.teamMap=new Map(data.teams.map(t=>[t.id,t]));S.compMap=new Map(data.competitions.map(c=>[c.id,c]));',ctx);
 for(const competition of data.competitions){
  ctx.compId=competition.id;
  const html=vm.runInContext('S.calendar.comp=compId;S.calendar.range="all";calendar()',ctx);
  const matches=data.matches.filter(m=>m.competitionId===competition.id);
  assert.equal((html.match(/class="match-row/g)||[]).length,matches.length);
  assert.doesNotMatch(html,/team-select/);
  for(const match of matches){
   assert.ok(html.includes('href="#match/'+encodeURIComponent(match.id)+'"'));
   if(match.datetime){
    ctx.date=match.datetime;
    assert.ok(html.includes(vm.runInContext('esc(dayLong(date)+" · "+time(date))',ctx)));
   }
  }
  assert.equal((html.match(/<h2 class="date-line">/g)||[]).length,new Set(matches.map(m=>String(m.round||""))).size);
 }
});
test("Giornate numeriche, filtri risultati e orari da definire",()=>{
 const ctx=vm.createContext({Intl,Date,Map,console});
 vm.runInContext(code,ctx);
 const html=vm.runInContext(`
 S.data={competitions:[{id:"c",short:"Test"}],teams:[],matches:[
 {id:"ten",competitionId:"c",round:10,datetime:null},
 {id:"two",competitionId:"c",round:2,datetime:"2026-12-11T20:00:00+01:00",status:"played",score:[3,0]}
 ]};
 S.compMap=new Map([["c",S.data.competitions[0]]]);S.calendar.comp="c";
 calendar()
 `,ctx);
 assert.ok(html.indexOf("Giornata 2")<html.indexOf("Giornata 10"));
 assert.match(html,/Data e ora da definire/);
 assert.equal(vm.runInContext('S.calendar.range="results";(calendar().match(/class="match-row/g)||[]).length',ctx),1);
 assert.equal(vm.runInContext('S.calendar.range="future";(calendar().match(/class="match-row/g)||[]).length',ctx),1);
});
