"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const workerPath=path.resolve("worker/refresh/src/index.mjs");
let app,Coordinator;
async function load(){
 if(!app){const module=await import("file://"+workerPath);app=module.default;Coordinator=module.RefreshCoordinator;}
}
function setup(){
 let stored=null,dispatches=0,runs=[],currentRun=null,githubStatus=200;
 let pendingTransaction=Promise.resolve();
 const storage={
   async get(){return stored?{...stored}:null},
   transaction(fn){
     const result=pendingTransaction.then(()=>fn({
       get:()=>storage.get(),put:async(k,val)=>{stored={...val}}
     }));
     pendingTransaction=result.catch(()=>{});
     return result;
   }
 };
 const env={
  GITHUB_TOKEN:"TEST_SECRET_DO_NOT_DEPLOY",
  TEST_FETCH:async(url,request)=>{
    if(request.method==="POST"){dispatches++;
      if(githubStatus!==200)return new Response("No",{status:githubStatus});
      currentRun={id:123,status:"in_progress",conclusion:null};
      return Response.json({workflow_run_id:123});
    }
    if(url.includes("/actions/runs/123"))return Response.json(currentRun);
    if(url.includes("/runs?"))return Response.json({workflow_runs:runs});
    throw Error("Unexpected GitHub request "+url);
  }
 };
 return {storage,env,
  async objectRequest(route="/status",method="GET"){
    await load();
    return new Coordinator({storage},env).fetch(new Request("https://internal"+route,{method}));
  },
  setRuns(x){runs=x},setRun(x){currentRun=x},setGithubStatus(x){githubStatus=x},
  count(){return dispatches},getState(){return stored}
 };
}
test("L'app mostra pulsante pubblicamente ma nessun segreto GitHub",()=>{
 const html=fs.readFileSync("index.html","utf8");
 const js=fs.readFileSync("app.js","utf8");
 const worker=fs.readFileSync(workerPath,"utf8");
 assert.match(worker,/15 \* 60 \* 1000/);
 assert.match(worker,/storage\.transaction/);
 assert.match(worker,/GITHUB_TOKEN/);
 assert.doesNotMatch(html+js,/GITHUB_TOKEN|github_pat_|ghp_/);
 assert.match(html,/id="refresh-force"/);
});
test("Raccolta avviata una sola volta e seconda richiesta respinta anche da altro telefono",async()=>{
 const x=setup();
 const first=await x.objectRequest("/force","POST");
 assert.equal(first.status,202);
 const data=await first.json();
 assert.equal(data.reason,"accepted");
 assert.equal(data.runId,123);
 assert.equal(x.count(),1);
 const second=await x.objectRequest("/force","POST");
 assert.equal(second.status,409);
 assert.equal((await second.json()).reason,"already_running");
 assert.equal(x.count(),1);
});
test("Cooldown globale di 15 minuti dopo completamento riuscito",async()=>{
 const x=setup();
 const before=Date.now;
 let at=1765300000000;
 Date.now=()=>at;
 try{
  assert.equal((await x.objectRequest("/force","POST")).status,202);
  at+=2*60*1000;
  x.setRun({id:123,status:"completed",conclusion:"success"});
  const status=await (await x.objectRequest("/status")).json();
  assert.equal(status.status,"cooldown");
  assert.equal(status.lastOutcome,"success");
  assert.equal(status.remainingSeconds,13*60);
  assert.equal((await x.objectRequest("/force","POST")).status,429);
  at+=13*60*1000;
  assert.equal((await x.objectRequest("/force","POST")).status,202);
  assert.equal(x.count(),2);
 }finally{Date.now=before}
});
test("Workflow automatico in corso: non avvia nuova raccolta",async()=>{
 const x=setup();
 x.setRuns([{id:88,status:"in_progress",event:"schedule"}]);
 const response=await x.objectRequest("/force","POST");
 assert.equal(response.status,409);
 assert.equal((await response.json()).reason,"automatic_in_progress");
 assert.equal(x.count(),0);
});
test("Errore GitHub certo: nessun cooldown addebitato",async()=>{
 const x=setup();
 x.setGithubStatus(403);
 const response=await x.objectRequest("/force","POST");
 assert.equal(response.status,503);
 assert.equal((await response.json()).reason,"dispatch_rejected");
 x.setGithubStatus(200);
 assert.equal((await x.objectRequest("/force","POST")).status,202);
});
test("Senza segreto nessuna raccolta puo essere avviata",async()=>{
 const x=setup();delete x.env.GITHUB_TOKEN;
 const status=await x.objectRequest("/status");
 assert.equal(status.status,503);
 const trigger=await x.objectRequest("/force","POST");
 assert.equal(trigger.status,503);
 assert.equal(x.count(),0);
});
test("Origini web diverse rifiutate e CORS esplicito",async()=>{
 await load();
 const x=setup();
 x.env.COORDINATOR={
   idFromName:()=> "id",get:()=>({fetch:()=>x.objectRequest("/status")})
 };
 const forbidden=await app.fetch(new Request("https://worker.test/status",{headers:{"Origin":"https://evil.example"}}),x.env);
 assert.equal(forbidden.status,403);
 const preflight=await app.fetch(new Request("https://worker.test/force",{method:"OPTIONS",headers:{"Origin":"https://marcomotta76-svg.github.io"}}),x.env);
 assert.equal(preflight.status,204);
 assert.equal(preflight.headers.get("Access-Control-Allow-Origin"),"https://marcomotta76-svg.github.io");
});

test("Richieste simultanee da più utenti producono un solo dispatch",async()=>{
 const x=setup();
 const responses=await Promise.all(Array.from({length:12},()=>x.objectRequest("/force","POST")));
 assert.equal(responses.filter(response=>response.status===202).length,1);
 assert.equal(responses.filter(response=>response.status===409).length,11);
 assert.equal(x.count(),1);
});
test("Errore GitHub ambiguo conserva il blocco contro le richieste duplicate",async()=>{
 const x=setup();
 x.setGithubStatus(503);
 const first=await x.objectRequest("/force","POST");
 assert.equal(first.status,503);
 assert.equal((await first.json()).reason,"dispatch_uncertain");
 x.setGithubStatus(200);
 assert.equal((await x.objectRequest("/force","POST")).status,409);
 assert.equal(x.count(),1);
});
