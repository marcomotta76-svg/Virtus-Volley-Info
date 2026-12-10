// Public, unauthenticated trigger; credentials are NEVER sent to clients.
// A single SQLite-backed Durable Object serializes global cooldown decisions.
const COOLDOWN_MS = 15 * 60 * 1000;
const STALE_RUN_MS = 40 * 60 * 1000;
const CHECK_EVERY_MS = 15000;
const REPO = "marcomotta76-svg/Virtus-Volley-Info";
const WORKFLOW = "pages.yml";
const API = "https://api.github.com/repos/" + REPO;
const ORIGIN = "https://marcomotta76-svg.github.io";
const GH_HEADERS = {"Accept":"application/vnd.github+json","X-GitHub-Api-Version":"2026-03-10","User-Agent":"Virtus-Volley-Info-Refresh"};

function reply(data, code=200) {
  return new Response(JSON.stringify(data), {status:code,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
}
function secondsLeft(start, now) {
  return Math.max(0, Math.ceil((Number(start||0)+COOLDOWN_MS-now)/1000));
}
function currentView(s, now) {
  const running=Boolean(s.active);
  const remainingSeconds=secondsLeft(s.lastForcedAt,now);
  return {
    status:running?"running":remainingSeconds?"cooldown":"ready",
    cooldownSeconds:COOLDOWN_MS/1000,
    remainingSeconds,
    nextAllowedAt:s.lastForcedAt?new Date(s.lastForcedAt+COOLDOWN_MS).toISOString():null,
    lastForcedAt:s.lastForcedAt?new Date(s.lastForcedAt).toISOString():null,
    runId:s.runId||null,
    lastOutcome:s.lastOutcome||null,
    runUrl:s.runId?"https://github.com/"+REPO+"/actions/runs/"+s.runId:null
  };
}
function blank(){return {active:false,lastForcedAt:0,runId:null,lastOutcome:null,lastCheckAt:0};}
async function github(env,method,path,body) {
  const request = env.TEST_FETCH || fetch;
  const response=await request(API+path, {
    method,
    headers:{...GH_HEADERS,Authorization:"Bearer "+env.GITHUB_ACTIONS_TOKEN,
      ...(body?{"Content-Type":"application/json"}:{})},
    ...(body?{body:JSON.stringify(body)}:{})
  });
  if(!response.ok){
    const err=new Error("GitHub API "+response.status);
    err.httpStatus=response.status;
    throw err;
  }
  return response.status===204?{}:await response.json();
}
export class RefreshCoordinator {
  constructor(ctx,env){this.ctx=ctx;this.env=env;}
  async state(){return (await this.ctx.storage.get("refresh"))||blank();}
  async writeIfUnchanged(expected, patch){
    return this.ctx.storage.transaction(async tx=>{
      const s=(await tx.get("refresh"))||blank();
      if((s.lastForcedAt||0)!==expected)return s;
      const next={...s,...patch};
      await tx.put("refresh",next);
      return next;
    });
  }
  async sync(){
    let s=await this.state(), now=Date.now();
    if(!s.active)return s;
    if(now-(s.lastCheckAt||0)<CHECK_EVERY_MS)return s;
    if(now-s.lastForcedAt>STALE_RUN_MS){
      return this.writeIfUnchanged(s.lastForcedAt,{active:false,lastOutcome:"timeout",lastCheckAt:now});
    }
    // Throttle redundant GitHub API calls across all callers.
    await this.writeIfUnchanged(s.lastForcedAt,{lastCheckAt:now});
    try{
      let runId=s.runId;
      if(!runId){
        const found=await github(this.env,"GET","/actions/workflows/"+WORKFLOW+"/runs?event=workflow_dispatch&per_page=10");
        const matching=(found.workflow_runs||[]).find(r=>Date.parse(r.created_at)>=s.lastForcedAt-10000);
        if(matching)runId=matching.id;
      }
      if(!runId)return (await this.state());
      const run=await github(this.env,"GET","/actions/runs/"+runId);
      if(run.status==="completed"){
        return this.writeIfUnchanged(s.lastForcedAt,{
          active:false,runId,lastOutcome:run.conclusion==="success"?"success":"failure",lastCheckAt:now
        });
      }
      return this.writeIfUnchanged(s.lastForcedAt,{active:true,runId,lastCheckAt:now});
    }catch{
      // Unreachable GitHub is not evidence that the workflow finished.
      return this.state();
    }
  }
  async fetch(request){
    if(request.method==="GET"&&new URL(request.url).pathname==="/status"){
      if(!this.env.GITHUB_ACTIONS_TOKEN)return reply({status:"unavailable",reason:"not_configured",cooldownSeconds:900},503);
      return reply(currentView(await this.sync(),Date.now()));
    }
    if(request.method!=="POST"||new URL(request.url).pathname!=="/force")return reply({status:"not_found"},404);
    if(!this.env.GITHUB_ACTIONS_TOKEN)return reply({status:"unavailable",reason:"not_configured"},503);
    const now=Date.now();
    let existing=await this.sync();
    if(existing.active)return reply({...currentView(existing,now),reason:"already_running"},409);
    if(secondsLeft(existing.lastForcedAt,now))return reply({...currentView(existing,now),reason:"cooldown"},429);
    // Also reject if a regular scheduled/push workflow is already running.
    let listing;
    try{
      listing=await github(this.env,"GET","/actions/workflows/"+WORKFLOW+"/runs?per_page=15");
    }catch{
      return reply({status:"unavailable",reason:"github_unreachable"},503);
    }
    const other=(listing.workflow_runs||[]).find(r=>r.status!=="completed");
    if(other)return reply({status:"running",reason:"automatic_in_progress",remainingSeconds:0,runId:other.id},409);
    // Transaction is atomic across all callers, devices and Worker instances.
    const decision=await this.ctx.storage.transaction(async tx=>{
      const latest=(await tx.get("refresh"))||blank();
      if(latest.active)return {kind:"running",state:latest};
      if(secondsLeft(latest.lastForcedAt,now))return {kind:"cooldown",state:latest};
      await tx.put("refresh",{
        ...latest,active:true,lastForcedAt:now,runId:null,lastOutcome:null,lastCheckAt:now
      });
      return {kind:"reserved",state:latest};
    });
    if(decision.kind!=="reserved")return reply({
      ...currentView(decision.state,now),reason:decision.kind==="running"?"already_running":"cooldown"
    },decision.kind==="running"?409:429);
    try{
      const data=await github(this.env,"POST","/actions/workflows/"+WORKFLOW+"/dispatches",{ref:"main"});
      const runId=data.workflow_run_id||null; // 200 on current GitHub API, 204 on older endpoints.
      const state=await this.writeIfUnchanged(now,{runId,active:true,lastCheckAt:0});
      return reply({...currentView(state,Date.now()),reason:"accepted"},202);
    }catch(error){
      if(error.httpStatus){
        // A definitive non-2xx response did not accept the dispatch; no cooldown.
        await this.writeIfUnchanged(now,{...decision.state,active:false});
      }
      // A transport failure is ambiguous: retain the lock to avoid double-dispatch.
      return reply({status:"unavailable",reason:error.httpStatus?"dispatch_rejected":"dispatch_uncertain"},503);
    }
  }
}
export default {
  async fetch(request,env){
    const origin=request.headers.get("Origin");
    const headers={
      "Access-Control-Allow-Origin":ORIGIN,
      "Access-Control-Allow-Methods":"GET, POST, OPTIONS",
      "Access-Control-Allow-Headers":"Content-Type",
      "Access-Control-Max-Age":"600",
      "Vary":"Origin",
      "Cache-Control":"no-store"
    };
    if(origin&&origin!==ORIGIN)return reply({status:"forbidden"},403);
    if(request.method==="OPTIONS")return new Response(null,{status:204,headers});
    const pathname=new URL(request.url).pathname;
    if(!["/status","/force"].includes(pathname)||!["GET","POST"].includes(request.method))return reply({status:"not_found"},404);
    const key=env.COORDINATOR.idFromName("global-virtus-fipav-refresh");
    const stub=env.COORDINATOR.get(key);
    const response=await stub.fetch(new Request("https://internal"+pathname,{method:request.method}));
    const answer=new Response(response.body,{status:response.status,headers:response.headers});
    for(const [k,v] of Object.entries(headers))answer.headers.set(k,v);
    return answer;
  }
};
