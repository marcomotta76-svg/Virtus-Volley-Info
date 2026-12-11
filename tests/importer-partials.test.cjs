const test=require("node:test");
const assert=require("node:assert/strict");
const {execFileSync}=require("node:child_process");
test("Recupero parziali per gare di altre squadre prima salvate senza risultato",()=>{
 const script=String.raw`
import importlib.util
from unittest.mock import patch
from bs4 import BeautifulSoup
spec=importlib.util.spec_from_file_location("direct","importer/direct.py")
d=importlib.util.module_from_spec(spec);spec.loader.exec_module(d)
listing='<div id="divCampionato">Serie D</div><div id="contenitorePagina"><div class="divGiornata">1</div>'
for i in range(100):
 listing+=f'<a class="gara" href="?GaraId={i}"><div class="squadraCasa">ALFA</div><div class="squadraOspite">BETA</div><span class="setCasa">3</span><span class="setOspite">0</span></a>'
listing+='</div>'
ranking='<table class="tabellaClassifica">'+''.join(f'<tr><td class="claSquadra">SQUADRA {i}</td></tr>' for i in range(6))+'</table>'
c=d.Collection()
home=c.cr_team("cr-92747","ALFA");away=c.cr_team("cr-92747","BETA")
old={f"cr-{i}":{"homeId":home,"awayId":away,"datetime":"2026-12-01T18:00:00+01:00","venueId":"old","score":[3,0],"sets":[[25,10],[25,15],[25,20]],"sourceVerified":"fipav-direct"} for i in range(100)}
old["cr-0"].update(score=None,sets=[])
old["cr-1"]["sets"]=[]
old["cr-3"].update(score=[0,3],sets=[[10,25],[15,25],[20,25]])
old["cr-4"]["sets"]=[[25,10]]
old["cr-5"].update(score=[0,3],sets=[[10,25],[15,25],[20,25]])
called=[]
def detail(c,cid,mid):
 called.append(mid)
 if mid=="5":raise RuntimeError("offline")
 return {"datetime":None,"venueId":None,"sets":[[25,10],[25,15],[25,20]]}
with patch.object(d,"soup",side_effect=lambda url:BeautifulSoup(ranking if "vis=classifica" in url else listing,"html.parser")),patch.object(d,"parse_cr_detail",side_effect=detail):
 d.parse_cr_round(c,92747,old)
assert set(called)=={"0","1","3","4","5"},called
for i in [0,1,2,3,4]:
 assert c.matches[f"cr-{i}"]["sets"]==[[25,10],[25,15],[25,20]]
 assert c.matches[f"cr-{i}"]["datetime"]==old[f"cr-{i}"]["datetime"]
assert c.matches["cr-5"]["sets"]==[]
assert not any(t["isVirtus"] for t in c.teams.values())
print("Parziali, risultati corretti, riuso cache e guasti temporanei verificati")
`;
 const result=execFileSync("python3",["-c",script],{encoding:"utf8"});
 assert.match(result,/Parziali, risultati corretti/);
});
