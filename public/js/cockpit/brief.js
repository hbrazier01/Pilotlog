// Pre-Lesson Brief client: packed-checklist memory + last lesson (localStorage). External file (strict CSP: no inline script).
(function(){var day=new Date().toISOString().slice(0,10),K='pl.brief.bring.'+day,prog=document.getElementById('bringProg');
var s={};try{s=JSON.parse(localStorage.getItem(K)||'{}')}catch(e){}
var boxes=[].slice.call(document.querySelectorAll('[data-bring]'));
function upd(){var n=boxes.filter(function(b){return b.checked}).length;prog.textContent=n+'/'+boxes.length+' PACKED';}
boxes.forEach(function(b){b.checked=!!s[b.dataset.bring];b.addEventListener('change',function(){s[b.dataset.bring]=b.checked;try{localStorage.setItem(K,JSON.stringify(s))}catch(e){}upd();});});upd();
var f=document.getElementById('tuneForm');if(f)f.addEventListener('submit',function(){try{localStorage.setItem('pl.brief.lesson',f.lesson.value)}catch(e){}});
})();
