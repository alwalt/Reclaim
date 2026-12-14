const {JSDOM}=require('jsdom'),assert=require('node:assert/strict');
const html=require('fs').readFileSync('server/dashboard.html','utf8')
 .replace('FIRST_RUN_FLAG','yes').replace('SETUP_CODE_FLAG','yes');
const base=JSON.parse(require('child_process').execFileSync('python3',['-c','import preferences as p,json;print(json.dumps(dict(config=p.DEFAULTS,defaults=p.DEFAULTS,choices=p.CHOICES)))'],{cwd:'server'}));
(async()=>{
 const w=new JSDOM(html,{runScripts:'outside-only',url:'https://127.0.0.1:8443/'}).window;
 const $=s=>w.document.querySelector(s);
 const state={...base,guide:'cards',revision:0,status:{},counts:{},profiles:[],
  installation:{version:'1.2.3',url:'https://127.0.0.1:8443/Reclaim.user.js',preview:'http://127.0.0.1:8080/preview'},
  integrations:{connected:false,weather:{enabled:true,city:'Paris',latitude:48.86,longitude:2.35,timezone:'Europe/Paris',temperature_unit:'celsius',wind_unit:'kmh'}}};
 state.config.schedule_timezone='UTC';
 state.config.show_weather=false;
 state.integrations.weather.enabled=false;
 state.integrations.weather.timezone='UTC';
 let created=false;
 const calls=[];
 w.fetch=async(url,opts)=>{
  const body=opts.body&&JSON.parse(opts.body);
  calls.push(url);
  let answer={};
  if(url.endsWith('/setup')){
   if(body.code!=='test')return {status:403,ok:false,json:async()=>({detail:'Invalid code'})};
   created=true;
  }else if(url.endsWith('/login')){
   assert(created);answer={session:'test-session',configured:true,owner:false};
  }else{
   assert.equal(opts.headers['X-Reclaim-Session'],'test-session');
   if(body?.action==='locations')return {ok:true,status:200,json:async()=>({places:[{city:'Paris, Texas, US',latitude:33.66,longitude:-95.55,timezone:'America/Chicago'}]})};
   if(url.endsWith('/guide'))state.guide=body.step;
   if(url.endsWith('/settings')&&body){
    assert.equal(body.revision,state.revision++);
    state.config=body.config;
    if(body.weather)state.integrations.weather=body.weather;
   }
   answer=state;
  }
  return {ok:true,status:200,json:async()=>JSON.parse(JSON.stringify(answer))};
 };
 w.eval($('script').textContent);
 assert(!$('#claim').hidden&&$('#signin').hidden);
 const f=$('#claimForm'),g=$('#guideForm');
 const submit=form=>form.onsubmit({preventDefault(){},currentTarget:form});
 function enter(code){
  f.elements.code.value=code;
  f.elements.password.value=f.elements.confirm.value='a test-only phrase';
 }
 enter('wrong');await submit(f);assert(!created);assert.equal(f.elements.password.value,'');
 enter('test');await submit(f);
 assert(!$('#guide').hidden&&!$('#step-cards').hidden);
 assert.equal($('#guideSources input:checked').name,'show_highlight');
 assert.equal($('#guideZone').value,w.Intl.DateTimeFormat().resolvedOptions().timeZone);
 $('#guideSources [name=show_weather]').click();
 $('#guideZone').value='Asia/Tokyo';
 await submit(g);assert(!$('#step-weather').hidden);
 assert.equal($('#guideWeather [name=timezone]').value,'Asia/Tokyo');
 $('#guideWeather input[type=search]').value='Paris';
 await $('#guideWeather button').onclick();
 $('#guideWeather [aria-live] button').click();
 await submit(g);assert(!$('#step-readwise').hidden);assert.equal(state.integrations.weather.city,'Paris, Texas, US');
 assert.equal(state.config.schedule_timezone,'Asia/Tokyo');
 assert.equal(state.integrations.weather.timezone,'America/Chicago');
 await submit(g);assert(!$('#step-browser').hidden);
 assert.equal($('#guideInstall #installScript').href,state.installation.url);
 assert(!$('#installation').hidden&&$('#settings').hidden);
 assert.equal(calls.filter(x=>x==='/dashboard/integrations').length,1);
 await submit(g);
 assert.equal(state.guide,'done');assert($('#guide').hidden);
 assert.equal($('#installation').parentElement.tagName,'MAIN');
 assert($('#installation').hidden&&!$('#settings').hidden);
 $('[aria-controls=installation]').click();
 assert(!$('#installation').hidden&&$('#settings').hidden);
 state.integrations.weather.timezone='Europe/Paris';
 await $('#startGuide').onclick();
 assert.equal($('#guideZone').value,'Asia/Tokyo');
 assert.equal($('#guideWeather [name=timezone]').value,'Europe/Paris');
 $('#guideSources [name=show_weather]').click();$('#guideSources [name=show_highlight]').click();
 await submit(g);assert(!$('#step-browser').hidden);
 await $('#guideBack').onclick();assert(!$('#step-cards').hidden);
 await $('#guideLater').onclick();assert($('#guide').hidden);
 assert.equal(calls.filter(u=>u.endsWith('/setup')).length,2);
 w.close();
 const simple=new JSDOM(html.replace('data-code="yes"','data-code="no"'),{runScripts:'outside-only',url:'https://127.0.0.1:8443/'}).window;
 const account=simple.document.querySelector('#claimForm');
 let posted;
 simple.fetch=async(url,opts)=>{posted=JSON.parse(opts.body);return {status:403,ok:false,json:async()=>({detail:'test'})}};
 simple.eval(simple.document.querySelector('script').textContent);
 assert(account.elements.code.disabled&&!account.elements.code.required);
 assert(simple.document.querySelector('#codeField').hidden);
 account.elements.username.value='owner';
 account.elements.password.value=account.elements.confirm.value='sample password only';
 await submit(account);
 assert.deepEqual(posted,{username:'owner',password:'sample password only'});
 simple.close();console.log('PASS first sign-in, wizard steps, optional sources, setup replay and installation links');
})().catch(e=>{console.error(e);process.exit(1)});
