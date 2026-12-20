
import express from "express";
import path from "path";
import { fileURLToPath } from "url";

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 10000;

const API_KEY = process.env.GOAL_API_KEY;
const BASE_URL = "https://api.goal-api.com/v1";

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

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
        status: {
          short: m.matchStatus || "NS"
        }
      },

      teams: {
        home: {
          id: m.homeTeam?.id || m.homeTeamId || null,
          name: m.homeTeamName ||
            m.homeTeam?.name || "Ev sahibi"
        },

        away: {
          id: m.awayTeam?.id || m.awayTeamId || null,
          name: m.awayTeamName ||
            m.awayTeam?.name || "Deplasman"
        }
      },

      league: {
        id: m.league?.id || m.leagueId || null,
        name: m.leagueName ||
          m.league?.name || "Lig"
      },

      goals: {
        home: m.homeTeamScore ?? null,
        away: m.awayTeamScore ?? null
      }
    }));

    res.json({
      date,
      count: results.length,
      results
    });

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
    return res.status(400).json({
      error: "teamId parametresi gerekli."
    });
  }

  try {
    const payload = await goalRequest(
      `/teams/${encodeURIComponent(teamId)}/results`
    );

    res.json({
      teamId,
      data: payload.data || [],
      count: Array.isArray(payload.data)
        ? payload.data.length
        : 0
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
    return res.status(503).json({
      error: "API anahtarı tanımlanmamış."
    });
  }

  const teamId = req.query.teamId;

  if (!teamId) {
    return res.status(400).json({
      error: "teamId parametresi gerekli."
    });
  }

  try {
    const payload = await goalRequest(
      `/teams/${encodeURIComponent(teamId)}/statistics`
    );

    res.json({
      teamId,
      data: payload.data || null
    });

  } catch (error) {
    console.error("Team statistics error:", error.message);

    res.status(502).json({
      error: "Takım istatistikleri alınamadı.",
      details: error.message
    });
  }
});

// Maç istatistikleri
app.get("/api/fixture-statistics", async (req, res) => {
  if (!API_KEY) {
    return res.status(503).json({
      error: "API anahtarı tanımlanmamış."
    });
  }

  const fixtureId = req.query.fixtureId;

  if (!fixtureId) {
    return res.status(400).json({
      error: "fixtureId parametresi gerekli."
    });
  }

  try {
    const payload = await goalRequest(
      `/fixtures/${encodeURIComponent(fixtureId)}/statistics`
    );

    res.json({
      fixtureId,
      data: payload.data || []
    });

  } catch (error) {
    console.error("Fixture statistics error:", error.message);

    res.status(502).json({
      error: "Maç istatistikleri alınamadı.",
      details: error.message
    });
  }
});

// Maç gol olayları
app.get("/api/fixture-events", async (req, res) => {
  if (!API_KEY) {
    return res.status(503).json({
      error: "API anahtarı tanımlanmamış."
    });
  }

  const fixtureId = req.query.fixtureId;

  if (!fixtureId) {
    return res.status(400).json({
      error: "fixtureId parametresi gerekli."
    });
  }

  try {
    const payload = await goalRequest(
      `/fixtures/${encodeURIComponent(fixtureId)}/events`
    );

    res.json({
      fixtureId,
      data: payload.data || [],
      count: Array.isArray(payload.data)
        ? payload.data.length
        : 0
    });

  } catch (error) {
    console.error("Fixture events error:", error.message);

    res.status(502).json({
      error: "Maç olayları alınamadı.",
      details: error.message
    });
  }
});

// Ana sayfa
app.get("*", (_req, res) => {
  res.sendFile(
    path.join(__dirname, "public", "index.html")
  );
});

// Sunucuyu başlat
app.listen(PORT, () => {
  console.log(
    `GOAL API analiz sunucusu ${PORT} portunda hazır`
  );
});
