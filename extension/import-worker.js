// A short-lived extension worker. Read local data only.
importScripts('fflate.js','fzstd.js','sql-wasm-browser.js');
const limit=64*1024*1024;
function collection(bytes){
 const names=['collection.anki21b','collection.anki21','collection.anki2'];
 let best=names.length;
 const files=fflate.unzipSync(bytes,{filter(entry){
  const rank=names.indexOf(entry.name);
  if(rank<0||rank>=best)return false;
  if(!entry.originalSize||entry.originalSize>limit)throw Error('Collection exceeds 64 MiB.');
  best=rank;return true;
 }});
 if(best===names.length)throw Error('No Anki collection found.');
 let result=files[names[best]];
 if(best===0){
  let size=0;
  const chunks=[];
  const decoder=new fzstd.Decompress(chunk=>{
   size+=chunk.length;
   if(size>limit)throw Error('Expanded collection exceeds 64 MiB.');
   chunks.push(chunk.slice());
  });
  decoder.push(result,true);
  result=new Uint8Array(size);
  let i=0;
  for(const chunk of chunks){result.set(chunk,i);i+=chunk.length}
 }
 if(new TextDecoder().decode(result.subarray(0,15))!=='SQLite format 3')throw Error('Invalid Anki database.');
 return result;
}
function plain(value){
 const entities={nbsp:' ',quot:'"',amp:'&',apos:"'",lt:'<',gt:'>',ndash:'–',mdash:'—'};
 return value.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'')
  .replace(/\[sound:[^\]]*\]/gi,'').replace(/<(?:br\b[^>]*|\/(?:p|li|div))>/gi,'\n')
  .replace(/<[^>]*>/g,'').replace(/&(#x[\da-f]+|#\d+|\w+);/gi,(m,key)=>{
   if(key[0]!=='#')return Object.hasOwn(entities,key)?entities[key]:m;
   const code=key[1].toLowerCase()==='x'?parseInt(key.slice(2),16):Number(key.slice(1));
   return code>0&&code<=0x10ffff?String.fromCodePoint(code):'';
  }).trim();
}
// Read legacy Anki template metadata as data. Never mount package HTML or run its scripts.
function models(db,tables,query){
 if(!tables.has('col')||!query('PRAGMA table_info(col)').some(row=>row[1]==='models'))return {};
 return JSON.parse(query('SELECT models FROM col LIMIT 1')[0]?.[0]||'{}');
}
function render(template,fields){
 let output='',enabled=true;
 const stack=[];
 for(const part of template.split(/(\{\{[^{}]*\}\})/)){
  if(!part.startsWith('{{')){if(enabled)output+=part;continue}
  const name=part.slice(2,-2).trim();
  if(name.startsWith('#')||name.startsWith('^')){
   const key=name.slice(1).trim();
   if(!fields.has(key))return null;
   stack.push({key,enabled});
   enabled=enabled&&(!!fields.get(key).trim()===(name[0]==='#'));
  }else if(name.startsWith('/')){
   const last=stack.pop();
   if(!last||last.key!==name.slice(1).trim())return null;
   enabled=last.enabled;
  }else if(enabled&&name!=='FrontSide'){
   if(!fields.has(name))return null;
   output+=fields.get(name);
  }
  if(output.length>250000)return null;
 }
 return stack.length?null:output;
}
function images(bytes){
 // Only numbered archive members mapped by Anki to local images. No URLs or file access.
 const index=fflate.unzipSync(bytes,{filter:e=>e.name==='media'&&e.originalSize<2000000}).media;
 const result=new Map();
 if(!index)return result;
 let names;
 try{names=JSON.parse(new TextDecoder().decode(index))}catch{return result}
 if(!names||typeof names!=='object')return result;
 let remaining=12*1024*1024;
 const files=fflate.unzipSync(bytes,{filter:e=>{
  if(!/^\d+$/.test(e.name)||!/\.(png|gif)$/i.test(names[e.name])||
   e.originalSize>remaining||e.originalSize>2000000)return false;
  remaining-=e.originalSize;return true;
 }});
 for(const [id,data] of Object.entries(files)){
  if(data.length<33)continue;
  const v=new DataView(data.buffer,data.byteOffset,data.length);
  const png=v.getUint32(0)===0x89504e47&&v.getUint32(4)===0x0d0a1a0a&&
   v.getUint32(16)<=4096&&v.getUint32(20)<=4096;
  const gif=v.getUint32(0)===0x47494638&&[0x3761,0x3961].includes(v.getUint16(4))&&
   v.getUint16(6,true)<=4096&&v.getUint16(8,true)<=4096;
  if(!png&&!gif)continue;
  let binary='';
  for(let n=0;n<data.length;n+=8192)binary+=String.fromCharCode(...data.subarray(n,n+8192));
  result.set(names[id],btoa(binary));
 }
 return result;
}
function extract(db,bytes){
 db.run('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON;');
 const query=sql=>db.exec(sql)[0]?.values||[];
 const tables=new Set(query("SELECT name FROM sqlite_master WHERE type='table'").flat());
 if(!tables.has('notes')||!tables.has('cards'))throw Error('Not an Anki deck.');
 const names=new Map();
 if(tables.has('decks')){
  for(const [id,name] of query('SELECT CAST(id AS TEXT), name FROM decks'))names.set(id,name.replaceAll('\x1f','::'));
 }else{
  const decks=JSON.parse(query('SELECT decks FROM col LIMIT 1')[0][0]);
  for(const [id,deck] of Object.entries(decks))names.set(id,deck.name);
 }
 const decks=new Map();
 const types=models(db,tables,query);
 let skipped=0,total=0,size=0,imageSize=0,media;
 const reasons={};
 function skip(reason){skipped++;reasons[reason]=(reasons[reason]||0)+1}
 const mid=query('PRAGMA table_info(notes)').some(row=>row[1]==='mid')?'CAST(n.mid AS TEXT)':'NULL';
 const stmt=db.prepare('SELECT CAST(c.did AS TEXT), n.guid, n.flds, c.ord, '+mid+' FROM cards c JOIN notes n ON c.nid=n.id ORDER BY c.id LIMIT 50001');
 try{
  while(stmt.step()){
   if(++total>50000)throw Error('Import up to 50,000 cards at once.');
   const [id,guid,fields,ord,mid]=stmt.get();
   const parts=fields.split('\x1f');
   if(!guid||guid.length>128){skip('Invalid card ID');continue}
   if(/\{\{c\d+::/i.test(fields)){skip('Cloze deletions');continue}
   const model=Object.hasOwn(types,mid)?types[mid]:null;
   let q,a;
   if(model){
    const template=model.tmpls.find(t=>t.ord===ord);
    if(!template){skip('Missing template');continue}
    const values=new Map(model.flds.map(f=>[f.name,parts[f.ord]||'']));
    q=render(template.qfmt,values);a=render(template.afmt,values);
    if(q===null||a===null){skip('Unsupported template');continue}
   }else if(parts.length===2&&[0,1].includes(ord)){
    q=parts[ord];a=parts[1-ord];
   }else{skip('Unsupported note format');continue}
   const card={key:guid+':'+ord};
   let invalid=false;
   for(const [side,html] of [['front',q],['back',a]]){
    const tags=html.match(/<img\b[^>]*>/gi)||[];
    if(tags.length){
     const name=tags[0].match(/\ssrc\s*=\s*["']([^"']+)["']/i)?.[1];
     media??=images(bytes);
     const image=media.get(name);
     if(!image||tags.length!==1){skip('Missing or unsupported image');invalid=true;break}
     card[side+'Image']=image;
     imageSize+=image.length;
     if(imageSize>24000000)throw Error('Too many images. Export a smaller deck.');
    }
    card[side]=plain(html.replace(/<hr\b[^>]*>/gi,'\n'));
    if(!card[side]&&!card[side+'Image']){skip('Empty question or answer');invalid=true;break}
    if(card[side].length>12000){skip('Text too long');invalid=true;break}
   }
   if(invalid)continue;
   size+=card.front.length+card.back.length;
   if(size>10000000)throw Error('Too much text. Export smaller decks.');
   if(!decks.has(id))decks.set(id,{source:id,name:String(names.get(id)||'Imported deck').slice(0,180),cards:[]});
   decks.get(id).cards.push(card);
  }
 }finally{stmt.free()}
 return {decks:[...decks.values()],skipped,reasons};
}
self.onmessage=async({data})=>{
 try{
  if(!data.size||data.size>256*1024*1024)throw Error('Choose an .apkg under 256 MiB.');
  const archive=new Uint8Array(await data.arrayBuffer());
  const bytes=collection(archive);
  const SQL=await initSqlJs();
  const db=new SQL.Database(bytes);
  try{self.postMessage(extract(db,archive))}finally{db.close()}
 }catch(error){self.postMessage({error:error.message})}
};
