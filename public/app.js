
const $ = id => document.getElementById(id);

const today = new Date();

$("date").value = new Date(
  today.getTime() - today.getTimezoneOffset() * 60000
).toISOString().slice(0, 10);

let manual = [];
const historyCache = new Map();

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

function getTeamId(team, fixture, item, side) {
  return (
    team?.id ||
    team?.teamId ||
    (side === "home"
      ? item.homeTeamId ||
        item.home_team_id ||
        item.homeTeam?.id ||
        fixture.homeTeamId
      : item.awayTeamId ||
        item.away_team_id ||
        item.awayTeam?.id ||
        fixture.awayTeamId)
  );
}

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

function numberValue(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

// Maç skorlarını oku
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
    awayFT === null ||
    homeFT < homeHT ||
    awayFT < awayHT
  ) {
    return null;
  }

  return {
    homeHT,
    awayHT,
    homeFT,
    awayFT,

    homeSecond: homeFT - homeHT,
    awaySecond: awayFT - awayHT,

    firstHalfKG: homeHT > 0 && awayHT > 0,

    secondHalfKG:
      (homeFT - homeHT) > 0 &&
      (awayFT - awayHT) > 0
  };
}

// Takımın son maçlarını analiz et
function calculateTeamHistory(matches, venue, teamName) {
  const normalize = value =>
    String(value || "").trim().toLowerCase();

  const target = normalize(teamName);

  const filtered = matches.filter(m => {
    const home = normalize(m.homeTeamName);
    const away = normalize(m.awayTeamName);

    if (venue === "home") return home === target;
    if (venue === "away") return away === target;

    return home === target || away === target;
  });

  const valid = filtered
    .map(m => {
      const scores = readScores(m);

      if (!scores) return null;

      const isHome =
        normalize(m.homeTeamName) === target;

      const scored = isHome
        ? scores.homeFT
        : scores.awayFT;

      const conceded = isHome
        ? scores.awayFT
        : scores.homeFT;

      const firstScored = isHome
        ? scores.homeHT
        : scores.awayHT;

      const firstConceded = isHome
        ? scores.awayHT
        : scores.homeHT;

      const secondScored = isHome
        ? scores.homeSecond
        : scores.awaySecond;

      const secondConceded = isHome
        ? scores.awaySecond
        : scores.homeSecond;

      return {
        ...scores,
        scored,
        conceded,
        firstScored,
        firstConceded,
        secondScored,
        secondConceded
      };
    })
    .filter(Boolean)
    .slice(0, 10);

  const count = valid.length;

  if (!count) {
    return {
      count: 0,
      firstHalf: null,
      secondHalf: null,
      goalsFor: null,
      goalsAgainst: null,
      firstGoalsFor: null,
      firstGoalsAgainst: null,
      secondGoalsFor: null,
      secondGoalsAgainst: null
    };
  }

  const sum = key =>
    valid.reduce((total, m) => total + m[key], 0);

  const percentage = key =>
    Math.round(
      valid.filter(m => m[key]).length / count * 100
    );

  const average = key =>
    Number((sum(key) / count).toFixed(2));

  return {
    count,

    firstHalf: percentage("firstHalfKG"),
    secondHalf: percentage("secondHalfKG"),

    goalsFor: average("scored"),
    goalsAgainst: average("conceded"),

    firstGoalsFor: average("firstScored"),
    firstGoalsAgainst: average("firstConceded"),

    secondGoalsFor: average("secondScored"),
    secondGoalsAgainst: average("secondConceded")
  };
}

// İki takımın karşılaştırmalı analizi
async function analyzeMatch(
  homeId,
  awayId,
  panel,
  homeName,
  awayName
) {
  panel.textContent = "Detaylı analiz yapılıyor...";

  try {
    const [homeMatches, awayMatches] = await Promise.all([
      getTeamHistory(homeId),
      getTeamHistory(awayId)
    ]);

    const home = calculateTeamHistory(
      homeMatches,
      "home",
      homeName
    );

    const away = calculateTeamHistory(
      awayMatches,
      "away",
      awayName
    );

    if (!home.count || !away.count) {
      panel.textContent =
        "İç saha veya deplasman için yeterli geçmiş maç verisi bulunamadı.";
      return;
    }

    // KG geçmiş performans göstergeleri
    const firstHalf = Math.round(
      (home.firstHalf + away.firstHalf) / 2
    );

    const secondHalf = Math.round(
      (home.secondHalf + away.secondHalf) / 2
    );

    // Hücum ve savunma göstergeleri
    const attack = Math.round(
      Math.min(
        100,
        ((home.goalsFor + away.goalsFor) / 2) * 40
      )
    );

    const defense = Math.round(
      Math.min(
        100,
        ((home.goalsAgainst + away.goalsAgainst) / 2) * 40
      )
    );

    // Geçmiş performans bileşimi
    const score = Math.round(
      firstHalf * 0.35 +
      secondHalf * 0.35 +
      attack * 0.15 +
      defense * 0.15
    );

    const total = home.count + away.count;

    const confidence =
      total >= 16 ? "Yüksek veri kapsamı" :
      total >= 10 ? "Orta veri kapsamı" :
      "Düşük veri kapsamı";

    panel.innerHTML = `
      <h3>DETAYLI MAÇ ANALİZİ</h3>

      <h4>${safe(homeName)} - İç Saha</h4>

      <p>İncelenen maç: ${home.count}</p>
      <p>Maç başına atılan gol: ${home.goalsFor}</p>
      <p>Maç başına yenilen gol: ${home.goalsAgainst}</p>
      <p>İlk yarı atılan gol: ${home.firstGoalsFor}</p>
      <p>İlk yarı yenilen gol: ${home.firstGoalsAgainst}</p>
      <p>İkinci yarı atılan gol: ${home.secondGoalsFor}</p>
      <p>İkinci yarı yenilen gol: ${home.secondGoalsAgainst}</p>
      <p>İlk yarı KG geçmişi: %${home.firstHalf}</p>
      <p>İkinci yarı KG geçmişi: %${home.secondHalf}</p>

      <hr>

      <h4>${safe(awayName)} - Deplasman</h4>

      <p>İncelenen maç: ${away.count}</p>
      <p>Maç başına atılan gol: ${away.goalsFor}</p>
      <p>Maç başına yenilen gol: ${away.goalsAgainst}</p>
      <p>İlk yarı atılan gol: ${away.firstGoalsFor}</p>
      <p>İlk yarı yenilen gol: ${away.firstGoalsAgainst}</p>
      <p>İkinci yarı atılan gol: ${away.secondGoalsFor}</p>
      <p>İkinci yarı yenilen gol: ${away.secondGoalsAgainst}</p>
      <p>İlk yarı KG geçmişi: %${away.firstHalf}</p>
      <p>İkinci yarı KG geçmişi: %${away.secondHalf}</p>

      <hr>

      <h3>ORTAK GÖSTERGELER</h3>

      <p>İlk yarı KG: %${firstHalf}</p>
      <p>İkinci yarı KG: %${secondHalf}</p>
      <p>Hücum göstergesi: ${attack}/100</p>
      <p>Savunma göstergesi: ${defense}/100</p>

      <h2>Genel Performans: ${score}/100</h2>

      <p>Veri kapsamı: ${total} geçerli takım-maçı kaydı</p>

      <p>Veri durumu: ${confidence}</p>

      <strong>
        ${score >= 65
          ? "65+ inceleme listesine uygun"
          : "65 puan altında"}
      </strong>

      <p>
        Rakip gücü: Henüz hesaplanmadı.
        Lig sıralaması verisi gerekli.
      </p>

      <small>
        Bu puan geçmiş performans göstergesidir.
        Gerçek kazanma olasılığı veya kesin tahmin değildir.
        Eksik devre skorlu maçlar hesaba katılmamıştır.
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
    analyzeButton.textContent = "Detaylı Analiz Et";

    const panel = document.createElement("div");
    panel.className = "analysis-result";

    analyzeButton.addEventListener("click", async () => {
      analyzeButton.disabled = true;
      analyzeButton.textContent = "Analiz ediliyor...";

      await analyzeMatch(
        homeId,
        awayId,
        panel,
        homeName,
        awayName
      );

      analyzeButton.disabled = false;
      analyzeButton.textContent = "Tekrar Analiz Et";
    });

    el.append(title, info, analyzeButton, panel);
    container.appendChild(el);
  });
}

// Maçları getir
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

// Başlangıç
status();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}
