import test from "node:test";
import * as api from "../domain/intelligence/core.mjs";

function fixtureCases(api){
  const {planKnowledgeImport,coverageReport,composeSession,assessNewMatchCapacity}=api;
  const ok=(x,m="assertion failed")=>{if(!x)throw Error(m)};
  const eq=(a,b,m="not equal")=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error(m+": "+JSON.stringify(a)+" != "+JSON.stringify(b))};
  const throws=(f)=>{let did=false;try{f()}catch{did=true}ok(did,"expected throw")};
  const src={id:"s1",kind:"source",locator:"fixture://source",edition:"fixture",version:"1",licenseEvidence:"synthetic test only",retrievedOn:"2026-11-29"};
  const ev=[{sourceId:"s1",reference:"synthetic fixture; not Scripture"}];
  const entity={id:"e1",kind:"entity",entityType:"person",name:"Synthetic A",aliases:["Synthetic Alias"],evidence:ev};
  const fact=(i)=>({id:"fact"+i,kind:"fact",statement:"Synthetic assertion "+i,subjectId:"e1",predicate:"example",evidenceClass:"scripture_explicit",evidence:ev});
  const family=(i,ids=["fact"+i])=>({id:"fam"+i,kind:"family",factIds:ids,cognitivePurpose:"Synthetic purpose "+i});
  const variant=(i,f="fam"+i,t="foundational")=>({id:"v"+i,kind:"variant",familyId:f,revision:1,stem:"Synthetic prompt "+i,options:[1,2,3,4].map(n=>({id:"o"+n,text:"Option "+n})),correctOptionId:"o1",explanation:"Synthetic explanation",evidence:ev,difficulty:t,bookIds:["book"+(i%3)],tagIds:[],edition:"fixture",locale:"en",taskForm:"mcq"});
  const envelope=records=>({schemaVersion:1,id:"batch1",baseRevision:"r1",researcher:"synthetic",records});
  const base={revision:"r1",records:[]};
  const release=(records,eligibleVariantIds)=>({id:"release1",records,eligibleVariantIds});
  const makePool=(n)=>{const records=[src,entity];const ids=[];for(let i=1;i<=n;i++){records.push(fact(i),family(i),variant(i));ids.push("v"+i)}return release(records,ids)};
  const solo=(n,extra={})=>({mode:"solo",slots:{foundational:n,intermediate:0,advanced:0,expert:0},edition:"fixture",locale:"en",now:2000000000,...extra});
  const cap={now:1000,maxAgeMs:100,resources:[{id:"requests",observedAt:950,used:30,limit:100,activeReserve:20,newMatchCost:10,headroom:10,warnFraction:.7}]};
  return [
    ["stage forward references without modifying input",()=>{const b=envelope([variant(1),family(1),fact(1),entity,src]);const before=JSON.stringify(b);const r=planKnowledgeImport(b,base);eq(r.status,"ready_for_staging");eq(r.proposedRecords.length,5);eq(JSON.stringify(b),before);eq(base.records.length,0)}],
    ["reject stale base",()=>eq(planKnowledgeImport({...envelope([src]),baseRevision:"old"},base).issues[0].code,"stale-base")],
    ["exact stored batch replay is a no-op",()=>{const b=envelope([src]);eq(planKnowledgeImport(b,{revision:"r2",records:[src],priorBatch:b}).status,"already_staged")}],
    ["changed batch ID replay rejected",()=>eq(planKnowledgeImport(envelope([entity]),{revision:"r2",records:[src],priorBatch:envelope([src])}).issues[0].code,"batch-id-conflict")],
    ["same record is not duplicated",()=>eq(planKnowledgeImport(envelope([src]),{revision:"r1",records:[src]}).status,"no_changes")],
    ["changed existing ID blocked",()=>eq(planKnowledgeImport(envelope([{...src,version:"2"}]),{revision:"r1",records:[src]}).issues[0].code,"revision-conflict")],
    ["identity overlap requests review, never merge",()=>{const r=planKnowledgeImport(envelope([{...entity,id:"e2",name:"synthetic alias",aliases:[]}]),{revision:"r1",records:[src,entity]});eq(r.status,"review_required");eq(r.issues[0].relatedId,"e1")}],
    ["dangling source blocks whole package",()=>{const r=planKnowledgeImport(envelope([entity]),base);eq(r.status,"rejected");eq(r.proposedRecords,[])}],
    ["wrong-kind reference blocked",()=>eq(planKnowledgeImport(envelope([src,{...fact(1),subjectId:"s1"}]),base).status,"rejected")],
    ["untrusted publication flag rejected",()=>eq(planKnowledgeImport(envelope([{...src,published:true}]),base).status,"rejected")],
    ["duplicate option text normalized",()=>{const v=variant(1);v.options[1].text=" OPTION 1 ";eq(planKnowledgeImport(envelope([v]),base).status,"rejected")}],
    ["taxonomy cycle rejected",()=>{const a={id:"t1",kind:"taxonomy",label:"A",slug:"a",definition:"A",parentId:"t2"},b={...a,id:"t2",slug:"b",parentId:"t1"};ok(planKnowledgeImport(envelope([a,b]),base).issues.some(i=>i.code==="cycle"))}],
    ["landmark predecessor must exist",()=>eq(planKnowledgeImport(envelope([{id:"l1",kind:"landmark",area:"Geography",nextStep:"Review place aliases",relatedIds:[],previousLandmarkId:"l0"}]),base).status,"rejected")],
    ["invalid prototype key rejected",()=>eq(planKnowledgeImport(JSON.parse('{"schemaVersion":1,"id":"batch1","baseRevision":"r1","researcher":"x","records":[{"__proto__":{}}]}'),base).status,"rejected")],
    ["coverage counts variants, families, facts separately",()=>{const r=makePool(2);r.records.push(variant(3,"fam1"),variant(4,"fam1"));r.eligibleVariantIds.push("v3");const result=coverageReport(r,[{id:"gap",dimension:"book",value:"book99",minFamilies:2}]);eq(result.totals,{variants:3,families:2,facts:2});eq(result.gaps[0].missingFamilies,2)}],
    ["coverage rejects duplicate allow-list IDs",()=>{const r=makePool(1);r.eligibleVariantIds.push("v1");throws(()=>coverageReport(r))}],
    ["selection excludes recent families when supply permits",()=>{const r=composeSession(makePool(4),solo(2),[[{familyId:"fam1",count:3,lastSeenAt:1999999000,recentSession:true}]],()=>.3);eq(r.status,"composed");ok(!r.rounds.some(x=>x.familyId==="fam1"));eq(r.exposureRelaxed,false)}],
    ["selection relaxes recency only if needed",()=>{const r=composeSession(makePool(2),solo(2),[[{familyId:"fam1",count:3,lastSeenAt:1999999000,recentSession:true}]],()=>.3);eq(r.status,"composed");eq(r.exposureRelaxed,true);eq(r.rounds.length,2)}],
    ["shared ranked scope cannot be player-restricted",()=>throws(()=>composeSession(makePool(2),{...solo(2),mode:"ranked",bookIds:["book1"]}))],
    ["same fact cannot fill two slots under different families",()=>{const r=makePool(1);r.records.push(family(2,["fact1"]),variant(2));r.eligibleVariantIds.push("v2");eq(composeSession(r,solo(2),[],()=>.3).status,"insufficient_eligible_supply")}],
    ["unapproved variant excluded by trusted release allow-list",()=>{const r=makePool(2);r.eligibleVariantIds=["v1"];eq(composeSession(r,solo(2),[],()=>.3).status,"insufficient_eligible_supply")}],
    ["search budget is distinguished from shortage",()=>eq(composeSession(makePool(4),solo(2,{maxChecks:1}),[],()=>.3).status,"search_budget_exhausted")],
    ["snapshot freezes revisions and option IDs without answer key",()=>{const r=composeSession(makePool(4),solo(3),[],()=>.3);eq(r.status,"composed");eq(new Set(r.rounds.map(x=>x.familyId)).size,3);ok(r.rounds.every(x=>x.revision===1&&new Set(x.optionIds).size===4&&!Object.hasOwn(x,"correctOptionId")))}],
    ["ranked exact tier slots and shared recency",()=>{const r=makePool(24);const tiers=["foundational","intermediate","advanced","expert"];r.records=r.records.map(x=>x.kind==="variant"?{...x,difficulty:tiers[Math.floor((Number(x.id.slice(1))-1)/6)]}:x);r.records.find(x=>x.id==="v6").difficulty="advanced";r.records.find(x=>x.id==="v12").difficulty="advanced";const out=composeSession(r,{...solo(1),mode:"ranked",slots:{foundational:3,intermediate:6,advanced:7,expert:4}},[],()=>.3);eq(out.status,"insufficient_eligible_supply");r.records.find(x=>x.id==="v12").difficulty="intermediate";const got=composeSession(r,{...solo(1),mode:"ranked",slots:{foundational:3,intermediate:6,advanced:7,expert:4}},[],()=>.3);eq(got.status,"composed");eq(tiers.map(t=>got.rounds.filter(x=>x.difficulty===t).length),[3,6,7,4]);eq(got.rounds[0].difficulty,"foundational")}],
    ["capacity accepts safe headroom",()=>eq(assessNewMatchCapacity(cap).allowNewMatch,true)],
    ["capacity rejects admission without active reserve",()=>eq(assessNewMatchCapacity({...cap,resources:[{...cap.resources[0],activeReserve:60}]}).allowNewMatch,false)],
    ["capacity rejects stale or unknown metrics",()=>{eq(assessNewMatchCapacity({...cap,now:2000}).allowNewMatch,false);eq(assessNewMatchCapacity({...cap,resources:[]}).allowNewMatch,false)}]
  ];
}

for (const [name, run] of fixtureCases(api)) test(name, run);
