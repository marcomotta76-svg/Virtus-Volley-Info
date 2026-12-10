"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const workflow=fs.readFileSync(".github/workflows/pages.yml","utf8");
const doc=fs.readFileSync("README.md","utf8");
const rows=[...workflow.matchAll(/^\s+- cron: '([^']+)'\s*\n\s+timezone: '([^']+)'/gm)].map(x=>({cron:x[1],zone:x[2]}));
function expand(text,min,max){
 return new Set(text.split(",").flatMap(part=>{
   const [value,step]=part.split("/");
   const [first,last]=value==="*"?[min,max]:value.includes("-")?value.split("-").map(Number):[Number(value),Number(value)];
   const n=Number(step||1),items=[];
   for(let v=first;v<=last;v+=n)items.push(v);
   return items;
 }));
}
function covers(expr,day,hour,minute){
 const [mm,hh,dom,month,dd]=expr.split(" ");
 if(dom!=="*"||month!=="*")throw Error("Cron inatteso");
 return expand(mm,0,59).has(minute)&&expand(hh,0,23).has(hour)&&expand(dd,0,6).has(day);
}
test("Cinque fasce programmate nel fuso Europe/Rome per ora solare e legale",()=>{
 assert.equal(rows.length,5);
 assert.ok(rows.every(x=>x.zone==="Europe/Rome"));
 assert.doesNotMatch(workflow,/13 \*\/3 \* \* \*/);
});
test("Fasce di gara: feriali di sera, weekend dalla mattina",()=>{
 for(let day=0;day<7;day++){
  for(let hour=0;hour<24;hour++){
   for(let minute=0;minute<60;minute++){
    const count=rows.filter(x=>covers(x.cron,day,hour,minute)).length;
    assert.ok(count<=1,"Sovrapposizione fra cron "+[day,hour,minute]);
    if(day>=1&&day<=5&&hour>=17&&hour<=23){
      assert.equal(count,minute===17||minute===47?1:0,"Serale feriale "+[day,hour,minute]);
    }
    if((day===0||day===6)&&hour>=9&&hour<=23){
      assert.equal(count,minute===17||minute===47?1:0,"Weekend "+[day,hour,minute]);
    }
   }
  }
 }
});
test("Anche dopo le partite della domenica sono previsti controlli a mezzanotte",()=>{
 for(const day of [0,1,6]){
  assert.equal(rows.filter(x=>covers(x.cron,day,0,17)).length,1);
  assert.equal(rows.filter(x=>covers(x.cron,day,0,47)).length,1);
 }
 for(let day=1;day<=5;day++)assert.equal(rows.filter(x=>covers(x.cron,day,13,13)).length,1);
});
test("Workflow manuale e verifiche FIPAV restano attivi",()=>{
 assert.match(workflow,/workflow_dispatch:/);
 assert.match(workflow,/Acquisisci direttamente da FIPAV Caserta e Campania/);
 assert.match(workflow,/ce-94865/);
 assert.match(workflow,/Conserva ultima copia verificata in GitHub/);
 assert.match(doc,/17:17–23:47/);
 assert.match(doc,/09:17–23:47/);
});
