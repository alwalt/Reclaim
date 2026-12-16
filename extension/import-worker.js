// A short-lived extension worker. Only the collection is read, never media or templates.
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
function extract(db){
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
 let skipped=0,total=0,size=0;
 const stmt=db.prepare('SELECT CAST(c.did AS TEXT), n.guid, n.flds, c.ord FROM cards c JOIN notes n ON c.nid=n.id ORDER BY c.id LIMIT 50001');
 try{
  while(stmt.step()){
   if(++total>50000)throw Error('Import up to 50,000 cards at once.');
   const [id,guid,fields,ord]=stmt.get();
   const parts=fields.split('\x1f');
   if(!guid||guid.length>128||parts.length!==2||![0,1].includes(ord)||/\{\{c\d+::/i.test(fields)){skipped++;continue}
   const front=plain(parts[ord]),back=plain(parts[1-ord]);
   if(!front||!back||front.length>12000||back.length>12000){skipped++;continue}
   size+=front.length+back.length;
   if(size>10000000)throw Error('Too much text. Export smaller decks.');
   if(!decks.has(id))decks.set(id,{source:id,name:String(names.get(id)||'Imported deck').slice(0,180),cards:[]});
   decks.get(id).cards.push({key:guid+':'+ord,front,back});
  }
 }finally{stmt.free()}
 return {decks:[...decks.values()],skipped};
}
self.onmessage=async({data})=>{
 try{
  if(!data.size||data.size>256*1024*1024)throw Error('Choose an .apkg under 256 MiB.');
  const bytes=collection(new Uint8Array(await data.arrayBuffer()));
  const SQL=await initSqlJs();
  const db=new SQL.Database(bytes);
  try{self.postMessage(extract(db))}finally{db.close()}
 }catch(error){self.postMessage({error:error.message})}
};
