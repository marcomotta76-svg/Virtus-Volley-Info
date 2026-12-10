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
  const request = env.TEST_FETCH || ((url, options) => fetch(url,options));
  const response=await request(API+path, {
    method,redirect:"manual",signal:AbortSignal.timeout(10000),
    headers:{...GH_HEADERS,Authorization:"Bearer "+env.GITHUB_TOKEN.trim(),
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
    const pollId=crypto.randomUUID();
    const s=await this.ctx.storage.transaction(async tx=>{
      const current=(await tx.get("refresh"))||blank();
      const now=Date.now();
      if(!current.active)return current;
      if(now-current.lastForcedAt>=STALE_RUN_MS){
        const expired={...current,active:false,lastOutcome:"timeout"};
        await tx.put("refresh",expired);
        return expired;
      }
      if(!current.runId||now-(current.lastCheckAt||0)<CHECK_EVERY_MS)return current;
      const checking={...current,lastCheckAt:now,pollId};
      await tx.put("refresh",checking);
      return checking;
    });
    if(s.pollId!==pollId)return s;
    try{
      const run=await github(this.env,"GET","/actions/runs/"+s.runId);
      if(run.id===s.runId&&run.status==="completed"){
        return this.writeIfUnchanged(s.lastForcedAt,{
          active:false,lastOutcome:run.conclusion==="success"?"success":"failure"
        });
      }
    }catch{
      // An unavailable status API does not clear an active request.
    }
    return this.state();
  }
  async fetch(request){
    if(request.method==="GET"&&new URL(request.url).pathname==="/status"){
      if(!this.env.GITHUB_TOKEN)return reply({status:"unavailable",reason:"not_configured",cooldownSeconds:900},503);
      return reply(currentView(await this.sync(),Date.now()));
    }
    if(request.method!=="POST"||new URL(request.url).pathname!=="/force")return reply({status:"not_found"},404);
    if(!this.env.GITHUB_TOKEN)return reply({status:"unavailable",reason:"not_configured"},503);
    const existing=await this.sync();
    const now=Date.now();
    if(existing.active)return reply({...currentView(existing,now),reason:"already_running"},409);
    if(secondsLeft(existing.lastForcedAt,now))return reply({...currentView(existing,now),reason:"cooldown"},429);
    // Transaction is atomic across all callers, devices and Worker instances.
    const decision=await this.ctx.storage.transaction(async tx=>{
      const latest=(await tx.get("refresh"))||blank();
      const reservedAt=Date.now();
      if(latest.active)return {kind:"running",state:latest};
      if(secondsLeft(latest.lastForcedAt,reservedAt))return {kind:"cooldown",state:latest};
      await tx.put("refresh",{
        ...latest,active:true,lastForcedAt:reservedAt,runId:null,lastOutcome:null,lastCheckAt:0,pollId:null
      });
      return {kind:"reserved",state:latest,reservedAt};
    });
    if(decision.kind!=="reserved")return reply({
      ...currentView(decision.state,now),reason:decision.kind==="running"?"already_running":"cooldown"
    },decision.kind==="running"?409:429);
    // Check scheduled and push runs only after acquiring the global reservation.
    try{
      const listing=await github(this.env,"GET","/actions/workflows/"+WORKFLOW+"/runs?branch=main&per_page=15");
      const other=(listing.workflow_runs||[]).find(run=>run.status!=="completed");
      if(other){
        await this.writeIfUnchanged(decision.reservedAt,decision.state);
        return reply({status:"running",reason:"automatic_in_progress",remainingSeconds:0,runId:other.id},409);
      }
    }catch(error){
      await this.writeIfUnchanged(decision.reservedAt,decision.state);
      const denied=error.httpStatus===401||error.httpStatus===403;
      console.warn("GitHub workflow listing failed",error.httpStatus||error.name);
      return reply({status:"unavailable",reason:denied?"github_authorization":"github_unreachable"},503);
    }
    try{
      const data=await github(this.env,"POST","/actions/workflows/"+WORKFLOW+"/dispatches",{ref:"main"});
      const runId=data.workflow_run_id;
      if(!Number.isSafeInteger(runId)||runId<=0)throw Error("Missing GitHub run ID");
      const state=await this.writeIfUnchanged(decision.reservedAt,{runId,lastForcedAt:Date.now()});
      return reply({...currentView(state,Date.now()),reason:"accepted"},202);
    }catch(error){
      const rejected=[400,401,403,404,422,429].includes(error.httpStatus);
      if(rejected){
        // A definitive non-2xx response did not accept the dispatch; no cooldown.
        await this.writeIfUnchanged(decision.reservedAt,decision.state);
      }
      // A transport failure is ambiguous: retain the lock to avoid double-dispatch.
      return reply({status:"unavailable",reason:rejected?"dispatch_rejected":"dispatch_uncertain"},503);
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
    if(!env.COORDINATOR)return reply({status:"unavailable",reason:"missing_binding"},503);
    const key=env.COORDINATOR.idFromName("global-virtus-fipav-refresh");
    const stub=env.COORDINATOR.get(key);
    const response=await stub.fetch(new Request("https://internal"+pathname,{method:request.method}));
    const answer=new Response(response.body,{status:response.status,headers:response.headers});
    for(const [k,v] of Object.entries(headers))answer.headers.set(k,v);
    return answer;
  }
};
