// Bible Mastery portable intelligence core. No I/O, runtime AI, dependencies, or authority to publish.
function isId(v){return typeof v==="string"&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(v)}

function nonempty(v){return typeof v==="string"&&v.trim().length>0&&v.length<=8192}

function plain(v){return v!==null&&typeof v==="object"&&!Array.isArray(v)&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null)}

function norm(v){return v.normalize("NFKC").trim().replace(/\s+/gu," ").toLowerCase()}

function uniqueList(v,predicate,min=0,max=100){return Array.isArray(v)&&v.length>=min&&v.length<=max&&v.every(predicate)&&new Set(v).size===v.length}

function canonical(v,depth=0){
  if(depth>12)throw new Error("JSON depth limit");
  if(v===null||typeof v==="boolean"||typeof v==="string")return JSON.stringify(v);
  if(typeof v==="number"&&Number.isFinite(v))return JSON.stringify(v);
  if(Array.isArray(v)){if(v.length>10000)throw new Error("JSON array limit");return "["+v.map(x=>canonical(x,depth+1)).join(",")+"]"}
  if(!plain(v))throw new Error("Not JSON");
  const keys=Object.keys(v).sort();
  if(keys.length>100||keys.some(k=>["__proto__","constructor","prototype"].includes(k)))throw new Error("Invalid JSON keys");
  return "{"+keys.map(k=>JSON.stringify(k)+":"+canonical(v[k],depth+1)).join(",")+"}";
}

function exactKeys(v,allowed){return plain(v)&&Object.keys(v).every(k=>allowed.includes(k))}

function evidenceOK(v){return Array.isArray(v)&&v.length>0&&v.length<=100&&v.every(e=>exactKeys(e,["sourceId","reference"])&&isId(e.sourceId)&&nonempty(e.reference))}

function tierNames(){return ["foundational","intermediate","advanced","expert"]}

function validateRecord(r){
  if(!plain(r)||!isId(r.id)||typeof r.kind!=="string")return ["Invalid kind or stable ID"];
  const keys=["id","kind"];const errors=[];const require=(ok,msg)=>{if(!ok)errors.push(msg)};
  const list=(v,min=0)=>uniqueList(v,isId,min);
  const evidence=()=>require(evidenceOK(r.evidence),"Evidence with source ID and reference required");
  const tags=()=>require(r.tagIds===undefined||list(r.tagIds),"Invalid taxonomy tags");
  switch(r.kind){
    case "source":
      keys.push("locator","edition","version","licenseEvidence","retrievedOn");
      require([r.locator,r.edition,r.version,r.licenseEvidence].every(nonempty),"Source locator, edition, version and rights evidence required");
      require(typeof r.retrievedOn==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(r.retrievedOn),"Retrieval date required");break;
    case "taxonomy":
      keys.push("label","slug","parentId","definition");
      require(nonempty(r.label)&&isId(r.slug)&&nonempty(r.definition),"Taxonomy label, slug and definition required");
      require(r.parentId===undefined||isId(r.parentId),"Invalid parent ID");break;
    case "entity":
      keys.push("entityType","name","aliases","identityNote","evidence","tagIds");
      require(isId(r.entityType)&&nonempty(r.name),"Entity type and name required");
      require(uniqueList(r.aliases,nonempty),"Invalid aliases");
      require(r.identityNote===undefined||nonempty(r.identityNote),"Invalid identity note");evidence();tags();break;
    case "fact":
      keys.push("statement","subjectId","predicate","objectId","qualifiers","evidenceClass","evidence","tagIds");
      require(nonempty(r.statement)&&isId(r.subjectId)&&isId(r.predicate),"Atomic statement, subject and predicate required");
      require(r.objectId===undefined||isId(r.objectId),"Invalid object ID");
      require(r.qualifiers===undefined||(exactKeys(r.qualifiers,["time","placeIds","context"])&&(r.qualifiers.time===undefined||nonempty(r.qualifiers.time))&&(r.qualifiers.placeIds===undefined||list(r.qualifiers.placeIds))&&(r.qualifiers.context===undefined||nonempty(r.qualifiers.context))),"Invalid temporal/spatial qualifiers");
      require(["scripture_explicit","textual_inference","traditional_attribution","historical_context","interpretive_view","disputed"].includes(r.evidenceClass),"Evidence class required");evidence();tags();break;
    case "family":
      keys.push("factIds","cognitivePurpose","eventId");
      require(list(r.factIds,1)&&nonempty(r.cognitivePurpose),"Fact IDs and cognitive purpose required");
      require(r.eventId===undefined||isId(r.eventId),"Invalid event ID");break;
    case "variant":
      keys.push("familyId","revision","stem","options","correctOptionId","explanation","evidence","difficulty","bookIds","tagIds","edition","locale","taskForm");
      require(isId(r.familyId)&&Number.isSafeInteger(r.revision)&&r.revision>=1,"Family and positive revision required");
      require(nonempty(r.stem)&&nonempty(r.explanation),"Stem and explanation required");
      require(r.taskForm==="mcq","Unsupported task form in this staging adapter");
      require(tierNames().includes(r.difficulty)&&list(r.bookIds,1)&&isId(r.edition)&&isId(r.locale),"Difficulty, books, edition and locale required");
      require(Array.isArray(r.options)&&r.options.length===4&&r.options.every(o=>exactKeys(o,["id","text"])&&isId(o.id)&&nonempty(o.text))&&new Set(r.options.map(o=>o.id)).size===4&&new Set(r.options.map(o=>norm(o.text))).size===4&&r.options.some(o=>o.id===r.correctOptionId),"Four unique choices and one valid key required");
      evidence();tags();break;
    case "landmark":
      keys.push("area","nextStep","relatedIds","previousLandmarkId");
      require(nonempty(r.area)&&nonempty(r.nextStep)&&list(r.relatedIds),"Research area, next step and related IDs required");
      require(r.previousLandmarkId===undefined||isId(r.previousLandmarkId),"Invalid predecessor");break;
    default: errors.push("Unsupported record kind");
  }
  if(!exactKeys(r,keys))errors.push("Unexpected fields; publication/approval flags are never accepted");
  return errors;
}

function recordRefs(r){
  const out=[];const add=(id,kind)=>{if(id!==undefined)out.push({id,kind})};
  for(const e of r.evidence||[])add(e.sourceId,"source");
  for(const id of r.tagIds||[])add(id,"taxonomy");
  if(r.kind==="taxonomy")add(r.parentId,"taxonomy");
  if(r.kind==="fact"){add(r.subjectId,"entity");add(r.objectId,"entity");for(const id of r.qualifiers?.placeIds||[])add(id,"entity")}
  if(r.kind==="family"){for(const id of r.factIds)add(id,"fact");add(r.eventId,"entity")}
  if(r.kind==="variant")add(r.familyId,"family");
  if(r.kind==="landmark"){for(const id of r.relatedIds)add(id,null);add(r.previousLandmarkId,"landmark")}
  return out;
}

function signatureKeys(r){
  switch(r.kind){
    case "source":return [canonical(["source",norm(r.locator),norm(r.edition),norm(r.version)])];
    case "taxonomy":return [canonical(["taxonomy",r.parentId||null,norm(r.slug)])];
    case "entity":return [...new Set([r.name,...r.aliases].map(x=>canonical(["entity",r.entityType,norm(x)])))];
    case "fact":return [canonical(["fact-text",r.subjectId,norm(r.statement)]),...(r.objectId?[canonical(["fact-relation",r.subjectId,r.predicate,r.objectId,r.qualifiers||null,r.evidenceClass])]:[])];
    case "family":return [canonical(["family",[...r.factIds].sort(),norm(r.cognitivePurpose)])];
    case "variant":return [canonical(["variant",r.edition,r.locale,norm(r.stem)])];
    default:return [];
  }
}

function indexRecords(records){
  if(!Array.isArray(records))throw new TypeError("Trusted catalog records required");
  const map=new Map();
  for(const r of records){if(!plain(r)||!isId(r.id)||map.has(r.id))throw new Error("Invalid trusted catalog identity");map.set(r.id,r)}
  return map;
}

function planKnowledgeImport(batch,baseline,{maxRecords=1000}={}){
  if(!plain(baseline)||!isId(baseline.revision)||!Number.isSafeInteger(maxRecords)||maxRecords<1||maxRecords>10000)throw new TypeError("Invalid trusted import context");
  const reject=(code,message)=>({status:"rejected",issues:[{severity:"error",code,message}],proposedRecords:[],unchangedIds:[],baseRevision:baseline.revision});
  if(!exactKeys(batch,["schemaVersion","id","baseRevision","researcher","records"])||batch.schemaVersion!==1||!isId(batch.id)||!isId(batch.baseRevision)||!nonempty(batch.researcher)||!Array.isArray(batch.records)||batch.records.length<1||batch.records.length>maxRecords)return reject("invalid-envelope","Invalid schema, batch ID, researcher or record count");
  let serialized;try{serialized=canonical(batch)}catch{return reject("invalid-json","Package must be bounded plain JSON")}
  if(serialized.length>4000000)return reject("package-too-large","Split package into smaller batches");
  if(baseline.priorBatch!==undefined){
    if(baseline.priorBatch.id!==batch.id)throw new Error("Incorrect trusted prior-batch lookup");
    if(canonical(baseline.priorBatch)!==serialized)return reject("batch-id-conflict","Batch ID already used with different content");
    return {status:"already_staged",issues:[],proposedRecords:[],unchangedIds:batch.records.map(r=>r.id),baseRevision:baseline.revision,batchId:batch.id};
  }
  if(batch.baseRevision!==baseline.revision)return reject("stale-base","Catalog changed; regenerate or reconcile against current revision");
  const existing=indexRecords(baseline.records);
  const proposed=[],unchangedIds=[],issues=[],seen=new Set();
  const issue=(severity,code,id,message,relatedId)=>issues.push({severity,code,id,message,...(relatedId?{relatedId}:{})});
  for(const r of batch.records){
    const errors=validateRecord(r);
    if(errors.length){for(const message of errors)issue("error","invalid-record",typeof r?.id==="string"?r.id:null,message);continue}
    if(seen.has(r.id)){issue("error","duplicate-batch-id",r.id,"ID occurs twice in package");continue}seen.add(r.id);
    const old=existing.get(r.id);
    if(old){if(canonical(old)===canonical(r))unchangedIds.push(r.id);else issue("error","revision-conflict",r.id,"Existing record differs; use explicit versioned correction workflow");continue}
    proposed.push(r);
  }
  if(issues.some(x=>x.severity==="error"))return {status:"rejected",issues,proposedRecords:[],unchangedIds,baseRevision:baseline.revision,batchId:batch.id};
  const all=new Map(existing);for(const r of proposed)all.set(r.id,r);
  const signatures=new Map();
  for(const r of existing.values())for(const k of signatureKeys(r)){if(!signatures.has(k))signatures.set(k,r.id)}
  for(const r of proposed){
    for(const ref of recordRefs(r)){const target=all.get(ref.id);if(!target||(ref.kind&&target.kind!==ref.kind))issue("error","broken-reference",r.id,"Missing or wrong-kind reference",ref.id)}
    const collisions=new Set();
    for(const k of signatureKeys(r)){const other=signatures.get(k);if(other&&other!==r.id)collisions.add(other);else signatures.set(k,r.id)}
    for(const other of collisions)issue("review","possible-duplicate",r.id,"Potential identity or content overlap; do not auto-merge",other);
  }
  for(const [kind,field] of [["taxonomy","parentId"],["landmark","previousLandmarkId"]]){
    const done=new Set();
    for(const r of proposed.filter(x=>x.kind===kind)){
      const path=new Set();let cursor=r;
      while(cursor?.kind===kind&&!done.has(cursor.id)){
        if(path.has(cursor.id)){issue("error","cycle",r.id,kind+" ancestry must be acyclic",cursor.id);break}
        path.add(cursor.id);cursor=all.get(cursor[field]);
      }
      for(const id of path)done.add(id);
    }
  }
  const status=issues.some(x=>x.severity==="error")?"rejected":issues.length?"review_required":proposed.length?"ready_for_staging":"no_changes";
  return {status,issues,proposedRecords:status==="rejected"?[]:JSON.parse(canonical(proposed)),unchangedIds,baseRevision:baseline.revision,batchId:batch.id};
}

function eligibleEntries(release){
  if(!plain(release)||!isId(release.id)||!Array.isArray(release.eligibleVariantIds))throw new TypeError("Trusted release required");
  const records=indexRecords(release.records);const seen=new Set();
  return release.eligibleVariantIds.map(id=>{
    if(!isId(id)||seen.has(id))throw new Error("Duplicate or invalid eligible ID");seen.add(id);
    const v=records.get(id);
    if(!v||v.kind!=="variant"||validateRecord(v).length)throw new Error("Invalid eligible variant: "+id);
    const family=records.get(v.familyId);
    if(!family||family.kind!=="family"||validateRecord(family).length)throw new Error("Invalid eligible family: "+v.familyId);
    for(const factId of family.factIds)if(records.get(factId)?.kind!=="fact")throw new Error("Missing eligible fact: "+factId);
    return {variant:v,family};
  });
}

function coverageReport(release,targets=[]){
  if(!Array.isArray(targets))throw new TypeError("Targets must be an array");
  const rows=eligibleEntries(release);const dimensions=["book","tag","difficulty","edition","locale","taskForm"];
  const groups=new Map(dimensions.map(d=>[d,new Map()]));
  const bucket=()=>({variants:0,families:new Set(),facts:new Set()});
  const total=bucket();const add=(b,row)=>{b.variants++;b.families.add(row.family.id);for(const id of row.family.factIds)b.facts.add(id)};
  const summarize=b=>({variants:b.variants,families:b.families.size,facts:b.facts.size});
  for(const row of rows){
    add(total,row);const v=row.variant;
    const values={book:v.bookIds,tag:v.tagIds||[],difficulty:[v.difficulty],edition:[v.edition],locale:[v.locale],taskForm:[v.taskForm]};
    for(const d of dimensions)for(const value of values[d]){const m=groups.get(d);if(!m.has(value))m.set(value,bucket());add(m.get(value),row)}
  }
  const targetIds=new Set();
  const gaps=targets.map(t=>{
    if(!plain(t)||!isId(t.id)||targetIds.has(t.id)||!groups.has(t.dimension)||!isId(t.value)||!Number.isSafeInteger(t.minFamilies)||t.minFamilies<1)throw new TypeError("Invalid coverage target");
    targetIds.add(t.id);const actual=groups.get(t.dimension).get(t.value)?.families.size||0;
    return {id:t.id,dimension:t.dimension,value:t.value,actualFamilies:actual,minFamilies:t.minFamilies,missingFamilies:Math.max(0,t.minFamilies-actual)};
  }).filter(t=>t.missingFamilies>0).sort((a,b)=>b.missingFamilies/b.minFamilies-a.missingFamilies/a.minFamilies||b.missingFamilies-a.missingFamilies||a.id.localeCompare(b.id));
  return {releaseId:release.id,totals:summarize(total),coverage:Object.fromEntries(dimensions.map(d=>[d,[...groups.get(d)].sort(([a],[b])=>a.localeCompare(b)).map(([value,b])=>({value,...summarize(b)}))])),gaps};
}

function composeSession(release,config,playerExposure=[],rng=Math.random){
  const tiers=tierNames();const slots=config?.slots;
  if(!plain(config)||!["ranked","solo","private"].includes(config.mode)||!isId(config.edition)||!isId(config.locale)||!Number.isSafeInteger(config.now)||config.now<0||!exactKeys(slots,tiers)||!tiers.every(t=>Number.isSafeInteger(slots[t])&&slots[t]>=0)||!Array.isArray(playerExposure))throw new TypeError("Invalid trusted session config");
  const count=tiers.reduce((s,t)=>s+slots[t],0);const maxChecks=config.maxChecks??100000;
  if(count<1||count>40||!Number.isSafeInteger(maxChecks)||maxChecks<1||maxChecks>1000000)throw new TypeError("Invalid session bounds");
  if(config.mode==="ranked"&&(tiers.some((t,i)=>slots[t]!==[3,6,7,4][i])||config.bookIds!==undefined||config.tagIds!==undefined))throw new Error("Ranked MCQ uses common mixed 3/6/7/4 composition");
  for(const key of ["bookIds","tagIds"])if(config[key]!==undefined&&!uniqueList(config[key],isId,1))throw new TypeError("Invalid scope");
  const random=()=>{const x=rng();if(typeof x!=="number"||!Number.isFinite(x)||x<0||x>=1)throw new Error("RNG must return [0,1)");return x};
  const stats=new Map();
  for(const history of playerExposure){
    if(!Array.isArray(history))throw new TypeError("Invalid player exposure summary");const seen=new Set();
    for(const h of history){
      if(!plain(h)||!isId(h.familyId)||seen.has(h.familyId)||!Number.isSafeInteger(h.count)||h.count<0||!Number.isSafeInteger(h.lastSeenAt)||h.lastSeenAt<0||h.lastSeenAt>config.now||typeof h.recentSession!=="boolean"||(h.count===0&&h.recentSession))throw new TypeError("Invalid exposure summary");
      seen.add(h.familyId);const old=stats.get(h.familyId)||{count:0,lastSeenAt:0,recentSession:false};
      stats.set(h.familyId,{count:Math.max(old.count,h.count),lastSeenAt:Math.max(old.lastSeenAt,h.lastSeenAt),recentSession:old.recentSession||h.recentSession});
    }
  }
  const books=config.bookIds&&new Set(config.bookIds),tags=config.tagIds&&new Set(config.tagIds);
  const pool=new Map(tiers.map(t=>[t,new Map()]));const familyRank=new Map();
  for(const row of eligibleEntries(release)){
    const v=row.variant,f=row.family;
    if(v.edition!==config.edition||v.locale!==config.locale||!slots[v.difficulty]||(books&&!v.bookIds.some(b=>books.has(b)))||(tags&&!(v.tagIds||[]).some(t=>tags.has(t))))continue;
    if(!familyRank.has(f.id)){
      const h=stats.get(f.id)||{count:0,lastSeenAt:0,recentSession:false};
      const recency=h.count>0&&config.now-h.lastSeenAt<14*86400000;
      const weight=1/((1+Math.log1p(h.count))*(recency?3:1));
      familyRank.set(f.id,{rank:-Math.log1p(-random())/weight,recent:h.recentSession});
    }
    const m=pool.get(v.difficulty);const old=m.get(f.id);
    if(!old)m.set(f.id,{...row,variantsSeen:1,...familyRank.get(f.id)});
    else {old.variantsSeen++;if(random()<1/old.variantsSeen)old.variant=v}
  }
  const lists=new Map(tiers.map(t=>[t,[...pool.get(t).values()].sort((a,b)=>a.rank-b.rank||a.family.id.localeCompare(b.family.id))]));
  const supply=Object.fromEntries(tiers.map(t=>[t,lists.get(t).length]));
  const strictSupply=Object.fromEntries(tiers.map(t=>[t,lists.get(t).filter(x=>!x.recent).length]));
  let checks=0;
  function attempt(relaxed){
    const l=new Map(tiers.map(t=>[t,relaxed?lists.get(t):lists.get(t).filter(x=>!x.recent)]));
    if(tiers.some(t=>l.get(t).length<slots[t]))return null;
    const order=tiers.filter(t=>slots[t]).sort((a,b)=>l.get(a).length/slots[a]-l.get(b).length/slots[b]||tiers.indexOf(a)-tiers.indexOf(b));
    const chosen=[],families=new Set(),facts=new Set(),events=new Set(),bookUse=new Map(),tagUse=new Map();
    function bump(map,keys,delta){for(const k of keys){const n=(map.get(k)||0)+delta;if(n)map.set(k,n);else map.delete(k)}}
    function search(ti,left,start){
      if(ti===order.length)return true;
      const t=order[ti],arr=l.get(t);
      if(left===0)return search(ti+1,slots[order[ti+1]]||0,0);
      if(arr.length-start<left)return false;
      let cursor=start;
      while(cursor<=arr.length-left){
        const window=[];
        while(cursor<=arr.length-left&&window.length<12){
          if(++checks>maxChecks)return false;
          const j=cursor++,x=arr[j],f=x.family,v=x.variant;
          if(families.has(f.id)||f.factIds.some(id=>facts.has(id))||(f.eventId&&events.has(f.eventId)))continue;
          const bookPenalty=Math.min(...v.bookIds.map(b=>bookUse.get(b)||0));
          const tagPenalty=(v.tagIds||[]).length?Math.min(...v.tagIds.map(tag=>tagUse.get(tag)||0)):0;
          window.push({j,x,priority:j+4*bookPenalty+tagPenalty});
        }
        window.sort((a,b)=>a.priority-b.priority||a.j-b.j);
        for(const {j,x} of window){
          const f=x.family,v=x.variant;chosen.push(x);families.add(f.id);for(const id of f.factIds)facts.add(id);if(f.eventId)events.add(f.eventId);bump(bookUse,v.bookIds,1);bump(tagUse,v.tagIds||[],1);
          if(search(ti,left-1,j+1))return true;
          chosen.pop();families.delete(f.id);for(const id of f.factIds)facts.delete(id);if(f.eventId)events.delete(f.eventId);bump(bookUse,v.bookIds,-1);bump(tagUse,v.tagIds||[],-1);
          if(checks>maxChecks)return false;
        }
      }
      return false;
    }
    return search(0,slots[order[0]],0)?chosen:null;
  }
  let selected=attempt(false),relaxed=false;
  if(!selected&&checks<=maxChecks){relaxed=true;selected=attempt(true)}
  if(!selected)return {status:checks>maxChecks?"search_budget_exhausted":"insufficient_eligible_supply",releaseId:release.id,supply,strictSupply,checks,rounds:[]};
  const shuffle=xs=>{const out=[...xs];for(let i=out.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[out[i],out[j]]=[out[j],out[i]]}return out};
  const first=selected.find(x=>x.variant.difficulty==="foundational");
  const ordered=first?[first,...shuffle(selected.filter(x=>x!==first))]:shuffle(selected);
  return {status:"composed",releaseId:release.id,exposureRelaxed:relaxed,supply,strictSupply,checks,rounds:ordered.map(({variant:v,family:f})=>({variantId:v.id,revision:v.revision,familyId:f.id,difficulty:v.difficulty,optionIds:shuffle(v.options.map(o=>o.id))}))};
}

function assessNewMatchCapacity({now,maxAgeMs,resources}){
  if(!Number.isSafeInteger(now)||now<0||!Number.isSafeInteger(maxAgeMs)||maxAgeMs<0||!Array.isArray(resources)||!resources.length)return {allowNewMatch:false,reasons:["unknown_capacity"]};
  const reasons=[],warnings=[],seen=new Set();
  for(const r of resources){
    if(!plain(r)||!isId(r.id)||seen.has(r.id)||!Number.isSafeInteger(r.observedAt)||r.observedAt<0||r.observedAt>now||now-r.observedAt>maxAgeMs||![r.used,r.limit,r.activeReserve,r.newMatchCost,r.headroom].every(x=>typeof x==="number"&&Number.isFinite(x)&&x>=0)||r.limit<=0||r.headroom>=r.limit||typeof r.warnFraction!=="number"||!(r.warnFraction>0&&r.warnFraction<1)){
      reasons.push("unknown_or_stale:"+String(r?.id||"resource"));continue;
    }
    seen.add(r.id);const projected=r.used+r.activeReserve+r.newMatchCost;
    if(projected>r.limit-r.headroom)reasons.push("insufficient_headroom:"+r.id);
    if(projected>=r.limit*r.warnFraction)warnings.push(r.id);
  }
  return {allowNewMatch:reasons.length===0,reasons,warnings};
}

export { planKnowledgeImport, coverageReport, composeSession, assessNewMatchCapacity };
