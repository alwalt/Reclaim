const ext=globalThis.browser??globalThis.chrome;
const $=id=>document.getElementById(id);
const labels={history:'On this day',wikipedia:'Random Wikipedia',word:'Word of the day'};
const access={readwise:['readwise.io'],wikipedia:['en.wikipedia.org'],history:['en.wikipedia.org'],
 word:['en.wiktionary.org'],weather:['api.open-meteo.com','air-quality-api.open-meteo.com'],
 easylist:[],search:['geocoding-api.open-meteo.com']};
const keys=Object.keys(access).filter(k=>k!=='search');
function allow(kinds){
 const origins=[...new Set(kinds.flatMap(k=>access[k]))].map(h=>'https://'+h+'/*');
 if(!origins.length)return Promise.resolve(true);
 const request={origins};
 if(ext.runtime.getURL('').startsWith('moz-extension:')){
  const types=[];
  if(kinds.includes('readwise'))types.push('authenticationInfo');
  if(kinds.includes('weather')||kinds.includes('search'))types.push('locationInfo');
  if(types.length)request.data_collection=types;
 }
 return ext.permissions.request(request);
}
function el(tag,parent,text){
 const child=document.createElement(tag);parent.append(child);
 if(text)child.textContent=text;
 return child;
}
for(const [k,v] of Object.entries(labels)){
 const wrap=el('div',$('learning')),label=el('label',wrap),box=el('input',label);
 box.id=k;box.type='checkbox';label.append(v);el('p',wrap).id=k+'Status';
}
for(const [k,v] of Object.entries({highlight:'Readwise',...labels,weather:'Weather'})){
 const label=el('label',$('weights'),v);
 $('ankiWeight').before(label);
 const input=el('input',label);
 input.type='number';input.min=1;input.max=10;input.id='weight-'+k;
}
let locationChoice=null,choices=[],dirty=false,busy=false;
const manifest=ext.runtime.getManifest();
$('version').textContent=manifest.version;
const ankiHelp=$('ankiHelp');
function placeAnkiHelp(){
 if(!ankiHelp.matches(':popover-open'))return;
 const rect=$('ankiWeight').querySelector('button').getBoundingClientRect();
 ankiHelp.style.left=Math.max(10,Math.min(innerWidth-ankiHelp.offsetWidth-14,rect.left-12))+'px';
 if(rect.bottom<0||rect.top>innerHeight){ankiHelp.hidePopover();return}
 const below=rect.bottom+8;
 ankiHelp.style.top=Math.max(10,below+ankiHelp.offsetHeight<innerHeight-10?below:rect.top-ankiHelp.offsetHeight-8)+'px';
}
ankiHelp.addEventListener('toggle',placeAnkiHelp);
for(const event of ['scroll','resize'])window.addEventListener(event,placeAnkiHelp);
let savedWeather=false;
function updateControls(){
 for(const key of ['weather','readwise','discoveries']){
  $(key+'Fields').disabled=!$(key).checked;
  if(key==='weather')$('weatherStatus').hidden=!$(key).checked||!savedWeather;
 }
}
function changed(event){
 updateControls();
 if(event?.target===$('readwise')&&!$('connect').hidden)return;
 dirty=true;document.body.classList.add('pending');$('saved').textContent='Unsaved changes';
 $('weights').hidden=$('mix').value!=='weighted';
}
for(const field of document.querySelectorAll('input:not(#token,#city),select'))field.addEventListener('change',changed);
let selection;
function currentFilters(){
 return {favorites:$('favorites').checked,book:$('book').value,
  include:[...chosen.include],exclude:[...chosen.exclude]};
}
const chosen={include:new Set(),exclude:new Set()};
function tagOptions(key){
 const input=$(key),list=$(key+'List');
 input.replaceChildren();list.replaceChildren();
 el('option',input,selection.tags.length?'Choose a tag…':'No tags available').value='';
 for(const tag of selection.tags)if(!chosen[key].has(tag))el('option',input,tag).value=tag;
 for(const tag of chosen[key]){
  const chip=el('button',list,tag+' ×');chip.className='alt';
  chip.setAttribute('aria-label','Remove '+tag);
  chip.onclick=()=>{chosen[key].delete(tag);tagOptions(key);changed()};
 }
 input.onchange=()=>{
  if(input.value){chosen[key].add(input.value);tagOptions(key);changed()}
 };
}
function showFilters(f){
 $('favorites').checked=!!f.favorites;
 const menu=$('book');menu.replaceChildren();
 el('option',menu,'All books and articles').value='';
 for(const [id,name] of selection.books)el('option',menu,name).value=id;
 if(f.book&&!selection.books.some(([id])=>id===f.book))el('option',menu,'Unavailable book').value=f.book;
 menu.value=f.book||'';
 for(const key of ['include','exclude']){
  chosen[key]=new Set(f[key]);tagOptions(key);
 }
}
$('clearFilters').onclick=()=>{showFilters({});changed()};
function describeReview(){
 const mode=$('reviewMode').value,info=$('reviewInfo');
 info.hidden=mode==='library';
 const note=mode==='first'&&!selection.daily?' Showing your shuffled library.':'';
 const status=selection.mode!==mode?'Save to apply this selection.':
  !selection.reviewDay?'Waiting for a review.':
  !selection.reviewSize?'No review available.':
  !selection.daily?'No review highlights available with these settings.':
  selection.daily+' matching highlights.'+(selection.progress?.remaining?' Choose Next or Mark viewed to count a highlight.':'');
 const p=selection.progress;
 const visible=mode===selection.mode&&mode!=='library';
 const original=$('reviewOriginal');
 original.hidden=!(visible&&p?.missing&&!p.completed&&/^[0-9]+$/.test(selection.reviewId));
 if(!original.hidden)original.href='https://readwise.io/reviews/'+selection.reviewId;
 $('finishReview').hidden=!(visible&&p?.ready&&$('readwise').checked);
 $('reviewResult').textContent='';
 const detail=p?.completed?'Completed in Readwise.':
  p?p.count+' of '+p.total+' viewed.'+
   (p.filtered?' '+p.filtered+' filtered out. Clear filters and save.':'')+
   (p.missing?' '+p.missing+' unavailable. Check the original in Readwise.':''):'';
 info.textContent=visible&&p?detail+' '+(p.ready?'Finish here or confirm on a card to mark this review complete in Readwise.':status+note):status+note;
}
$('reviewMode').onchange=describeReview;
$('readwise').addEventListener('change',describeReview);
$('finishReview').onclick=()=>run('completeReview',{reviewId:selection.reviewId},['readwise']);
function render({config,status,connected,selection:data,deckCounts}){
 $('dash-readwise').textContent=status.readwise.count.toLocaleString();
 $('dash-daily').textContent=Object.keys(labels).reduce((n,key)=>n+(config[key]?status[key].count:0),0).toLocaleString();
 savedWeather=config.weather;
 $('dash-weather').textContent=config.weather?config.location?.name||'On':'Off';
 $('dash-anki').textContent=(deckCounts?.cards||0).toLocaleString();
 const n=deckCounts?.total||0;
 $('dash-decks').textContent=n?'Flashcards across '+n+(n===1?' deck':' decks'):'Import an .apkg file';
 const f=dirty&&selection&&connected?currentFilters():data.filters;
 selection=data;showFilters(f);
 if(!dirty||!connected)$('reviewMode').value=data.mode;
 $('matches').textContent=!data.count&&status.readwise.count&&data.mode!=='only'?
  'No highlights match. Clear filters and save to show your whole library.':
  data.mode!=='library'?data.count.toLocaleString()+' highlights in the saved selection.':
  data.count.toLocaleString()+' of '+status.readwise.count.toLocaleString()+' highlights in the saved selection.';

 $('connect').hidden=connected;$('connected').hidden=!connected;$('disconnect').hidden=!connected;
 $('count').textContent=status.readwise.count.toLocaleString()+' highlights';
 $('ankiMix').hidden=!deckCounts?.mixed;
 $('starter').hidden=n>0||Object.values(config.discoveryChoices||{}).some(Boolean)||keys.some(k=>k!=='easylist'&&config[k]);
 for(const k of keys){
  const s=status[k],time=s.at?new Date(s.at).toLocaleString():'';
  const stale=s.limitUntil>Date.now()?' · Rate limited. Next attempt available '+new Date(s.limitUntil).toLocaleString():s.error?' · '+s.error+' · Will retry':'';
  $(k+'Status').textContent=(config[k]?(s.partial?'Import in progress':time?'Updated '+time:'Waiting for data')+
    (s.count>0&&k!=='weather'?' · '+s.count+' saved':'')+stale:'Off');
  if(!dirty)$(k).checked=config.discoveryChoices?.[k]??config[k];
 }
 if(!dirty){
  $('discoveries').checked=Object.keys(labels).some(k=>config[k]);
  locationChoice=config.location;
  $('unit').value=config.location?.unit||'F';
  $('place').textContent=locationChoice?.name||'No city selected';
  $('mix').value=config.mix;$('weights').hidden=config.mix!=='weighted';
  for(const [k,v] of Object.entries(config.weights))$('weight-'+k).value=v;
 }
 updateControls();describeReview();
 const errors=keys.filter(k=>config[k]&&status[k].error);
 $('message').textContent=errors.length?'Could not update '+errors.join(', ')+'. Saved cards remain available. Check permissions or try again later.':'';
}
async function run(type,payload={},permissions=[]){
 if(busy)return;
 busy=true;
 const granted=allow(permissions);
 document.querySelectorAll('button,input,select').forEach(b=>b.disabled=true);
 $('message').textContent='';$('saved').textContent=type==='status'?'Loading…':'Working…';
 try{
  if(!await granted)throw Error('Permission declined. No changes saved.');
  const reply=await ext.runtime.sendMessage({type,...payload});
  if(reply.error)throw Error(reply.error);
  if(type==='cities'){
   choices=reply.value;$('places').replaceChildren();
   $('results').hidden=!choices.length;
   if(!choices.length)throw Error('No matching cities. Try a nearby city.');
   choices.forEach((choice,i)=>el('option',$('places'),choice.name).value=i);
   choose();
  }else{
   if(type==='save'){dirty=false;document.body.classList.remove('pending')}
   if(type==='disconnect'||type==='connect')$('readwise').checked=reply.value.config.readwise;
   render(reply.value);
   if(type==='completeReview')$('reviewResult').textContent=reply.value.message;
  }
  $('saved').textContent=dirty?'Unsaved changes':'Saved on this device';
 }catch(error){
  $('message').textContent=error.message;$('saved').textContent='Check your settings';
 }finally{
  busy=false;document.querySelectorAll('button,input,select').forEach(b=>b.disabled=false);
  $('weight-anki').disabled=$('ankiMix').hidden;
 }
}
function choose(){
 locationChoice=choices[Number($('places').value)];
 $('place').textContent=locationChoice.name;changed();
}
$('places').onchange=choose;
$('search').onsubmit=e=>{e.preventDefault();run('cities',{name:$('city').value.trim()},['search'])};
$('connect').onsubmit=e=>{
 e.preventDefault();const token=$('token').value;$('token').value='';
 run('connect',{token},['readwise']);
};
$('disconnect').onclick=()=>{if(confirm('Remove the Readwise token and highlights only from this browser?'))run('disconnect')};
$('shuffle').onclick=()=>run('shuffle');
$('refresh').onclick=()=>run('sync');
$('save').onclick=()=>{
 const config=Object.fromEntries(keys.map(k=>[k,$(k).checked]));
 if(config.readwise&&!$('connect').hidden){
  location.hash='readwise';$('saved').textContent='Connect Readwise first.';return;
 }
 if($('discoveries').checked&&!Object.keys(labels).some(k=>config[k])){
  location.hash='discoveries';$('saved').textContent='Choose at least one discovery source.';return;
 }
 config.discoveryChoices=Object.fromEntries(Object.keys(labels).map(k=>[k,config[k]]));
 if(!$('discoveries').checked)for(const key of Object.keys(labels))config[key]=false;
 if(config.weather&&!locationChoice){location.hash='forecast';$('saved').textContent='Search for a city first.';return}
 config.location=locationChoice?{...locationChoice,unit:$('unit').value}:null;
 config.filters=currentFilters();config.reviewMode=$('reviewMode').value;
 config.mix=$('mix').value;
 config.weights=Object.fromEntries([...document.querySelectorAll('#weights input')].map(x=>[x.id.slice(7),Number(x.value)]));
 run('save',{config},keys.filter(k=>config[k]));
};
ext.storage.onChanged.addListener(changes=>{if(!busy&&changes.libraryRevision)run('status')});
run('status');

const views={
 dashboard:['Dashboard','Your saved cards and sources in this browser.'],
 readwise:['Readwise','Connect your account and choose which highlights appear.'],
 discoveries:['Discoveries','Pick something new to learn each day.'],
 forecast:['Weather','Choose a location and temperature units.'],
 cards:['Cards & rules','Adjust rotation and how Reclaim finds ad spaces.']
};
function showView(){
 const key=location.hash.slice(1);
 const view=Object.hasOwn(views,key)?key:'dashboard';
 const [title,description]=views[view];
 document.title='Reclaim · '+title;
 document.querySelector('h1').textContent=title;
 $('subtitle').textContent=description;
 for(const panel of document.querySelectorAll('[data-view]'))panel.hidden=panel.dataset.view!==view;
 for(const link of document.querySelectorAll('[data-tab]')){
  if(link.dataset.tab===view)link.setAttribute('aria-current','page');
  else link.removeAttribute('aria-current');
 }
 document.body.dataset.current=view;
}
window.addEventListener('hashchange',()=>{showView();window.scrollTo(0,0)});
window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue=true}});
showView();
