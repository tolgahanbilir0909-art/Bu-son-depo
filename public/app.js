

const $ = id => document.getElementById(id);

const today = new Date();

$("date").value = new Date(
  today.getTime() - today.getTimezoneOffset() * 60000
).toISOString().slice(0, 10);

let manual = [];

// API bağlantı kontrolü
async function status() {
  try {
    const r = await fetch("/api/status");
    const d = await r.json();

    $("status").textContent = d.configured
      ? "API bağlantısı hazır"
      : "API anahtarı bekleniyor";

  } catch {
    $("status").textContent = "Sunucu bağlantısı yok";
  }
}

// Maçları ekrana yazdır
function showFixtures(items) {
  const container = $("fixtures");
  container.innerHTML = "";

  if (!Array.isArray(items) || !items.length) {
    container.textContent = "Bu tarihte maç bulunamadı.";
    return;
  }

  items.forEach(x => {
    const fixture = x.fixture || x.maç || {};
    const teams = x.teams || x.takımlar || {};
    const home = teams.home || teams.ev || {};
    const away = teams.away || teams.deplasman || {};
    const league = x.league || x.lig || {};
    const status = fixture.status || fixture.durum || {};

    const homeName = home.name || home.isim || "Ev sahibi";
    const awayName = away.name || away.isim || "Deplasman";
    const leagueName = league.name || league.isim || "Lig";
    const date = fixture.date || fixture.tarih;

    const el = document.createElement("div");
    el.className = "fixture";

    const title = document.createElement("strong");
    title.textContent = `${homeName} – ${awayName}`;

    const info = document.createElement("small");
    info.textContent =
      `${leagueName} · ${
        date ? new Date(date).toLocaleString("tr-TR") : ""
      } · ${status.short || status.kısa || ""}`;

    el.append(title, info);
    container.appendChild(el);
  });
}

// API'den maçları getir
$("load").addEventListener("click", async () => {
  const date = $("date").value;

  $("message").textContent = "Maçlar getiriliyor...";

  try {
    const r = await fetch(
      `/api/fixtures?date=${encodeURIComponent(date)}`
    );

    const d = await r.json();

    if (!r.ok) {
      throw new Error(d.error || "Veri alınamadı");
    }

    const matches =
      d.results || d.sonuçlar || d.data || [];

    showFixtures(matches);

    $("message").textContent =
      `${matches.length} maç bulundu.`;

  } catch (e) {
    $("message").textContent = "Hata: " + e.message;
  }
});

// Manuel maç ekleme
$("manual").addEventListener("submit", e => {
  e.preventDefault();

  manual.unshift({
    home: $("home").value,
    away: $("away").value,
    o1: $("odds1").value,
    o2: $("odds2").value,
    score: Number($("score").value),
    note: $("note").value
  });

  renderManual();

  e.target.reset();
  $("score").value = 0;
});

// Manuel maçları göster
function renderManual() {
  $("manual-list").innerHTML = "";

  manual.forEach(m => {
    const el = document.createElement("div");
    el.className = "fixture";

    const safe = s => String(s || "").replace(
      /[&<>"']/g,
      c => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      }[c])
    );

    el.innerHTML = `
      <strong>${safe(m.home)} – ${safe(m.away)}</strong>
      <small>
        1Y KG: ${safe(m.o1 || "—")} ·
        2Y KG: ${safe(m.o2 || "—")} ·
        Puan: ${m.score}/100
      </small>
      <p>${safe(m.note)}</p>
    `;

    $("manual-list").appendChild(el);
  });
}

// Başlangıç işlemleri
status();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}
