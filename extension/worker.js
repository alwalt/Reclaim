import {day,historyCards,wikiCards,vocabulary,easylist,siteMarkers,forecast,authorize,finishReview,dailyReview,exportPage,mergeBooks,shuffle,cities} from './sources.js';
const ext=globalThis.browser??globalThis.chrome;

const hour=3600000, providers={history:historyCards,wikipedia:wikiCards,word:vocabulary,easylist};
const kinds=['readwise',...Object.keys(providers),'weather'];
const defaults={history:false,wikipedia:false,word:false,weather:false,easylist:true,readwise:false,
 location:null,mix:'interleave',weights:{highlight:4,word:1,history:2,wikipedia:2,weather:1,anki:1}};
const database=new Promise((resolve,reject)=>{
 const req=indexedDB.open('reclaim-local',1);
 req.onupgradeneeded=()=>req.result.createObjectStore('library');
 req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
});
async function db(key,value,change,grading=false){
 const conn=await database;
 return new Promise((resolve,reject)=>{
  const write=value!==undefined, tx=conn.transaction('library',write?'readwrite':'readonly');
  const store=tx.objectStore('library');
  const r=write?(value===null?store.delete(key):store.put(value,key)):store.get(key);
  if(write&&key==='study'){
   store.delete('studyActive');
   if(!grading)store.delete('studyWindows');
  }
  if(change){
   const id='cards:'+change.id;
   try{if(change.cards)store.put(change.cards,id);else store.delete(id)}
   catch(error){tx.abort();reject(error);return}
  }
  tx.oncomplete=()=>resolve(r.result);tx.onabort=()=>reject(tx.error);
 });
}
async function settings(){
 const stored=await db('settings');
 return {...defaults,...stored,weights:{...defaults.weights,...stored?.weights}};
}
const notify=(clearHistory=false)=>ext.storage.local.set({
 libraryRevision:crypto.randomUUID(),...(clearHistory?{cardHistoryReset:crypto.randomUUID()}:{})
});
const stamp=()=>new Date(Date.now()-300000).toISOString();
const statusKey=k=>'status:'+k;
let tail=Promise.resolve();
function serial(fn){
 const current=tail.then(fn);tail=current.catch(()=>{});return current;
}
async function read(){
 const [book,progress]=await Promise.all([db('readwise'),db('progress')]);
 if(!book)return {cards:new Map(),order:[],since:null};
 if(progress&&progress.library===book.library)Object.assign(book,progress);
 return book;
}
let cache;
async function library(){
 if(!cache)cache=read();
 return cache;
}
async function storeLibrary(value){
 await db('readwise',value);
 cache=value;
}
function filters(value){
 const tags=list=>Array.isArray(list)?[...new Set(list.filter(t=>typeof t==='string'&&t))].sort():[];
 return {favorites:value?.favorites===true,book:typeof value?.book==='string'?value.book:'',
  include:tags(value?.include),exclude:tags(value?.exclude)};
}
function matches(c,f){
 if((f.favorites&&!c.favorite)||(f.book&&c.bookId!==f.book))return false;
 const tags=c.tags||[];
 return (!f.include.length||f.include.some(t=>tags.includes(t)))&&!f.exclude.some(t=>tags.includes(t));
}
function matching(books){
 const f=filters(books.filters),ids=[];
 for(const [id,c] of books.cards)if(matches(c,f))ids.push(id);
 return ids;
}
// Review responses lack reliable tag, book ID and favorite metadata.
function allowFallback(f){
 return !f.favorites&&!f.book&&!f.include.length&&!f.exclude.length;
}
function selectionFor(b){
 const ids=matching(b),mode=b.reviewMode||'library';
 if(mode==='library')return {ids,count:ids.length};
 const set=new Set(b.review?.ids||[]),daily=ids.filter(id=>set.has(id));
 const rest=ids.filter(id=>!set.has(id));
 if(allowFallback(filters(b.filters))){
  for(const id of set)if(!b.cards.has(id)&&b.review.fallback?.has(id))daily.push(id);
 }
 const first=mode==='first'&&daily.length&&rest.length;
 // The shuffle cursor can reset. Acknowledged review IDs survive reshuffles and filter changes.
 const viewed=new Set(b.viewed);
 const pending=b.review?.completed?[]:daily.filter(id=>!viewed.has(id));
 const review=mode==='only'||(first&&!b.review.completed&&(!b.review.done||pending.length>0));
 const selected=pending.length?pending:review?daily:first?rest:ids;
 return {ids:selected,count:mode==='only'?daily.length:daily.length+rest.length,
  daily:daily.length,priority:!!(first&&review)};
}
function newDeck(books,cycle=0,ids=selectionFor(books).ids){
 books.order=shuffle(ids);
 books.library=crypto.randomUUID().replaceAll('-','').slice(0,16);
 books.page=0;books.cycle=cycle;books.seen=[];
}
function reviewProgress(b){
 const r=b.review;
 if(!r?.ids.length||!['only','first'].includes(b.reviewMode))return null;
 const viewed=new Set(b.viewed),f=filters(b.filters),total=r.ids.length;
 let count=0,missing=0,filtered=0;
 for(const id of r.ids){
  if(viewed.has(id))count++;
  else if(b.cards.has(id)){
   if(!matches(b.cards.get(id),f))filtered++;
  }else if(!r.fallback?.has(id))missing++;
  else if(!allowFallback(f))filtered++;
 }
 const remaining=total-count-missing-filtered;
 return {count,total,remaining,missing,filtered,completed:!!r.completed,ready:count===total&&!r.completed,
  active:b.reviewMode==='only'||(!r.completed&&r.ids.includes(b.order[0]))};
}
function updateReview(b,review){
 const old=b.review,same=old?.id===review.id;
 if(!same)b.viewed=[];
 const fallback=new Map();
 for(const [id,card] of review.fallback||[])if(!b.cards.has(id))fallback.set(id,card);
 if(same)for(const id of review.ids){
  if(!fallback.has(id)&&!b.cards.has(id)&&old.fallback?.has(id))fallback.set(id,old.fallback.get(id));
 }
 const changed=JSON.stringify([...(old?.fallback?.keys()||[])])!==JSON.stringify([...fallback.keys()]);
 b.review={...review,fallback,day:day(),manual:true,done:same&&!!old.done};
 if(!same||changed||!!old.completed!==!!review.completed||JSON.stringify(old.ids)!==JSON.stringify(review.ids))newDeck(b);
}
async function completeReview(id){
 const b=await read(),token=await db('token'),key=statusKey('readwise'),status=await db(key)||{};
 if(!token||!(await settings()).readwise||!reviewProgress(b)?.ready||id!==b.review.id)
  throw Error('Review changed');
 if(status.limitUntil>Date.now())throw Error('Rate limited');
 try{
  // The completion endpoint targets the latest review. Recheck immediately before writing.
  const current=await dailyReview(token);
  updateReview(b,current);
  if(current.id===id&&reviewProgress(b)?.ready){
   await finishReview(token,id);
   updateReview(b,{...current,completed:true});
  }
  await storeLibrary(b);await notify();
  return current.id===id&&b.review.completed;
 }catch(e){
  if(e.message==='HTTP 429'){
   const retry=e.retryAt||Date.now()+60000;
   await db(key,{...status,error:e.message,limitUntil:retry,retry,reviewRetry:true});
   await ext.alarms.create('continue-import',{when:retry});
   await notify();
  }
  throw e;
 }
}
async function importHighlights(){
 const token=await db('token');
 if(!token)throw Error('Connect Readwise first');
 const state=await read();
 // Older libraries need a full export once. Keep cached cards usable between pages.
 if(!state.metadata){
  state.since=null;delete state.cursor;delete state.start;state.metadata=true;
 }
 state.start??=stamp();
 for(let i=0;i<4;i++){
  const response=await exportPage(token,state.since,state.cursor);
  if(response.nextPageCursor&&response.nextPageCursor===state.cursor)throw Error('Repeated cursor');
  mergeBooks(state.cards,response.results,state.review);
  state.cursor=response.nextPageCursor;
  const ids=new Set(selectionFor(state).ids);
  if(!state.library||state.order.length!==ids.size||state.order.some(id=>!ids.has(id)))newDeck(state,0,[...ids]);
  if(!state.cursor){
   state.since=state.start;delete state.start;
  }
  await storeLibrary(state);
  if(!state.cursor)return true;
 }
 await ext.alarms.create('continue-import',{when:Date.now()+60000});
 return false;
}
async function refresh(k,config,manual){
 const prev=await db(statusKey(k))||{};
 const now=Date.now();
 const due=k==='weather'?now-(prev.at||0)>=hour/2:
   ['readwise','easylist'].includes(k)?now-(prev.at||0)>=24*hour:prev.day!==day();
 const books=k==='readwise'?await library():null;
 const migrate=books&&!books.metadata;
 const upgradeReview=books?.review&&(!books.review.fallback||!books.review.detailChecked)&&reviewProgress(books)?.missing;
 const reviewDue=books&&books.reviewMode&&books.reviewMode!=='library'&&
  (manual||prev.reviewRetry||upgradeReview||books.review?.day!==day());
 if(k==='readwise'&&now<(prev.limitUntil||0))return false;
 if(!manual&&((!due&&!prev.partial&&!migrate&&!prev.limitUntil&&!reviewDue)||now<(prev.retry||0)))return false;
 const status={...prev,attempt:now,reviewRetry:false};
 try{
  if(k==='readwise'){
   if(reviewDue){
    status.reviewRetry=true;
    const review=await dailyReview(await db('token'),books);
    const b=await read();
    updateReview(b,review);
    b.review.detailChecked=true;
    await storeLibrary(b);
    status.reviewRetry=false;
    await notify();
    if(!manual&&!due&&!migrate&&!prev.partial){
     await db(statusKey(k),{...status,failures:0,retry:0,limitUntil:0,error:null});return true;
    }
   }
   if(!await importHighlights()){
    await db(statusKey(k),{...status,retry:0,limitUntil:0,partial:true,error:null});return true;
   }
  }else{
   const value=k==='weather'?await forecast(config.location):await providers[k]();
   if(!value||(Array.isArray(value)&&!value.length))throw Error('Empty feed');
   await db(k,value);
  }
  await db(statusKey(k),{day:day(),at:Date.now(),attempt:now});return true;
 }catch(e){
  const failures=(prev.failures||0)+1;
  const error=/^HTTP \d+$/.test(e.message)?e.message:'Refresh failed';
  const retry=e.retryAt||Date.now()+[1,5,15,30][Math.min(3,failures-1)]*60000;
  const limitUntil=k==='readwise'&&error==='HTTP 429'?retry:0;
  await db(statusKey(k),{...status,error,failures,retry,limitUntil});
  if(limitUntil){
   await ext.alarms.create('continue-import',{when:limitUntil});
   return true;
  }
 }
}
async function sync(manual=false,only=null){
 const config=await settings();
 const selected=kinds.filter(k=>config[k]&&(!only||only===k));
 const changed=await Promise.all(selected.map(k=>refresh(k,config,manual)));
 if(changed.some(Boolean))await notify();
}
async function summary(){
 const config=await settings(),status={};
 for(const k of kinds){
  const value=k==='readwise'?await library():await db(k);
  status[k]={...await db(statusKey(k)),count:k==='readwise'?value.cards.size:value?.count??value?.length??(value?1:0)};
 }
 const b=await library(),titles=new Map(),tags=new Set();
 for(const c of b.cards.values()){
  titles.set(c.bookId,[c.title,c.by].filter(Boolean).join(' · ')||'Untitled');
  for(const tag of c.tags||[])tags.add(tag);
 }
 const selected=selectionFor(b);
 const books=[...titles].sort((a,b)=>a[1].localeCompare(b[1]));
 return {config,status,deckCounts:await study.counts(),connected:Boolean(await db('token')),selection:{
  books,tags:[...tags].sort(),filters:filters(b.filters),count:selected.count,
  reviewId:b.review?.id,progress:reviewProgress(b),mode:b.reviewMode||'library',daily:selected.daily,reviewDay:b.review?.day,reviewSize:b.review?.ids.length
 }};

}
async function feed(){
 const config=await settings(),rows=[];
 for(const k of ['word','history','wikipedia'])if(config[k])rows.push(...(await db(k)||[]));
 let deck;
 if(config.readwise){
  const books=await library();
  if(books.order.length){
   const {page,cycle,library:revision,seen}=books;
   const batch=[];
   for(const id of books.order.slice(page*20,page*20+20)){
    const card=books.cards.get(id)||
     (books.reviewMode!=='library'&&allowFallback(filters(books.filters))?books.review?.fallback?.get(id):null);
    if(!card)continue;
    const {body,title,by,kind}=card;
    batch.push({body,title,by,kind,highlightId:id,favorite:card.favorite===true});
   }
   if(batch.length){
    rows.push(...batch);
    deck={page,cycle,library:revision,total:books.order.length,seen,review:reviewProgress(books)};
   }
  }
 }
 let weather=config.weather?await db('weather'):null;
 if(weather&&Date.now()-weather.as_of*1000>=24*hour)weather=null;
 if(!rows.length&&!weather&&!(await study.counts()).total&&!Object.values(config.discoveryChoices||{}).some(Boolean)&&!kinds.some(k=>k!=='easylist'&&config[k])){
  rows.push(...starter);
 }
 const placement=await study.available();
 return {rows,weather,deck,study:!!placement?.ready,placement,policy:{mix:config.mix,weights:config.weights}};
}
const starter=[
 ['Serendipity','Finding something valuable while looking for something else.'],
 ['Palimpsest','A surface that still shows traces of what was written on it before.'],
 ['Susurrus','A low, soft sound, like leaves moving in a breeze.'],
 ['Petrichor','The earthy smell of rain falling on dry ground.'],
 ['Liminal','At the threshold between two places or states.']
].map(([title,body])=>({kind:'word',title,body,by:'Reclaim · Starter collection'}));

async function record({library:rev,index,page,cycle}){
 const b=await library();
 if(!b.library||rev!==b.library||page!==b.page||cycle!==b.cycle||!Number.isInteger(index)||
    index<0||index>=Math.min(20,b.order.length-20*page)||b.seen.includes(index))return false;
 const id=b.order[page*20+index];
 const reviewing=reviewProgress(b)?.active&&b.review.ids.includes(id)&&!b.viewed?.includes(id);
 if(reviewing)(b.viewed??=[]).push(id);
 b.seen.push(index);
 const end=b.seen.length>=Math.min(20,b.order.length-20*page);
 if(end){
  b.seen=[];b.page++;
  if(b.page*20>=b.order.length){
   if(b.reviewMode==='first'&&selectionFor(b).priority)b.review.done=true;
   newDeck(b,b.cycle+1);
  }
 }
 // Checkpoint a few indexes per view. Only a reshuffle rewrites the whole deck.
 if(b.library!==rev)await storeLibrary(b);
 else await db('progress',{library:rev,page:b.page,cycle:b.cycle,seen:b.seen,viewed:b.viewed});
 if(end||reviewing)await notify();
 return true;
}
import {studyService} from './study.js';
const study=studyService(db,notify);
async function handle(m,sender){
 if(m.type?.startsWith('study'))return study.action(m,sender.url?.split('#')[0]===ext.runtime.getURL('study.html'));
 // Only the packaged Library can read account settings or change credentials.
 if(m.type==='feed')return feed();
 if(m.type==='seen')return record(m);
 if(m.type==='markers'){
  if(!(await settings()).easylist)return null;
  return siteMarkers(await db('easylist'),new URL(sender.url||'about:blank').hostname);
 }
 if(m.type==='options'){await ext.runtime.openOptionsPage();return true}
 // The card supplies only its opaque deck revision. Resolve the review ID here.
 if(m.type==='finishFromCard'){
  if(!Number.isInteger(sender.tab?.id)||sender.frameId!==0||!/^https?:\/\//.test(sender.url))throw Error('Invalid sender');
  const b=await library();
  if(!m.library||m.library!==b.library||!reviewProgress(b)?.ready)return false;
  return completeReview(b.review.id);
 }
 if(sender.url?.split('#')[0]!==ext.runtime.getURL('options.html'))throw Error('Options only');
 if(m.type==='completeReview'){
  let message;
  try{
   message=await completeReview(m.reviewId)?'Daily Review complete in Readwise.':'The review changed. Check the latest selection.';
  }catch{
   message='Completion unconfirmed. Refresh before trying again.';
  }
  return {...await summary(),message};
 }
 if(m.type==='status')return summary();
 if(m.type==='cities')return cities(m.name);
 if(m.type==='sync')await sync(true);
 else if(m.type==='shuffle'){
  const b=await read();
  if(b.review)b.review.done=false;
  newDeck(b);await storeLibrary(b);await notify();
 }else if(m.type==='connect'){
  const token=m.token.trim();
  if(await db('token'))throw Error('Disconnect first');
  const until=await db('authRetry');
  if(until>Date.now())throw Error('Rate limited until '+new Date(until).toLocaleString());
  try{
   if(!token||!await authorize(token))throw Error('Invalid token');
  }catch(e){
   if(e.message!=='HTTP 429')throw e;
   const retry=e.retryAt||Date.now()+60000;
   await db('authRetry',retry);
   throw Error('Rate limited until '+new Date(retry).toLocaleString());
  }
  await db('token',token);await db('settings',{...await settings(),readwise:true});
  await sync(true,'readwise');
 }else if(m.type==='disconnect'){
  await db('settings',{...await settings(),readwise:false});
  await db('token',null);await db('readwise',null);cache=null;await db('progress',null);
  await db(statusKey('readwise'),null);await notify(true);
 }else if(m.type==='save'){
  const old=await settings(),config={...old};
  for(const k of kinds)config[k]=!!m.config[k];
  // Keep individual preferences separate from the providers eligible for sync.
  config.discoveryChoices=Object.fromEntries(['history','wikipedia','word'].map(k=>
   [k,config[k]||!!m.config.discoveryChoices?.[k]]));
  config.readwise=config.readwise&&!!await db('token');
  config.mix=m.config.mix==='weighted'?'weighted':'interleave';
  config.weights={...defaults.weights};
  for(const k of Object.keys(config.weights))config.weights[k]=Math.max(1,Math.min(10,Number(m.config.weights[k])||1));
  config.location=m.config.location;
  if(config.weather&&!config.location)throw Error('Select a city');
  if(JSON.stringify(old.location)!==JSON.stringify(config.location)){
   await db('weather',null);await db(statusKey('weather'),null);
  }
  if(m.config.filters&&await db('token')){
   const b=await read(),next=filters(m.config.filters);
   const mode=['first','only','library'].includes(m.config.reviewMode)?m.config.reviewMode:b.reviewMode||'library';
   if(mode!==(b.reviewMode||'library')||JSON.stringify(filters(b.filters))!==JSON.stringify(next)){
    b.reviewMode=mode;
    if(b.review)b.review.done=false;
    b.filters=next;newDeck(b);await storeLibrary(b);
   }
  }
  await db('settings',config);await notify(true);await sync();
 }else throw Error('Unknown action');
 return summary();
}
ext.runtime.onMessage.addListener((m,sender,reply)=>{
 if(sender.id!==ext.runtime.id)return;
 // A slow provider must not block a tab opening from the local cache.
 const result=['feed','markers'].includes(m.type)?handle(m,sender):serial(()=>handle(m,sender));
 result.then(value=>reply({value}),e=>reply({error:
  m.type==='connect'&&e.message.startsWith('Rate limited until ')?e.message:
  m.type==='connect'?'Could not connect. Check your token and connection.':'Request failed. Check settings and retry.'}));
 return true;
});
async function schedule(){
 if(!await ext.alarms.get('refresh'))await ext.alarms.create('refresh',{periodInMinutes:5});
 await serial(()=>sync());
}
ext.runtime.onStartup.addListener(schedule);
ext.runtime.onInstalled.addListener(async event=>{
 if(event.reason==='update')await serial(async()=>{
  const b=await read();
  // Older builds could count an entire review from passive visibility alone.
  if(!b.review||b.review.completed)return;
  if(b.review.manual){
   // Repair legacy queues without dropping valid progress.
   if(reviewProgress(b)?.remaining&&b.order.some(id=>b.viewed?.includes(id))){
    newDeck(b);await storeLibrary(b);await notify();
   }
   return;
  }
  b.review.manual=true;b.review.done=false;b.viewed=[];
  if(b.reviewMode==='only'||b.reviewMode==='first')newDeck(b);
  await storeLibrary(b);await notify();
 });
 if(event.reason==='install')ext.runtime.openOptionsPage();
 return schedule();
});
ext.alarms.onAlarm.addListener(alarm=>serial(()=>sync(false,alarm.name==='continue-import'?'readwise':null)));
ext.action.onClicked.addListener(async tab=>{
 try{await ext.tabs.sendMessage(tab.id,{type:'open'},{frameId:0})}
 catch{await ext.runtime.openOptionsPage()}
});
