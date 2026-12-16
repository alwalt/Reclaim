// Shared by live cards and the appearance editor. Only validated values reach CSS.
const fonts={
 serif:'Georgia, serif',palatino:'Palatino, "Palatino Linotype", "Book Antiqua", serif',
 times:'"Times New Roman", Times, serif',sans:'system-ui, sans-serif',
 verdana:'Verdana, Geneva, sans-serif',mono:'ui-monospace, monospace'
};
const fontOptions=[['serif','Georgia'],['palatino','Palatino'],['times','Times'],['sans','System sans'],['verdana','Verdana'],['mono','Monospace']];
const palette=(paper,ink,accent,line)=>({paper,ink,accent,line});
const themes={
 Editorial:{transparent:true,light:palette('#f6f4ed','#193a35','#38675b','#cad5ce'),dark:palette('#1d2b29','#fffaf1','#afd7c6','#cad5ce')},
 Midnight:{light:palette('#f1f4fa','#141e34','#344e85','#a8b7d4'),dark:palette('#0c101b','#f4f6ff','#aec9ff','#3c4c6e'),font:'sans'},
 Sepia:{light:palette('#f7edda','#402818','#885031','#cfb591'),dark:palette('#30231b','#ffedd2','#ebbd87','#78583b')},
 Forest:{light:palette('#edf4e7','#143823','#39653a','#aac0a0'),dark:palette('#102d24','#eff7dd','#abdca3','#476e57')},
 Minimal:{light:palette('#ffffff','#191919','#565656','#cccccc'),dark:palette('#191919','#f6f6f6','#c5c5c5','#505050'),font:'sans'},
 Terminal:{light:palette('#edf8ed','#102d1c','#146031','#8eb99a'),dark:palette('#08140d','#dbffe2','#76ed94','#256541'),font:'mono'}
};
function normalizeStyle(value){
 const result={};
 for(const key of ['font','headerFont','footerFont']){
  const name=value?.[key];
  result[key]=typeof name==='string'&&Object.hasOwn(fonts,name)?name:(key==='font'?'serif':'sans');
 }
 for(const [name,min,max,start] of [['size',80,130,100],['leading',110,180,135],['padding',4,24,14],['headerSize',10,18,11],['footerSize',10,18,11],['border',0,4,1]]){
  const number=value?.[name];
  result[name]=Number.isInteger(number)&&number>=min&&number<=max?number:start;
 }
 for(const key of ['bold','italic','transparent','divider'])result[key]=value?.[key]===true;
 for(const key of ['uppercase','showLabel','showTitle','showAuthor','showFavorite','showReadwiseLink'])result[key]=value?.[key]!==false;
 result.align=['left','center','right'].includes(value?.align)?value.align:'left';
 result.button=['plain','outline','pill'].includes(value?.button)?value.button:'plain';
 result.weight=[400,600,700].includes(value?.weight)?value.weight:600;
 for(const mode of ['light','dark']){
  result[mode]={...themes.Editorial[mode]};
  for(const key of [...Object.keys(result[mode]),'headerInk','headerPaper','footerInk','footerPaper']){
   const hex=value?.[mode]?.[key];
   if(typeof hex==='string'&&/^#[a-f0-9]{6}$/i.test(hex))result[mode][key]=hex;
  }
 }
 return result;
}
function cardStyle(value,mode,forecast=false){
 if(!value)return forecast?'section{--paper:transparent}':'article{background:transparent}';
 const style=normalizeStyle(value);
 function colors(p){
  const {ink,accent,line}=p,paper=style.transparent?'transparent':p.paper;
  let css=forecast?'section{--paper:'+paper+';--ink:'+ink+';--accent:'+accent+';--soft:'+accent+';--line:'+line+';border-color:'+line+'}':
   'article{background:'+paper+';color:'+ink+';border-color:'+line+'}';
  for(const part of ['header','footer']){
   const bg=!style.transparent&&p[part+'Paper'],color=p[part+'Ink']||accent;
   css+=part+'{color:'+color+';background:'+(bg||'transparent')+';padding:'+(bg?'5px 8px':'0')+';overflow-wrap:anywhere}';
  }
  css+='footer{border-top:'+(style.divider?'1px solid '+line:'none')+';padding-top:'+(style.divider||(!style.transparent&&p.footerPaper)?'6px':'0')+'}';
  if(!style.transparent&&contrastRatio(p.footerPaper||p.paper,p.footerInk||accent)<4.5){
   css+='footer.credits{background:#fcfaf4;color:#193a35;padding:6px 8px}footer.credits a{color:inherit}';
  }
  if(style.button==='pill')css+='header button,header button:hover{background:'+(p.headerInk||accent)+';color:'+((!style.transparent&&p.headerPaper)||p.paper)+';border-radius:99px;padding:4px 10px}';
  if(style.button==='outline')css+='header button{border:1px solid currentColor;border-radius:6px;padding:3px 8px}';
  return css;
 }
 const sections='article,section{border-block-width:'+style.border+'px}'+
  'header{font-family:'+fonts[style.headerFont]+';font-size:'+style.headerSize+'px;font-weight:'+style.weight+';text-transform:none;flex-wrap:wrap}'+
  'header span{text-transform:'+(style.uppercase?'uppercase':'none')+';white-space:normal;overflow-wrap:anywhere}'+
  'header button{white-space:nowrap}footer{font-family:'+fonts[style.footerFont]+';font-size:'+style.footerSize+'px}'+
  'header[hidden],footer[hidden],header span[hidden],header button[hidden]{display:none}'+
  'p,h2,.sky,.now strong{text-align:'+style.align+';font-style:'+(style.italic?'italic':'normal')+';font-weight:'+(style.bold?'700':'normal')+'}'+
  (style.bold?'':'h2{font-weight:700}')+
  '.now{justify-content:'+({left:'flex-start',center:'center',right:'flex-end'}[style.align])+'}';
 const typography='font-family:'+fonts[style.font]+';line-height:'+style.leading/100+';';
 const scale=style.size/100;
 const padding='padding:'+style.padding+'px '+(style.padding+6)+'px';
 const dimensions=forecast?
  'section{'+padding+';font-size:'+13*scale+'px;line-height:'+style.leading/100+'}strong,.sky,.hours b{font-family:'+fonts[style.font]+'}.sky{'+typography+'font-size:calc(clamp(17px,4cqi,25px) * '+scale+')} .now{flex-wrap:wrap}header span{white-space:normal;overflow-wrap:anywhere}':
  'article{'+padding+'}p{'+typography+'font-size:calc(clamp(17px,3.3cqi,23px) * '+scale+')}h2{font-family:'+fonts[style.font]+';font-size:calc(clamp(24px,6cqi - 2px,36px) * '+scale+')}h2:not([hidden])+p{'+typography+'font-size:calc(clamp(16px,2.7cqi,19px) * '+scale+')}';
 return dimensions+sections+'@container (max-width:360px){article,section{padding:'+Math.min(style.padding,12)+'px}}'+
  '@container (max-height:125px){article,section{padding:5px 10px}h2:not([hidden]){font-size:20px}}'+
  colors(mode==='dark'?style.dark:style.light)+
  (mode==='light'||mode==='dark'?'':'@media(prefers-color-scheme:dark){'+colors(style.dark)+'}');
}
function contrastRatio(first,second){
 const luminance=hex=>hex.slice(1).match(/../g).reduce((sum,pair,i)=>{
  const c=parseInt(pair,16)/255;
  return sum+[.2126,.7152,.0722][i]*(c<=.04045?c/12.92:((c+.055)/1.055)**2.4);
 },0);
 const a=luminance(first),b=luminance(second);
 return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
}
function appearanceEditor(page,selectOption,save,back){
 const book={label:'READWISE',kind:'highlight',book:'As You Like It',author:'William Shakespeare',body:'All the world’s a stage, and all the men and women merely players.',by:'As You Like It · William Shakespeare'};
 const forecast={forecast:{location:'Sample forecast',current:{temperature_2m:68,apparent_temperature:66,weather_code:1,wind_speed_10m:5},days:[{temperature_2m_max:73,temperature_2m_min:55}],unit:'F'}};
 const books=[book,{...book,book:'The Tempest',body:'We are such stuff as dreams are made on.'}];
 const forecasts=[forecast,{forecast:{...forecast.forecast,current:{...forecast.forecast.current,temperature_2m:58,weather_code:3}}}];
 let draft,mode,example,saved;
 const strip=node('div',page);strip.className='top';
 const cancel=node('button',strip,'← Display');
 cancel.onclick=back;
 const apply=node('button',strip,'Apply appearance');apply.className='primary';apply.id='apply-appearance';
 const preview=node('div',page);preview.className='sample';
 const bar=node('div',preview);bar.className='top';
 const pair=()=>node('div',bar);
 const switches=[];
 function switcher(labels,change){
  const group=pair();
  for(const [id,title] of labels){
   const button=node('button',group,title);button.id='preview-'+id;
   button.onclick=()=>{change(id);paint()};
   switches.push([button,id]);
  }
 }
 switcher([['reading','Reading'],['weather','Weather']],v=>example=v);
 switcher([['light','Light'],['dark','Dark']],v=>mode=v);
 const sample=node('div',preview);sample.id='appearance-sample';
 const warning=node('output',preview);warning.setAttribute('role','status');
 const presets=selectOption('Theme','preset',[],'',page);
 node('small',page,'Light and Dark edit separate colors. Display controls which palette appears on websites.');
 function group(label,expanded=false){
  const details=node('details',page);details.open=expanded;
  node('summary',details,label);return details;
 }
 const inputs={},ranges={},checks={},choices={};
 check(page,'transparent','Transparent card background');
 const head=group('Header'),body=group('Body',true),foot=group('Footer'),edges=group('Borders & spacing');
 function row(parent,cls='pair'){
  const box=node('div',parent);box.className=cls;return box;
 }
 function swatches(parent,items){
  const box=row(parent,'swatches');
  for(const [id,label] of items){
   const wrap=node('label',box,label);
   const picker=inputs[id]=node('input',wrap);picker.type='color';picker.id='color-'+id;
   picker.oninput=()=>{draft[mode][id]=picker.value;changed()};
  }
 }
 function check(parent,id,text){
  const label=node('label',parent);label.className='check';
  const input=checks[id]=node('input',label);input.type='checkbox';input.id='style-'+id;
  label.append(text);input.onchange=()=>{draft[id]=input.checked;changed()};
 }
 function option(parent,id,label,options){
  const input=choices[id]=selectOption(label,'style-'+id,options,'',parent);
  input.onchange=()=>{draft[id]=id==='weight'?Number(input.value):input.value;changed()};
 }
 function slider(parent,id,label,min,max,step,unit){
  const wrap=node('label',parent,label+' ');
  const number=node('span',wrap);
  const range=node('input',wrap);range.type='range';range.id='style-'+id;
  range.min=min;range.max=max;range.step=step;
  ranges[id]={range,number,unit};
  range.oninput=()=>{draft[id]=Number(range.value);changed()};
 }
 for(const [parent,id] of [[head,'header'],[foot,'footer']]){
  swatches(parent,[[id+'Ink','Text'],[id+'Paper','Background']]);
  node('button',parent,'Use card colors').onclick=()=>{
   delete draft[mode][id+'Ink'];delete draft[mode][id+'Paper'];changed();
  };
  option(parent,id+'Font',id==='header'?'Header font':'Footer font',fontOptions);
  slider(parent,id+'Size','Text size',10,18,1,'px');
 }
 const heading=row(head);
 option(heading,'weight','Weight',[[400,'Regular'],[600,'Semibold'],[700,'Bold']]);
 option(heading,'button','Navigation buttons',[['plain','Plain'],['outline','Outline'],['pill','Pill']]);
 const labels=row(head);
 check(labels,'uppercase','Uppercase');check(labels,'showLabel','Show source label');
 swatches(body,[['paper','Background'],['ink','Text'],['accent','Accent']]);

 const font=selectOption('Body font','typeface',fontOptions,'serif',body);
 const textRow=row(body);
 slider(textRow,'size','Text size',80,130,5,'%');
 slider(textRow,'leading','Line spacing',110,180,5,'%');
 option(body,'align','Alignment',[['left','Left'],['center','Center'],['right','Right']]);
 const emphasis=row(body);
 check(emphasis,'bold','Bold');check(emphasis,'italic','Italic');
 const credits=row(foot);
 check(credits,'showTitle','Readwise book title');check(credits,'showAuthor','Readwise author');
 const extras=row(foot);
 check(extras,'showFavorite','Favorite star');check(extras,'showReadwiseLink','Open in Readwise');
 check(foot,'divider','Show divider');
 node('small',foot,'Source credits and license links stay visible.');
 swatches(edges,[['line','Border']]);
 slider(edges,'border','Border width',0,4,1,'px');
 slider(edges,'padding','Padding',4,24,1,'px');
 const names=node('div',page);names.className='names';
 const title=node('label',names,'Save a preset');title.htmlFor='preset-name';
 const name=node('input',names);name.id='preset-name';name.placeholder='New theme name';name.maxLength=32;
 const add=node('button',names,'Save preset'),remove=node('button',names,'Delete preset');
 const status=node('output',page);status.setAttribute('role','status');
 const reset=node('button',page,'Reset appearance');
 node('small',page,' Saved presets stay on this device.');
 const view=attach(null,sample,()=>example==='weather'?forecasts:books,()=>({theme:mode,appearance:presets.value==='Editorial'?null:draft,layout:'compact'}));
 function paint(){
  for(const [button,id] of switches)button.setAttribute('aria-pressed',String(mode===id||example===id));
  const palette=draft[mode];
  for(const [key,input] of Object.entries(inputs)){
   const value=palette[key]||(key.endsWith('Ink')?palette.accent:palette.paper);
   if(input.value!==value)input.value=value;
  }
  for(const [id,input] of Object.entries(checks))input.checked=draft[id];
  for(const [id,input] of Object.entries(choices))input.value=draft[id];
  sample.style.background=draft.transparent?(mode==='dark'?'#202124':'#ffffff'):'';
  for(const key of ['paper','headerPaper','footerPaper'])inputs[key].disabled=draft.transparent;
  font.value=draft.font;
  for(const [key,{range,number,unit}] of Object.entries(ranges)){
   range.value=draft[key];number.textContent=draft[key]+unit;
  }
  const low=[];
  for(const side of ['light','dark']){
   const p=draft[side],{ink,accent}=p;
   const paper=draft.transparent?(side==='dark'?'#202124':'#ffffff'):p.paper;
   for(const part of ['header','footer']){
    if(((!draft.transparent&&p[part+'Paper'])||p[part+'Ink'])&&contrastRatio((!draft.transparent&&p[part+'Paper'])||paper,p[part+'Ink']||accent)<4.5)low.push(side+' '+part);
   }
   if(contrastRatio(paper,ink)<4.5)low.push(side+' text');
   if(contrastRatio(paper,accent)<4.5)low.push(side+' accent');
  }
  warning.textContent=low.length?'Low contrast for '+low.join(', ')+'. Try a lighter or darker color.':'';
  if(draft.transparent)warning.textContent+=' Contrast depends on the website background.';
  remove.hidden=!presets.value.startsWith('saved-');
  view.draw();
 }
 function changed(){presets.value='custom';status.textContent='';paint()}
 function list(value){
  presets.replaceChildren();
  for(const key of Object.keys(themes))node('option',presets,key).value=key;
  saved.forEach((entry,i)=>node('option',presets,entry.name).value='saved-'+i);
  const custom=node('option',presets,'Custom');custom.value='custom';custom.disabled=true;
  presets.value=value;
 }
 function choose(value){
  const entry=value.startsWith('saved-')?saved[Number(value.slice(6))]?.style:themes[value];
  draft=normalizeStyle(entry);presets.value=value;status.textContent='';paint();
 }
 presets.onchange=()=>choose(presets.value);
 font.onchange=()=>{draft.font=font.value;changed()};
 reset.onclick=()=>{choose('Editorial');status.textContent='Choose Apply appearance to restore the original card design.'};
 add.onclick=()=>{
  const label=name.value.trim();
  if(!label){status.textContent='Enter a theme name.';return}
  if([...Object.keys(themes),'Custom',...saved.map(s=>s.name)].some(n=>n.toLowerCase()===label.toLowerCase())){
   status.textContent='Choose a different name.';return;
  }
  if(saved.length>=30){status.textContent='Remove a preset before saving another.';return}
  saved.push({name:label,style:normalizeStyle(draft)});
  save({savedThemes:saved.slice()});name.value='';list('saved-'+(saved.length-1));paint();
  status.textContent='Preset saved. Choose Apply appearance to use it.';
 };
 remove.onclick=()=>{
  if(!presets.value.startsWith('saved-'))return;
  saved.splice(Number(presets.value.slice(6)),1);
  save({savedThemes:saved.slice()});list('custom');paint();status.textContent='Preset removed. Your current cards are unchanged.';
 };
 apply.onclick=()=>{
  save({appearance:presets.value==='Editorial'?null:normalizeStyle(draft)});
  back();
 };
 return ()=>{
  saved=Array.isArray(cfg.savedThemes)?cfg.savedThemes.slice():[];
  draft=normalizeStyle(cfg.appearance||themes.Editorial);
  const same=style=>JSON.stringify(normalizeStyle(style))===JSON.stringify(draft);
  const index=saved.findIndex(entry=>same(entry.style));
  list(!cfg.appearance?'Editorial':index>=0?'saved-'+index:Object.keys(themes).find(key=>key!=='Editorial'&&same(themes[key]))||'custom');
  mode=cfg.theme==='dark'||(cfg.theme!=='light'&&window.matchMedia?.('(prefers-color-scheme: dark)').matches)?'dark':'light';
  example='reading';name.value='';status.textContent='';paint();
 };
}
