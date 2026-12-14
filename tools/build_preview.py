"""Build a self-contained demo with the actual userscript renderers and fictional samples."""
from pathlib import Path

root = Path(__file__).resolve().parents[1]
page = (root/"server/preview.html").read_text()
from configure import userscript, load, EXAMPLE
source = userscript(load(EXAMPLE))
page = page.replace('data-reclaim-demo=', 'data-example=')
page = page[:page.index('<div class="bar">')] + """<div class="bar"><div><b>Reclaim · Sample cards</b>
<span>Offline preview</span></div></div>""" + page[page.index('<main>'):]
page = page.replace('<article>', '''<nav aria-label="Preview controls">
<button aria-pressed="true" id="cards">With Reclaim</button>
<button aria-pressed="false" id="empty">Empty slots</button>
<select aria-label="First card" id="kind"><option>Quote</option><option>Weather</option>
<option>Vocabulary</option><option>History</option><option>Wikipedia</option></select></nav><article>''')
page = page[:page.index('<footer>')] + """<footer>Sample text and simulated weather. Use Next on any card to browse the five examples. No connection to your library is required.</footer></article></main>
<script>
""" + source[source.index('const node='):source.index('const feedKey=')] + source[source.index('function weatherView('):source.index('// WEATHER VIEW END')] + source[source.index('function attach('):source.index('const protectedArea=')] + """
const now=Math.floor(Date.now()/1000),cfg={layout:'editorial'};
const forecast={location:"Example City",timezone:"UTC",unit:"F",as_of:now,feeds:{},air:{us_aqi:32},
 current:{time:now,temperature_2m:68,apparent_temperature:67,weather_code:2,wind_speed_10m:6,relative_humidity_2m:51},
 hours:Array.from({length:8},(_,i)=>({time:now+i*3600,temperature_2m:68-i,precipitation_probability:i*2,weather_code:2,uv_index:3})),
 days:Array.from({length:7},(_,i)=>({time:now+i*86400,temperature_2m_max:72+i%4,temperature_2m_min:51+i%3,weather_code:i%4,precipitation_probability_max:i*5}))};
const cards=[
 {label:'READWISE',body:'“The art of being wise is the art of knowing what to overlook.”',by:'William James · The Principles of Psychology'},
 {forecast},
 {label:'WORD OF THE DAY',word:'Meander',body:'To follow a winding course, like a river crossing a plain.',by:'Vocabulary · Sample'},
 {label:'ON THIS DAY',body:'July 20, 1969 · Apollo 11 landed on the Moon.',by:'History · Sample'},
 {label:'WIKIPEDIA',body:'An oxbow lake forms when a looping bend in a river becomes separated from the main channel.',by:'Oxbow lake · Sample'}
];
let serial=0,offset=0;
const pick=document.querySelector('#kind');
function draw(show){
 document.querySelector('#cards').setAttribute('aria-pressed',String(show));
 document.querySelector('#empty').setAttribute('aria-pressed',String(!show));
 serial=0;offset=pick.selectedIndex;
 document.querySelectorAll('.frame').forEach(slot=>{
  slot.replaceChildren();
  if(show){
   const host=node('div',slot);host.setAttribute('data-fit','');
   host.style.cssText='position:absolute;inset:0;overflow:hidden';
   attach(slot,host);
  }
 });
}
document.querySelector('#cards').onclick=pick.onchange=()=>draw(true);
document.querySelector('#empty').onclick=()=>draw(false);
draw(true);
</script></body></html>
"""
(root/"demo"/"index.html").write_text(page)
