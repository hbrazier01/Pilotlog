// Cockpit dashboard client (external module: strict CSP, no inline script). Server data arrives in <script id="cockpitBoot" type="application/json">.
const { ORIGIN, AIRCRAFT_TYPE, GATE_STATE, BRIEF_TEXT } = JSON.parse(document.getElementById('cockpitBoot').textContent);

(function(){
  const el=document.querySelector('.g-pct'),to=+el.dataset.count,t0=performance.now()+200,d=1400;
  if(matchMedia('(prefers-reduced-motion: reduce)').matches){el.firstChild.nodeValue=to;return}
  (function f(t){const k=Math.max(0,Math.min(1,(t-t0)/d)),e=1-Math.pow(1-k,3);el.firstChild.nodeValue=Math.round(to*e);if(k<1)requestAnimationFrame(f)})(t0);
})();
(function(){
  const c=document.getElementById('clock');
  const u=document.getElementById('utcClock');
  function tick(){
    const n=new Date();
    try{ if(c){const parts=new Intl.DateTimeFormat('en-US',{timeZone:c.dataset.tz||undefined,hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false,timeZoneName:'short'}).formatToParts(n);const g=(t)=>(parts.find(p=>p.type===t)||{}).value||'';c.textContent=g('hour')+':'+g('minute')+':'+g('second')+' '+g('timeZoneName');} }
    catch{ if(c) c.textContent=n.toISOString().slice(11,19)+' Z'; }
    if(u) u.textContent=n.toISOString().slice(11,16)+'Z';
  }
  tick();setInterval(tick,1000);
})();

document.getElementById('wxRefresh')?.addEventListener('click',()=>{
  const q=new URLSearchParams(location.search); q.set('refresh','1');
  location.search=q.toString();
});
document.getElementById('briefRefresh')?.addEventListener('click',()=>location.reload());

(function(){
  const btn=document.getElementById('voiceBtn');
  const wave=document.getElementById('voiceWave');
  if(!btn || !('speechSynthesis' in window) || !window.SpeechSynthesisUtterance) return;
  btn.hidden=false;
  let speaking=false;
  function setTalk(on){
    speaking=on; btn.classList.toggle('talk',on); wave.classList.toggle('on',on);
  }
  btn.addEventListener('click',()=>{
    if(speaking){ speechSynthesis.cancel(); setTalk(false); return; }
    const u=new SpeechSynthesisUtterance(BRIEF_TEXT);
    u.rate=1; u.pitch=1;
    u.onend=u.onerror=()=>setTalk(false);
    setTalk(true); speechSynthesis.cancel(); speechSynthesis.speak(u);
  });
})();

// Illustrated journey is the default and stays visible. 3D terrain is opt-in only (no auto-swap).
(function(){
  const hero=document.getElementById('hero');
  const canvas=document.getElementById('synth3d');
  const hud=document.getElementById('hud3d');
  const load=document.getElementById('heroLoad');
  const bJ=document.getElementById('viewJourney');
  const b3=document.getElementById('view3d');
  if(!hero||!canvas||!bJ||!b3) return;
  // The 3D scene is mounted once on first opt-in and kept (paused while hidden) for later toggles.
  let handle=null, mounted=false, token=0;
  function press(view){ bJ.setAttribute('aria-pressed', String(view==='journey')); b3.setAttribute('aria-pressed', String(view==='3d')); }
  function showJourney(note){
    token++;
    hero.dataset.view='journey';
    canvas.classList.remove('on'); canvas.hidden=true; if(hud) hud.hidden=true;
    if(load){ load.hidden=!note; load.textContent=note||''; if(note) setTimeout(()=>{ load.hidden=true; },1800); }
    press('journey');
  }
  async function show3d(){
    if(hero.dataset.view==='3d') return;
    const my=++token;
    hero.dataset.view='3d'; press('3d');
    canvas.hidden=false;
    if(mounted){ canvas.classList.add('on'); hero.classList.add('webgl-on'); if(hud) hud.hidden=false; return; }
    if(load){ load.textContent='PREPARING 3D VIEW…'; load.hidden=false; }
    try{
      const t=document.createElement('canvas');
      const gl=t.getContext('webgl')||t.getContext('experimental-webgl');
      if(!gl) throw new Error('no webgl');
      const { mountSynth3d }=await import('/js/cockpit-synth3d.js');
      if(my!==token) return;
      handle=handle||mountSynth3d(canvas, GATE_STATE, ORIGIN, AIRCRAFT_TYPE);
      await handle.ready;
      mounted=true;
      if(my!==token) return;
      canvas.classList.add('on'); hero.classList.add('webgl-on'); if(hud) hud.hidden=false;
      if(load) load.hidden=true;
    }catch(err){
      console.warn('[cockpit] 3D view unavailable:', err);
      handle=null;
      if(my===token) showJourney('3D VIEW UNAVAILABLE');
    }
  }
  bJ.addEventListener('click',()=>showJourney());
  b3.addEventListener('click',()=>{ show3d(); });
})();
