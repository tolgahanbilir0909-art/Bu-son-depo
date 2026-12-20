const $=id=>document.getElementById(id);
const today=new Date(); $("date").value=new Date(today.getTime()-today.getTimezoneOffset()*60000).toISOString().slice(0,10);
let manual=[];
async function status(){try{const r=await fetch('/api/status');const d=await r.json();$('status').textContent=d.configured?'API anahtarı tanımlı':'API anahtarı bekleniyor';}catch{$('status').textContent='Sunucu bağlantısı yok';}}

function showFixtures(items) {
  const container = $('fixtures');
  container.innerHTML = '';

  if (!Array.isArray(items) || !items.length) {
    container.textContent = 'Bu tarihte maç bulunamadı.';
    return;
  }

  items.forEach(x => {
    const fixture = x.fixture || x.maç || x.fikstür || {};
    const teams = x.teams || x.takımlar || {};
    const home = teams.home || teams.ev || teams['ev sahibi'] || {};
    const away = teams.away || teams.deplasman || {};
    const league = x.league || x.lig || {};
    const status = fixture.status || fixture.durum || {};

    const homeName = home.name || home.isim || home.adı || 'Ev sahibi';
    const awayName = away.name || away.isim || away.adı || 'Deplasman';
    const leagueName = league.name || league.isim || league.adı || 'Lig';
    const date = fixture.date || fixture.tarih;

    const el = document.createElement('div');
    el.className = 'fixture';

    const title = document.createElement('strong');
    title.textContent = `${homeName} – ${awayName}`;

    const info = document.createElement('small');
    info.textContent =
      `${leagueName} · ${
        date ? new Date(date).toLocaleString('tr-TR') : ''
      }`;

    el.append(title, info);
    container.appendChild(el);
  });
}
