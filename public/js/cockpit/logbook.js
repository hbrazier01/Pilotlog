// Logbook page client (external module: strict CSP, no inline script). Only loaded for a signed-in / non-demo logbook.
document.getElementById('addEntry')?.addEventListener('submit',async(ev)=>{
  ev.preventDefault();
  const fd=new FormData(ev.target); const body=Object.fromEntries(fd.entries());
  ['totalTime','dual','solo','night','xc'].forEach(k=>{if(body[k]==='') delete body[k]; else body[k]=Number(body[k]);});
  const r=await fetch('/api/cockpit/entries',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const j=await r.json().catch(()=>({}));
  const m=document.getElementById('saveMsg');
  if(!r.ok){m.textContent=j.error||'Save failed';return;}
  m.textContent='Saved'; location.reload();
});
document.querySelectorAll('[data-del]').forEach(b=>b.addEventListener('click',async()=>{
  if(!confirm('Delete this flight?'))return;
  const r=await fetch('/api/cockpit/entries/'+encodeURIComponent(b.dataset.del),{method:'DELETE'});
  if(r.ok) location.reload(); else alert('Delete failed');
}));
