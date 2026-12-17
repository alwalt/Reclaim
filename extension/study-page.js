'use strict';
const api=globalThis.browser??globalThis.chrome;
const $=id=>document.getElementById(id);
const message=text=>$('message').textContent=text;
let state,session,dirty=false;
async function call(type,data={}){
 const response=await api.runtime.sendMessage({type,...data});
 if(!response||response.error)throw Error('Study request failed. Check your settings and available browser storage.');
 return response.value;
}
function add(parent,tag,text=''){
 const node=document.createElement(tag);node.textContent=text;parent.append(node);return node;
}
function field(parent,label,type,value,min,max){
 const wrap=add(parent,'label');
 const check=type==='checkbox';
 if(!check)wrap.textContent=label;
 const input=add(wrap,Array.isArray(type)?'select':'input');
 if(Array.isArray(type)){
  for(const n of type)add(input,'option',n?n+' seconds':'Off').value=n;
 }else input.type=type;
 if(check){input.checked=value;wrap.append(' '+label)}
 else{input.required=true;input.value=value}
 if(min){input.min=min;input.max=max}
 return input;
}
function end(){
 session?.destroy();session=null;$('session').replaceChildren();
 $('start').textContent='Start study session';
}
function controls(){
 const off=!$('anki').checked;
 $('paused').hidden=!off;
 for(const field of document.querySelectorAll('fieldset'))field.disabled=off;
 if(off){end();$('start').disabled=true}
}
$('anki').onchange=()=>{controls();if(state)summary(state)};
function summary(data){
 const enabled=data.decks.filter(d=>d.enabled);
 const due=enabled.reduce((n,d)=>n+Math.min(d.due,Math.max(0,d.limit-d.reviews)),0);
 const done=data.decks.reduce((n,d)=>n+d.reviews,0);
 $('summary').textContent=due+' ready now · '+done+' reviewed today · '+enabled.length+(enabled.length===1?' deck enabled':' decks enabled');
 $('start').disabled=!$('anki').checked||(!session&&!due);
}
const readers=[];
function render(data){
 state=data;dirty=false;$('anki').checked=data.enabled;summary(data);
 $('rotation').value=data.rotation;$('placement').checked=data.placement;
 $('decks').replaceChildren();readers.length=0;
 const packages=new Map();
 for(const d of data.decks){
  let group=packages.get(d.fileName);
  if(!group){
   group=add($('decks'),'div');group.className='package';
   add(group,'h3',d.fileName||'Earlier imports · filename unavailable');
   packages.set(d.fileName,group);
  }
  const row=add(group,'div');row.className='deck-row';
  const detail=add(row,'details');
  const title=add(detail,'summary');
  const heading=add(title,'span');
  const meta=add(title,'span');meta.className='deck-meta';
  const settings=add(detail,'fieldset');
  const enabled=field(settings,'Enabled','checkbox',d.enabled);
  const name=field(settings,'Deck name','text',d.name);name.maxLength=180;
  const grid=add(settings,'div');grid.className='controls';
  const limit=field(grid,'Reviews per day','number',d.limit,1,9999);
  const retention=field(grid,'Retention (%)','number',d.retention,70,97);
  const seconds=field(grid,'Answer timer',[0,5,10,15,30,60],d.seconds);
  const weight=field(grid,'Weight (1–10)','number',d.weight,1,10);
  const auto=field(settings,'Reveal when time runs out','checkbox',d.auto);
  const stats=add(detail,'p');
  function refresh(item){
   heading.textContent=item.name.split('::').join(' › ');
   meta.textContent=item.count+' cards · '+item.due+' due'+(item.enabled?'':' · Off')+
    (item.importedAt?' · Imported '+new Date(item.importedAt).toLocaleDateString():'');
   stats.textContent='Today · '+item.reviews+' of '+item.limit+' reviews · '+item.studySeconds+'s thinking time · '+
    ['Again','Hard','Good','Easy'].map((s,i)=>s+' '+item.ratings[i]).join(' / ');
  }
  refresh(d);
  const remove=add(row,'button','Remove');
  remove.setAttribute('aria-label','Remove '+d.name);
  remove.type='button';remove.className='danger';
  remove.onclick=async()=>{
   if(dirty)return message('Save your changes first.');
   if(!confirm('Remove “'+d.name+'” and its local review history?'))return;
   try{end();render(await call('studyDelete',{id:d.id}));message('Deck deleted.')}catch(e){message(e.message)}
  };
  readers.push({id:d.id,refresh,read:()=>({id:d.id,name:name.value,enabled:enabled.checked,
   limit:+limit.value,retention:+retention.value,seconds:+seconds.value,weight:+weight.value,auto:auto.checked})});
 }
 controls();
 if(!data.decks.length)add($('decks'),'p','Import your first deck to get started.');
}
async function refresh(){
 try{
  const data=await call('studyStatus');
  if(!dirty&&(!state||state.enabled!==data.enabled||data.decks.length!==readers.length||data.decks.some((d,i)=>
   d.id!==readers[i].id||d.importedAt!==state.decks[i].importedAt)))render(data);
  else{
   summary(data);
   for(const d of data.decks)readers.find(r=>r.id===d.id)?.refresh(d);
  }
 }catch(e){message(e.message)}
}
$('start').onclick=()=>{
 if(session){end();refresh();return}
 if(dirty)return message('Save your changes before starting.');
 session=mountStudy(add($('session'),'div'),call,refresh);
 $('start').textContent='End session';
};
$('settings').oninput=()=>{dirty=true;message('Unsaved changes')};
$('settings').onsubmit=async e=>{
 e.preventDefault();
 try{
  const data=await call('studySettings',{enabled:$('anki').checked,rotation:$('rotation').value,placement:$('placement').checked,decks:readers.map(r=>r.read())});
  end();render(data);message('Study settings saved.');
 }catch(error){message(error.message)}
};
function read(file){
 return new Promise((resolve,reject)=>{
  const worker=new Worker('import-worker.js');
  const timer=setTimeout(()=>finish({error:'Import timed out. Try a smaller package.'}),30000);
  function finish(data){
   clearTimeout(timer);worker.terminate();
   if(data.error)reject(Error(data.error));else resolve(data);
  }
  worker.onmessage=e=>finish(e.data);
  worker.onerror=()=>finish({error:'Could not open this package.'});
  worker.postMessage(file);
 });
}
$('file').onchange=async()=>{
 const input=$('file'),file=input.files[0],area=$('preview');
 if(!file)return;
 input.disabled=true;area.replaceChildren();message('Reading decks…');
 try{
  const {decks,skipped,reasons}=await read(file);
  message('');add(area,'p',decks.length+(decks.length===1?' deck':' decks')+' found · '+skipped+(skipped===1?' card':' cards')+' skipped');
  for(const [reason,count] of Object.entries(reasons))add(area,'p',count+' × '+reason);
  if(!decks.length)return;
  const existing=await call('studyStatus');
  const rows=decks.map(deck=>{
   const select=add(add(area,'label',deck.name+' · '+deck.cards.length+' cards'),'select');
   add(select,'option','Add as new deck').value='new';
   add(select,'option','Skip').value='';
   for(const d of existing.decks.filter(d=>d.source===deck.source)){
    add(select,'option','Update '+d.name).value=d.id;
    select.value='';
   }
   return {deck,select};
  });
  add(area,'p','Updating replaces the deck, removes missing cards and keeps progress for matching cards.');
  const save=add(area,'button','Import selected decks');
  save.onclick=async()=>{
   if(dirty)return message('Save your settings first.');
   const chosen=rows.filter(r=>r.select.value);
   if(!chosen.length)return message('Choose at least one deck.');
   if(chosen.some(r=>r.select.value!=='new')&&!confirm('Replace the selected decks and remove cards missing from this file?'))return;
   save.disabled=input.disabled=true;end();
   try{
    for(const {deck,select} of chosen){
     render(await call('studyImport',{deck,fileName:file.name,id:select.value==='new'?null:select.value}));
     select.value='';select.disabled=true;
    }
    area.replaceChildren();message('Imported '+chosen.length+(chosen.length===1?' deck.':' decks.'));
   }catch(e){message(e.message)}finally{input.disabled=save.disabled=false}
  };
 }catch(e){message(e.message)}finally{input.value='';input.disabled=false}
};
call('studyStatus').then(render).catch(e=>message(e.message));
window.addEventListener('focus',refresh);
api.storage.onChanged.addListener(changes=>{
 if(changes.libraryRevision)refresh();
});
setInterval(()=>{if(!document.hidden)refresh()},60000);

window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue=true}});
