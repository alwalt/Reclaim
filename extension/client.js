(async function(){
'use strict';
const ext=globalThis.browser??globalThis.chrome;
if(!document.body||document.contentType!=='text/html')return;
const call=async(type,values={})=>{
 const result=await ext.runtime.sendMessage({type,...values});
 if(!result||result.error)throw Error('Extension unavailable');
 return result.value;
};
const isPreview=location.href.split(/[?#]/)[0]===ext.runtime.getURL('preview.html');
const state=await ext.storage.local.get(['reading-cards-v1','reclaim-personal-rules-v1','reclaim-pause-until',
 'pause:'+location.hostname,location.hostname==='www.nytimes.com'?'reclaim-placement':'reclaim-placement:'+location.hostname]);
function readPref(id,otherwise){return state[id]??otherwise}
function writePref(id,value){
 state[id]=value;
 ext.storage.local.set({[id]:value}).catch(()=>console.warn('Reclaim could not save a preference.'));
}
let feed=null,loadingFeed=false,feedMessage='';
const labels={highlight:'READWISE',word:'WORD OF THE DAY',history:'ON THIS DAY',wikipedia:'WIKIPEDIA'};
const cached=()=>feed;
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
 loadCommunity(list);if(!paused&&!cancelTrial)applyRules(savedRules());
}
const site=location.hostname;
const pauseKey='pause:'+site;
const breakKey='reclaim-pause-until';
const key='reading-cards-v1';
let cfg=readPref(key,{}),weather='';
const excluded=()=> (cfg.exclusions||[]).some(name=>site===name||site.endsWith('.'+name));

const slots=new Map();
// Keep placement numbers stable as feeds add, reorder and discard markers.
let studyPage='',studyNumbers=new WeakMap(),studyCount=0;
function studyPalette(slot){
 const style=cfg.appearance?normalizeStyle(cfg.appearance):themes.Editorial;
 const bg=backdrop(slot)||((window.matchMedia?.('(prefers-color-scheme: dark)').matches)?'#202124':'#ffffff');
 const dark=style.transparent||!['dark','light'].includes(cfg.theme)?
  contrastRatio(bg,'#ffffff')>contrastRatio(bg,'#000000'):cfg.theme==='dark';
 const p=dark?style.dark:style.light;
 const surface=style.transparent?bg:p.paper;
 const best=contrastRatio(surface,'#ffffff')>contrastRatio(surface,'#000000')?'#ffffff':'#000000';
 const ink=contrastRatio(surface,p.ink)>=4.5?p.ink:best;
 return {paper:style.transparent?'transparent':p.paper,ink,
  accent:contrastRatio(surface,p.accent)>=4.5?p.accent:ink,edge:p.line,
  inverse:contrastRatio(ink,'#ffffff')>contrastRatio(ink,'#000000')?'#ffffff':'#000000'};
}
const modeKey=site==='www.nytimes.com'?'reclaim-placement':'reclaim-placement:'+site;
const modes=[['off','Off'],['fill','Fill existing spaces'],['restore','Restore hidden spaces']];
const browserMode=()=>modes.some(([id])=>id===cfg.placement)?cfg.placement:'restore';
function override(){
 if(readPref(pauseKey,false))return 'off';
 const v=readPref(modeKey,'default');
 return v==='strict'?'fill':modes.some(([id])=>id===v)?v:'default';
}
function effective(){return override()==='default'?browserMode():override()}
function onBreak(){const end=readPref(breakKey,0);return end===-1||end>Date.now()}
let paused=excluded()||onBreak()||effective()==='off',restore=effective()==='restore',wake;
function scheduleResume(){
 clearTimeout(wake);
 const end=readPref(breakKey,0);
 if(end>Date.now())wake=setTimeout(()=>{applyMode();updateMenu?.()},end-Date.now()+50);
}
function applyMode(){
 scheduleResume();
 restore=effective()==='restore';
 if(excluded()||onBreak()||effective()==='off'){pauseSite();updateMenu?.();return}
 if(paused){
  paused=false;
  try{applyRules(savedRules())}catch{applyRules('')}
 }
 configureCycle();refresh();
}
// @placement-rules
const scriptVersion=ext.runtime.getManifest().version;
const personalKey='reclaim-personal-rules-v1';
function parsePersonal(text){
 if(typeof text!=='string'||text.length>65536||new Blob([text]).size>65536)throw Error('Use a text list up to 64 KiB.');
 const entries=[],seen=new Set();
 for(const [index,raw] of text.split(/\r?\n/).entries()){
  const line=raw.trim();
  if(!line||line.startsWith('!'))continue;
  function fail(reason){throw Error('Line '+(index+1)+' · '+reason)}
  if(line.length>512||entries.length>=200)fail('Limit of 200 active rules and 512 characters per rule.');
  const parts=/^([^#]*)(#@#|##)(.+)$/.exec(line);
  if(!parts)fail('Use example.org##div.ad-slot or example.org#@#div.ad-slot');
  const [,domain,op,rule]=parts;
  if((domain&&(domain.length>253||!domainPattern.test(domain)))||(!domain&&op==='#@#'))fail('Use one lowercase domain without a path.');
  const nested=/^(.+):has\(> div\[id\^="[a-zA-Z0-9_-]+"\]\)$/.exec(rule);
  const special=domain&&(nested?placementRules.generic.includes(nested[1]):/^div\[id\^="[a-zA-Z0-9_-]+"\] \+ div$/.test(rule));
  const optOut=op==='#@#'&&domain==='www.reddit.com'&&rule==='shreddit-ad-post';
  if(!simplePattern.test(rule)&&!special&&!optOut)fail('Unsupported ReclaimList selector.');
  if(seen.has(line))fail('Duplicate rule.');
  seen.add(line);entries.push({domain,rule,exclude:op==='#@#'});
 }
 return entries;
}
function savedRules(){return readPref(personalKey,'')}
let active,exceptions,adjacent,mounts,selector,observedAttributes,scopes;
let community=new Map(),communityVersion='none',baseSelector,discovered=new Set();
const communityAttributes=new Set(),relatedTargets=new Set();
function loadCommunity(list){
 community.clear();communityAttributes.clear();communityVersion='none';
 if(!list?.groups||!/^[a-f0-9]{16}$/.test(list.version))return;
 communityVersion=list.version;
 // Index the target compound so we don't query the document for thousands of rules.
 for(let domain=site;;domain=domain.includes('.')?domain.slice(domain.indexOf('.')+1):''){
  const rules=list.groups[domain];
  if(Array.isArray(rules))for(const rule of rules.slice(0,30000)){
   const parsed=cosmeticTarget(rule,true);
   if(!parsed)continue;
   const {key,target,needle,attrs,has}=parsed;
   if(key!==rule){
    try{document.documentElement.matches(rule);document.documentElement.matches(target)}catch{continue}
    for(const attr of attrs)communityAttributes.add(attr);
   }
   if(!community.has(key))community.set(key,[]);
   community.get(key).push({rule,domain,target,needle,has});
  }
  if(!domain)break;
 }
}
function discover(root,deep=true){
 if(!community.size||paused||discovered.size>=128)return false;
 const before=discovered.size;
 function check(el){
  const keys=['#'+el.id,...Array.from(el.classList,c=>'.'+c)];
  for(const attr of el.getAttributeNames())if(communityAttributes.has(attr))keys.push('['+attr+']');
  for(const key of keys){
   const rules=community.get(key);
   if(!rules)continue;
   const value=key.startsWith('[')?el.getAttribute(key.slice(1,-1)):'';
   for(const {rule,domain,target,needle,has} of rules){
    if(needle&&!value?.includes(needle))continue;
    if(discovered.size>=128)return;
    if(discovered.has(rule)||exceptions.has(rule)||exceptions.has(el.localName+rule))continue;
    if(key!==rule&&!el.matches(target))continue;
    if(has)relatedTargets.add(target);
    discovered.add(rule);active.add(rule);scopes.set(rule,domain);
   }
  }
 }
 if(root.matches('div,section,aside,ins'))check(root);
 if(deep)for(const el of root.querySelectorAll('div,section,aside,ins'))check(el);
 if(before===discovered.size)return false;
 selector=Array.from(active).join(',');return true;
}

function compileRules(entries){
 active=new Set(placementRules.generic);exceptions=new Set();scopes=new Map();
 for(let domain=site;domain.includes('.');domain=domain.slice(domain.indexOf('.')+1)){
  for(const rule of placementRules.sites[domain]||[]){active.add(rule);if(!scopes.has(rule))scopes.set(rule,domain)}
  for(const rule of placementRules.exceptions[domain]||[])exceptions.add(rule);
 }
 for(const {domain,rule,exclude} of entries){
  if(domain&&site!==domain&&!site.endsWith('.'+domain))continue;
  if(exclude)exceptions.add(rule);
  else if(!active.has(rule)){active.add(rule);scopes.set(rule,domain)}
 }
 for(const rule of exceptions)active.delete(rule);
 adjacent=Array.from(active).filter(rule=>rule.endsWith(' + div')).join(',');
 mounts=new Map();
 for(const rule of active){
  // Only this direct-child form is supported. Avoid running :has() on every page mutation.
  if(!rule.includes(':has('))continue;
  active.delete(rule);
  const [parent,child]=rule.slice(0,-1).split(':has(> ');
  if(!active.has(parent))continue;
  if(!mounts.has(parent))mounts.set(parent,[]);
  mounts.get(parent).push(child);
 }
 if(isPreview)active.add('div[data-reclaim-demo]');
 baseSelector=selector=Array.from(active).join(',')||':not(*)';
 discovered.clear();relatedTargets.clear();discover(document.body);
 observedAttributes=new Set([...communityAttributes,'onclick','aria-label','style','hidden','class','id','aria-hidden','inert','src','srcdoc','name','role','tabindex','contenteditable','aria-live']);
 for(const rule of [...active,...Array.from(mounts.values()).flat()]){
  for(const match of rule.matchAll(/\[([a-z0-9_-]+)/g))observedAttributes.add(match[1]);
 }
}
try{compileRules(parsePersonal(savedRules()))}catch{compileRules([])}
const node=(type,into,text='')=>{const x=document.createElement(type);x.textContent=text;into.append(x);return x};

function mix(){
 const cache=cached();
 const groups=[];
 for(const kind of Object.keys(labels)){
  const group=(cache?.rows||[]).filter(c=>c.kind===kind).map((c,index)=>({
   ...(kind==='highlight'&&cache.deck?{deck:cache.deck,index}:{}),
   kind,label:labels[kind],body:c.body,
   ...(kind==='highlight'?{book:c.title,author:c.by,highlightId:c.highlightId,favorite:c.favorite===true}:{}),
   word:kind==='word'?c.title:'',
   by:kind==='word'?c.by:[c.title,c.by].filter(Boolean).join(' \u00b7 '),
   url:kind==='highlight'?null:c.url,license:c.license_url
  }));
  if(group.length)groups.push(group);
 }
 const result=[];
 for(let i=0;i<Math.max(...groups.map(g=>g.length));i++)for(const g of groups)if(g[i])result.push(g[i]);
 return result;
}

// WEATHER VIEW START
function weatherView(target,data,layout='editorial',advance=null,theme='auto',appearance=null,previous=null){
 const root=target.attachShadow({mode:'closed'});
 const el=(tag,into,text='',cls='')=>{const e=document.createElement(tag);e.textContent=text;e.className=cls;into.append(e);return e};
 const clock=(t,opts={hour:'numeric',minute:'2-digit'})=>Number.isFinite(t)?new Date(t*1000).toLocaleString('en-US',{timeZone:data.timezone||'UTC',...opts}):'\u2014';
 const n=(v,s='')=>Number.isFinite(v)?Math.round(v)+s:'\u2014';
 const temp=v=>n(v,'\xb0');
 const condition=(v,day=true)=>!Number.isFinite(v)?'\u2014':v===0?(day?'Sunny':'Clear'):v===1?'Mostly clear':v===2?'Partly cloudy':v===3?'Overcast':v<50?'Fog':v<60?'Drizzle':v<70?'Rain':v<80?'Snow':v<85?'Showers':v<90?'Snow showers':'Thunderstorms';
 const style=el('style',root);
 style.textContent=`
 :host{display:block;container-type:inline-size;min-width:0}
 *{box-sizing:border-box} [hidden]{display:none!important}
 section{--ink:#1f302b;--soft:#52645e;--line:#c9d1c9;--accent:#9c4c2c;--paper:#fcfaf4;
 background:var(--paper);color:var(--ink);font:13px/1.35 system-ui,sans-serif;font-variant-numeric:tabular-nums;
 border-block:1px solid currentColor;padding:12px 18px;overflow:auto;text-align:left}
 header,footer,.now,.row,nav,.metrics{display:flex;align-items:center;justify-content:space-between;gap:10px}
 header{font:600 11px/1.3 system-ui;letter-spacing:1.5px;text-transform:uppercase}
 header{flex-wrap:wrap}header span{margin-right:auto;white-space:nowrap}button,a{font:inherit;color:inherit;cursor:pointer}
 button{border:0;padding:2px 0;background:none;white-space:nowrap}button:hover,a:hover{color:var(--accent)}
 nav{justify-content:flex-start;border-bottom:1px solid var(--line);gap:18px;color:var(--soft);font-size:12px}
 nav button{padding:4px 0;border-bottom:2px solid transparent}
 nav [aria-pressed=true]{border-bottom-color:var(--accent);color:var(--ink);font-weight:650}
 .now{justify-content:flex-start;padding:9px 0 11px;gap:20px}
 strong{font:normal clamp(36px,10cqi,60px)/1 Georgia,serif;letter-spacing:-2px}
 sup{font:14px system-ui;vertical-align:top;display:inline-block;margin-top:5px;letter-spacing:0}
 .sky{font:normal clamp(17px,4cqi,25px)/1.12 Georgia,serif}
 small,footer{font:11px/1.4 system-ui;color:var(--soft)}
 small{display:block;margin-top:3px}.range{margin-left:auto;text-align:right}
 .row{padding:6px 0;border-bottom:1px solid var(--line)}
 .row span:first-child{min-width:48px}.row span:last-child{text-align:right}
 .hours,.metrics{display:grid;grid-template-columns:repeat(6,1fr);text-align:center;padding:8px 0;gap:4px}
 .hours b{display:block;font:normal 18px Georgia}.metrics{grid-template-columns:repeat(3,1fr);row-gap:14px}
 footer{border-top:1px solid var(--line);padding-top:6px;flex-wrap:wrap;gap:3px;font-size:10px}
 .stale{color:var(--accent);font-weight:bold}
 .compact .range,.compact nav,.compact .panel{display:none}
 .compact .now{padding:5px 0;gap:12px}.compact strong{font-size:34px}
 @container (max-width:420px){.range{display:none}.now{gap:12px}section{padding:10px 12px}.hours small{font-size:10px}.row{font-size:12px}}
 @container (max-width:290px){.hours{grid-template-columns:repeat(3,1fr)}.metrics{grid-template-columns:repeat(2,1fr)}}
 @media(prefers-color-scheme:dark){section{--ink:#f6f2e7;--soft:#b8c6be;--line:#52645e;--accent:#ecad8b;--paper:#17221f}}
 `;
 const section=el('section',root,'',layout==='compact'?'compact':'');
 style.textContent+=cardStyle(appearance,theme,true);
 if(!appearance&&(theme==='light'||theme==='dark')){
  const colors=theme==='dark'?['#f6f2e7','#b8c6be','#52645e','#ecad8b']:['#1f302b','#52645e','#c9d1c9','#9c4c2c'];
  ['ink','soft','line','accent'].forEach((k,i)=>section.style.setProperty('--'+k,colors[i]));
 }
 const head=el('header',section);
 el('span',head,data.location||'Local weather').hidden=appearance?.showLabel===false;
 head.hidden=appearance?.showLabel===false&&!advance&&!previous;
 if(previous)el('button',head,'← Previous').onclick=previous;
 if(advance)el('button',head,'Next \u2192').onclick=advance;
 const c=data.current,day=data.days?.[0]||{},hour=data.hours?.[0]||{};
 const now=el('div',section,'','now');
 el('sup',el('strong',now,temp(c.temperature_2m)),data.unit||'F');
 const sky=el('div',now);
 el('div',sky,condition(c.weather_code,c.is_day!==0),'sky');
 el('small',sky,'Feels like '+temp(c.apparent_temperature)+' \u00b7 '+n(c.wind_speed_10m,' '+(data.wind_unit||'mph')));
 const range=el('div',now,'High '+temp(day.temperature_2m_max)+'  /  Low '+temp(day.temperature_2m_min),'range');
 el('small',range,'Sunset '+clock(day.sunset));
 const nav=el('nav',section),panel=el('div',section,'','panel');
 const tabs=['Hourly','7 days','Details'];
 const stamp=el('footer',section,'','credits');
 const age=el('span',stamp);
 const credits=el('span',stamp);
 function credit(label,url){
  if(credits.childElementCount)credits.append(' · ');
  const link=el('a',credits,label);
  link.href=url;link.target='_blank';link.rel='noopener noreferrer';
 }
 credit('Open-Meteo','https://open-meteo.com/');
 if(data.air?.us_aqi!=null)credit('CAMS ENSEMBLE','https://open-meteo.com/en/docs/air-quality-api');
 credit('CC BY 4.0','https://creativecommons.org/licenses/by/4.0/');
 function show(tab){
  panel.replaceChildren();
  [...nav.children].forEach((btn,i)=>btn.setAttribute('aria-pressed',String(i===tab)));
  if(tab===0){
   const strip=el('div',panel,'','hours');
   for(const item of (data.hours||[]).slice(1,7)){
    const col=el('div',strip);el('small',col,clock(item.time,{hour:'numeric'}));
    el('b',col,temp(item.temperature_2m));el('small',col,n(item.precipitation_probability,'%'));
    col.title=condition(item.weather_code)+' \u00b7 Chance of precipitation';
   }
   if(strip.childElementCount)el('small',strip,'Chance of precipitation').style.gridColumn='1/-1';
   else el('small',panel,'Hourly forecast unavailable');
  }else if(tab===1){
   for(const item of data.days||[]){
    const row=el('div',panel,'','row');
    for(const label of [clock(item.time,{weekday:'short'}),condition(item.weather_code),n(item.precipitation_probability_max,'%'),temp(item.temperature_2m_max)+' / '+temp(item.temperature_2m_min)])el('span',row,label);
   }
   if(!panel.childElementCount)el('small',panel,'Week unavailable');
  }else{
   const grid=el('div',panel,'','metrics');
   for(const [label,value] of [['US AQI',n(data.air?.us_aqi)],['UV index',n(hour.uv_index)],['Humidity',n(c.relative_humidity_2m,'%')],['Sunrise',clock(day.sunrise)],['Sunset',clock(day.sunset)],['Rain chance',n(hour.precipitation_probability,'%')]]){
    el('small',el('div',grid,value),label);
   }
  }
  const stale=Date.now()/1000-data.as_of>3600;
  age.textContent=(stale?'Cached \u00b7 ':'')+clock(c.time,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' '+(data.timezone||'UTC');
  age.className=stale?'stale':'';
 }
 tabs.forEach((label,i)=>el('button',nav,label).onclick=()=>show(i));show(0);
}
 // WEATHER VIEW END


function distribute(items,policy){
 if(policy?.mix!=='weighted')return items;
 const groups=[];
 for(const kind of [...Object.keys(labels),'weather']){
  const rows=items.filter(item=>(item.kind||'weather')===kind);
  const weight=policy.weights?.[kind];
  if(rows.length&&Number.isInteger(weight)&&weight>0&&weight<=100)groups.push({rows,weight,score:0,i:0});
 }
 const total=groups.reduce((n,g)=>n+g.weight,0),result=[];
 // Smooth weighted round robin. Rotate the starting quote on each page.
 for(const g of groups)g.i=Math.floor(Math.random()*g.rows.length);
 for(let i=0;i<total;i++){
  for(const g of groups)g.score+=g.weight;
  const g=groups.reduce((a,b)=>a.score>=b.score?a:b);
  g.score-=total;result.push(g.rows[g.i++%g.rows.length]);
 }
 return result;
}
// Reserve Anki turns without adding questions to the regular card history.
// In weighted mode distribute() already returns one entry per unit of weight.
const mixPhase=Math.random();
function studyTurns(turn,items){
 const policy=feed?.policy;
 if(policy?.mix!=='weighted')return Math.floor(turn/(1+new Set(items.map(c=>c.kind||'weather')).size));
 const weight=policy.weights?.anki||1;
 return Math.floor(turn*weight/(items.length+weight)+mixPhase);
}
let shufflePool=[];
function readCards(){
 const mixed=mix();
 shufflePool=mixed.filter(c=>c.deck);
 if(weather)mixed.unshift({forecast:weather});
 return distribute(mixed,cached()?.policy);
}
let cards=readCards(), offset=Math.floor(Math.random()*Math.max(1,cards.length)),serial=0;
function refresh(){const wasEmpty=!cards.length;cards=readCards();if(wasEmpty&&cards.length)offset=Math.floor(Math.random()*cards.length); for(const item of slots.values())item.draw();scan();updateMenu?.()}

// A single observer tracks placed highlights only. Previews never consume a quote.
const reading=new Map();
function timeReading(host,entry){
 clearTimeout(entry.timer);
 if(entry.card.deck?.review?.active||!entry.visible||document.hidden||!document.hasFocus()||menuDialog?.open||stopInspector||consumed(entry.card))return;
 entry.timer=setTimeout(()=>{
  if(host.isConnected&&entry.visible&&!document.hidden&&document.hasFocus()&&!menuDialog?.open&&!stopInspector)
   markSeen(entry.card);
 },3000);
}
const visibility=typeof IntersectionObserver==='function'?new IntersectionObserver(changes=>{
 for(const change of changes){
  const entry=reading.get(change.target);
  if(!entry)continue;
  entry.visible=change.isIntersecting&&change.intersectionRatio>=0.5;
  timeReading(change.target,entry);
 }
},{threshold:[0,0.5]}):null;
function restartReading(){for(const [host,entry] of reading)timeReading(host,entry)}
document.addEventListener('visibilitychange',restartReading);
window.addEventListener('focus',restartReading);
window.addEventListener('blur',()=>{for(const entry of reading.values())clearTimeout(entry.timer)});
function trackReading(host,card){
 const old=reading.get(host);
 if(old?.card===card)return;
 if(old){clearTimeout(old.timer);visibility?.unobserve(host);reading.delete(host)}
 if(!card?.deck||!visibility)return;
 reading.set(host,{card,visible:false});visibility.observe(host);
}
// A site's theme can differ from the browser's. Use the nearest solid backdrop.
function backdrop(element){
 for(let el=element;el;el=el.parentElement){
  const color=getComputedStyle(el).backgroundColor;
  const rgb=/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(color);
  if(rgb)return '#'+rgb.slice(1).map(v=>Number(v).toString(16).padStart(2,'0')).join('');
 }
 return null;
}
function attach(slot,host,getCards=()=>cards,preview=null,mixNumber=0){
 const root=host.attachShadow({mode:'closed'});
 node('style',root,`
 :host{all:initial;display:block;container-type:inline-size;position:relative}
 article{box-sizing:border-box;background:#f6f4ed;color:#193a35;border-block:1px solid #cad5ce;padding:14px 20px;max-height:270px;overflow:auto;text-align:left;font:14px/1.45 system-ui}
 header,footer{font:600 11px system-ui;letter-spacing:1.3px;color:#38675b;display:flex;align-items:center;justify-content:space-between;gap:10px}
 header{flex-wrap:wrap}header span{margin-right:auto}header button{white-space:nowrap}
 p{margin:8px 0;font:clamp(17px,3.3cqi,23px)/1.35 Georgia,serif;overflow-wrap:anywhere}
 h2{margin:7px 0 0;font:700 clamp(24px,6cqi - 2px,36px)/1.12 Georgia,serif;overflow-wrap:anywhere}
 h2:not([hidden])+p{margin:5px 0 10px;font-size:clamp(16px,2.7cqi,19px);line-height:1.4}
 footer{font-weight:400;letter-spacing:.3px;flex-wrap:wrap;gap:4px 10px}button,a{font:inherit;color:inherit;cursor:pointer}button{background:transparent;border:0;padding:4px}
 @container (max-width:360px){article{padding:12px}p{font-size:17px}}
 :host([data-reclaim-sponsored]) article{min-height:180px;display:flex;flex-direction:column;justify-content:space-between;border-radius:14px}
 :host([data-reclaim-sponsored]) article[hidden]{display:none}
 :host([data-fit]){container-type:size}
 :host([data-fit]) article{height:100%;max-height:none}
 @container (max-height:125px){article{padding:5px 12px}p{font-size:16px;margin:3px 0}
  h2:not([hidden]){display:inline;font-size:20px;margin-right:8px}
  h2:not([hidden])+p{display:inline;font-size:15px}
 }
 @media(prefers-color-scheme:dark){article{background:#1d2b29;color:#fffaf1}header,footer{color:#afd7c6}}
 `);
 node('style',root,':host([data-fit]) .forecast{height:100%;overflow:auto} .forecast{max-height:370px;overflow:auto}');
 const holder=node('div',root);holder.className='forecast';
 const box=node('article',root),header=node('header',box),title=node('span',header),next=node('button',header,'Next \u2192'),word=node('h2',box),text=node('p',box),by=node('footer',box);
 const previous=node('button',header,'← Previous');
 header.insertBefore(previous,next);
 const finish=node('button',box,'✓ Complete Daily Review');
 finish.hidden=true;finish.style.cssText='font-weight:600;text-decoration:underline;margin-top:6px';
 const result=node('span',box);result.setAttribute('role','status');
 result.style.cssText='display:block;font:13px/1.4 system-ui';
 finish.onclick=async event=>{
  const deck=shown?.deck;
  if(!event.isTrusted||finish.disabled||finish.hidden||!host.isConnected||back||!slot||isPreview||!deck?.review?.ready)return;
  if(!window.confirm('Reclaim: Mark this Daily Review complete in your Readwise account?'))return;
  finish.disabled=true;
  result.textContent='Checking Readwise…';
  try{
   const completed=await call('finishFromCard',{library:deck.library});
   result.textContent=completed?'✓ Daily Review complete in Readwise.':'The review changed. Check your latest cards.';
   finish.hidden=true;
   await syncFeed();
  }catch{
   result.textContent='Completion unconfirmed. Check Readwise before retrying.';
  }finally{finish.disabled=false}
 };
 const custom=node('style',root);
 // Keep snapshots only for this placement. Never rewind the shared shuffle cursor.
 const trail=[];
 let back=0,index=preview?0:serial++ + offset,shown;
 function resetHistory(){trail.length=0;back=0}
 function earlier(){
  if(back+1>=trail.length)return;
  back++;draw(true);
 }
 previous.onclick=earlier;
 let question=null,turn=mixNumber;
 // Count only regular turns when indexing the regular rotation.
 if(mixNumber)index=offset+mixNumber-1-studyTurns(mixNumber-1,getCards());
 function leaveStudy(){
  if(!question)return;
  question.destroy();question.host.remove();question=null;
 }
 function draw(replay=false){
  const cards=getCards();
  if(mixNumber&&!back&&!replay&&feed?.study&&feed.placement?.mode==='mixed'){
   if(question||studyTurns(turn,cards)>studyTurns(turn-1,cards)){
    if(question){question.draw();return}
    trackReading(host,null);
    host.hidden=false;holder.hidden=box.hidden=true;
    const inner=node('div',root);
    inner.style.cssText='height:100%;overflow:auto';
    question=mountStudy(inner,call,()=>{
     leaveStudy();turn++;draw();
    },()=>studyPalette(slot),true);
    return;
   }
  }
  leaveStudy();
  const multiple=!!mixNumber||back>0||cards.some(item=>item!==cards[0])||!!cards[0]?.deck;
  const prefs=preview?preview():cfg;
  let theme=prefs.theme;
  if(!slot&&!preview){
   // The toolbar dialog has its own light surface, independent of the site.
   theme=theme==='dark'?'dark':'light';
   host.style.backgroundColor=theme==='dark'?'#1d2b29':'#faf9f5';
  }
  if(slot&&theme!=='dark'&&theme!=='light'&&(!prefs.appearance||prefs.appearance.transparent)){
   const bg=backdrop(host.parentElement||slot.parentElement);
   if(bg)theme=contrastRatio(bg,'#ffffff')>contrastRatio(bg,'#000000')?'dark':'light';
  }
  const dark=theme==='dark',fixed=!prefs.appearance&&(dark||theme==='light');
  const css=cardStyle(prefs.appearance,theme);
  if(custom.textContent!==css)custom.textContent=css;
  box.style.color=fixed?(dark?'#fffaf1':'#193a35'):'';
  header.style.color=by.style.color=fixed?(dark?'#afd7c6':'#38675b'):'';
  const snapshot=trail[trail.length-1-back];
  const browsing=back>0||(replay===true&&snapshot&&!consumed(snapshot));
  let card=browsing?snapshot:cards[index%cards.length];
  // Keep the first placement on the pending review even in a weighted mix.
  // Preserve other review slots across background refreshes.
  if(!browsing&&slot&&shufflePool[0]?.deck.review?.active){
   const keep=shown?.deck?.review?.active&&samePage(shown.deck,shufflePool[0].deck);
   if(keep)card=shufflePool[shown.index];
   else if((Array.from(slots).find(([,item])=>!item.study)?.[0]??slot)===slot)card=shufflePool[0];
  }
  if(!browsing&&slot&&card?.deck){
   // Weighted mixes may contain several copies of a single highlight.
   const p=progress();
   const available=shufflePool.filter(c=>samePage(c.deck,p)&&!p.seen.includes(c.index));
   const busy=new Set(Array.from(reading.entries()).filter(([h])=>h!==host).map(([,e])=>e.card.index));
   if(!available.includes(card)||busy.has(card.index)){
    const other=cards.find(c=>!c.deck);
    card=available.find(c=>!busy.has(c.index))||(p.review?.active&&other)||available[0]||other;
   }
  }
  if(slot&&!browsing&&card){
   const last=trail.at(-1);
   if(last&&last.kind===card.kind&&last.highlightId===card.highlightId&&last.body===card.body&&last.by===card.by&&last.word===card.word)
    trail[trail.length-1]=card;
   else{
    trail.push(card);
    if(trail.length>11)trail.shift();
   }
  }
  previous.hidden=back+1>=trail.length;
  shown=card;
  if(slot)trackReading(host,back?null:card);
  host.hidden=!card;
  holder.replaceChildren();holder.hidden=!card?.forecast;
  box.hidden=!card||!!card.forecast;
  if(!card)return;
  if(card.forecast){
   const view=node('div',holder);
   const short=host.hasAttribute('data-fit')&&host.clientHeight<170;
   weatherView(view,card.forecast,short?'compact':prefs.layout,multiple?advance:null,theme,prefs.appearance,previous.hidden?null:earlier);
   return;
  }
  word.hidden=!card.word;word.textContent=card.word||'';
  const style=prefs.appearance;
  title.textContent=style?.uppercase===false?({highlight:'Readwise',wikipedia:'Wikipedia',history:'On this day',word:'Word of the day'}[card.kind]||card.label):card.label;
  const review=card.deck?.review;
  if(review?.active){
   const label=style?.uppercase===false?'Daily Review':'DAILY REVIEW';
   const unavailable=[review.filtered&&review.filtered+' filtered out',review.missing&&review.missing+' unavailable'].filter(Boolean);
   const detail=review.remaining===0&&unavailable.length?' · '+unavailable.join(' · '):'';
   const progressText=review.count+' of '+review.total+' viewed'+detail;
   title.textContent=label+' · '+(back?'Rereading':review.completed?'Complete':progressText);
   if(!back&&!review.completed&&review.remaining===1)title.textContent+=' · Last available';

  }
  finish.hidden=!!back||!slot||isPreview||!review?.ready;
  title.hidden=style?.showLabel===false;header.hidden=title.hidden&&!multiple&&previous.hidden;
  text.textContent=card.body;by.textContent='';next.hidden=!multiple;
  const pending=!back&&review?.active&&!review.completed&&review.remaining>0;
  next.textContent=pending&&review.remaining===1?'Mark viewed ✓':'Next →';
  next.title=pending?'Count this highlight once in your Daily Review':'Next card';
  if(card.source){const a=node('a',by,'Weather by Open-Meteo');a.href='https://open-meteo.com/';a.target='_blank';a.rel='noreferrer noopener'}
  else {
  if(card.kind==='highlight'){
   const citation=[style?.showTitle===false?'':card.book,style?.showAuthor===false?'':card.author].filter(Boolean).join(' · ');
   const favorite=card.favorite&&style?.showFavorite!==false;
   if(citation||favorite){
    const source=node('span',by);
    if(favorite){
     const star=node('span',source,'★');
     star.title='Readwise favorite';star.setAttribute('role','img');star.setAttribute('aria-label',star.title);
     if(citation)source.append(' ');
    }
    source.append(citation);
   }
   if(style?.showReadwiseLink!==false&&typeof card.highlightId==='string'&&/^[1-9][0-9]*$/.test(card.highlightId)){
    const link=node('a',by,'Open in Readwise ↗');
    link.href='https://readwise.io/open/'+card.highlightId;
    link.target='_blank';link.rel='noopener noreferrer';link.style.marginLeft='auto';
   }
  }else by.textContent=card.by;
  if(typeof card.url==='string'&&/^https:\/\/en\.(wikipedia|wiktionary)\.org\/wiki\//.test(card.url)){
   const link=node('a',by,'Source');link.href=card.url;link.target='_blank';link.rel='noopener noreferrer';
   const license=node('a',by,'CC BY-SA 4.0');license.href='https://creativecommons.org/licenses/by-sa/4.0/';license.target='_blank';license.rel='noopener noreferrer';
  }
 }
 by.classList.toggle('credits',card.kind!=='highlight'&&!!by.querySelector('a'));
 by.hidden=!by.textContent;
 }
 function advance(manual=true){
  if(question||finish.disabled)return;
  if(result.textContent)result.textContent='';
  if(back){
   if(manual){back--;draw(true)}
   return;
  }
  if(!manual&&shown?.deck?.review?.active)return;
  if(slot&&manual)markSeen(shown);
  if(slot&&shufflePool.length&&!samePage(shufflePool[0].deck,progress())){
   syncFeed();return;
  }
  if(mixNumber)turn++;
  const items=getCards(),current=items[index%items.length];
  if(mixNumber&&feed?.policy?.mix==='weighted')index++;
  else for(let n=0;n<items.length&&items[index%items.length]===current;n++)index++;
  draw();
 }
 next.onclick=advance;draw();return {host,draw,resetHistory,destroy:leaveStudy,advance:()=>advance(false)};
}
const protectedArea='[contenteditable],input,textarea,select,summary,label,[role="button"],[role="link"],[role="textbox"],[role="menu"],[role="toolbar"],nav,header,footer,aside[aria-label="Related"],figure,dialog,a,button,form,[role="dialog"],[role="navigation"]';
const content='input,textarea,select,[contenteditable],button,a[href],h1,h2,video,form,[data-testid="article-body"]';
let report=[];
// Bundled fallback for single ad creatives. Require a single
// creative inside an otherwise empty chain of non-interactive wrappers.
function adCreative(root,own){
 let parent=root;
 for(let depth=0;depth<7;depth++){
  if(Array.from(parent.childNodes).some(n=>n.nodeType===3&&n.textContent.trim()))return null;
  const children=Array.from(parent.children).filter(el=>el!==own&&!el.matches('script,style,noscript'));
  if(children.length!==1)return null;
  const el=children[0];
  if(el.matches('[role],[tabindex],[contenteditable],[aria-live]')&&!el.matches('iframe,img'))return null;
  if(el.matches('iframe,img'))return el;
  if(!el.matches('div,ins')||getComputedStyle(el).backgroundImage?.includes('url('))return null;
  parent=el;
 }
 return null;
}
const yahooSite=site==='yahoo.com'||site.endsWith('.yahoo.com');
const yahooRail='div[id^="sda-LREC3-iframe_"] + div';
const yahooTile='div.yahoo-nebula-ad-placeholder-image';

function verifiedMedia(slot,own){
 if(!slot.querySelector('iframe,img'))return null;
 const tile=site==='www.yahoo.com'&&active.has(yahooTile)&&slot.matches(yahooTile);
 if(!tile&&!placementRules.generic.some(rule=>active.has(rule)&&slot.matches(rule)))return null;
 const media=adCreative(slot,own);
 if(!media||tile)return media;
 if(media.localName!=='iframe'||media.hasAttribute('srcdoc'))return null;
 if(media.id.startsWith('google_ads_iframe_')||media.name.startsWith('google_ads_iframe_')||
    (slot.matches('ins.adsbygoogle')&&/^aswift_\d+$/.test(media.id)))return media;
 try{
  const url=new URL(media.src);
  if(url.protocol==='https:'&&/^(?:[\w-]+\.)*(?:doubleclick\.net|googlesyndication\.com)$/.test(url.hostname))return media;
 }catch{}
 return null;
}
// Preserve the box dimensions and the page's original inline style. Never
// remove the iframe or navigate it. A refreshed ad may reuse the same slot.
function syncCreative(item,media){
 const old=item.mask;
 if(old){
  const style=old.el.style;
  if(style.visibility==='hidden'&&style.getPropertyPriority('visibility')==='important'){
   if(old.el===media)return;
   style.setProperty('visibility',old.value,old.priority);
  }
  item.mask=null;
 }
 if(!media)return;
 const style=media.style;
 item.mask={el:media,value:style.visibility,priority:style.getPropertyPriority('visibility')};
 style.setProperty('visibility','hidden','important');
}
function labeledPlaceholder(slot,own){
 if(!mounts.size)return;
 const parts=Array.from(slot.children).filter(el=>el!==own&&el.localName!=='style');
 if(!parts.length||parts.length>2)return;
 const [mount,label]=parts;
 if(label&&(!label.matches('div')||label.childElementCount||label.textContent.trim()!=='Advertisement'||
    getComputedStyle(label).backgroundImage?.includes('url(')))return;
 if(Array.from(slot.childNodes).some(n=>n.nodeType===3&&n.textContent.trim()))return;
 for(const [parent,children] of mounts){
  if(!slot.matches(parent))continue;
  for(const child of children){
   if(!mount.matches(child))continue;
   if(label&&mount.matches('div:empty')&&getComputedStyle(mount).display==='none')return {labeled:true};
   if(restore&&yahooSite&&placementRules.sites['yahoo.com']?.includes(parent+':has(> '+child+')')){
    const media=adCreative(mount);
    if(media)return {labeled:true,media};
   }
  }
 }
}
// Yahoo replaces the skeleton inside an ad row, sometimes removing the
// placeholder and label altogether. Verify the stable outer structure.
const yahooStream='.cls-stream-ad.yahoo-nebula-dense-native-ad';
const yahooStack='div.cls-ad-rail.ad-container';
function yahooPlacement(slot){
 if(!restore||!['www.yahoo.com','yahoo.com'].includes(site)||slot.closest(protectedArea))return;
 if(slot.matches('li'+yahooStream)&&active.has(yahooStream)){
  if(!slot.parentElement?.matches('ul.cls-stream-list')||
     slot.querySelector('article,li,form,input,textarea,[contenteditable],.cls-card-story')||
     !Array.from(slot.querySelectorAll('[id^="taboola-stream-fp-"]')).some(el=>/^taboola-stream-fp-\d+$/.test(el.id)))return;
  return sponsoredPlacement(slot,slot.parentElement);
 }
 if(!slot.matches(yahooStack)||!active.has(yahooStack)||!active.has(yahooRail))return;
 // Require only known ad mounts and optional placeholder labels in this rail.
 // Multi-frame ad creatives may include tracking pixels and nested wrappers.
 let loaded=false;
 for(const group of slot.children){
  if(!group.matches('div')||group.childElementCount>2)return;
  const [mount,label]=group.children;
  if(!mount?.matches('div')||!/^sda-(?:LREC[34]|MON2)-iframe_\d+$/.test(mount.id))return;
  if(label&&(!label.matches('div,span')||label.childElementCount||
     !['','Advertisement'].includes(label.textContent.trim())))return;
  if(mount.querySelector('iframe,img'))loaded=true;
 }
 if(!loaded||slot.querySelector('article,form,input,textarea,[contenteditable],h1,h2,h3,.cls-card-story')||
    slot.textContent.replace(/Advertisement/g,'').trim())return;
 return sponsoredPlacement(slot,slot.parentElement);
}
// Bundled fallback for Reddit, including when EasyList is disabled.
function redditPlacement(slot){
 const feed=slot.parentElement;
 if(site!=='www.reddit.com'||!active.has('shreddit-ad-post')||
    !feed?.matches('shreddit-feed')||!slot.matches('.promotedlink')||
    !slot.querySelector('.promoted-name-container .promoted-label')||
    slot.querySelector('shreddit-post,shreddit-feed')||slot.closest(protectedArea)){
  return {reason:'Unverified sponsored post'};
 }
 return sponsoredPlacement(slot,feed);
}
function sponsoredPlacement(slot,feed){
 // Some feed elements use display:contents, so measure their containing block.
 let container=feed;
 while(container&&getComputedStyle(container).display==='contents')container=container.parentElement;
 if(!container||feed.closest('[hidden],[inert],[aria-hidden="true"]')||
    getComputedStyle(feed).visibility==='hidden'||
    getComputedStyle(feed).opacity==='0'||getComputedStyle(container).display==='none'||
    container.checkVisibility?.({visibilityProperty:true,opacityProperty:true})===false||
    container.getBoundingClientRect().height<1)return {reason:'Hidden parent feed'};
 if(container.getBoundingClientRect().width<220)return {reason:'Narrow parent feed'};

 const item=slots.get(slot);
 // Only measure our sibling instead of the post if we hid the post ourselves.
 const owned=item?.display&&slot.style.display==='none'&&slot.style.getPropertyPriority('display')==='important';
 const box=owned?item.host:slot;
 const rect=box.getBoundingClientRect(),style=getComputedStyle(box);
 const hidden=box.matches('[hidden],[inert],[aria-hidden="true"]')||
    style.visibility==='hidden'||style.opacity==='0'||style.display==='none'||
    box.checkVisibility?.({visibilityProperty:true,opacityProperty:true})===false||
    rect.width<1||rect.height<1;
 if(hidden&&!owned){
  if(!restore)return {reason:'Hidden sponsored post'};
  if(crowdsRow(container,slot,item?.host))return {reason:'Would crowd a horizontal row'};
  return {anchor:slot,sponsored:'restored'};
 }
 if(!restore)return {reason:'Sponsored post requires Restore'};
 if(rect.width<220)return {reason:'Narrow sponsored post'};
 return {anchor:slot,sponsored:'replace'};
}
function sponsoredDetail(mode){
 return mode==='restored'?'Restored sponsored placement':'Sponsored content replacement';
}
// EasyList identifies the ad. Reclaim checks only whether this container
// can be replaced with a reversible sibling without taking over page controls.
const protectedRegion='nav,main,form,dialog,[role="navigation"],[role="main"],[role="dialog"],[role="search"],[role="feed"],[role="menu"],[role="toolbar"]';
function easyPlacement(slot){
 const own=slots.get(slot)?.host;
 if(slot.closest(protectedArea+',shreddit-ad-post,[role="navigation"],[role="search"],[role="alert"],[role="status"],[aria-live]')||
    slot.matches(protectedRegion+',[tabindex],[onclick]')||
    slot.querySelector(protectedRegion+',input,textarea,select,[contenteditable],[role="textbox"],[data-testid="article-body"]')||
    (document.activeElement!==own&&slot.contains(document.activeElement)))return {reason:'Protected page content'};
 if(!slot.textContent.trim()&&emptyChain(slot,own)&&!getComputedStyle(slot).backgroundImage?.includes('url('))return;
 if(!restore)return {reason:'Populated EasyList slot requires Restore'};
 // Inserting a sibling or setting display:none could invalidate these rules
 // and cause repeated detach/reattach cycles.
 if(!Array.from(discovered).some(rule=>!/:(?:first|last|only|nth)-|\[style\b/i.test(rule)&&slot.matches(rule)))
  return {reason:'Unstable placement selector'};
 const result=sponsoredPlacement(slot,slot.parentElement);
 if(result.sponsored==='replace'&&!slots.get(slot)?.display&&slot.getBoundingClientRect().height<80)
  return {reason:'Reserved space too small'};
 return result;
}
function emptyChain(slot,own){
 let el=slot;
 for(let depth=0;depth<=5;depth++){
  const children=Array.from(el.children).filter(child=>child!==own);
  if(!children.length)return true;
  if(children.length!==1||!children[0].matches('div,span,aside,section,ins'))return false;
  el=children[0];
  if(el.matches('[role],[tabindex],[aria-live],[contenteditable]')||getComputedStyle(el).backgroundImage?.includes('url('))return false;
 }
 return false;
}
// A restored sibling with width:100% can become an extra column beside
// search results. Existing reserved spaces are fitted separately.
function crowdsRow(container,anchor,own){
 const style=getComputedStyle(container);
 if(!['flex','inline-flex'].includes(style.display)||style.flexDirection.startsWith('column'))return false;
 return Array.from(container.children).some(child=>{
  if(child===anchor||child.contains(anchor)||child===own)return false;
  const css=getComputedStyle(child);
  if(css.display==='none'||css.position==='absolute'||css.position==='fixed')return false;
  return css.display==='contents'||child.getBoundingClientRect().width>0;
 });
}
function placement(slot){
 if(slot.localName==='shreddit-ad-post')return redditPlacement(slot);
 const imported=discovered.size&&slot.matches('div,section,aside,ins')&&
  Array.from(discovered).some(rule=>slot.matches(rule));
 if(imported){
  if(Array.from(exceptions).some(r=>simplePattern.test(r)&&slot.matches(r)))return {reason:'Excluded by rule'};
  const replacement=easyPlacement(slot);
  if(replacement)return replacement;
 }
 if(yahooSite){
  const yahoo=yahooPlacement(slot);
  if(yahoo)return yahoo;
 }
 if(!slot.matches('div,section,aside,ins'))return {reason:'Unsupported element'};
 const siblingLabel=adjacent&&slot.matches(adjacent);
 if(!siblingLabel&&slot.parentElement?.closest(baseSelector))return {reason:'Nested marker'};
 if(slot.closest(protectedArea)||slot.querySelector(content))return {reason:'Protected page content'};
 let railMedia;
 if(siblingLabel){
  const mount=slot.previousElementSibling;
  if(restore&&yahooSite&&active.has(yahooRail)&&slot.matches(yahooRail))railMedia=adCreative(mount);
  if((!mount.matches('div:empty')&&!railMedia)||getComputedStyle(mount).backgroundImage?.includes('url(')||
     slot.textContent.trim()!=='Advertisement'||Array.from(slot.children).some(el=>el!==slots.get(slot)?.host))
   return {reason:'Ad mount or label contains content'};
 }
 const rect=slot.getBoundingClientRect();
 if(rect.width>0 && rect.height>0){
  if(rect.width<220||rect.height<80)return {reason:'Reserved space too small'};
  if(slot.closest('[inert],[aria-hidden="true"]')||
     slot.checkVisibility?.({visibilityProperty:true,opacityProperty:true})===false)
   return {reason:'Hidden or unsuitable reserved space'};
  const own=slots.get(slot)?.host;
  if(getComputedStyle(slot).backgroundImage?.includes('url('))return {reason:'Reserved space contains content'};
  if(siblingLabel)return {anchor:slot,fit:true,labeled:true,media:railMedia};
  const placeholder=labeledPlaceholder(slot,own);
  if(placeholder)return {anchor:slot,fit:true,...placeholder};
  if(restore){
   const media=verifiedMedia(slot,own);
   if(media)return {anchor:slot,fit:true,media};
  }
  // Unknown media and mixed content always take priority.
  if(slot.textContent.trim()||slot.querySelector('iframe,img,canvas,svg,audio')||
     !imported&&Array.from(slot.children).some(el=>el!==own&&!el.matches('script,style,noscript')&&
      getComputedStyle(el).display!=='none'&&el.getClientRects().length)){
   return {reason:'Reserved space contains content'};
  }
  return {anchor:slot,fit:true};
 }
 if(railMedia)return {reason:'Hidden ad label'};
 if(slot.textContent.trim()||slot.querySelector('img,iframe,canvas,svg,audio'))return {reason:'Occupied marker'};
 if(!restore)return {reason:'Collapsed \u00b7 skipped in Fill mode'};
 let anchor=slot;
 for(let depth=0;depth<=12;depth++){
  const parent=anchor.parentElement;
  if(!parent||parent===document.documentElement)break;
  const {width,height}=parent.getBoundingClientRect();
  const style=getComputedStyle(parent);
  const clipped=height===0 && ['hidden','clip'].includes(style.overflowY);
  if(width>=220 && style.visibility==='visible' && style.display!=='none' &&
     style.opacity!=='0' && !clipped){
   if(crowdsRow(parent,anchor,slots.get(slot)?.host))return {reason:'Would crowd a horizontal row'};
   return {anchor,depth};
  }
  const size=Math.round(width)+'px';
  // Stay within the current story and never unhide a blocked container.
  if(parent.matches('main,article,body,[role="main"],[data-testid="article-body"],'+protectedArea)){
   return {reason:'Stopped at '+parent.localName+' boundary ('+size+')'};
  }
  // display:contents has no box of its own. Its children already share the outer layout.
  if(style.display==='contents')continue;
  // Ad labels and empty placeholder paragraphs can be inside a completely collapsed wrapper.
  // Check for rendered siblings instead of rejecting every wrapper containing a paragraph.
  const collapsed=width===0 && height===0;
  if(parent.querySelector('article,main,[data-testid="article-body"]')){
   return {reason:'Wrapper contains a story'};
  }
  const mixed=Array.from(parent.children).some(el=>{
   if(el===anchor||el.contains(anchor)||el.matches('script,style,noscript,[hidden]'))return false;
   const box=el.getBoundingClientRect();
   return box.width>0 && box.height>0;
  });
  if(mixed||(!collapsed && parent.querySelector(content+',p,ul,ol,figure'))){
   return {reason:'Visible content in '+parent.localName+' ('+size+')'};
  }
  anchor=parent;
 }
 return {reason:'No visible wrapper at least 220px wide'};
}
function detach(slot,item){
 item.destroy?.();
 syncCreative(item,null);
 trackReading(item.host,null);
 item.host.remove();
 if(item.display&&slot.style.display==='none'&&slot.style.getPropertyPriority('display')==='important'){
  slot.style.setProperty('display',item.display.value,item.display.priority);
 }
 if(item.position && slot.style.position==='relative' && !slot.style.getPropertyPriority('position')){
  slot.style.setProperty('position',item.position.value,item.position.priority);
 }
 slots.delete(slot);
}
const sizes=typeof ResizeObserver==='function'?new ResizeObserver(()=>schedule()):null;
const watched=new Set();
let started=false,startupPending=false;
function startSources(){
 if(started)return;
 started=true;
 startupPending=true;
}
function previewStatus(){
 if(!isPreview)return;
 const note=document.getElementById('reclaim-preview-status');
 if(!note)return;
 const count=document.querySelectorAll('[data-reclaim-demo] > [data-fit]').length;
 const status=excluded()?'This site is excluded. Open Reclaim to review exclusions.':
  onBreak()?'Reclaim is paused. Resume it under This site.':
  paused?'Placement is off. Choose Fill or Restore under This site.':
  count?'Live · '+count+' of 3 cards placed'+(count<3&&cfg.limit===count?' · Page limit reached':''):
  loadingFeed?'Loading from this browser…':
  feedMessage?feedMessage+' Open Library to check your sources.':
  !cards.length?'No cards available. Open Library and choose Refresh now.':
  report[0]||'Open This site to check placement.';
 if(note.textContent!==status)note.textContent=status;
}
// Counts observed DOM matches, not network requests or ad impressions.
// Only current matches retain nodes. Keep a bounded, text-free event history.
const session={active:new Map(),seen:0,placed:0,skips:0,removed:0,lost:0,missing:0,
 reasons:new Map(),events:[],revision:0};
function note(record,message){
 session.revision++;
 session.events.unshift(Math.floor(performance.now()/1000)+'s · #'+record.id+' · '+message);
 if(session.events.length>8)session.events.pop();
}
function recordSession(markers,skipped){
 for(const [slot,record] of session.active){
  if(markers.has(slot))continue;
  session.active.delete(slot);
  if(slot.isConnected){session.lost++;note(record,'No longer matches')}
  else{session.removed++;note(record,'Marker left page')}
 }
 for(const slot of markers){
  let record=session.active.get(slot);
  if(!record){
   record={id:++session.seen};
   session.active.set(slot,record);
   note(record,'Detected');
  }
  const item=slots.get(slot);
  const placed=item?.host.isConnected&&!item.host.hidden;
  const status=placed?'Placed':item?.host.hidden?'Card hidden by Reclaim':skipped.get(slot)||'Could not insert card';
  // The first scan starts the async feed. A pending load isn't a skip.
  if(status==='No cards configured'&&(startupPending||loadingFeed))continue;
  if(record.status===status)continue;
  record.status=status;
  if(placed){
   if(!record.placed){record.placed=true;session.placed++}
   note(record,'Card placed');
  }else{
   session.skips++;
   session.reasons.set(status,(session.reasons.get(status)||0)+1);
   note(record,status);
  }
 }
}
function sessionPanel(parent,open){
 const section=node('details',parent);
 section.id='session-stats';section.open=open;
 node('summary',section,'Session statistics');
 node('small',section,'This tab since load. Counts page elements, not ad requests. Reload to reset.');
 const grid=node('div',section);
 grid.style.cssText='display:grid;grid-template-columns:1fr auto;gap:4px 12px;margin:10px 0;font-variant-numeric:tabular-nums';
 for(const [label,value] of [
  ['Markers detected',session.seen],['Markers given a card',session.placed],
  ['Skip events',session.skips],['Markers removed from page',session.removed],
  ['Markers that stopped matching',session.lost],['Cards removed while marker remained',session.missing]
 ]){
  node('span',grid,label);node('strong',grid,String(value));
 }
 node('small',section,'A returning marker counts again. A skipped marker can receive a card later.');
 if(session.skips){
  node('p',section,'Skip reasons').style.fontWeight='600';
  for(const [reason,count] of session.reasons)node('div',section,count+' × '+reason);
 }
 if(session.events.length){
  node('p',section,'Recent events · newest first').style.fontWeight='600';
  for(const entry of session.events)node('div',section,entry);
 }
}
function scan(){
 if(paused){previewStatus();return}
 const previous=slots.size,revision=session.revision;
 scanSlots();
 if(previous!==slots.size||revision!==session.revision)updateMenu?.();
 if(startupPending){startupPending=false;syncFeed()}
 previewStatus();
}
function scanSlots(){
 const mode=!isPreview&&feed?.study?(feed.placement?.mode||'once'):'off';
 const pageKey=JSON.stringify([location.pathname,mode,feed?.placement?.every]);
 if(studyPage!==pageKey){
  studyPage=pageKey;studyNumbers=new WeakMap();studyCount=0;
 }
 report=[];
 const markers=new Set(document.querySelectorAll(selector));
 for(const {host} of slots.values())markers.delete(host);
 for(const slot of watched)if(!markers.has(slot)){sizes?.unobserve(slot);watched.delete(slot)}
 for(const slot of markers)if(!watched.has(slot)){sizes?.observe(slot);watched.add(slot)}
 const planned=new Map(),anchors=new Set(),skipped=new Map();
 function skip(slot,reason){
  report.push(reason);
  // Collapse changing dimensions and arbitrary element names into fixed categories.
  skipped.set(slot,reason.startsWith('Stopped at ')?'Container boundary':
   reason.startsWith('Visible content in ')?'Visible content in wrapper':reason);
 }
 for(const slot of markers){
  // A skipped intermediate marker must not allow a second nested card.
  if(discovered.size){
   let ancestor=slot.parentElement;
   while(ancestor&&!planned.has(ancestor))ancestor=ancestor.parentElement;
   if(ancestor){skip(slot,'Nested marker');continue}
  }
  if(yahooSite&&planned.get(slot.parentElement?.closest(yahooStream+','+yahooStack))?.sponsored){skip(slot,'Nested marker');continue}
  const {anchor,depth,reason,fit=false,labeled=false,sponsored=false,media}=placement(slot);
  if(reason||anchors.has(anchor)){skip(slot,reason||'Shared wrapper');continue}
  if(cfg.limit>0&&planned.size>=cfg.limit){skip(slot,'Page limit reached');continue}
  startSources();
  if(!studyNumbers.has(slot))studyNumbers.set(slot,++studyCount);
  const number=studyNumbers.get(slot);
  const mixed=mode==='mixed'&&cards.length>0;
  const study=(mode==='once'&&number===1)||
   (mode==='interval'&&number%feed.placement.every===0)||(mode==='mixed'&&!mixed);
  if(!study&&!cards.length){skip(slot,'No cards configured');continue}
  if(!study&&!mixed&&!slots.has(slot)&&cards.every(c=>c.deck)&&shufflePool.length&&!samePage(shufflePool[0].deck,progress())){
   skip(slot,'Waiting for the next shuffle page');continue;
  }
  anchors.add(anchor);planned.set(slot,{study,mixed,number,anchor,fit,labeled,sponsored,media});
  report.push(media?'Verified ad replacement':sponsored?sponsoredDetail(sponsored):fit?'Fitted to reserved space':depth?'Restored outside '+depth+' wrapper(s)':'Restored beside marker');
 }
 for(const [slot,item] of slots){
  const plan=planned.get(slot);
  const record=session.active.get(slot);
  if(record&&markers.has(slot)&&!item.host.isConnected){
   session.missing++;note(record,'Card removed, marker remained');
   record.status=null;
  }
  const moved=item.sponsored&&(item.host.nextElementSibling!==slot||plan?.sponsored!==item.sponsored||
    (item.display&&(slot.style.display!=='none'||slot.style.getPropertyPriority('display')!=='important')));
  if(!plan||item.study!==plan.study||item.mixed!==plan.mixed||moved||!item.host.isConnected||item.anchor!==plan.anchor||item.fit!==plan.fit||item.labeled!==plan.labeled)detach(slot,item);
 }
 for(const [slot,{study,mixed,number,anchor,fit,labeled,sponsored,media}] of planned){
  if(slots.has(slot)){
   const item=slots.get(slot);
   syncCreative(item,item.host.hidden?null:media);
   continue;
  }
  const host=document.createElement('div');
  // A native li cannot host the card's shadow root.
  if(sponsored&&slot.localName==='li')host.setAttribute('role','listitem');
  let position,display;
  if(sponsored){
   host.setAttribute('data-reclaim-sponsored','');
   host.style.cssText='display:block;width:100%;min-width:0;box-sizing:border-box;margin:8px 0;list-style:none';
   if(sponsored==='replace')display={value:slot.style.display,priority:slot.style.getPropertyPriority('display')};
  }else if(fit){
   if(getComputedStyle(slot).position==='static'){
    position={value:slot.style.position,priority:slot.style.getPropertyPriority('position')};
    slot.style.position='relative';
    if(getComputedStyle(slot).position==='static'){
     slot.style.setProperty('position',position.value,position.priority);continue;
    }
   }
   host.setAttribute('data-fit','');
   host.style.cssText='position:absolute;inset:0;display:block;overflow:hidden;box-sizing:border-box;margin:0;padding:0;border:0';
   if(labeled)host.style.background=backdrop(slot)||'Canvas';
   slot.append(host);
  }else{
   host.style.cssText='display:block;max-width:728px;width:100%;margin:14px auto;clear:both;grid-column:1/-1';
   anchor.before(host);
  }
  const card=study?mountStudy(host,call,undefined,()=>studyPalette(slot)):
   attach(slot,host,undefined,null,mixed?number:0);
  if(sponsored){
   slot.before(host);
   if(display)slot.style.setProperty('display','none','important');
  }
  const item={...card,study,mixed,anchor,fit,labeled,position,sponsored,display};
  slots.set(slot,item);
  if(!host.hidden)syncCreative(item,media);
 }
 recordSession(markers,skipped);
}
// The picker runs only on request. Never collect page text, URLs or form values.
// A trial changes only the current tab. It never writes to extension storage.
let cancelTrial=null;
function applyRules(text){
 const entries=parsePersonal(text);
 compileRules(entries);
 observeMarkers();
 scan();
}
function saveRules(text,base){
 parsePersonal(text);
 if(savedRules()!==base)throw Error('Rules changed in another tab. Reopen My rules before saving.');
 writePref(personalKey,text);
 applyRules(text);
}
function tryRules(text,base){
 cancelTrial?.();
 applyRules(text);
 const host=document.createElement('div'),root=host.attachShadow({mode:'closed'});
 host.style.cssText='position:fixed!important;bottom:16px!important;right:16px!important;z-index:2147483647!important;display:block!important';
 node('style',root,'section{background:#163932;color:white;font:14px/1.5 system-ui;padding:14px;border-radius:12px;max-width:min(380px,85vw);box-shadow:0 3px 18px #0004}button{background:#e4efda;color:#153832;border:0;border-radius:6px;padding:8px;margin:8px 6px 0 0;cursor:pointer}');
 const panel=node('section',root);
 node('strong',panel,'Reclaim · Trying rules on this tab');
 const status=node('div',panel,slots.size+(slots.size===1?' card':' cards')+' placed · Unsaved');
 function escape(e){if(e.key==='Escape'){e.stopImmediatePropagation();e.preventDefault();undo()}}
 function close(){
  document.removeEventListener('keydown',escape,true);window.removeEventListener('pagehide',undo);
  host.remove();cancelTrial=null;
 }
 function undo(){close();applyRules(savedRules())}
 node('button',panel,'Save rules').onclick=()=>{
  try{saveRules(text,base);close()}catch(e){status.textContent=e.message}
 };
 node('button',panel,'Edit rules').onclick=()=>{
  undo();openMenu({text,base});
 };
 node('button',panel,'Undo').onclick=undo;
 cancelTrial=undo;
 document.addEventListener('keydown',escape,true);window.addEventListener('pagehide',undo);
 document.body.append(host);
}
function rulesEditor(page,dialog,draft){
 let base=draft?.base??savedRules();
 node('p',page,'Personal rules stay in this browser. Use one rule per line. Start a line with ! to disable it. Delete the line to remove it.');
 const editor=node('textarea',page);editor.rows=9;editor.spellcheck=false;editor.value=draft?.text??base;
 editor.setAttribute('aria-label','Personal rules');editor.placeholder='example.org##div.sidebar-ad\nexample.org#@#div.ad-slot';
 editor.style.fontFamily='monospace';
 const status=node('output',page);
 function update(){
  try{
   const count=parsePersonal(editor.value).length;
   status.textContent=count+' enabled · '+(editor.value===base?'Saved':'Unsaved');
   save.disabled=editor.value===base;test.disabled=exportBtn.disabled=false;
  }catch(e){status.textContent=e.message;save.disabled=test.disabled=exportBtn.disabled=true}
 }
 const test=node('button',page,'Try rules'),save=node('button',page,'Save rules');save.className='primary';
 test.onclick=()=>{const text=editor.value;dialog.close();tryRules(text,base)};
 save.onclick=()=>{
  try{saveRules(editor.value,base);base=editor.value;update()}catch(e){status.textContent=e.message}
 };
 node('button',page,'Toggle line').onclick=()=>{
  const pos=editor.selectionStart,start=editor.value.slice(0,pos).lastIndexOf('\n')+1;
  const end=editor.value.indexOf('\n',pos),line=editor.value.slice(start,end<0?undefined:end);
  if(!line.trim())return;
  editor.setRangeText(/^\s*!/.test(line)?line.replace(/^\s*!\s?/,''):'! '+line,start,start+line.length,'select');
  editor.focus();update();
 };
 const file=node('input',page);file.type='file';file.accept='.txt,text/plain';file.hidden=true;
 node('button',page,'Import').onclick=()=>file.click();
 file.onchange=async()=>{
  const input=file.files[0];if(!input)return;
  try{
   if(input.size>65536)throw Error('Choose a text file up to 64 KiB.');
   const incoming=await input.text(),combined=[editor.value.trim(),incoming.trim()].filter(Boolean).join('\n');
   parsePersonal(combined);editor.value=combined;update();
  }catch(e){status.textContent='Import failed · '+e.message}
  finally{file.value=''}
 };
 const exportBtn=node('button',page,'Export');
 exportBtn.onclick=()=>{
  const url=URL.createObjectURL(new Blob([editor.value],{type:'text/plain;charset=utf-8'}));
  const a=node('a',page);a.download='ReclaimList-personal.txt';a.href=url;a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
 };
 node('p',page,'Import appends a text file for review. Export includes unsaved edits. Try rules until you save, undo or reload.');
 editor.oninput=update;update();
}
let stopInspector=null;
function inspectRegion(target){
 const placed=Array.from(slots).find(([,item])=>item.host===target);
 const marker=placed?.[0]||target.closest(selector);
 const hint=/(^|[-_])(ad|ads|advertisement|advertising|adslot|adunit|sponsor|sponsored)([-_]|$)/i;
 let candidate=marker||target,proposal='';
 if(!marker&&/^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*$/.test(site)){
  for(let el=target,depth=0;el&&depth<4;el=el.parentElement,depth++){
   if(!el.matches('div,section,aside,ins'))continue;
   const cls=Array.from(el.classList).find(c=>/^[a-zA-Z_][\w-]{0,63}$/.test(c)&&hint.test(c));
   const attr=el.getAttributeNames().find(a=>/^data-[a-z0-9_-]{1,64}$/.test(a)&&hint.test(a));
   if(!cls&&!attr)continue;
   candidate=el;
   proposal=el.localName+(attr?'['+attr+']':'.'+cls);
   break;
  }
 }
 const bounds=(placed&&!placed[1].fit?placed[1].host:candidate).getBoundingClientRect();
 let rule=marker&&(Array.from(discovered).find(r=>candidate.matches(r))||Array.from(active).find(r=>candidate.matches(r)));
 if(rule&&mounts.size){
  const mount=candidate.firstElementChild;
  for(const [parent,children] of mounts){
   const child=children.find(c=>mount?.matches(c));
   if(child&&candidate.matches(parent)){rule=parent+':has(> '+child+')';break}
  }
 }
 const scope=scopes.get(rule);
 const result=placement(candidate);
 const protectedNode=target.closest(protectedArea+',a[href],video,iframe')||result.reason==='Protected page content';
 let status,detail,color;
 if(protectedNode){status='Protected';detail='Interactive or protected page content';color='#ef5350';proposal=''}
 else if(!marker){
  status='Unknown';color='#429bff';
  detail='No matching rule';
  if(result.reason){detail+=' · '+result.reason;proposal=''}
  if(exceptions.has(proposal)){detail='Excluded by a site exception';proposal=''}
 }else if(result.reason){status='Skipped';detail=result.reason;color='#ffbf32'}
 else if(slots.has(candidate)){status='Placed';detail=result.sponsored?sponsoredDetail(result.sponsored):'Reclaim card in this space';color='#26bb83'}
 else if(!cards.length||cfg.limit>0&&slots.size>=cfg.limit){
  status='Skipped';detail=cards.length?'Page limit reached':'No cards available';color='#ffbf32';
 }else{status='Eligible';detail=result.sponsored?sponsoredDetail(result.sponsored):result.fit?'Fits reserved space':'Restored placement';color='#26bb83'}
 const line=rule?(scope||'')+'##'+rule:proposal?site+'##'+proposal:'';
 const size=Math.round(bounds.width)+' × '+Math.round(bounds.height);
 const mount=adjacent&&candidate.matches(adjacent)?candidate.previousElementSibling:candidate.firstElementChild;
 const id=mount?.id&&/^[\w-]{1,80}$/.test(mount.id)&&rule?.includes('[id^=')?mount.id:'';
 const info=['Website  '+site,'Size  '+size+' px','Element  '+candidate.localName,
  id&&'Ad ID  '+id,'Status  '+status,'Reason  '+detail,
  line?(rule?(discovered.has(rule)?'EasyList rule  ':'Matched rule  '):'Suggested rule  ')+line:'No safe rule to suggest'].filter(Boolean).join('\n');
 return {bounds,status,detail,color,size,line,info,suggested:!!proposal};
}
function startInspector(){
 stopInspector?.();
 const host=document.createElement('div'),root=host.attachShadow({mode:'closed'});
 host.style.cssText='all:initial!important;position:fixed!important;inset:0!important;display:block!important;z-index:2147483647!important;pointer-events:auto!important';
 node('style',root,'.screen,.frame,section{position:fixed;box-sizing:border-box}.screen{inset:0;cursor:crosshair}.frame{pointer-events:none;border:3px solid;box-shadow:0 0 0 1px #0005;z-index:1}section{z-index:2;top:12px;right:12px;width:min(380px,94vw);max-height:80vh;overflow:auto;padding:16px;border-radius:12px;background:#153832;color:white;font:14px/1.5 system-ui;box-shadow:0 4px 24px #0004}section.bottom{top:auto;bottom:12px}strong{display:block;border-left:5px solid #bedccb;padding-left:9px;margin-bottom:6px}pre,textarea{white-space:pre-wrap;overflow-wrap:anywhere;width:100%;user-select:text;font:13px/1.5 monospace}button{padding:7px 10px;border:0;border-radius:6px;color:#163932;background:#e4efda;cursor:pointer;margin:10px 5px 5px 0}[role=status]{font-size:12px;color:#c6e4d9}[hidden]{display:none!important}');
 const screen=node('div',root);screen.className='screen';
 const frame=node('div',root);frame.className='frame';frame.hidden=true;
 const panel=node('section',root);panel.setAttribute('aria-label','Reclaim inspector');
 const head=node('strong',panel,'Reclaim · Inspect placement');
 const message=node('div',panel,'Point to a space and click to inspect. Esc exits.');
 const info=node('pre',panel);info.hidden=true;
 const actions=node('div',panel);
 const copyRule=node('button',actions,'Copy rule'),copyInfo=node('button',actions,'Copy diagnostics');
 const test=node('button',actions,'Try rule'),save=node('button',actions,'Save rule');
 const reportSite=node('button',actions,'Report website');
 const draft=node('div',panel);draft.hidden=true;
 const summary=node('pre',draft);
 node('p',draft,'Check the site name and rule for private details. Copy the report, then paste only what you want to share into a public issue. Open GitHub sends no report details.');
 const copyReport=node('button',draft,'Copy report');
 const open=node('button',draft,'Open GitHub');
 const again=node('button',actions,'Pick another'),exit=node('button',actions,'Close');
 const notice=node('div',panel);notice.setAttribute('role','status');
 let selection=null;
 function reset(){
  draft.hidden=reportSite.hidden=test.hidden=save.hidden=true;
  selection=null;summary.textContent='';frame.hidden=true;info.hidden=copyRule.hidden=copyInfo.hidden=again.hidden=true;
  head.style.borderColor='';message.textContent='Point to a space and click to inspect. Esc exits.';
  notice.textContent='';panel.className='';
 }
 function stop(){
  document.removeEventListener('keydown',escape,true);
  window.removeEventListener('pagehide',stop);
  host.remove();stopInspector=null;restartReading();
 }
 function escape(e){
  if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();stop()}
 }
 function pick(e,lock){
  if(selection)return;
  const target=document.elementsFromPoint(e.clientX,e.clientY).find(el=>el!==host);
  if(!target||target===document.body||target===document.documentElement){reset();return}
  const item=inspectRegion(target),r=item.bounds;
  frame.hidden=false;
  Object.assign(frame.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px',borderColor:item.color});
  head.style.borderColor=item.color;
  panel.className=e.clientY<innerHeight/2?'bottom':'';
  message.textContent=item.status+' · '+item.size+' · '+item.detail+(lock?'':' · Click to inspect');
  if(!lock)return;
  selection=item;info.textContent=item.info;
  reportSite.hidden=false;test.hidden=save.hidden=!item.suggested;
  info.hidden=copyInfo.hidden=again.hidden=false;copyRule.hidden=!item.line;
  notice.textContent='Review before sharing. Nothing is sent automatically.';
  copyInfo.focus();
 }
 async function copy(value){
  try{await navigator.clipboard.writeText(value);notice.textContent='Copied.'}
  catch{
   const field=node('textarea',panel);field.readOnly=true;field.value=value;field.select();
   field.onblur=()=>field.remove();notice.textContent='Use Ctrl+C or ⌘C to copy the selected text.';
  }
 }
 function useSuggestion(persist){
  const base=savedRules(),text=[base.trim(),selection.line].filter(Boolean).join('\n');
  try{
   parsePersonal(text);
   if(persist){saveRules(text,base);notice.textContent='Saved in My rules.';test.hidden=save.hidden=true}
   else{stop();tryRules(text,base)}
  }catch(e){notice.textContent=e.message}
 }
 test.onclick=()=>useSuggestion(false);save.onclick=()=>useSuggestion(true);
 reportSite.onclick=()=>{
  summary.textContent='[Placement] '+site+'\n\nReclaim v'+scriptVersion+'\n'+selection.info+'\n\nWhat I expected\n\nWhat happened\n';
  draft.hidden=!draft.hidden;
  if(!draft.hidden)copyReport.focus();
 };
 copyReport.onclick=()=>copy(summary.textContent);
 open.onclick=()=>window.open('https://github.com/alwalt/Reclaim/issues/new','_blank','noopener,noreferrer');
 copyRule.onclick=()=>copy(selection.line);copyInfo.onclick=()=>copy(selection.info);
 again.onclick=reset;exit.onclick=stop;stopInspector=stop;restartReading();
 screen.onpointermove=e=>pick(e,false);
 screen.onclick=e=>{e.preventDefault();e.stopPropagation();pick(e,true)};
 screen.onpointerdown=e=>e.stopPropagation();
 document.addEventListener('keydown',escape,true);
 window.addEventListener('pagehide',stop);
 reset();document.body.append(host);exit.focus({preventScroll:true});
}
let menuDialog=null, updateMenu=null;
function openMenu(draft){
 cancelTrial?.();stopInspector?.();
 if(menuDialog?.open)return;
 if(!paused){startSources();scan()}
 const host=document.createElement('div'),root=host.attachShadow({mode:'closed'});document.body.append(host);
 node('style',root,`
 dialog{color-scheme:light;box-sizing:border-box;width:min(560px,93vw);max-height:88vh;overflow:auto;border:0;border-radius:14px;background:#faf9f5;color:#203632;padding:24px;font:14px/1.45 system-ui}
 dialog::backdrop{background:#15262499}h2{margin:0;font:28px Georgia}label{display:block;font-weight:600;margin:14px 0 6px}
 textarea,input,select,button{font:inherit;box-sizing:border-box;max-width:100%;border:1px solid #a5bdb6;padding:8px;border-radius:6px;background:white;color:inherit}
 textarea{width:100%;resize:vertical}button{cursor:pointer;margin:8px 6px 0 0}button.primary,nav button[aria-pressed=true]{background:#20584a;color:white;border-color:#20584a}
 nav,.top{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.top{justify-content:space-between}
 footer{margin-top:18px;padding-top:12px;border-top:1px solid #ccd8d0}
 footer a{color:#20584a;font-size:13px;text-underline-offset:3px}
 nav{margin:8px 0 16px;border-bottom:1px solid #ccd8d0}nav button{margin:0 0 9px;padding:7px 10px}
 select{display:block;width:100%;min-height:40px;padding:8px 12px;background:#fff;color:#193a35;border:1px solid #819f95;border-radius:6px;cursor:pointer}
 button{font-weight:600;color:#174939;background:#e2eee7;border-color:transparent;padding:8px 13px;border-radius:9px}
 nav button,.top button{background:transparent}
 button:hover{border-color:#20584a}button:disabled{cursor:not-allowed;opacity:.48;background:#eee;border-color:#ccc}small{font:12px system-ui;color:#52645e}
 [hidden]{display:none!important}details{margin:10px 0}summary{cursor:pointer}
 .studio .top button[aria-pressed=true]{background:#20584a;color:white;border-color:#20584a}
 .studio .top button{margin:0 3px 0 0;padding:6px 10px}
 .studio .sample{background:#faf9f5;position:sticky;top:-1px;z-index:1;padding:10px 0 4px}
 .studio .sample .top{margin-bottom:10px}
 .studio .pair,.studio .swatches,.studio .names{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 12px}
 .studio details{border-top:1px solid #ccd8d0;margin:0;padding:10px 0}
 .studio details:first-of-type{margin-top:14px}
 .studio summary{font:600 15px system-ui;padding:4px 0}
 .studio details[open] summary{color:#20584a}
 .studio .swatches{grid-template-columns:repeat(auto-fit,minmax(94px,1fr))}
 .studio .check{display:flex;align-items:center;gap:8px;margin:10px 0;font-weight:500}
 .studio .check input{width:16px;height:16px;margin:0;accent-color:#20584a}
 .studio details small{display:block;margin:6px 0}
 .studio details select{display:block}
 .studio details[open]{padding-bottom:16px}
 .studio input[type=color]:disabled{opacity:.45}
 .studio #appearance-sample{max-height:32vh;overflow:auto}

 .studio .pair label{grid-row:1}.studio select,.studio input{width:100%;margin:4px 0 0}
 .studio label{font-size:13px}.studio label span{color:#52645e;font-weight:400}
 .studio input[type=color]{height:38px;padding:2px;cursor:pointer}
 .studio input[type=range]{accent-color:#20584a;padding:0}
 .studio .names{grid-template-columns:1fr auto auto;align-items:end}
 .studio .names label{grid-column:1/-1}.studio .names button{margin:0}
 .studio output:empty{display:none}
 @media(max-width:480px){dialog{padding:14px}.studio .swatches,.studio .names{grid-template-columns:1fr 1fr}
 .studio .names input{grid-column:1/-1;margin-bottom:8px}}
 @media(max-height:600px){.studio .sample{position:static}}
 output{display:block;margin:8px 0;color:#764210}input{width:100%}p{margin:8px 0}`);
 const dialog=node('dialog',root);menuDialog=dialog;dialog.setAttribute('aria-label','Reclaim');
 dialog.onclose=()=>{host.remove();if(menuDialog===dialog){menuDialog=null;updateMenu=null;restartReading()}};
 const top=node('div',dialog);top.className='top';
 node('h2',top,'Reclaim');node('small',top,'v'+scriptVersion);

 node('button',top,'Close').onclick=()=>dialog.close();
 if(excluded()){
   node('p',dialog,'Excluded by your browser settings. Edit the list from Reclaim on another site or remove the matching rule below.');
   node('button',dialog,'Remove matching exclusions and reload').onclick=()=>{
    cfg.exclusions=cfg.exclusions.filter(n=>site!==n&&!site.endsWith('.'+n));
    writePref(key,cfg);dialog.close();location.reload();
   };
   dialog.showModal();return;
 }
 const nav=node('nav',dialog);nav.setAttribute('aria-label','Reclaim sections');

 const panels=['Preview','This site','Display','My rules'].map(label=>{
  const tab=node('button',nav,label),page=node('section',dialog);
  page.setAttribute('aria-label',label);tab.onclick=()=>select(page);
  return {tab,page};
 });
 const [home,sitePage,display,personal]=panels.map(x=>x.page);
 rulesEditor(personal,dialog,draft);
 const options=node('button',nav,'Library ↗');options.onclick=()=>call('options');
 const support=node('a',node('footer',dialog),'☕︎ Buy me a coffee ↗');
 support.href='https://buymeacoffee.com/alwalt';
 support.target='_blank';support.rel='noopener noreferrer';
 function select(page){
  studio.hidden=page!==studio;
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
 node('p',display,'Dropdowns save immediately across tabs in this browser.');
 function selectOption(title,id,choices,current,parent=display){
  const label=node('label',parent,title);label.htmlFor=id;
  const input=node('select',parent);input.id=id;
  for(const [value,text] of choices)node('option',input,text).value=value;
  input.value=String(current);return input;
 }
 const defaults=node('section',display);
 defaults.style.cssText='padding:1px 14px 12px;background:#eff5f1;border-radius:10px';
 const defaultPlacement=selectOption('Browser default','default-placement',modes,browserMode(),defaults);
 const placementStatus=node('p',defaults);
 placementStatus.id='placement-status';placementStatus.setAttribute('role','status');
 const follow=node('button',defaults,'Use browser setting on this site');
 follow.id='follow-browser';
 function setMode(value){
  writePref(modeKey,value);writePref(pauseKey,false);
  applyMode();
 }
 follow.onclick=()=>setMode('default');
 function showPlacement(){
  const custom=override()!=='default';
  const name=modes.find(([id])=>id===effective())[1];
  const message=excluded()?site+' is excluded.':onBreak()?'Reclaim is paused across this browser.':
   custom?site+' has its own setting · '+name:site+' follows the browser setting.';
  if(placementStatus.textContent!==message)placementStatus.textContent=message;
  follow.hidden=!custom||excluded()||onBreak();
 }
 const layout=selectOption('Weather layout','weather-layout',[['editorial','Editorial'],['compact','Compact']],cfg.layout||'editorial');
 const theme=selectOption('Card theme','theme',[['auto','Automatic'],['light','Light'],['dark','Dark']],cfg.theme||'auto');
 const customize=node('button',display,'Customize cards');
 customize.className='primary';customize.style.display='block';
 const studio=node('section',dialog);studio.className='studio';studio.hidden=true;
 studio.setAttribute('aria-label','Card appearance');
 dialog.insertBefore(studio,support.parentElement);
 let prepare;
 customize.onclick=()=>{
  prepare??=appearanceEditor(studio,selectOption,saveDisplay,()=>select(display));
  prepare();select(studio);
 };
 const limit=selectOption('Maximum cards per page','limit',[[0,'Unlimited'],...[1,2,3,4,5,6,8,10,15,20].map(n=>[n,String(n)])],cfg.limit||0);
 const cycle=selectOption('Automatic cycling','cycle',[[0,'Off'],[30,'30 seconds'],[60,'1 minute'],[120,'2 minutes']],cfg.cycle||0);
 node('p',display,'Cycling pauses in hidden tabs, while you hover or focus a card, and while this menu is open.');
 const exLabel=node('label',display,'Excluded domains, one per line');exLabel.htmlFor='exclusions';
 const ex=node('textarea',display);ex.id='exclusions';ex.rows=4;ex.placeholder='example.org';ex.value=(cfg.exclusions||[]).join('\n');
 node('p',display,'Includes subdomains. Only enter hostnames, without paths or protocols.');
 const error=node('output',display);
 const fields=[
  [defaultPlacement,'placement',()=>browserMode()],
  [layout,'layout',()=>cfg.layout||'editorial'],
  [theme,'theme',()=>cfg.theme||'auto'],
  [limit,'limit',()=>cfg.limit||0],
  [cycle,'cycle',()=>cfg.cycle||0]
 ];
 function saveDisplay(change){
  cfg={...readPref(key,cfg),...change};
  writePref(key,cfg);applyMode();
 }
 for(const [field,property] of fields)field.onchange=()=>{
  saveDisplay({[property]:field===limit||field===cycle?Number(field.value):field.value});
 };
 const apply=node('button',display,'Save exclusions');apply.className='primary';
 error.setAttribute('role','status');
 ex.oninput=()=>{error.textContent='';};
 apply.onclick=()=>{
  const exclusions=[...new Set(ex.value.toLowerCase().split(/\s+/).filter(Boolean))];
  if(exclusions.some(n=>n.length>253||!n.split('.').every(part=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part)))){
   error.textContent='Enter a hostname such as example.org.';return;
  }
  saveDisplay({exclusions});
  if(excluded()){dialog.close();return}
  ex.value=exclusions.join('\n');
  error.textContent='Exclusions saved.';
 };
 function renderSite(){
  const expanded=!!sitePage.querySelector('#session-stats')?.open;
  sitePage.replaceChildren();
  const mode=node('section',sitePage);
  mode.style.cssText='margin:12px 0;padding:14px;background:#eff5f1;border-radius:10px';
  node('strong',mode,site);
  const placement=selectOption('Placement on this site','site-placement',modes,effective(),mode);
  placement.onchange=()=>setMode(placement.value===browserMode()?'default':placement.value);
  if(override()!=='default'){
   const reset=node('button',mode,'Reset to browser setting');
   reset.id='reset-placement';reset.onclick=()=>setMode('default');
  }
  node('p',mode,paused?'Off. Your ad blocker stays in control.':restore?
   'Restore can add space beside hidden slots and replace ads matched by EasyList or built-in rules.':
   'Fill uses existing space and skips hidden slots and sponsored posts.');
  if(onBreak()){
   const end=readPref(breakKey,0);
   node('p',mode,end===-1?'All sites paused.':'All sites paused until '+new Date(end).toLocaleString());
   node('button',mode,'Resume all sites').onclick=()=>{writePref(breakKey,0);applyMode();renderSite()};
  }else{
   const duration=selectOption('Pause Reclaim across this browser','pause-duration',
    [['0','Choose duration'],['15','15 minutes'],['60','1 hour'],['day','Until tomorrow'],['manual','Until resumed']],'0',mode);
   duration.onchange=()=>{
    const v=duration.value;if(v==='0')return;
    const end=v==='manual'?-1:v==='day'?new Date().setHours(24,0,0,0):Date.now()+Number(v)*60000;
    writePref(breakKey,end);applyMode();renderSite();
   };
  }
  if(paused){sessionPanel(sitePage,expanded);return}
  if(community.size)node('p',mode,'EasyList · '+Array.from(discovered).filter(rule=>document.querySelector(rule)).length+' matching ad selectors');
  node('button',mode,'Inspect placement').onclick=()=>{dialog.close();startInspector()};
  const details=node('details',sitePage);
  node('summary',details,report.length+' ad markers \u00b7 '+slots.size+' inline cards');
  const breakdown=new Map();
  for(const line of report)breakdown.set(line,(breakdown.get(line)||0)+1);
  for(const [line,count] of breakdown)node('div',details,count+' \xd7 '+line);
  sessionPanel(sitePage,expanded);
  const visible=[...slots.values()].filter(({host})=>host.getBoundingClientRect().height>0&&host.checkVisibility?.({visibilityProperty:true,opacityProperty:true})!==false);
  visible.forEach(({host},i)=>{
   node('button',sitePage,'Show card '+(i+1)).onclick=()=>{dialog.close();host.scrollIntoView({block:'center'})};
  });
 }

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
// Keep the menu accessible even when the extension popup loses track of this tab.
document.addEventListener('keydown',event=>{
 if(!event.isTrusted||event.defaultPrevented||event.repeat||event.isComposing||
    !event.ctrlKey||!event.shiftKey||event.altKey||event.metaKey||event.code!=='KeyY')return;
 const target=event.composedPath()[0];
 if(target?.isContentEditable||target?.closest?.('input,textarea,select,[role="textbox"],[contenteditable]'))return;
 event.preventDefault();openMenu();
});
window.addEventListener('pageshow',event=>{
 if(!event.persisted)return;
 applyMode();
 if(!paused){discover(document.body);scan();if(started)syncFeed()}
});
let cycleTimer;
function configureCycle(){
 clearInterval(cycleTimer);
 if(paused||![30,60,120].includes(cfg.cycle))return;
 cycleTimer=setInterval(()=>{
  if(document.hidden||menuDialog?.open||stopInspector||(cards.length<2&&!cards[0]?.deck&&feed?.placement?.mode!=='mixed'))return;
  if(shufflePool.length&&!samePage(shufflePool[0].deck,progress())){syncFeed();return}
  for(const {host,advance} of slots.values()){
   if(reading.has(host)&&(!reading.get(host).visible||!document.hasFocus()))continue;
   const r=host.getBoundingClientRect();
   if(r.bottom<=0||r.top>=innerHeight||host.matches(':hover,:focus-within'))continue;
   advance();
  }
 },cfg.cycle*1000);
}
configureCycle();
function pauseSite(){
 if(paused)return;
 paused=true;cancelTrial?.();stopInspector?.();started=false;startupPending=false;
 clearInterval(cycleTimer);clearTimeout(timer);timer=0;
 observer.disconnect();sizes?.disconnect();
 for(const [slot,item] of slots)detach(slot,item);
 studyPage='';session.active.clear();watched.clear();report=[];previewStatus();
}
let timer;
function schedule(){if(!timer)timer=setTimeout(()=>{timer=0;scan()},250)}
// Avoid repeatedly scanning busy pages unless a candidate appears or changes.
const observer=new MutationObserver(records=>{
 if(community.size&&discovered.size<128){
  for(const r of records){
   if(r.type==='attributes'&&(['class','id'].includes(r.attributeName)||communityAttributes.has(r.attributeName))&&discover(r.target,false))schedule();
   for(const child of r.addedNodes)if(child.nodeType===1&&discover(child))schedule();
  }
 }
 if(timer)return;
 for(const r of records){
  const el=r.target.nodeType===1?r.target:r.target.parentElement;
  if(el&&discovered.size){
   // Re-evaluate when a child stops satisfying :has() or an ancestor changes.
   for(const slot of watched)if(slot.contains(el))return schedule();
   if(r.type==='attributes'&&(communityAttributes.has(r.attributeName)||['class','id'].includes(r.attributeName))&&
      Array.from(discovered).some(rule=>rule.includes(' '))&&el.querySelector(selector))return schedule();
   for(const target of relatedTargets)if(el.closest(target))return schedule();
  }
  if(adjacent&&el){
   const rail=el.closest('div[id^="sda-LREC3-iframe_"]')||el;
   if(rail.nextElementSibling?.matches(adjacent))return schedule();
  }
  if(el&&(watched.has(el)||el.closest(selector)||(watched.size&&r.type==='attributes'&&el.querySelector(selector))))return schedule();
  if(r.removedNodes.length&&watched.size)return schedule();
  for(const child of r.addedNodes)if(child.nodeType===1&&(child.matches(selector)||child.querySelector(selector)))return schedule();
 }
});
function observeMarkers(){
 observer.disconnect();
 if(!paused)observer.observe(document.body,{childList:true,subtree:true,attributes:true,characterData:true,attributeFilter:Array.from(observedAttributes)});
}
observeMarkers();scheduleResume();
window.addEventListener('resize',()=>{clearTimeout(timer);timer=setTimeout(scan,350)});

ext.storage.onChanged.addListener((changes,area)=>{
 if(area!=='local')return;
 for(const [id,{newValue}] of Object.entries(changes)){
  if(id==='cardHistoryReset'){
   for(const item of slots.values())item.resetHistory();
   continue;
  }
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
