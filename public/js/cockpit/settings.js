// Settings page client: saves via PUT /api/cockpit/settings. External file (strict CSP: no inline script).
(function(){
const f=document.getElementById('settingsForm'),prov=document.getElementById('provider'),url=document.getElementById('url');
const uw=document.getElementById('urlWrap'),lw=document.getElementById('labelWrap'),pv=document.getElementById('pv'),msg=document.getElementById('msg');
function sync(){const v=prov.value;uw.hidden=v==='none';lw.hidden=v!=='other';
 const o=prov.selectedOptions[0];url.placeholder=o.dataset.hint||'https://';
 const name=v==='other'?(f.label.value||'scheduler'):o.textContent;
 pv.textContent=v==='none'?'⚙ Set up scheduling':'📅 Book on '+name;pv.classList.toggle('ghost',v==='none');}
prov.addEventListener('change',sync);f.label.addEventListener('input',sync);sync();
f.addEventListener('submit',async(e)=>{e.preventDefault();msg.className='mono';msg.textContent='Saving…';
 const v=prov.value;
 if(v!=='none'&&!/^https:\/\//i.test(url.value.trim())){msg.className='mono err';msg.textContent='Booking link must start with https://';url.focus();return;}
 const n=(k)=>f[k].value===''?undefined:Number(f[k].value);
 const body={scheduling:{provider:v,url:url.value.trim(),label:f.label.value},homeAirport:f.homeAirport.value.trim().toUpperCase(),alternateAirport:f.alternateAirport.value.trim().toUpperCase(),
  timeZone:f.timeZone.value,instructorName:f.instructorName.value,aircraftType:f.aircraftType.value,aircraftLabel:f.aircraftLabel.value,tailNumber:f.tailNumber.value.trim().toUpperCase(),towerName:f.towerName.value,runways:f.runways.value,
  limits:{maxCrosswindKt:n('maxCrosswindKt'),maxGustKt:n('maxGustKt'),maxWindKt:n('maxWindKt'),minCeilingFt:n('minCeilingFt'),minVisibilitySm:n('minVisibilitySm')},
  rates:{aircraftRate:n('aircraftRate'),instructorRate:n('instructorRate')}};
 try{const r=await fetch('/api/cockpit/settings',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const j=await r.json();if(!r.ok)throw new Error(j.error||('HTTP '+r.status));msg.className='mono ok';msg.textContent='Saved ✓';}
 catch(err){msg.className='mono err';msg.textContent=String(err.message||err);}
});
})();
