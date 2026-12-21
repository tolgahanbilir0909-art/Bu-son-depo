
import express from "express";
import path from "path";
import fs from "fs/promises";
import { fileURLToPath } from "url";

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 10000;

const API_KEY = process.env.GOAL_API_KEY;
const BASE_URL = "https://api.goal-api.com/v1";

// Render Persistent Disk kullanıldığında DATA_FILE=/var/data/tests.json ayarla.
const DATA_FILE =
  process.env.DATA_FILE ||
  path.join(__dirname, "data", "tests.json");

app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

let writeQueue = Promise.resolve();

async function readTests() {
  try {
    const content = await fs.readFile(DATA_FILE, "utf8");
    const parsed = JSON.parse(content);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

async function saveTests(tests) {
  const operation = async () => {
    await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });

    const tempFile = `${DATA_FILE}.tmp`;
    await fs.writeFile(
      tempFile,
      JSON.stringify(tests, null, 2),
      "utf8"
    );

    await fs.rename(tempFile, DATA_FILE);
  };

  writeQueue = writeQueue.then(operation, operation);
  return writeQueue;
}

function validOdds(value) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 1.01 && n <= 1000;
}

function validScore(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n <= 100;
}

function calculateOutcome(htHome, htAway, ftHome, ftAway) {
  const firstHalfKG = htHome > 0 && htAway > 0;

  const secondHome = ftHome - htHome;
  const secondAway = ftAway - htAway;

  const secondHalfKG = secondHome > 0 && secondAway > 0;

  return {
    firstHalfKG,
    secondHalfKG,
    secondHome,
    secondAway,
    success: firstHalfKG && secondHalfKG
  };
}

// GOAL API istekleri
async function goalRequest(endpoint) {
  if (!API_KEY) {
    throw new Error("GOAL_API_KEY tanımlanmamış.");
  }

  const response = await fetch(`${BASE_URL}${endpoint}`, {
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      "Content-Type": "application/json"
    },
    signal: AbortSignal.timeout(20000)
  });

  const data = await response.json();

  if (!response.ok || data.success === false) {
    throw new Error(
      data.error?.message ||
      data.message ||
      `GOAL API HTTP ${response.status}`
    );
  }

  return data;
}

// API bağlantı kontrolü
app.get("/api/status", (_req, res) => {
  res.json({
    configured: Boolean(API_KEY),
    provider: "GOAL API"
  });
});

// Günlük veya geçmiş tarihli maçları getir
app.get("/api/fixtures", async (req, res) => {
  if (!API_KEY) {
    return res.status(503).json({
      error: "GOAL_API_KEY Render ortamında tanımlanmamış."
    });
  }

  const date = req.query.date ||
    new Date().toISOString().slice(0, 10);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({
      error: "Tarih YYYY-MM-DD formatında olmalı."
    });
  }

  try {
    const payload = await goalRequest(
      `/fixtures/date/${encodeURIComponent(date)}`
    );

    const matches = Array.isArray(payload.data)
      ? payload.data
      : [];

    const results = matches.map(m => ({
      fixture: {
        id: m.id || m.fixtureId || null,
        date: m.kickoffUtc || m.matchDate || null,
        status: { short: m.matchStatus || "NS" }
      },
      teams: {
        home: {
          id: m.homeTeam?.id || m.homeTeamId || null,
          name: m.homeTeamName || m.homeTeam?.name || "Ev sahibi"
        },
        away: {
          id: m.awayTeam?.id || m.awayTeamId || null,
          name: m.awayTeamName || m.awayTeam?.name || "Deplasman"
        }
      },
      league: {
        id: m.league?.id || m.leagueId || null,
        name: m.leagueName || m.league?.name || "Lig"
      },
      goals: {
        home: m.homeTeamScore ?? null,
        away: m.awayTeamScore ?? null
      }
    }));

    res.json({ date, count: results.length, results });
  } catch (error) {
    console.error("GOAL API error:", error.message);
    res.status(502).json({
      error: "GOAL API maç verisi alınamadı.",
      details: error.message
    });
  }
});

// Takımın son maçlarını getir
app.get("/api/team-last-matches", async (req, res) => {
  if (!API_KEY) {
    return res.status(503).json({
      error: "API anahtarı tanımlanmamış."
    });
  }

  const teamId = req.query.teamId;

  if (!teamId) {
    return res.status(400).json({ error: "teamId parametresi gerekli." });
  }

  try {
    const payload = await goalRequest(
      `/teams/${encodeURIComponent(teamId)}/results`
    );

    res.json({
      teamId,
      data: payload.data || [],
      count: Array.isArray(payload.data) ? payload.data.length : 0
    });
  } catch (error) {
    console.error("Team matches error:", error.message);
    res.status(502).json({
      error: "Takım maç geçmişi alınamadı.",
      details: error.message
    });
  }
});

// Takım istatistikleri
app.get("/api/team-statistics", async (req, res) => {
  if (!API_KEY) {
    return res.status(503).json({ error: "API anahtarı tanımlanmamış." });
  }

  const teamId = req.query.teamId;

  if (!teamId) {
    return res.status(400).json({ error: "teamId parametresi gerekli." });
  }

  try {
    const payload = await goalRequest(
      `/teams/${encodeURIComponent(teamId)}/statistics`
    );
    res.json({ teamId, data: payload.data || null });
  } catch (error) {
    res.status(502).json({
      error: "Takım istatistikleri alınamadı.",
      details: error.message
    });
  }
});

// Maç istatistikleri
app.get("/api/fixture-statistics", async (req, res) => {
  if (!API_KEY) {
    return res.status(503).json({ error: "API anahtarı tanımlanmamış." });
  }

  const fixtureId = req.query.fixtureId;

  if (!fixtureId) {
    return res.status(400).json({ error: "fixtureId parametresi gerekli." });
  }

  try {
    const payload = await goalRequest(
      `/fixtures/${encodeURIComponent(fixtureId)}/statistics`
    );
    res.json({ fixtureId, data: payload.data || [] });
  } catch (error) {
    res.status(502).json({
      error: "Maç istatistikleri alınamadı.",
      details: error.message
    });
  }
});

// Maç gol olayları
app.get("/api/fixture-events", async (req, res) => {
  if (!API_KEY) {
    return res.status(503).json({ error: "API anahtarı tanımlanmamış." });
  }

  const fixtureId = req.query.fixtureId;

  if (!fixtureId) {
    return res.status(400).json({ error: "fixtureId parametresi gerekli." });
  }

  try {
    const payload = await goalRequest(
      `/fixtures/${encodeURIComponent(fixtureId)}/events`
    );
    res.json({
      fixtureId,
      data: payload.data || [],
      count: Array.isArray(payload.data) ? payload.data.length : 0
    });
  } catch (error) {
    res.status(502).json({
      error: "Maç olayları alınamadı.",
      details: error.message
    });
  }
});

// Test kayıtlarını getir
app.get("/api/tests", async (_req, res) => {
  try {
    const tests = await readTests();
    res.json({ count: tests.length, data: tests });
  } catch (error) {
    console.error("Test kayıtları okunamadı:", error.message);
    res.status(500).json({ error: "Test kayıtları okunamadı." });
  }
});

// Maç öncesi tahmini kaydet
app.post("/api/tests", async (req, res) => {
  const {
    home,
    away,
    date,
    league,
    odds,
    score,
    note
  } = req.body || {};

  if (
    !home?.trim() ||
    !away?.trim() ||
    !date ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date)
  ) {
    return res.status(400).json({
      error: "Takımlar ve geçerli maç tarihi zorunludur."
    });
  }

  if (
    !odds ||
    !validOdds(odds.home) ||
    !validOdds(odds.draw) ||
    !validOdds(odds.away) ||
    !validOdds(odds.over25) ||
    !validOdds(odds.btts)
  ) {
    return res.status(400).json({
      error: "Bütün oranlar 1.01 ile 1000 arasında olmalıdır."
    });
  }

  if (!validScore(score)) {
    return res.status(400).json({
      error: "Model puanı 0 ile 100 arasında tam sayı olmalıdır."
    });
  }

  try {
    const tests = await readTests();

    const id = `test_${Date.now()}_${Math.random()
      .toString(36).slice(2, 8)}`;

    const record = {
      id,
      home: home.trim(),
      away: away.trim(),
      date,
      league: String(league || "").trim(),
      odds: {
        home: Number(odds.home),
        draw: Number(odds.draw),
        away: Number(odds.away),
        over25: Number(odds.over25),
        btts: Number(odds.btts)
      },
      score: Number(score),
      note: String(note || "").trim(),
      createdAt: new Date().toISOString(),
      settled: false,
      result: null
    };

    tests.unshift(record);
    await saveTests(tests);

    res.status(201).json({
      message: "Maç öncesi tahmin kaydedildi.",
      data: record
    });
  } catch (error) {
    console.error("Tahmin kaydetme hatası:", error.message);
    res.status(500).json({ error: "Tahmin kaydedilemedi." });
  }
});

// Maçı sonuçlandır. Oran ve tahmin alanları değiştirilemez.
app.patch("/api/tests/:id/settle", async (req, res) => {
  const {
    htHome,
    htAway,
    ftHome,
    ftAway
  } = req.body || {};

  const values = [htHome, htAway, ftHome, ftAway].map(Number);

  if (
    values.some(n => !Number.isInteger(n) || n < 0 || n > 30)
  ) {
    return res.status(400).json({
      error: "Skorlar 0 ile 30 arasında tam sayı olmalıdır."
    });
  }

  const [h1, a1, h2, a2] = values;

  if (h2 < h1 || a2 < a1) {
    return res.status(400).json({
      error: "Maç sonu skoru ilk yarı skorundan düşük olamaz."
    });
  }

  try {
    const tests = await readTests();
    const index = tests.findIndex(x => x.id === req.params.id);

    if (index === -1) {
      return res.status(404).json({ error: "Test kaydı bulunamadı." });
    }

    if (tests[index].settled) {
      return res.status(409).json({
        error: "Bu maç daha önce sonuçlandırılmış. Kayıt değiştirilemez."
      });
    }

    const outcome = calculateOutcome(h1, a1, h2, a2);

    tests[index] = {
      ...tests[index],
      settled: true,
      settledAt: new Date().toISOString(),
      result: {
        htHome: h1,
        htAway: a1,
        ftHome: h2,
        ftAway: a2,
        ...outcome
      }
    };

    await saveTests(tests);

    res.json({
      message: "Maç sonucu kaydedildi.",
      data: tests[index]
    });
  } catch (error) {
    console.error("Sonuç kaydetme hatası:", error.message);
    res.status(500).json({ error: "Maç sonucu kaydedilemedi." });
  }
});

// Ana sayfa
app.get("*", (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(PORT, () => {
  console.log(`GOAL API analiz sunucusu ${PORT} portunda hazır`);
});
