import {fsrs,createEmptyCard} from './fsrs.js';

const placementModes=['once','interval','mixed'];
const placementMode=mode=>mode==='only'?'mixed':mode; // Earlier previews offered Study only.
const placementOptions=s=>({mode:placementMode(s.mode)??'interval',every:s.every??3});
const defaultOrder='dueShuffle';
function dateKey(t){
 const d=new Date(t);
 return [d.getFullYear(),d.getMonth()+1,d.getDate()].join('-');
}
function bounded(n,min,max){
 if(!Number.isInteger(n)||n<min||n>max)throw Error('Invalid deck setting');
 return n;
}
function stats(deck,now){
 const today=deck.days[dateKey(now)]||{ratings:[0,0,0,0],seconds:0};
 let due=0,next=Infinity;
 for(const key of deck.keys){
  const at=deck.progress.get(key)?.due?.getTime()||0;
  if(at<=now)due++;
  else next=Math.min(next,at);
 }
 return {ratings:today.ratings,studySeconds:today.seconds,reviews:today.ratings.reduce((a,b)=>a+b,0),due,next};
}
function interval(ms){
 const minutes=Math.max(1,Math.round(ms/60000));
 return minutes<60?minutes+'m':minutes<1440?Math.round(minutes/60)+'h':Math.round(minutes/1440)+'d';
}
function choices(deck,key,now){
 const engine=fsrs({request_retention:deck.retention/100,enable_fuzz:false});
 return engine.repeat(deck.progress.get(key)||createEmptyCard(new Date(now)),new Date(now));
}
export function studyService(db,notify){
 let cached,active,lastDeck;
 const skipped=new Set();
 async function restore(state){
  if(active!==undefined)return;
  const saved=await db('studyActive');
  active=saved?.revision===state.revision?saved:null;
  if(active?.date===dateKey(Date.now())){
   for(const key of active.skipped||[])skipped.add(key);
  }
 }
 async function load(){
  if(!cached)cached=await db('study')||{decks:[],rotation:'due',placement:false,turn:0};
  return cached;
 }
 async function save(state,change,grading=false){
  state.revision=crypto.randomUUID();
  await db('study',state,change,grading);
  if(!grading)pending=[];
  if(change)lastDeck=null;
  cached=state;active=null;
  await notify().catch(()=>{});
 }
 function pick(state,now,omit,turn=state.turn){
  const rows=[];
  for(const deck of state.decks){
   if(!deck.enabled||stats(deck,now).reviews>=deck.limit)continue;
   // Deck rotation considers the oldest due date, independently of card order.
   let key=null,earliest=Infinity,review=null;
   for(const id of deck.keys){
    if(omit?.has(deck.id+':'+id))continue;
    const due=deck.progress.get(id)?.due?.getTime();
    if(due>now)continue;
    if(key===null)key=id;
    if(due!==undefined&&due<earliest){earliest=due;review=id}
   }
   if(key!==null)rows.push({deck,key,review,earliest:Math.min(earliest,now)});
  }
  if(!rows.length)return null;
  if(state.rotation==='balanced')return rows[turn%rows.length];
  if(state.rotation==='weighted'){
   let n=turn%rows.reduce((sum,r)=>sum+r.deck.weight,0);
   return rows.find(r=>(n-=r.deck.weight)<0);
  }
  // Ties rotate across decks instead of exhausting a single new deck first.
  const first=Math.min(...rows.map(r=>r.earliest));
  const tied=rows.filter(r=>r.earliest===first);
  return tied[turn%tied.length];
 }
 function chooseCard(row,now,omit){
  const {deck,review}=row;
  const order=deck.cardOrder??defaultOrder;
  if(order==='sequential')return row.key;
  if(order==='dueShuffle'&&review!==null)return review;
  // Sample the selected deck without allocating or reordering the imported list.
  let key=null,count=0;
  for(const id of deck.keys){
   if(omit?.has(deck.id+':'+id))continue;
   if(deck.progress.get(id)?.due?.getTime()>now)continue;
   count++;
   if(Math.random()<1/count)key=id;
  }
  return key;
 }
 async function current(state,now,skip){
  if(active&&active.date===dateKey(now))return active.view;
  if(active)skipped.clear();
  const omit=skip?skipped:null;
  const row=pick(state,now,omit);
  if(!row){skipped.clear();await db('studyActive',null);return null}
  const {deck}=row;
  const key=chooseCard(row,now,omit);
  const view=await describe(deck,key,now,crypto.randomUUID());
  active={id:deck.id,key,date:dateKey(now),view,revision:state.revision};
  await db('studyActive',{...active,skipped:[...skipped]});
  return view;
 }
 async function describe(deck,key,now,token){
  if(lastDeck?.id!==deck.id)lastDeck={id:deck.id,cards:await db('cards:'+deck.id)};
  const cards=lastDeck.cards;
  const {front,back,frontImage,backImage}=cards.get(key);
  const schedule=choices(deck,key,now);
  return {token,name:deck.name,front,back,frontImage,backImage,seconds:deck.seconds,auto:deck.auto,
   intervals:[1,2,3,4].map(r=>interval(schedule[r].card.due-now))};
 }
 // Keep only identifiers in the website queue. A card shown in two tabs
 // shares its token, so a second rating cannot apply twice.
 let pending;
 async function website(state,now,m){
  const day=dateKey(now);
  if(!pending)pending=await db('studyWindows')||[];
  const valid=entry=>{
   if(entry.day!==day)return false;
   const d=state.decks.find(x=>x.id===entry.id);
   const progress=d?.progress.get(entry.key);
   return d?.enabled&&(progress?.reps??0)===entry.reps&&(progress?.due?.getTime()??0)<=now&&
    (d.days[day]?.ratings.reduce((a,b)=>a+b,0)||0)<d.limit;
  };
  pending=pending.filter(valid);
  const entry=pending.find(x=>x.token===m.token);
  if(m.type==='studyGrade'||m.type==='studySkip'){
   if(!entry)return {stale:true};
   if(m.type==='studyGrade')return entry;
   if(m.mixed)return {view:null};
   pending=pending.filter(x=>x!==entry);
  }else if(entry){
   return describe(state.decks.find(d=>d.id===entry.id),entry.key,now,entry.token);
  }
  const used=new Set(pending.map(x=>x.id+':'+x.key));
  if(entry)used.add(entry.id+':'+entry.key);
  const row=pick(state,now,used,state.turn+pending.length);
  let next;
  if(row){
   const key=chooseCard(row,now,used);
   next={id:row.deck.id,key,reps:row.deck.progress.get(key)?.reps??0,day,token:crypto.randomUUID()};
  }else{
   next=pending.shift();
  }
  if(next)pending.push(next);
  if(pending.length>256)pending.shift();
  await db('studyWindows',pending);
  const view=next?await describe(state.decks.find(d=>d.id===next.id),next.key,now,next.token):null;
  return m.type==='studySkip'?{view}:view;
 }
 async function status(){
  const s=await load(),now=Date.now();
  return {...placementOptions(s),enabled:s.enabled!==false,rotation:s.rotation,placement:s.placement,decks:s.decks.map(d=>({
   id:d.id,source:d.source,name:d.name,fileName:d.fileName,importedAt:d.importedAt,enabled:d.enabled,limit:d.limit,seconds:d.seconds,auto:!!d.auto,
   retention:d.retention,weight:d.weight,cardOrder:d.cardOrder??defaultOrder,count:d.keys.length,...stats(d,now)
  }))};
 }
 async function action(m,manager){
  const s=await load(),now=Date.now();
  if(s.enabled===false&&(!manager||!['studyStatus','studySettings','studyDelete'].includes(m.type)))throw Error('Anki is paused.');
  if(!manager&&!s.placement)throw Error('Study on websites is off.');
  const inline=!manager&&m.inline===true;
  let web;
  if(inline&&['studyCard','studyGrade','studySkip'].includes(m.type)){
   web=await website(s,now,m);
   if(m.type!=='studyGrade'||web.stale)return web;
  }
  await restore(s);
  if(m.type==='studyCard')return current(s,now,skipped.size);
  if(m.type==='studySkip'||m.type==='studyGrade'){
   if(!web&&(!active||active.view.token!==m.token||active.date!==dateKey(now)))return {stale:true};
   const {id,key}=web||active;
   const d=s.decks.find(x=>x.id===id);
   if(m.type==='studySkip'){
    active=null;
    skipped.add(id+':'+key);
    const view=await current(s,now,true);
    await notify();
    return {view};
   }
   if(![1,2,3,4].includes(m.rating))throw Error('Invalid rating');
   const elapsed=bounded(m.elapsed,0,3600);
   const schedule=choices(d,key,now);
   const old=d.progress.get(key),date=dateKey(now),prev=d.days[date];
   const daily=prev?structuredClone(prev):{ratings:[0,0,0,0],seconds:0};
   daily.ratings[m.rating-1]++;daily.seconds+=elapsed;
   d.progress.set(key,schedule[m.rating].card);
   d.days[date]=daily;s.turn++;
   try{await save(s,null,true)}catch(error){
    if(old)d.progress.set(key,old);else d.progress.delete(key);
    d.days[date]=prev;s.turn--;cached=null;throw error;
   }
   if(web)return {view:m.mixed?null:await website(s,now,{type:'studyCard'})};
   return {view:await current(s,now,skipped.size)};
  }
  if(!manager)throw Error('Library only');
  if(m.type==='studyStatus')return status();
  skipped.clear();
  const updated=structuredClone(s);
  const d=updated.decks.find(x=>x.id===m.id);
  if(m.type==='studyImport'){
   const cards=new Map();
   for(const c of m.deck.cards){
    if(!c.key||(!c.front&&!c.frontImage)||(!c.back&&!c.backImage)||cards.has(c.key))throw Error('Invalid or duplicate card');
    cards.set(c.key,{front:c.front,back:c.back,frontImage:c.frontImage,backImage:c.backImage});
   }
   if(!cards.size||!m.deck.name.trim()||(m.id&&!d))throw Error('Invalid deck');
   const deck=d||{id:crypto.randomUUID(),name:m.deck.name,source:m.deck.source,enabled:true,
    limit:20,seconds:15,retention:90,weight:1,days:{},progress:new Map()};
   if(d&&d.source!==m.deck.source)throw Error('Deck mismatch');
   if(typeof m.fileName==='string'&&m.fileName){
    deck.fileName=m.fileName.split(/[\\/]/).pop().slice(0,255);
    deck.importedAt=now;
   }
   deck.keys=[...cards.keys()];
   for(const key of deck.progress.keys())if(!cards.has(key))deck.progress.delete(key);
   if(!d)updated.decks.push(deck);
   await save(updated,{id:deck.id,cards});return status();
  }else if(m.type==='studySettings'){
   if(!['due','balanced','weighted'].includes(m.rotation))throw Error('Invalid rotation');
   const mode=placementMode(m.mode)??placementOptions(s).mode;
   if(!placementModes.includes(mode))throw Error('Invalid placement');
   updated.mode=mode;updated.every=bounded(m.every??placementOptions(s).every,2,100);
   updated.enabled=m.enabled!==false;
   updated.rotation=m.rotation;updated.placement=!!m.placement;
   for(const change of m.decks){
    const deck=updated.decks.find(x=>x.id===change.id);
    if(!deck||!change.name.trim()||![0,5,10,15,30,60].includes(change.seconds))throw Error('Invalid deck');
    const cardOrder=change.cardOrder??deck.cardOrder??defaultOrder;
    if(!['sequential','shuffle','dueShuffle'].includes(cardOrder))throw Error('Invalid card order');
    Object.assign(deck,{cardOrder,name:change.name.trim().slice(0,180),enabled:!!change.enabled,
     seconds:change.seconds,auto:!!change.auto,limit:bounded(change.limit,1,9999),
     weight:bounded(change.weight,1,10),retention:bounded(change.retention,70,97)});
   }
  }else if(m.type==='studyDelete'&&d){
   updated.decks=updated.decks.filter(x=>x!==d);
  }else throw Error('Invalid operation');
  await save(updated,m.type==='studyDelete'?{id:d.id}:null);
  return status();
 }
 return {action,async counts(){
  const s=await load(),{decks}=s;
  return {mixed:s.enabled!==false&&s.placement&&placementOptions(s).mode==='mixed',
   total:decks.length,cards:decks.reduce((n,d)=>n+d.keys.length,0)};
 },async available(){
  const state=await load();
  return state.enabled!==false&&state.placement?
   {...placementOptions(state),ready:!!pick(state,Date.now())}:null;
 }};
}
