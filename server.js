import express from "express";
import path from "path";
import { fileURLToPath } from "url";

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 10000;
const API_KEY = process.env.APISPORTS_KEY;

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/status", (_req, res) => {
  res.json({ configured: Boolean(API_KEY), provider: "API-Football" });
});

app.get("/api/fixtures", async (req, res) => {
  if (!API_KEY) return res.status(503).json({ error: "Sunucuda APISPORTS_KEY ayarlanmamış." });
  const date = req.query.date || new Date().toISOString().slice(0, 10);
  const timezone = req.query.timezone || "Europe/Istanbul";
  try {
    const response = await fetch(
      `https://v3.football.api-sports.io/fixtures?date=${encodeURIComponent(date)}&timezone=${encodeURIComponent(timezone)}`,
      { headers: { "x-apisports-key": API_KEY } }
    );
    const data = await response.json();
    if (!response.ok) return res.status(response.status).json({ error: "API sağlayıcısından hata", details: data });
    res.json({ date, results: data.response || [], count: data.results || 0, errors: data.errors || {} });
  } catch (error) {
    res.status(502).json({ error: "API bağlantısı kurulamadı." });
  }
});

app.get("/api/team-last-matches", async (req, res) => {
  if (!API_KEY) return res.status(503).json({ error: "Sunucuda APISPORTS_KEY ayarlanmamış." });
  const team = req.query.team;
  const season = req.query.season;
  if (!team || !season) return res.status(400).json({ error: "team ve season parametreleri gerekli." });
  try {
    const response = await fetch(
      `https://v3.football.api-sports.io/fixtures?team=${encodeURIComponent(team)}&last=10&season=${encodeURIComponent(season)}`,
      { headers: { "x-apisports-key": API_KEY } }
    );
    const data = await response.json();
    if (!response.ok) return res.status(response.status).json({ error: "API sağlayıcısından hata", details: data });
    res.json({ results: data.response || [], count: data.results || 0, errors: data.errors || {} });
  } catch {
    res.status(502).json({ error: "API bağlantısı kurulamadı." });
  }
});

app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.listen(PORT, () => console.log(`KG analiz sunucusu ${PORT} portunda hazır`));
