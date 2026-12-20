
const $ = id => document.getElementById(id);

const today = new Date();

$("date").value = new Date(
  today.getTime() - today.getTimezoneOffset() * 60000
).toISOString().slice(0, 10);

let manual = [];
const historyCache = new Map();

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

// Güvenli metin
function safe(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    c => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[c])
  );
}

// Takım ID bul
function getTeamId(team, fixture, item, side) {
  return (
    team?.id ||
    team?.teamId ||
    (side === "home"
      ? item.homeTeamId || item.home_team_id ||
        item.homeTeam?.id || fixture.homeTeamId
      : item.awayTeamId || item.away_team_id ||
        item.awayTeam?.id || fixture.awayTeamId)
  );
}

// Takımın geçmiş maçlarını getir
async function getTeamHistory(teamId) {
  if (!teamId) {
    throw new Error("Takım ID bilgisi bulunamadı.");
  }

  if (historyCache.has(teamId)) {
    return historyCache.get(teamId);
  }

  const promise = fetch(
    `/api/team-last-matches?teamId=${encodeURIComponent(teamId)}`
  ).then(async r => {
    const d = await r.json();

    if (!r.ok) {
      throw new Error(d.error || "Takım geçmişi alınamadı.");
    }

    return d.data || d.results || [];
  });

  historyCache.set(teamId, promise);

  try {
    return await promise;
  } catch (e) {
    historyCache.delete(teamId);
    throw e;
  }
}

// Skorları sayıya dönüştür
function numberValue(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

// Maçın devre skorlarını oku
function readScores(m) {
  const homeHT = numberValue(
    m.homeTeamHalftimeScore ??
    m.home_team_halftime_score ??
    m.homeHalftimeScore
  );

  const awayHT = numberValue(
    m.awayTeamHalftimeScore ??
    m.away_team_halftime_score ??
    m.awayHalftimeScore
  );

  const homeFT = numberValue(
    m.homeTeamScore ??
    m.home_team_score ??
    m.homeScore
  );

  const awayFT = numberValue(
    m.awayTeamScore ??
    m.away_team_score ??
    m.awayScore
  );

  if (
    homeHT === null ||
    awayHT === null ||
    homeFT === null ||
    awayFT === null
  ) {
    return null;
  }

  if (
    homeFT < homeHT ||
    awayFT < awayHT
  ) {
    return null;
  }

  return {
    firstHalfKG: homeHT > 0 && awayHT > 0,

    secondHalfKG:
      (homeFT - homeHT) > 0 &&
      (awayFT - awayHT) > 0
  };
}

// Takımın son 10 geçerli maçını hesapla
function calculateTeamHistory(matches) {
  const valid = matches
    .map(m => {
      const scores = readScores(m);
      return scores ? { ...m, ...scores } : null;
    })
    .filter(Boolean)
    .slice(0, 10);

  const count = valid.length;

  if (!count) {
    return {
      count: 0,
      firstHalf: null,
      secondHalf: null
    };
  }

  const first = valid.filter(m => m.firstHalfKG).length;
  const second = valid.filter(m => m.secondHalfKG).length;

  return {
    count,
    firstHalf: Math.round(first / count * 100),
    secondHalf: Math.round(second / count * 100)
  };
}

// İki takımın geçmiş verilerini karşılaştır
async function analyzeMatch(homeId, awayId, panel) {
  panel.textContent = "Takımların geçmiş maçları inceleniyor...";

  try {
    const [homeMatches, awayMatches] = await Promise.all([
      getTeamHistory(homeId),
      getTeamHistory(awayId)
    ]);

    const home = calculateTeamHistory(homeMatches);
    const away = calculateTeamHistory(awayMatches);

    if (!home.count || !away.count) {
      panel.textContent =
        "Yeterli devre skoru verisi bulunamadı. Analiz yapılamadı.";
      return;
    }

    const firstHalf = Math.round(
      (home.firstHalf + away.firstHalf) / 2
    );

    const secondHalf = Math.round(
      (home.secondHalf + away.secondHalf) / 2
    );

    const score = Math.round(
      (firstHalf + secondHalf) / 2
    );

    panel.innerHTML = `
      <strong>Geçmiş Performans Analizi</strong>

      <p>
        <b>İlk yarı KG göstergesi:</b>
        %${firstHalf}
      </p>

      <p>
        <b>İkinci yarı KG göstergesi:</b>
        %${secondHalf}
      </p>

      <p>
        <b>Ev sahibi geçmiş verisi:</b>
        ${home.count} geçerli maç
      </p>

      <p>
        <b>Deplasman geçmiş verisi:</b>
        ${away.count} geçerli maç
      </p>

      <p>
        <b>Genel geçmiş performans puanı:</b>
        ${score}/100
      </p>

      <p>
        <b>Veri durumu:</b>
        ${home.count + away.count} geçerli takım-maçı kaydı
      </p>

      <strong>
        ${score >= 65
          ? "65+ inceleme listesine uygun"
          : "65 puan altı"}
      </strong>

      <small>
        Bu değerler geçmiş maçlardan hesaplanmıştır.
        Kesin maç tahmini veya kazanma olasılığı değildir.
      </small>
    `;

  } catch (e) {
    panel.textContent = "Analiz hatası: " + e.message;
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
    const matchStatus = fixture.status || fixture.durum || {};

    const homeName = home.name || home.isim || "Ev sahibi";
    const awayName = away.name || away.isim || "Deplasman";

    const leagueName = league.name || league.isim || "Lig";
    const date = fixture.date || fixture.tarih;

    const homeId = getTeamId(home, fixture, x, "home");
    const awayId = getTeamId(away, fixture, x, "away");

    const el = document.createElement("div");
    el.className = "fixture";

    const title = document.createElement("strong");
    title.textContent = `${homeName} – ${awayName}`;

    const info = document.createElement("small");
    info.textContent =
      `${leagueName} · ${
        date ? new Date(date).toLocaleString("tr-TR") : ""
      } · ${matchStatus.short || matchStatus.kısa || ""}`;

    const analyzeButton = document.createElement("button");
    analyzeButton.textContent = "Analiz Et";

    const panel = document.createElement("div");
    panel.className = "analysis-result";

    analyzeButton.addEventListener("click", async () => {
      analyzeButton.disabled = true;
      analyzeButton.textContent = "İnceleniyor...";

      await analyzeMatch(homeId, awayId, panel);

      analyzeButton.disabled = false;
      analyzeButton.textContent = "Tekrar Analiz Et";
    });

    el.append(title, info, analyzeButton, panel);
    container.appendChild(el);
  });
}

// API'den maçları getir
$("load").addEventListener("click", async () => {
  const date = $("date").value;

  $("message").textContent = "Maçlar getiriliyor...";

  historyCache.clear();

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
      `${matches.length} maç bulundu. Analiz etmek istediğin maça bas.`;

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
