// Shared by live cards and the appearance editor. Only validated values reach CSS.
const fonts={serif:'Georgia, serif',sans:'system-ui, sans-serif',mono:'ui-monospace, monospace'};
const palette=(paper,ink,accent,line)=>({paper,ink,accent,line});
const themes={
 Editorial:{light:palette('#f6f4ed','#193a35','#38675b','#cad5ce'),dark:palette('#1d2b29','#fffaf1','#afd7c6','#cad5ce')},
 Midnight:{light:palette('#f1f4fa','#141e34','#344e85','#a8b7d4'),dark:palette('#0c101b','#f4f6ff','#aec9ff','#3c4c6e'),font:'sans'},
 Sepia:{light:palette('#f7edda','#402818','#885031','#cfb591'),dark:palette('#30231b','#ffedd2','#ebbd87','#78583b')},
 Forest:{light:palette('#edf4e7','#143823','#39653a','#aac0a0'),dark:palette('#102d24','#eff7dd','#abdca3','#476e57')},
 Minimal:{light:palette('#ffffff','#191919','#565656','#cccccc'),dark:palette('#191919','#f6f6f6','#c5c5c5','#505050'),font:'sans'},
 Terminal:{light:palette('#edf8ed','#102d1c','#146031','#8eb99a'),dark:palette('#08140d','#dbffe2','#76ed94','#256541'),font:'mono'}
};
function normalizeStyle(value){
 const result={font:Object.hasOwn(fonts,value?.font)?value.font:'serif'};
 for(const [name,min,max,start] of [['size',80,130,100],['leading',110,180,135],['padding',4,24,14]]){
  const number=value?.[name];
  result[name]=Number.isInteger(number)&&number>=min&&number<=max?number:start;
 }
 for(const mode of ['light','dark']){
  result[mode]={...themes.Editorial[mode]};
  for(const key of Object.keys(result[mode])){
   const hex=value?.[mode]?.[key];
   if(typeof hex==='string'&&/^#[a-f0-9]{6}$/i.test(hex))result[mode][key]=hex;
  }
 }
 return result;
}
function cardStyle(value,mode,forecast=false){
 if(!value)return '';
 const style=normalizeStyle(value);
 function colors({paper,ink,accent,line}){
  if(forecast)return 'section{--paper:'+paper+';--ink:'+ink+';--accent:'+accent+';--soft:'+accent+';--line:'+line+';border-color:'+line+'}header{color:var(--accent)}';
  return 'article{background:'+paper+';color:'+ink+';border-color:'+line+'}header,footer{color:'+accent+'}';
 }
 const typography='font-family:'+fonts[style.font]+';line-height:'+style.leading/100+';';
 const scale=style.size/100;
 const padding='padding:'+style.padding+'px '+(style.padding+6)+'px';
 const dimensions=forecast?
  'section{'+padding+';font-size:'+13*scale+'px;line-height:'+style.leading/100+'}strong,.sky,.hours b{font-family:'+fonts[style.font]+'}.sky{'+typography+'font-size:calc(clamp(17px,4cqi,25px) * '+scale+')} .now{flex-wrap:wrap}header span{white-space:normal;overflow-wrap:anywhere}':
  'article{'+padding+'}p{'+typography+'font-size:calc(clamp(17px,3.3cqi,23px) * '+scale+')}h2{font-family:'+fonts[style.font]+';font-size:calc(clamp(24px,6cqi - 2px,36px) * '+scale+')}h2:not([hidden])+p{'+typography+'font-size:calc(clamp(16px,2.7cqi,19px) * '+scale+')}';
 return dimensions+'@container (max-width:360px){article,section{padding:'+Math.min(style.padding,12)+'px}}'+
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
 const book={label:'READING',body:'All the world’s a stage, and all the men and women merely players.',by:'As You Like It · William Shakespeare'};
 const forecast={forecast:{location:'Sample forecast',current:{temperature_2m:68,apparent_temperature:66,weather_code:1,wind_speed_10m:5},days:[{temperature_2m_max:73,temperature_2m_min:55}],unit:'F'}};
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
 const controls=node('div',page);controls.className='pair';
 const presets=selectOption('Theme','preset',[],'',controls);
 const font=selectOption('Typeface','typeface',[['serif','Serif'],['sans','Sans serif'],['mono','Monospace']],'serif',controls);
 const colors=node('div',page);colors.className='swatches';
 const inputs={},ranges={};
 for(const [id,label] of [['paper','Background'],['ink','Text'],['accent','Accent'],['line','Border']]){
  const wrap=node('label',colors,label);
  const picker=inputs[id]=node('input',wrap);picker.type='color';picker.id='color-'+id;
  picker.oninput=()=>{draft[mode][id]=picker.value;changed()};
 }
 const spacing=node('div',page);spacing.className='ranges';
 for(const [id,label,min,max,step,unit] of [['size','Text size',80,130,5,'%'],['leading','Line spacing',110,180,5,'%'],['padding','Padding',4,24,1,'px']]){
  const wrap=node('label',spacing,label+' ');
  const number=node('span',wrap);
  const range=node('input',wrap);range.type='range';range.id='style-'+id;
  range.min=min;range.max=max;range.step=step;
  ranges[id]={range,number,unit};
  range.oninput=()=>{draft[id]=Number(range.value);changed()};
 }
 node('small',page,'Light and Dark edit separate colors. Typography applies to both. Cards follow the color mode selected in Display.');
 const names=node('div',page);names.className='names';
 const title=node('label',names,'Save a preset');title.htmlFor='preset-name';
 const name=node('input',names);name.id='preset-name';name.placeholder='New theme name';name.maxLength=32;
 const add=node('button',names,'Save preset'),remove=node('button',names,'Delete preset');
 const status=node('output',page);status.setAttribute('role','status');
 const reset=node('button',page,'Reset appearance');
 node('small',page,' Saved presets stay on this device.');
 const view=attach(null,sample,()=>[example==='weather'?forecast:book],()=>({theme:mode,appearance:presets.value==='Editorial'?null:draft,layout:'compact'}));
 function paint(){
  for(const [button,id] of switches)button.setAttribute('aria-pressed',String(mode===id||example===id));
  for(const [key,input] of Object.entries(inputs))if(input.value!==draft[mode][key])input.value=draft[mode][key];
  font.value=draft.font;
  for(const [key,{range,number,unit}] of Object.entries(ranges)){
   range.value=draft[key];number.textContent=draft[key]+unit;
  }
  const low=[];
  for(const side of ['light','dark']){
   const {paper,ink,accent}=draft[side];
   if(contrastRatio(paper,ink)<4.5)low.push(side+' text');
   if(contrastRatio(paper,accent)<4.5)low.push(side+' accent');
  }
  warning.textContent=low.length?'Low contrast for '+low.join(', ')+'. Try a lighter or darker color.':'';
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
  draft=normalizeStyle(cfg.appearance);
  const same=style=>JSON.stringify(normalizeStyle(style))===JSON.stringify(draft);
  const index=saved.findIndex(entry=>same(entry.style));
  list(!cfg.appearance?'Editorial':index>=0?'saved-'+index:Object.keys(themes).find(key=>key!=='Editorial'&&same(themes[key]))||'custom');
  mode=cfg.theme==='dark'||(cfg.theme!=='light'&&window.matchMedia?.('(prefers-color-scheme: dark)').matches)?'dark':'light';
  example='reading';name.value='';status.textContent='';paint();
 };
}
