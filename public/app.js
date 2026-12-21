
// ==========================================
// ORAN VE GEÇMİŞ MAÇ TEST MODÜLÜ
// ==========================================

const testDateInput = $("test-date");

if (testDateInput) {
  testDateInput.value = $("date").value;
}

let testRecords = [];

// Deneysel oran aralıkları
const ODDS_PROFILE = {
  home: [2.20, 2.60],
  draw: [3.20, 3.70],
  away: [2.60, 3.10],
  over25: [1.60, 1.90],
  btts: [1.45, 1.70]
};

function isInRange(value, range) {
  const n = Number(value);
  return n >= range[0] && n <= range[1];
}

// Beş oran koşulunun tamamı eşleşmeli
function matchesOddsProfile(odds) {
  return (
    isInRange(odds.home, ODDS_PROFILE.home) &&
    isInRange(odds.draw, ODDS_PROFILE.draw) &&
    isInRange(odds.away, ODDS_PROFILE.away) &&
    isInRange(odds.over25, ODDS_PROFILE.over25) &&
    isInRange(odds.btts, ODDS_PROFILE.btts)
  );
}

function formatDate(value) {
  if (!value) return "Tarih yok";

  return new Date(value + "T12:00:00")
    .toLocaleDateString("tr-TR");
}

function oddsText(odds) {
  return `1: ${odds.home} · X: ${odds.draw} · 2: ${odds.away} · Üst: ${odds.over25} · KG: ${odds.btts}`;
}

// Test kayıtlarını sunucudan getir
async function loadTestRecords() {
  const response = await fetch("/api/tests");
  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || "Test kayıtları alınamadı.");
  }

  testRecords = data.data || [];

  renderTestRecords();
  renderTestStatistics();
}

// Yeni maç öncesi tahmin kaydet
$("test-form").addEventListener("submit", async event => {
  event.preventDefault();

  const button = event.target.querySelector(
    'button[type="submit"]'
  );

  button.disabled = true;
  $("test-message").textContent = "Tahmin kaydediliyor...";

  const payload = {
    home: $("test-home").value.trim(),
    away: $("test-away").value.trim(),
    date: $("test-date").value,
    league: $("test-league").value.trim(),

    odds: {
      home: Number($("test-o1").value),
      draw: Number($("test-ox").value),
      away: Number($("test-o2").value),
      over25: Number($("test-over").value),
      btts: Number($("test-btts").value)
    },

    score: Number($("test-score").value),
    note: $("test-note").value.trim()
  };

  try {
    const response = await fetch("/api/tests", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Tahmin kaydedilemedi.");
    }

    event.target.reset();
    $("test-score").value = 65;
    $("test-date").value = $("date").value;

    $("test-message").textContent =
      "Tahmin başarıyla kaydedildi.";

    await loadTestRecords();

  } catch (error) {
    $("test-message").textContent =
      "Hata: " + error.message;
  } finally {
    button.disabled = false;
  }
});

// Maç sonuçlandırma formu
async function settleTest(id, form) {
  const payload = {
    htHome: Number(form.querySelector('[name="htHome"]').value),
    htAway: Number(form.querySelector('[name="htAway"]').value),
    ftHome: Number(form.querySelector('[name="ftHome"]').value),
    ftAway: Number(form.querySelector('[name="ftAway"]').value)
  };

  const button = form.querySelector("button");
  button.disabled = true;
  button.textContent = "Kaydediliyor...";

  try {
    const response = await fetch(
      `/api/tests/${encodeURIComponent(id)}/settle`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Sonuç kaydedilemedi.");
    }

    await loadTestRecords();

  } catch (error) {
    alert(error.message);
    button.disabled = false;
    button.textContent = "Sonucu kaydet";
  }
}

// Test kayıtlarını ekrana bas
function renderTestRecords() {
  const container = $("test-list");
  container.innerHTML = "";

  if (!testRecords.length) {
    container.textContent = "Henüz test kaydı bulunmuyor.";
    return;
  }

  testRecords.forEach(record => {
    const el = document.createElement("div");
    el.className = "fixture";

    const title = document.createElement("strong");
    title.textContent =
      `${record.home} – ${record.away}`;

    const info = document.createElement("small");
    info.textContent =
      `${record.league || "Lig belirtilmedi"} · ${formatDate(record.date)}`;

    const odds = document.createElement("p");
    odds.textContent = oddsText(record.odds);

    const score = document.createElement("p");
    score.textContent =
      `Model puanı: ${record.score}/100`;

    const profile = document.createElement("p");
    profile.textContent = matchesOddsProfile(record.odds)
      ? "Oran profili: EŞLEŞİYOR"
      : "Oran profili: EŞLEŞMİYOR";

    el.append(title, info, odds, score, profile);

    if (record.note) {
      const note = document.createElement("p");
      note.textContent = "Not: " + record.note;
      el.appendChild(note);
    }

    if (record.settled && record.result) {
      const result = document.createElement("p");

      result.textContent =
        `İlk yarı: ${record.result.htHome}-${record.result.htAway} · ` +
        `Maç sonu: ${record.result.ftHome}-${record.result.ftAway}`;

      const outcome = document.createElement("strong");

      outcome.textContent = record.result.success
        ? "BAŞARILI: İki devrede de KG"
        : "BAŞARISIZ: İki devrede KG gerçekleşmedi";

      outcome.style.color = record.result.success
        ? "#16a34a"
        : "#dc2626";

      el.append(result, outcome);

    } else {
      const form = document.createElement("form");
      form.className = "settle-form";

      form.innerHTML = `
        <h4>Maç sonucunu gir</h4>
        <div class="two">
          <label>İlk yarı ev sahibi
            <input name="htHome" type="number" min="0" max="30" step="1" required>
          </label>
          <label>İlk yarı deplasman
            <input name="htAway" type="number" min="0" max="30" step="1" required>
          </label>
        </div>
        <div class="two">
          <label>Maç sonu ev sahibi
            <input name="ftHome" type="number" min="0" max="30" step="1" required>
          </label>
          <label>Maç sonu deplasman
            <input name="ftAway" type="number" min="0" max="30" step="1" required>
          </label>
        </div>
        <button type="submit">Sonucu kaydet</button>
      `;

      form.addEventListener("submit", event => {
        event.preventDefault();
        settleTest(record.id, form);
      });

      el.appendChild(form);
    }

    container.appendChild(el);
  });
}

// Test istatistikleri
function renderTestStatistics() {
  const container = $("test-stats");

  const settled = testRecords.filter(x => x.settled);
  const pending = testRecords.filter(x => !x.settled);

  const successful = settled.filter(
    x => x.result?.success
  );

  const failed = settled.filter(
    x => x.result && !x.result.success
  );

  const profileRecords = settled.filter(
    x => matchesOddsProfile(x.odds)
  );

  const profileSuccess = profileRecords.filter(
    x => x.result?.success
  );

  const percentage = (a, b) =>
    b ? Math.round(a / b * 100) : 0;

  const overallRate = percentage(
    successful.length,
    settled.length
  );

  const profileRate = percentage(
    profileSuccess.length,
    profileRecords.length
  );

  container.innerHTML = `
    <div class="scoreline">
      <span>Toplam kayıt</span>
      <strong>${testRecords.length}</strong>
    </div>
    <div class="scoreline">
      <span>Sonuçlandırılmış maç</span>
      <strong>${settled.length}</strong>
    </div>
    <div class="scoreline">
      <span>Bekleyen maç</span>
      <strong>${pending.length}</strong>
    </div>
    <div class="scoreline">
      <span>Başarılı maç</span>
      <strong>${successful.length}</strong>
    </div>
    <div class="scoreline">
      <span>Başarısız maç</span>
      <strong>${failed.length}</strong>
    </div>
    <div class="scoreline">
      <span>Genel başarı oranı</span>
      <strong>%${overallRate}</strong>
    </div>
    <hr>
    <h3>Belirlediğimiz oran profili</h3>
    <div class="scoreline">
      <span>Profil eşleşen sonuçlanmış maç</span>
      <strong>${profileRecords.length}</strong>
    </div>
    <div class="scoreline">
      <span>Profilde başarılı maç</span>
      <strong>${profileSuccess.length}</strong>
    </div>
    <div class="scoreline">
      <span>Profil başarı oranı</span>
      <strong>%${profileRate}</strong>
    </div>
    <p class="small">
      Başarı oranları yalnızca sonuçlandırılmış maçlardan hesaplanır.
      Oran profili beş oranın tamamının belirlenen aralıkta olmasını gerektirir.
    </p>
  `;
}

// Sayfa açıldığında geçmiş testleri getir
loadTestRecords().catch(error => {
  $("test-message").textContent =
    "Test kayıtları yüklenemedi: " + error.message;
});
