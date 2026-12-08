// Flight Replay client (external module: strict CSP, no inline script). Server data arrives in <script id="replayBoot" type="application/json">.
const { TRACK, DUR, SHARE } = JSON.parse(document.getElementById('replayBoot').textContent);
const R3D_TIMEOUT_MS = 40000;

function fmt(sec){sec=Math.max(0,Math.round(sec));const m=Math.floor(sec/60),s=sec%60;return String(m).padStart(2,'0')+':'+String(s).padStart(2,'0');}

const playBtn=document.getElementById('playBtn');
const scrub=document.getElementById('scrub');
const speed=document.getElementById('speed');
const timeLabel=document.getElementById('timeLabel');
const hudAlt=document.getElementById('hudAlt');
const hudGs=document.getElementById('hudGs');
const hudClock=document.getElementById('hudClock');

let ctl=null;
(async function(){
  try{
    const canvas=document.getElementById('replay3d');
    const gl=document.createElement('canvas').getContext('webgl');
    if(!gl) throw new Error('no webgl');
    const { mountReplay3d }=await import('/js/cockpit-replay3d.js');
    const handle=mountReplay3d(canvas, TRACK);
    await Promise.race([handle.ready, new Promise((_,rej)=>setTimeout(()=>rej(new Error('3D load timed out')),R3D_TIMEOUT_MS))]);
    ctl=handle.controls;
    canvas.classList.add('on');
    if(handle.photo){const a=document.getElementById('imgAttrib');a.textContent=handle.photo.attribution;a.hidden=false;const tn=document.getElementById('tnLong');if(tn)tn.textContent='Ground: satellite imagery via Cesium ion (free tier, non-commercial) draped on Terrarium elevation.';}
    setTimeout(()=>document.getElementById('replay2d')?.classList.add('gone'),600);
    const vb=document.getElementById('viewBtn'); if(vb&&ctl.view) vb.textContent=ctl.view.toUpperCase();
    ctl.onHud(({altFt,gsKt,hdgDeg,t})=>{
      hudAlt.textContent='ALT '+(altFt!=null?Number(altFt).toLocaleString('en-US'):'—')+' FT';
      hudGs.textContent='GS '+(gsKt!=null?Math.round(gsKt):'—')+' KT · HDG '+(hdgDeg!=null?Math.round(hdgDeg):'—')+'°';
      const d=new Date(t);
      hudClock.textContent=d.toISOString().slice(11,19)+'Z';
    });
    ctl.onTime(({u,playing})=>{
      scrub.value=Math.round(u*1000);
      timeLabel.textContent=fmt(u*DUR)+' / '+fmt(DUR);
      playBtn.textContent=playing?'❚❚':'▶';
    });
  }catch(err){
    console.warn('[replay]',err);
    document.getElementById('hudClock').textContent='2D track view';
    const st=document.getElementById('r3dStatus'); if(st){st.textContent='3D view unavailable ('+(err?.message||'error')+') — showing 2D track';st.classList.add('err');}
  }
})();

document.getElementById('viewBtn')?.addEventListener('click',(ev)=>{ if(!ctl)return; ev.currentTarget.textContent=ctl.toggleView().toUpperCase(); });
playBtn?.addEventListener('click',()=>{ if(!ctl)return; const on=ctl.toggle(); playBtn.textContent=on?'❚❚':'▶'; });
scrub?.addEventListener('input',()=>{ if(!ctl)return; ctl.pause(); ctl.seek((+scrub.value)/1000); playBtn.textContent='▶'; });
speed?.addEventListener('change',()=>ctl?.setSpeed(speed.value));
document.querySelectorAll('.ev').forEach(b=>b.addEventListener('click',()=>{
  if(!ctl)return; ctl.pause(); ctl.seek(+b.dataset.u); playBtn.textContent='▶';
}));

document.getElementById('shareBtn')?.addEventListener('click', async ()=>{
  const card=document.getElementById('debriefCard');
  const rect=card.getBoundingClientRect();
  const c=document.createElement('canvas');
  const scale=2;
  c.width=rect.width*scale; c.height=rect.height*scale;
  const ctx=c.getContext('2d');
  ctx.scale(scale,scale);
  ctx.fillStyle='#0b1220';
  ctx.fillRect(0,0,rect.width,rect.height);
  ctx.strokeStyle='rgba(120,160,255,.35)';
  ctx.strokeRect(0.5,0.5,rect.width-1,rect.height-1);
  ctx.fillStyle='#e6edf7';
  ctx.font='600 12px ui-monospace,monospace';
  ctx.fillText('PILOTLOG · LESSON DEBRIEF',16,28);
  ctx.font='700 16px sans-serif';
  ctx.fillText(SHARE.title,16,54);
  ctx.font='12px ui-monospace,monospace';
  ctx.fillStyle='#7d8aa5';
  ctx.fillText(SHARE.sub+SHARE.sampleTag,16,74);
  ctx.fillStyle='#22d3ee';
  ctx.fillText('Skills: '+SHARE.skills,16,100);
  // draw mini path
  const pts=TRACK.points||[];
  if(pts.length){
    let minLat=Infinity,maxLat=-Infinity,minLon=Infinity,maxLon=-Infinity;
    for(const p of pts){minLat=Math.min(minLat,p.lat);maxLat=Math.max(maxLat,p.lat);minLon=Math.min(minLon,p.lon);maxLon=Math.max(maxLon,p.lon);}
    const x0=16,y0=120,w=rect.width-32,h=90;
    ctx.strokeStyle='#22d3ee'; ctx.lineWidth=2; ctx.beginPath();
    pts.forEach((p,i)=>{
      const x=x0+((p.lon-minLon)/Math.max(1e-9,maxLon-minLon))*w;
      const y=y0+h-((p.lat-minLat)/Math.max(1e-9,maxLat-minLat))*h;
      i?ctx.lineTo(x,y):ctx.moveTo(x,y);
    });
    ctx.stroke();
  }
  ctx.fillStyle='#f472d0';
  ctx.font='700 10px ui-monospace,monospace';
  ctx.fillText(SHARE.foot,16,rect.height-16);
  c.toBlob((blob)=>{
    const a=document.createElement('a');
    a.href=URL.createObjectURL(blob);
    a.download='pilotlog-debrief.png';
    a.click();
    URL.revokeObjectURL(a.href);
  });
});
