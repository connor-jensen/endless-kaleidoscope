"""Writes the page that graphs the runs: every camera's place, speed and push over time, with the faults marked. One file, with nothing to load."""
import json
import math

COLUMNS = ['x', 'y', 'zoom', 'turn']


def rounded(x, digits=6):
    return None if x is None or math.isnan(x) else float(f'{x:.{digits}g}')


def write(path, runs, about, kinds, limits, general):
    data = []
    for run in runs:
        frames, scenes = run.frames, {}
        time, at = [], 0.0
        for f in range(frames):
            at += run.at(f, 0)
            time.append(round(at, 9))
            for slot in (0, 1):
                n = int(run.at(f, 4 + slot))
                if n < 0 or math.isnan(run.at(f, 14 + 4 * slot)):
                    continue
                line = scenes.setdefault(n, {'name': run.scene(n), 'from': f, 'lines': [[], [], [], []]})
                for k in range(4):
                    lines = line['lines'][k]
                    lines += [None] * (f - line['from'] - len(lines))          # where it was out of sight
                    lines.append(rounded(run.at(f, 14 + 4 * slot + k), 10))
        data.append({'title': run.title, 'time': time, 'journey': [round(run.at(f, 2), 5) for f in range(frames)], 'scenes': list(scenes.values()),
                     'speed': [rounded(v, 3) for v in run.of('speed')], 'differs': [rounded(v, 3) for v in run.of('differs')],
                     'faults': [{'what': x['what'], 'frame': x['frame'], 'journey': round(x['journey'], 5), 'change': x['change'], 'words': x['words']} for x in run.faults]})
    page = PAGE.replace('/*DATA*/null', json.dumps({'runs': data, 'limits': limits, 'general': [f'{what}: {words}' for what, words in general]}, separators=(',', ':')).replace('</', '<\\/'))
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(page)


PAGE = r'''<!DOCTYPE html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Camera lines</title>
<style>
:root{--page:#f9f9f9;--surface:#fff;--ink:#191919;--soft:#666;--grid:#e7e7e7;--axis:#c2c2c2;--s0:#257de0;--s1:#f47230;--s2:#00b894;--bad:#dc3c3d}
@media(prefers-color-scheme:dark){:root{--page:#0b0b0b;--surface:#191919;--ink:#efefef;--soft:#9c9c9c;--grid:#303030;--axis:#474747;--s0:#338ced;--s1:#e76624;--s2:#00a888}}
body{margin:0;padding:20px;background:var(--page);color:var(--ink);font:14px/1.45 system-ui,sans-serif}
h1{font-size:18px;margin:0 0 12px}h2{font-size:13px;font-weight:600;margin:0 0 2px}
.row{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;margin-bottom:12px}
select,button{font:inherit;color:inherit;background:var(--surface);border:1px solid var(--axis);border-radius:6px;padding:4px 8px;max-width:100%}
.key{display:inline-flex;gap:6px;align-items:center}.key i{width:14px;height:2px}
.plots{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}.wide{grid-template-columns:repeat(2,minmax(0,1fr));margin-top:10px}
@media(max-width:900px){.plots{grid-template-columns:repeat(2,minmax(0,1fr))}}
.plot{background:var(--surface);border-radius:8px;padding:8px 10px;min-width:0}.plot svg{display:block;width:100%;height:120px;overflow:visible}
.now{color:var(--soft);font-size:12px;min-height:17px;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
text{fill:var(--soft);font-size:10px}ul{list-style:none;padding:0;margin:0 0 14px;max-height:190px;overflow:auto}
li button{text-align:left;width:100%;border:0;background:none;border-radius:0;padding:3px 0;border-bottom:1px solid var(--grid)}li b{color:var(--bad)}small{color:var(--soft)}
</style>
<h1>Every camera's place, speed and push</h1>
<div class="row"><select id="run" aria-label="Run"></select><button id="whole">Whole run</button><small id="span"></small><span id="keys" class="row" style="margin:0"></span><small>Drag across a graph to look closer</small></div>
<ul id="faults"></ul><div class="plots" id="plots"></div><div class="plots wide" id="more"></div><p id="general"></p>
<script>
const DATA=/*DATA*/null, $=(id)=>document.getElementById(id), NS='http://www.w3.org/2000/svg', W=300, H=120;
const NAMES=['Pan across','Pan up','Zoom (logarithm)','Turn (radians)'], ROWS=['',', speed a second',', push a second, a second'];
let run=null, span=[0,1], plots=[];
const el=(name,at,into)=>{const e=document.createElementNS(NS,name);for(const k in at)e.setAttribute(k,at[k]);into?.append(e);return e;};
const slope=(line,from)=>line.map((v,i)=>{const t=run.time,f=from+i;return i&&v!=null&&line[i-1]!=null?(v-line[i-1])/(t[f]-t[f-1]):null;});
function plot(title,lines,into){
  const box=document.createElement('div');box.className='plot';box.innerHTML='<h2></h2><div class="now"></div>';box.firstChild.textContent=title;
  const svg=el('svg',{viewBox:`0 0 ${W} ${H}`,preserveAspectRatio:'none',role:'img','aria-label':title},box);into.append(box);
  const p={title,lines,svg,now:box.children[1]};plots.push(p);
  let from=null;const at=(e)=>{const r=svg.getBoundingClientRect();return Math.max(0,Math.min(1,(e.clientX-r.left)/r.width));};
  svg.onpointerdown=(e)=>{from=at(e);svg.setPointerCapture(e.pointerId);};
  svg.onpointerup=(e)=>{const to=at(e);if(from!=null&&Math.abs(to-from)>0.02){const [a,b]=span,k=[from,to].sort((x,y)=>x-y);span=[a+(b-a)*k[0],a+(b-a)*k[1]];draw();}from=null;};
  svg.onpointermove=(e)=>point(at(e));svg.onpointerleave=()=>point(null);
}
function draw(){
  const t=run.time,a=Math.max(0,t.findIndex((x)=>x>=span[0])),e=t.findIndex((x)=>x>span[1]),b=e<0?t.length-1:e;
  $('span').textContent=`Showing ${span[0].toFixed(1)} to ${span[1].toFixed(1)} s, left to right`;
  for(const p of plots){
    p.svg.replaceChildren();let lo=Infinity,hi=-Infinity;
    for(const l of p.lines)for(let f=Math.max(a,l.from);f<=Math.min(b,l.from+l.v.length-1);f++){const v=l.v[f-l.from];if(v!=null){if(v<lo)lo=v;if(v>hi)hi=v;}}
    if(!(hi>lo)){const m=Number.isFinite(lo)?lo:0;lo=m-1e-3;hi=m+1e-3;}
    const X=(f)=>(t[f]-span[0])/(span[1]-span[0])*W,Y=(v)=>H-14-(v-lo)/(hi-lo)*(H-22);p.X=X;p.Y=Y;
    el('line',{x1:0,x2:W,y1:H-14,y2:H-14,stroke:'var(--axis)','vector-effect':'non-scaling-stroke'},p.svg);
    if(lo<0&&hi>0)el('line',{x1:0,x2:W,y1:Y(0),y2:Y(0),stroke:'var(--grid)','vector-effect':'non-scaling-stroke'},p.svg);
    for(const x of run.faults)if(x.frame>=a&&x.frame<=b)el('line',{x1:X(x.frame),x2:X(x.frame),y1:0,y2:H-14,stroke:'var(--bad)','stroke-width':1.5,'stroke-dasharray':'3 3','vector-effect':'non-scaling-stroke'},p.svg);
    p.lines.forEach((l)=>{
      // as many points as there are pixels for, but always the least and the most of what each of them stands for
      const step=Math.max(1,Math.floor((b-a)/900));let d='',pen=false;
      for(let f=Math.max(a,l.from);f<=Math.min(b,l.from+l.v.length-1);f+=step){
        let least=null,most=null;for(let g=f;g<Math.min(f+step,l.from+l.v.length);g++){const v=l.v[g-l.from];if(v==null)continue;if(least==null||v<l.v[least-l.from])least=g;if(most==null||v>l.v[most-l.from])most=g;}
        if(least==null){pen=false;continue;}
        for(const g of least===most?[least]:[Math.min(least,most),Math.max(least,most)]){d+=(pen?'L':'M')+X(g).toFixed(2)+' '+Y(l.v[g-l.from]).toFixed(2);pen=true;}
      }
      el('path',{d,fill:'none',stroke:l.colour,'stroke-width':2,'stroke-linejoin':'round','vector-effect':'non-scaling-stroke'},p.svg);
    });
    p.range=`${short(lo)} to ${short(hi)}`;p.now.textContent=p.range;p.cross=el('line',{y1:0,y2:H-14,stroke:'var(--soft)','vector-effect':'non-scaling-stroke',visibility:'hidden'},p.svg);
  }
}
const short=(v)=>v==null?'–':Math.abs(v)>=100?v.toFixed(0):String(+v.toPrecision(3));
function point(share){
  if(share==null){for(const p of plots){p.cross.setAttribute('visibility','hidden');p.now.textContent=p.range;}return;}
  const want=span[0]+(span[1]-span[0])*share;let f=run.time.findIndex((x)=>x>=want);if(f<0)f=run.time.length-1;
  for(const p of plots){p.cross.setAttribute('visibility','visible');p.cross.setAttribute('x1',p.X(f));p.cross.setAttribute('x2',p.X(f));
    p.now.textContent=`${run.time[f].toFixed(2)} s, ?journey=${run.journey[f]}: `+p.lines.map((l)=>f>=l.from&&f<l.from+l.v.length?short(l.v[f-l.from]):null).filter((v)=>v!=null).join(' and ');}
}
function show(i){
  run=DATA.runs[i];span=[0,run.time[run.time.length-1]];plots=[];$('plots').replaceChildren();$('more').replaceChildren();
  const colour=(k)=>`var(--s${k%3})`;
  $('keys').replaceChildren(...run.scenes.map((s,k)=>{const e=document.createElement('span');e.className='key';e.innerHTML=`<i style="background:${colour(k)}"></i>`;e.append(s.name);return e;}));
  for(let r=0;r<3;r++)NAMES.forEach((name,c)=>plot(name+ROWS[r],run.scenes.map((s,k)=>{let v=s.lines[c];for(let q=0;q<r;q++)v=slope(v,s.from);return {from:s.from,v,colour:colour(k)};}),$('plots')));
  plot('Speed on screen, for the fastest twentieth of it (half-screens a second)',[{from:0,v:run.speed,colour:'var(--s0)'}],$('more'));
  plot('How much the picture changes in a frame (of 255)',[{from:0,v:run.differs,colour:'var(--s0)'}],$('more'));
  $('faults').replaceChildren(...run.faults.map((x)=>{const li=document.createElement('li'),b=document.createElement('button');b.innerHTML='<b></b> <span></span><br><small></small>';
    b.children[0].textContent='✕ '+x.what;b.children[1].textContent=`?journey=${x.journey}  ${x.change}`;b.lastChild.textContent=x.words.join('; ');b.onclick=()=>{const t=run.time[x.frame];span=[Math.max(0,t-0.6),t+0.6];draw();};li.append(b);return li;}));
  if(!run.faults.length){const li=document.createElement('li');li.textContent='No faults in this run';$('faults').append(li);}
  draw();
}
DATA.runs.forEach((r,i)=>$('run').add(new Option(`${r.title}: ${r.faults.length?r.faults.length+(r.faults.length>1?' faults':' fault'):'no faults'}`,i)));
$('run').onchange=()=>show(+$('run').value);$('whole').onclick=()=>{span=[0,run.time[run.time.length-1]];draw();};
$('general').textContent=DATA.general.join(' ');if(DATA.runs.length)show(0);
</script></html>
'''
