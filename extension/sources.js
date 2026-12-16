// Provider responses are data. Never pass provider markup to the page.
const finite = Number.isFinite;
const now = () => Date.now();
export const day = (d = new Date()) => [d.getFullYear(),d.getMonth()+1,d.getDate()].join('-');
const dateName = d => d.toLocaleDateString('en-US',{month:'long',day:'numeric'});
const clean = value => String(value ?? '').replace(/\s+/g,' ').trim();
const wiki = (title,host='wikipedia') => 'https://en.'+host+'.org/wiki/'+encodeURIComponent(title.replaceAll(' ','_'));
const credit = ' contributors · Adapted';

export async function request(url, headers={}, type='json',method='GET'){
 // Check consent again for scheduled downloads and after a permission is revoked.
 if(globalThis.browser?.runtime.getURL('').startsWith('moz-extension:')){
  const host=new URL(url).hostname;
  const type=host==='readwise.io'?'authenticationInfo':host.endsWith('.open-meteo.com')?'locationInfo':null;
  if(type){
   const granted=await browser.permissions.getAll();
   if(!granted.data_collection?.includes(type))throw Error('Permission required');
  }
 }
 const r=await fetch(url,{method,credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
   cache:'no-store',headers,signal:AbortSignal.timeout(20000)});
 if(!r.ok){
  const error=Error('HTTP '+r.status);
  if(r.status===429){
   const value=r.headers.get('Retry-After')?.trim();
   const until=/^[0-9]+$/.test(value)?now()+Number(value)*1000:Date.parse(value);
   if(until>now()&&Number.isFinite(new Date(until).getTime()))error.retryAt=until;
  }
  throw error;
 }
 if(type==='auth')return r.status===204;
 if(type==='text')return r.text();
 return r.json();
}
function media(url,params={}){
 return request(url+'?'+new URLSearchParams(params),{'Api-User-Agent':'Reclaim/1.0 (https://github.com/alwalt/Reclaim)'});
}
export async function historyCards(d=new Date()){
 const suffix=[d.getMonth()+1,d.getDate()].map(v=>String(v).padStart(2,'0')).join('/');
 const data=await media('https://en.wikipedia.org/api/rest_v1/feed/onthisday/events/'+suffix);
 return shuffle(data.events.filter(e=>Number.isInteger(e.year)&&e.text&&e.text.length<=420)).slice(0,6)
 .map(e=>({kind:'history',title:dateName(d)+' · '+(e.year>0?e.year:1-e.year+' BCE'),body:clean(e.text),
   by:'Wikipedia'+credit,url:wiki(dateName(d))+'#Events'}));
}
export async function wikiCards(){
 const data=await media('https://en.wikipedia.org/w/api.php',{action:'query',format:'json',formatversion:2,
   generator:'random',grnnamespace:0,grnlimit:10,prop:'extracts',exlimit:10,explaintext:1,exintro:1,exchars:400});
 return data.query.pages.filter(p=>p.title&&p.extract?.length>40).slice(0,6)
  .map(p=>({kind:'wikipedia',body:clean(p.extract),title:p.title,by:'Wikipedia'+credit,url:wiki(p.title)}));
}
export function parseWord(markup){
 const text=s=>clean(s.replace(/<[^>]*>/g,'').replace(/&(amp|nbsp|quot|lt|gt|apos|#\d+|#x[\da-f]+);/gi,(_,x)=>
  x.startsWith('#')?String.fromCodePoint(Number(x.slice(1).replace(/^x/i,'0x'))):({amp:'&',nbsp:' ',quot:'"',lt:'<',gt:'>',apos:"'"})[x]));
 const part=id=>markup.split('id="WOTD-rss-'+id+'"')[1]?.replace(/^[^>]*>/,'')||'';
 const title=text(part('title').split('</span>')[0]);
 const body=text(part('description').split(/<\/(?:li|td|div|ol)>/i)[0]);
 if(title&&title.length<100&&body&&body.length<1500)return {kind:'word',title,body,by:'Wiktionary'+credit,url:wiki(title,'wiktionary')};
}
export async function vocabulary(d=new Date()){
 for(const year of [d.getFullYear()+'/','']){
  const r=await media('https://en.wiktionary.org/w/api.php',{action:'parse',format:'json',formatversion:2,
   page:'Wiktionary:Word of the day/'+year+dateName(d),prop:'text'});
  const card=parseWord(r.parse?.text||'');
  if(card)return [card];
 }
 throw Error('Word unavailable');
}
export function shuffle(items){
 for(let i=items.length-1;i>0;i--){
  const j=Math.floor(Math.random()*(i+1));[items[i],items[j]]=[items[j],items[i]];
 }
 return items;
}
export async function cities(name){
 const p=new URLSearchParams({name:name.slice(0,120),count:6,language:'en'});
 const r=await request('https://geocoding-api.open-meteo.com/v1/search?'+p);
 return (r.results||[]).map(c=>({name:[c.name,c.admin1,c.country_code].filter(Boolean).join(', '),lat:c.latitude,lon:c.longitude}));
}
export async function forecast({name,lat,lon,unit}){
 if(!finite(lat)||!finite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)throw Error('Invalid coordinates');
 const us=unit==='F';
 const location={latitude:lat,longitude:lon,timezone:'auto',timeformat:'unixtime'};
 const params=new URLSearchParams({...location,temperature_unit:us?'fahrenheit':'celsius',wind_speed_unit:us?'mph':'kmh',
  current:'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m',
  hourly:'temperature_2m,precipitation_probability,weather_code,uv_index',
  daily:'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max'});
 const [r,air]=await Promise.all([request('https://api.open-meteo.com/v1/forecast?'+params),
  request('https://air-quality-api.open-meteo.com/v1/air-quality?'+new URLSearchParams({...location,current:'us_aqi'})).catch(()=>null)]);
 const rows=obj=>obj.time.map((_,i)=>Object.fromEntries(Object.entries(obj).map(([k,v])=>[k,v[i]])));
 if(!finite(r.current.temperature_2m))throw Error('Invalid weather');
 new Intl.DateTimeFormat('en',{timeZone:r.timezone});
 const fetched=Math.floor(now()/1000);
 return {current:r.current,hours:rows(r.hourly).filter(h=>h.time<=r.current.time+21600&&h.time>r.current.time-3600),
  days:rows(r.daily),location:name,timezone:r.timezone,air:air?.current,as_of:fetched,unit,wind_unit:us?'mph':'km/h'};
}
import {cosmeticTarget} from './cosmetic.js';

export function parseList(raw){
 if(raw.length>12000000||!raw.startsWith('[Adblock Plus')||!raw.slice(0,1000).includes('! Title: EasyList'))throw Error('Unknown list');
 const groups=Object.create(null),except=Object.create(null),seen=new Set();
 let count=0,entries=0;
 for(const line of raw.split(/\r?\n/)){
  if(line.length>2048||!line.includes('##')&&!line.includes('#@#'))continue;
  const m=/^([^#]*)(##|#@#)(.+)$/.exec(line);
  if(!m||seen.has(line)||!cosmeticTarget(m[3]))continue;
  const domains=m[1]?m[1].split(','):[];
  if(domains.length>64||domains.some(d=>d.length>253||!/^~?(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(d)))continue;
  seen.add(line);
  const include=domains.filter(d=>!d.startsWith('~')),omit=domains.filter(d=>d.startsWith('~')).map(d=>d.slice(1));
  const target=m[2]==='##'?groups:except;
  if(target===groups)count++;
  for(const domain of include.length?include:['']){
   if(++entries>60000)throw Error('Too many domain entries');
   (target[domain]??=[]).push(omit.length?{rule:m[3],omit}:m[3]);
  }
 }
 if(count<50||count>30000)throw Error('Unexpected list size');
 return {groups,except,count,version:now().toString(16).padStart(16,'0')};
}

// Resolve domains locally. Send only applicable rules to each tab. A domain
// exception cancels the same selector on that domain and its children.
export function siteMarkers(list,site){
 if(!list)return null;
 const domains=[''];
 for(let d=site;d.includes('.');d=d.slice(d.indexOf('.')+1))domains.unshift(d);
 const matches=(index,d)=>(index?.[d]||[]).flatMap(entry=>typeof entry==='string'?[entry]:
  entry.omit.some(host=>site===host||site.endsWith('.'+host))?[]:[entry.rule]);
 const excluded=new Set(domains.flatMap(d=>matches(list.except,d)));
 const groups=Object.create(null);
 for(const d of domains)groups[d]=matches(list.groups,d).filter(rule=>!excluded.has(rule));
 return {groups,count:list.count,version:list.version};
}
export async function easylist(){return parseList(await request('https://easylist.to/easylist/easylist.txt',{},'text'))}

const readwise='https://readwise.io/api/v2/';
export const authorize=token=>request(readwise+'auth/',{Authorization:'Token '+token},'auth');
export async function finishReview(token,id){
 const result=await request(readwise+'review/complete/',{Authorization:'Token '+token},'json','POST');
 if(String(result?.review_id)!==id||result?.review_completed!==true)throw Error('Unconfirmed completion');
}
export async function dailyReview(token,books=null){
 try{
  const data=await request(readwise+'review/',{Authorization:'Token '+token});
  if(data?.review_id==null||!Array.isArray(data.highlights))throw Error('Invalid review');
  const ids=new Set(),fallback=new Map(),missing=new Map();
  const previous=books?.review?.id===String(data.review_id)?books.review:null;
  for(const h of data.highlights){
   if(h?.id==null||h.is_deleted||h.is_discard)continue;
   const id=String(h.id),text=typeof h.text==='string'?clean(h.text):'';
   ids.add(id);
   // Retain only the fields used to draw the card. Never store the review payload.
   if(books?.cards.has(id))continue;
   const title=clean(h.title).slice(0,512),by=clean(h.author).slice(0,512);
   if(text)fallback.set(id,{kind:'highlight',body:text.slice(0,12000),title,by,favorite:h.is_favorite===true});
   else if(previous?.fallback?.has(id))fallback.set(id,previous.fallback.get(id));
   else if(books&&!data.review_completed&&/^[0-9]+$/.test(id))missing.set(id,{title,by});
  }
  // Bound the extra work per refresh. Completion checks never make these requests.
  let requests=0;
  for(const [id,source] of missing){
   if(fallback.has(id))continue;
   if(requests++>=3)break;
   let item;
   try{
    item=await request(readwise+'highlights/'+id+'/',{Authorization:'Token '+token});
   }catch(error){
    // A review item may not be accessible as an individual highlight.
    if(error.message==='HTTP 404'||error.message==='HTTP 403')continue;
    throw error;
   }
   if(String(item?.id)!==id||item.is_deleted||item.is_discard||typeof item.text!=='string')continue;
   const body=clean(item.text).slice(0,12000);
   if(body)fallback.set(id,{kind:'highlight',body,...source,favorite:item.is_favorite===true});
  }
  return {id:String(data.review_id),completed:data.review_completed===true,ids:[...ids],fallback};
 }catch(e){
  if(e.message==='HTTP 404')return {id:null,ids:[]};
  throw e;
 }
}
export async function exportPage(token,since,cursor){
 const p=new URLSearchParams({includeDeleted:'true'});
 if(since)p.set('updatedAfter',since);
 if(cursor)p.set('pageCursor',cursor);
 const page=await request(readwise+'export/?'+p,{Authorization:'Token '+token});
 if(!Array.isArray(page.results)||!Object.hasOwn(page,'nextPageCursor'))throw Error('Invalid export');
 return page;
}
const tagNames=tags=>Array.isArray(tags)?tags.map(t=>clean(typeof t==='string'?t:t?.name)).filter(Boolean):[];
export function mergeBooks(cards,books,review=null){
 for(const book of books){
  const bookId=String(book.user_book_id);
  if(book.is_deleted){
   for(const [id,c] of cards)if(c.bookId===bookId)cards.delete(id);
   for(const h of book.highlights||[])review?.fallback?.delete(String(h.id));
   continue;
  }
  const bookTags=tagNames(book.book_tags);
  for(const h of book.highlights||[]){
   if(h.id==null)continue;
   const id=String(h.id),body=clean(h.text);
   if(h.is_deleted||h.is_discard){
    review?.fallback?.delete(id);cards.delete(id);continue;
   }
   if(!body){
    // A blank export row must not erase a readable quote from this review.
    if(review?.fallback&&review.ids.includes(id)&&cards.has(id)){
     const {kind,body,title,by,favorite}=cards.get(id);
     review.fallback.set(id,{kind,body,title,by,favorite});
    }
    cards.delete(id);continue;
   }
   review?.fallback?.delete(id);
   cards.set(id,{bookId,favorite:h.is_favorite===true,tags:[...new Set([...bookTags,...tagNames(h.tags)])],
    kind:'highlight',body:body.slice(0,12000),title:clean(book.title).slice(0,512),by:clean(book.author).slice(0,512)});
  }
 }
 return cards;
}
