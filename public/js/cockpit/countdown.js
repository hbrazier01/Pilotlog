// Checkride Countdown client: PUT /api/cockpit/countdown (same-origin, session cookie), then reload. Student id never sent.
// External file (strict CSP: no inline script). Only loaded when the page is editable (signed in).
(function(){var root=document.getElementById('cd');if(!root||root.dataset.editable!=='1')return;
var msg=document.getElementById('cd-msg');
function save(patch){msg.textContent='Saving…';fetch('/api/cockpit/countdown',{method:'PUT',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify(patch)})
.then(function(r){return r.json().catch(function(){return{};}).then(function(j){if(!r.ok)throw new Error(j.error||('HTTP '+r.status));location.reload();});})
.catch(function(e){msg.textContent='Not saved: '+e.message;});}
function today(){var d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
root.querySelectorAll('[data-stage]').forEach(function(b){b.addEventListener('click',function(){var done=b.dataset.done!=='true';var p={};p[b.dataset.stage]={done:done,date:done?today():null};save({stageChecks:p});});});
root.querySelectorAll('[data-manual]').forEach(function(c){c.addEventListener('change',function(){var p={};p[c.dataset.manual]=c.checked;save({manual:p});});});
var f=document.getElementById('cd-dates');if(f)f.addEventListener('submit',function(e){e.preventDefault();save({targetFinish:f.targetFinish.value||null,writtenExpires:f.writtenExpires.value||null,writtenExpiresExact:f.writtenExpiresExact.checked});});})();
