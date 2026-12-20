const $=id=>document.getElementById(id);
const today=new Date(); $("date").value=new Date(today.getTime()-today.getTimezoneOffset()*60000).toISOString().slice(0,10);
let manual=[];
async function status(){try{const r=await fetch('/api/status');const d=await r.json();$('status').textContent=d.configured?'API anahtarı tanımlı':'API anahtarı bekleniyor';}catch{$('status').textContent='Sunucu bağlantısı yok';}}
function showFixtures(items){$('fixtures').innerHTML='';if(!items.length){$('fixtures').textContent='Bu tarih için maç bulunamadı veya API veri döndürmedi.';return;}items.forEach(x=>{const el=document.createElement('div');el.className='fixture';const h=x.teams?.home?.name||'Ev sahibi';const a=x.teams?.away?.name||'Deplasman';el.innerHTML=`<strong>${h} – ${a}</strong><small>${x.league?.name||''} · ${x.fixture?.date?new Date(x.fixture.date).toLocaleString('tr-TR'):''} · ${x.fixture?.status?.short||''}</small>`;$('fixtures').appendChild(el);});}
$('load').addEventListener('click',async()=>{const date=$('date').value;$('message').textContent='Maçlar getiriliyor…';try{const r=await fetch(`/api/fixtures?date=${encodeURIComponent(date)}`);const d=await r.json();if(!r.ok)throw new Error(d.error||'Veri alınamadı');showFixtures(d.results);$('message').textContent=`${d.count} maç bulundu.`;}catch(e){$('message').textContent=e.message;}});
$('manual').addEventListener('submit',e=>{e.preventDefault();manual.unshift({home:$('home').value,away:$('away').value,o1:$('odds1').value,o2:$('odds2').value,score:Number($('score').value),note:$('note').value});renderManual();e.target.reset();$('score').value=0;});
function renderManual(){$('manual-list').innerHTML='';manual.forEach(m=>{const el=document.createElement('div');el.className='fixture';const safe=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));el.innerHTML=`<strong>${safe(m.home)} – ${safe(m.away)}</strong><small>1Y KG: ${safe(m.o1||'—')} · 2Y KG: ${safe(m.o2||'—')} · Puan: ${m.score}/100</small><p>${safe(m.note)}</p>`;$('manual-list').appendChild(el);});}
$('load').addEventListener('click',()=>{
  alert('Buton çalışıyor!');
});
status();
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
