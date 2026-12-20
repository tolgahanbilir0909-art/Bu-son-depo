
const $ = id => document.getElementById(id);

const today = new Date();

$("date").value = new Date(
  today.getTime() - today.getTimezoneOffset() * 60000
).toISOString().slice(0, 10);

let manual = [];
let historyCache = new Map();
let currentFixtures = [];

const MAX_MATCHES = 20;
const MIN_SCORE = 65;
const CONCURRENCY = 3;

// Sıralama alanını oluştur
function createRankingArea() {
  let area = $("rankings");

  if (!area) {
    area = document.createElement("div");
    area.id = "rankings";

    $("fixtures").parentNode.insertBefore(
      area,
      $("fixtures")
    );
  }

  return area;
}

// API bağlantısı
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

// Takım ID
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

// Maç bilgilerini düzenle
function normalizeFixture(x) {
  const fixture = x.fixture || x.maç || {};
  const teams = x.teams || x.takımlar || {};

  const home = teams.home || teams.ev || {};
  const away = teams.away || teams.deplasman || {};

  const league = x.league || x.lig || {};

  return {
    homeName: home.name || home.isim || "Ev sahibi",
    awayName: away.name || away.isim || "Deplasman",
    homeId: getTeamId(home, fixture, x, "home"),
    awayId: getTeamId(away, fixture, x, "away"),
    league: league.name || league.isim || "Lig",
    date: fixture.date || fixture.tarih
  };
}

// Takım geçmişini getir
async function getTeamHistory(teamId) {
  if (!teamId) {
    throw new Error("Takım ID bulunamadı.");
  }

  if (historyCache.has(teamId)) {
    return historyCache.get(teamId);
  }

  const promise = fetch(
    `/api/team-last-matches?teamId=${encodeURIComponent(teamId)}`
  ).then(async r => {
    const d = await r.json();

    if (!r.ok) {
      throw new Error(d.error || "Geçmiş maç alınamadı.");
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

// Sayısal değer
function numberValue(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

// Devre ve maç sonu skorları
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
      homeFT - homeHT > 0 &&
      awayFT - awayHT > 0
  };
}

// Takım performansı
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
      const s = readScores(m);
      if (!s) return null;

      const isHome =
        normalize(m.homeTeamName) === target;

      return {
        firstHalfKG: s.firstHalfKG,
        secondHalfKG: s.secondHalfKG,

        scored: isHome ? s.homeFT : s.awayFT,
        conceded: isHome ? s.awayFT : s.homeFT,

        firstScored: isHome ? s.homeHT : s.awayHT,
        firstConceded: isHome ? s.awayHT : s.homeHT,

        secondScored: isHome ? s.homeSecond : s.awaySecond,
        secondConceded: isHome ? s.awaySecond : s.homeSecond
      };
    })
    .filter(Boolean)
    .slice(0, 10);

  const count = valid.length;

  if (!count) return { count: 0 };

  const avg = key =>
    Number((
      valid.reduce((sum, m) => sum + m[key], 0) / count
    ).toFixed(2));

  const pct = key =>
    Math.round(
      valid.filter(m => m[key]).length / count * 100
    );

  return {
    count,
    firstHalf: pct("firstHalfKG"),
    secondHalf: pct("secondHalfKG"),
    goalsFor: avg("scored"),
    goalsAgainst: avg("conceded"),
    firstGoalsFor: avg("firstScored"),
    firstGoalsAgainst: avg("firstConceded"),
    secondGoalsFor: avg("secondScored"),
    secondGoalsAgainst: avg("secondConceded")
  };
}

// Bir maçı analiz et
async function analyzeMatch(match) {
  const [homeMatches, awayMatches] = await Promise.all([
    getTeamHistory(match.homeId),
    getTeamHistory(match.awayId)
  ]);

  const home = calculateTeamHistory(
    homeMatches, "home", match.homeName
  );

  const away = calculateTeamHistory(
    awayMatches, "away", match.awayName
  );

  if (!home.count || !away.count) {
    return {
      ...match,
      valid: false,
      reason: "Yetersiz devre verisi"
    };
  }

  const firstHalf = Math.round(
    (home.firstHalf + away.firstHalf) / 2
  );

  const secondHalf = Math.round(
    (home.secondHalf + away.secondHalf) / 2
  );

  const attack = Math.min(
    100,
    Math.round(
      ((home.goalsFor + away.goalsFor) / 2) * 40
    )
  );

  const defense = Math.min(
    100,
    Math.round(
      ((home.goalsAgainst + away.goalsAgainst) / 2) * 40
    )
  );

  const score = Math.round(
    firstHalf * 0.35 +
    secondHalf * 0.35 +
    attack * 0.15 +
    defense * 0.15
  );

  return {
    ...match,
    valid: true,
    home,
    away,
    firstHalf,
    secondHalf,
    attack,
    defense,
    score,
    count: home.count + away.count
  };
}

// Sınırlı sayıda eşzamanlı analiz
async function analyzeAll(matches) {
  const results = [];
  let next = 0;
  let completed = 0;

  async function worker() {
    while (next < matches.length) {
      const index = next++;
      const match = matches[index];

      try {
        const result = await analyzeMatch(match);
        results[index] = result;
      } catch (e) {
        results[index] = {
          ...match,
          valid: false,
          reason: e.message
        };
      }

      completed++;

      $("message").textContent =
        `Analiz yapılıyor: ${completed}/${matches.length}`;
    }
  }

  const workers = Array.from(
    { length: Math.min(CONCURRENCY, matches.length) },
    () => worker()
  );

  await Promise.all(workers);

  return results.filter(Boolean);
}

// Sıralama kartı
function rankingCard(item, value, label) {
  const el = document.createElement("div");
  el.className = "fixture";

  const title = document.createElement("strong");
  title.textContent =
    `${item.homeName} – ${item.awayName}`;

  const info = document.createElement("small");
  info.textContent =
    `${item.league} · ${label}: %${value}`;

  const score = document.createElement("p");
  score.textContent =
    `Genel performans: ${item.score}/100`;

  el.append(title, info, score);
  return el;
}

// Sıralamaları göster
function renderRankings(results) {
  const area = createRankingArea();
  area.innerHTML = "";

  const valid = results.filter(
    m => m.valid && m.score >= MIN_SCORE
  );

  const overall = [...valid]
    .sort((a, b) => b.score - a.score)
    .slice(0, 20);

  const first = [...valid]
    .sort((a, b) => b.firstHalf - a.firstHalf)
    .slice(0, 20);

  const second = [...valid]
    .sort((a, b) => b.secondHalf - a.secondHalf)
    .slice(0, 20);

  const heading = document.createElement("h2");
  heading.textContent = "65+ PUANLI MAÇLAR";
  area.appendChild(heading);

  const summary = document.createElement("p");
  summary.textContent =
    `${valid.length} maç 65 puan ve üzeri. ` +
    `${results.filter(m => !m.valid).length} maçta yeterli veri yok.`;

  area.appendChild(summary);

  function section(title, items, key, label) {
    const h = document.createElement("h3");
    h.textContent = title;
    area.appendChild(h);

    if (!items.length) {
      const empty = document.createElement("p");
      empty.textContent = "Bu listede uygun maç bulunamadı.";
      area.appendChild(empty);
      return;
    }

    items.forEach(item => {
      area.appendChild(
        rankingCard(item, item[key], label)
      );
    });
  }

  section(
    "En yüksek genel performans puanları",
    overall,
    "score",
    "Puan"
  );

  section(
    "İlk yarı KG sıralaması",
    first,
    "firstHalf",
    "İlk yarı KG"
  );

  section(
    "İkinci yarı KG sıralaması",
    second,
    "secondHalf",
    "İkinci yarı KG"
  );
}

// Detaylı analiz görünümü
function showDetail(match, panel) {
  if (!match.valid) {
    panel.textContent = match.reason || "Analiz yapılamadı.";
    return;
  }

  panel.innerHTML = `
    <h3>DETAYLI ANALİZ</h3>

    <h4>${safe(match.homeName)} - İç saha</h4>
    <p>Geçerli maç: ${match.home.count}</p>
    <p>Atılan gol ortalaması: ${match.home.goalsFor}</p>
    <p>Yenilen gol ortalaması: ${match.home.goalsAgainst}</p>
    <p>İlk yarı KG: %${match.home.firstHalf}</p>
    <p>İkinci yarı KG: %${match.home.secondHalf}</p>

    <hr>

    <h4>${safe(match.awayName)} - Deplasman</h4>
    <p>Geçerli maç: ${match.away.count}</p>
    <p>Atılan gol ortalaması: ${match.away.goalsFor}</p>
    <p>Yenilen gol ortalaması: ${match.away.goalsAgainst}</p>
    <p>İlk yarı KG: %${match.away.firstHalf}</p>
    <p>İkinci yarı KG: %${match.away.secondHalf}</p>

    <hr>

    <p>Ortak ilk yarı KG: %${match.firstHalf}</p>
    <p>Ortak ikinci yarı KG: %${match.secondHalf}</p>
    <p>Hücum göstergesi: ${match.attack}/100</p>
    <p>Savunma göstergesi: ${match.defense}/100</p>

    <h3>Performans puanı: ${match.score}/100</h3>

    <p>Veri kapsamı: ${match.count} takım-maçı kaydı</p>

    <small>
      Bu değerler geçmiş performans göstergesidir.
      Kesin tahmin veya kazanma olasılığı değildir.
    </small>
  `;
}

// Maç listesini göster
function showFixtures(items, analyzed = []) {
  const container = $("fixtures");
  container.innerHTML = "";

  items.forEach((x, index) => {
    const match = analyzed[index] || normalizeFixture(x);

    const el = document.createElement("div");
    el.className = "fixture";

    const title = document.createElement("strong");
    title.textContent =
      `${match.homeName} – ${match.awayName}`;

    const info = document.createElement("small");
    info.textContent =
      `${match.league} · ${
        match.date
          ? new Date(match.date).toLocaleString("tr-TR")
          : ""
      }`;

    const button = document.createElement("button");
    button.textContent = "Detaylı Analiz";

    const panel = document.createElement("div");
    panel.className = "analysis-result";

    button.addEventListener("click", async () => {
      if (!match.valid && !match.homeId) {
        panel.textContent = "Takım ID bilgisi bulunamadı.";
        return;
      }

      button.disabled = true;
      button.textContent = "İnceleniyor...";

      try {
        const result = match.valid
          ? match
          : await analyzeMatch(match);

        showDetail(result, panel);
      } catch (e) {
        panel.textContent = "Analiz hatası: " + e.message;
      }

      button.disabled = false;
      button.textContent = "Tekrar Analiz";
    });

    el.append(title, info, button, panel);
    container.appendChild(el);
  });
}

// Maçları getir ve otomatik analiz et
$("load").addEventListener("click", async () => {
  const date = $("date").value;

  $("message").textContent = "Maçlar getiriliyor...";

  historyCache.clear();

  createRankingArea().innerHTML = "";
  $("fixtures").innerHTML = "";

  try {
    const r = await fetch(
      `/api/fixtures?date=${encodeURIComponent(date)}`
    );

    const d = await r.json();

    if (!r.ok) {
      throw new Error(d.error || "Maçlar alınamadı.");
    }

    const raw =
      d.results || d.sonuçlar || d.data || [];

    currentFixtures = raw.slice(0, MAX_MATCHES);

    if (!currentFixtures.length) {
      $("message").textContent = "Maç bulunamadı.";
      return;
    }

    const matches = currentFixtures.map(normalizeFixture);

    showFixtures(matches);

    const usable = matches.filter(
      m => m.homeId && m.awayId
    );

    if (!usable.length) {
      $("message").textContent =
        "Maçlar geldi ancak takım ID bilgileri bulunamadı.";
      return;
    }

    $("message").textContent =
      `${usable.length} maç otomatik analiz ediliyor...`;

    const results = await analyzeAll(usable);

    renderRankings(results);

    // Analiz sonuçlarını maç listesinde de göster
    const resultMap = new Map(
      results.map(m => [
        `${m.homeId}_${m.awayId}`,
        m
      ])
    );

    const ordered = matches.map(m =>
      resultMap.get(`${m.homeId}_${m.awayId}`) || m
    );

    showFixtures(ordered, ordered);

    $("message").textContent =
      `${results.length} maç incelendi. ` +
      `${results.filter(m => m.valid && m.score >= MIN_SCORE).length} maç 65+ puan aldı.`;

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
createRankingArea();
status();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}
