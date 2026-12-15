import {day,historyCards,wikiCards,vocabulary,easylist,siteMarkers,forecast,authorize,exportPage,mergeBooks,shuffle,cities} from './sources.js';
const ext=globalThis.browser??globalThis.chrome;

const hour=3600000, providers={history:historyCards,wikipedia:wikiCards,word:vocabulary,easylist};
const kinds=['readwise',...Object.keys(providers),'weather'];
const defaults={history:false,wikipedia:false,word:false,weather:false,easylist:true,readwise:false,
 location:null,mix:'interleave',weights:{highlight:4,word:1,history:2,wikipedia:2,weather:1}};
const database=new Promise((resolve,reject)=>{
 const req=indexedDB.open('reclaim-local',1);
 req.onupgradeneeded=()=>req.result.createObjectStore('library');
 req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
});
async function db(key,value){
 const conn=await database;
 return new Promise((resolve,reject)=>{
  const write=value!==undefined, tx=conn.transaction('library',write?'readwrite':'readonly');
  const store=tx.objectStore('library');
  const r=write?(value===null?store.delete(key):store.put(value,key)):store.get(key);
  tx.oncomplete=()=>resolve(r.result);tx.onabort=()=>reject(tx.error);
 });
}
async function settings(){return {...defaults,...await db('settings')}}
const notify=()=>ext.storage.local.set({libraryRevision:crypto.randomUUID()});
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
function newDeck(books,cycle=0){
 books.order=shuffle([...books.cards.keys()]);
 books.library=crypto.randomUUID().replaceAll('-','').slice(0,16);
 books.page=0;books.cycle=cycle;books.seen=[];
}
async function importHighlights(){
 const token=await db('token');
 if(!token)throw Error('Connect Readwise first');
 const state=await read();
 state.start??=stamp();
 for(let i=0;i<4;i++){
  const response=await exportPage(token,state.since,state.cursor);
  if(response.nextPageCursor&&response.nextPageCursor===state.cursor)throw Error('Repeated cursor');
  mergeBooks(state.cards,response.results);
  state.cursor=response.nextPageCursor;
  if(!state.cursor){
   const ids=[...state.cards.keys()];
   if(!state.library||state.order.length!==ids.length||state.order.some(id=>!state.cards.has(id)))newDeck(state);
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
 if(!manual&&((!due&&!prev.partial)||now<(prev.retry||0)))return false;
 const status={...prev,attempt:now};
 try{
  if(k==='readwise'){
   if(!await importHighlights()){
    await db(statusKey(k),{...status,retry:0,partial:true,error:null});return true;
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
  await db(statusKey(k),{...status,error,failures,retry:now+[1,5,15,30][Math.min(3,failures-1)]*60000});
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
 return {config,status,connected:Boolean(await db('token'))};
}
async function feed(){
 const config=await settings(),rows=[];
 for(const k of ['word','history','wikipedia'])if(config[k])rows.push(...(await db(k)||[]));
 let deck;
 if(config.readwise){
  const books=await library();
  if(books.order.length){
   const {page,cycle,library:revision,seen}=books;
   const batch=books.order.slice(page*20,page*20+20).map(id=>books.cards.get(id)).filter(Boolean);
   if(batch.length){
    rows.push(...batch.map(({body,title,by,kind})=>({body,title,by,kind})));
    deck={page,cycle,library:revision,total:books.order.length,seen};
   }
  }
 }
 let weather=config.weather?await db('weather'):null;
 if(weather&&Date.now()-weather.as_of*1000>=24*hour)weather=null;
 if(!rows.length&&!weather&&!kinds.some(k=>k!=='easylist'&&config[k])){
  rows.push(...starter);
 }
 return {rows,weather,deck,policy:{mix:config.mix,weights:config.weights}};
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
 b.seen.push(index);
 const end=b.seen.length>=Math.min(20,b.order.length-20*page);
 if(end){
  b.seen=[];b.page++;
  if(b.page*20>=b.order.length)newDeck(b,b.cycle+1);
 }
 // Checkpoint a few indexes per view. Only a reshuffle rewrites the whole deck.
 if(b.library!==rev)await storeLibrary(b);
 else await db('progress',{library:rev,page:b.page,cycle:b.cycle,seen:b.seen});
 if(end)await notify();
 return true;
}
async function handle(m,sender){
 // Tokens and provider calls are available only from the packaged options page.
 if(m.type==='feed')return feed();
 if(m.type==='seen')return record(m);
 if(m.type==='markers'){
  if(!(await settings()).easylist)return null;
  return siteMarkers(await db('easylist'),new URL(sender.url||'about:blank').hostname);
 }
 if(m.type==='options'){await ext.runtime.openOptionsPage();return true}
 if(sender.url!==ext.runtime.getURL('options.html'))throw Error('Options only');
 if(m.type==='status')return summary();
 if(m.type==='cities')return cities(m.name);
 if(m.type==='sync')await sync(true);
 else if(m.type==='shuffle'){
  const b=await library();newDeck(b);await storeLibrary(b);await notify();
 }else if(m.type==='connect'){
  const token=m.token.trim();
  if(await db('token'))throw Error('Disconnect first');
  if(!token||!await authorize(token))throw Error('Invalid token');
  await db('token',token);await db('settings',{...await settings(),readwise:true});
  await sync(true,'readwise');
 }else if(m.type==='disconnect'){
  await db('settings',{...await settings(),readwise:false});
  await db('token',null);await db('readwise',null);cache=null;await db('progress',null);
  await db(statusKey('readwise'),null);await notify();
 }else if(m.type==='save'){
  const old=await settings(),config={...old};
  for(const k of kinds)config[k]=!!m.config[k];
  config.readwise=config.readwise&&!!await db('token');
  config.mix=m.config.mix==='weighted'?'weighted':'interleave';
  config.weights={...defaults.weights};
  for(const k of Object.keys(config.weights))config.weights[k]=Math.max(1,Math.min(10,Number(m.config.weights[k])||1));
  config.location=m.config.location;
  if(config.weather&&!config.location)throw Error('Select a city');
  if(JSON.stringify(old.location)!==JSON.stringify(config.location)){
   await db('weather',null);await db(statusKey('weather'),null);
  }
  await db('settings',config);await notify();await sync();
 }else throw Error('Unknown action');
 return summary();
}
ext.runtime.onMessage.addListener((m,sender,reply)=>{
 if(sender.id!==ext.runtime.id)return;
 // A slow provider must not block a tab opening from the local cache.
 const result=['feed','markers'].includes(m.type)?handle(m,sender):serial(()=>handle(m,sender));
 result.then(value=>reply({value}),e=>reply({error:
  m.type==='connect'?'Could not connect. Check your token and connection.':'Request failed. Check settings and retry.'}));
 return true;
});
async function schedule(){
 if(!await ext.alarms.get('refresh'))await ext.alarms.create('refresh',{periodInMinutes:5});
 await serial(()=>sync());
}
ext.runtime.onStartup.addListener(schedule);
ext.runtime.onInstalled.addListener(event=>{
 if(event.reason==='install')ext.runtime.openOptionsPage();
 return schedule();
});
ext.alarms.onAlarm.addListener(alarm=>serial(()=>sync(false,alarm.name==='continue-import'?'readwise':null)));
ext.action.onClicked.addListener(async tab=>{
 try{await ext.tabs.sendMessage(tab.id,{type:'open'},{frameId:0})}
 catch{await ext.runtime.openOptionsPage()}
});
