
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

async function goalRequest(endpoint) {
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

app.get("/api/status", (_req, res) => {
  res.json({
    configured: Boolean(API_KEY),
    provider: "GOAL API"
  });
});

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
        id: m.id,
        date: m.kickoffUtc || m.matchDate,
        status: {
          short: m.matchStatus || "NS"
        }
      },
      teams: {
        home: {
          name: m.homeTeamName ||
            m.homeTeam?.name || "Ev sahibi"
        },
        away: {
          name: m.awayTeamName ||
            m.awayTeam?.name || "Deplasman"
        }
      },
      league: {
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

app.get("/api/team-last-matches", async (req, res) => {
  res.status(501).json({
    error: "Takım geçmişi entegrasyonu sonraki aşamada eklenecek."
  });
});

app.get("*", (_req, res) => {
  res.sendFile(
    path.join(__dirname, "public", "index.html")
  );
});

app.listen(PORT, () => {
  console.log(`GOAL API analiz sunucusu ${PORT} portunda hazır`);
});
