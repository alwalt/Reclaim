(async function(){
'use strict';
const ext=globalThis.browser??globalThis.chrome;
if(!document.body||document.contentType!=='text/html')return;
const call=async(type,values={})=>{
 const result=await ext.runtime.sendMessage({type,...values});
 if(!result||result.error)throw Error('Extension unavailable');
 return result.value;
};
const feedOrigin=ext.runtime.getURL('').slice(0,-1);
const isPreview=location.href.split(/[?#]/)[0]===ext.runtime.getURL('preview.html');
const state=await ext.storage.local.get(['reading-cards-v1','reclaim-personal-rules-v1','reclaim-pause-until',
 'pause:'+location.hostname,location.hostname==='www.nytimes.com'?'reclaim-placement':'reclaim-placement:'+location.hostname]);
function readPref(id,otherwise){return state[id]??otherwise}
function writePref(id,value){
 state[id]=value;
 ext.storage.local.set({[id]:value}).catch(()=>console.warn('Reclaim could not save a preference.'));
}
let feed=null,loadingFeed=false,feedMessage='',generation=0,retryAfter=0;
const labels={highlight:'READWISE',word:'WORD OF THE DAY',history:'ON THIS DAY',wikipedia:'WIKIPEDIA'};
const cached=()=>feed;
const weatherEnabled=()=>!!weather;
function getWeather(){} // The worker supplies weather with the local batch.
const checkFeed=()=>syncFeed();
let cursor={seen:[]},recording=Promise.resolve();
const progress=()=>cursor;
const samePage=(a,b)=>a&&b&&a.page===b.page&&a.cycle===b.cycle&&a.library===b.library;
function consumed(card){return card?.deck&&(!samePage(card.deck,cursor)||cursor.seen.includes(card.index))}
function markSeen(card){
 if(paused||isPreview||!card?.deck||consumed(card))return;
 const {page,cycle,library,total}=cursor;
 cursor.seen.push(card.index);
 if(cursor.seen.length>=Math.min(20,total-page*20))cursor.page++;
 recording=call('seen',{page,cycle,library,index:card.index}).catch(()=>{feedMessage='Reload this tab to reconnect.'});
}
let dirty=false;
async function syncFeed(){
 if(paused)return;
 if(loadingFeed){dirty=true;return}
 loadingFeed=true;
 try{
  await recording;
  const data=await call('feed');
  feed=data;weather=data.weather;
  cursor=data.deck?{...data.deck,seen:[...data.deck.seen]}:{seen:[]};
  feedMessage='';
 }catch{feedMessage='Reload this tab to reconnect.'}
 finally{
  loadingFeed=false;
  if(!paused)refresh();
  if(dirty){dirty=false;syncFeed()}
 }
}
async function markers(){
 const list=await call('markers');
 state[listKey]=list?{origin:feedOrigin,time:Date.now(),list}:null;
 loadCommunity();if(!paused&&!cancelTrial)applyRules(savedRules());
}
// @include placement
// @include selectors
// @include cards
// @include distribution
// @include engine
// @include menu
 const panels=['Preview','This site','Display','My rules'].map(label=>{
  const tab=node('button',nav,label),page=node('section',dialog);
  page.setAttribute('aria-label',label);tab.onclick=()=>select(page);
  return {tab,page};
 });
 const [home,sitePage,display,personal]=panels.map(x=>x.page);
 rulesEditor(personal,dialog,draft);
 const options=node('button',nav,'Library ↗');options.onclick=()=>call('options');
 function select(page){
  for(const item of panels){
   item.page.hidden=item.page!==page;
   item.tab.setAttribute('aria-pressed',String(item.page===page));
  }
  if(page===sitePage){scan();renderSite()}
  dialog.scrollTop=0;
 }
 const summary=node('p',home),sample=node('div',home),card=attach(null,sample);
 node('button',home,'Placement on this site').onclick=()=>select(sitePage);
 node('button',home,'Manage sources ↗').onclick=()=>call('options');
// @include controls
 updateMenu=()=>{
  for(const [field,,read] of fields)if(field.value!==String(read()))field.value=String(read());
  showPlacement();
  summary.textContent=feedMessage||(cards.length?slots.size+' placed on this page · '+(feed?.deck?.total||0)+' highlights in this browser':
   loadingFeed?'Loading from this browser…':'No cards ready. Check your sources in Library.');
  card.draw();if(!sitePage.hidden)renderSite();
 };
 select(paused?sitePage:draft?personal:home);updateMenu();dialog.showModal();restartReading();
}
ext.runtime.onMessage.addListener((msg,sender,reply)=>{
 if(msg.type==='open'&&sender.id===ext.runtime.id){openMenu();reply(true)}
});
// @include observe
ext.storage.onChanged.addListener((changes,area)=>{
 if(area!=='local')return;
 for(const [id,{newValue}] of Object.entries(changes)){
  if(id==='libraryRevision'){
   if(started&&!paused)syncFeed();
   markers().catch(()=>{});continue;
  }
  if(![key,personalKey,modeKey,pauseKey,breakKey].includes(id))continue;
  if(JSON.stringify(state[id])===JSON.stringify(newValue))continue;
  state[id]=newValue;
  if(id===personalKey){if(!paused&&!cancelTrial)applyRules(savedRules());continue}
  if(id===key)cfg=newValue||{};
  applyMode();
 }
});
scan();
markers().catch(()=>{});
})();
