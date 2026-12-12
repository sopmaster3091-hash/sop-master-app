/* SopMaster: ham thuan (khong cham DOM). Chay duoc trong trinh duyet va trong Node de kiem thu. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SopLib = factory();
})(typeof self !== "undefined" ? self : this, function () {
  var LANGS = [
    { code: "en", name: "English", short: "EN", locale: "en-GB" },
    { code: "fr", name: "Français", short: "FR", locale: "fr-FR" },
    { code: "es", name: "Español", short: "ES", locale: "es-ES" },
    { code: "de", name: "Deutsch", short: "DE", locale: "de-DE" },
    { code: "it", name: "Italiano", short: "IT", locale: "it-IT" },
    { code: "vi", name: "Tiếng Việt", short: "VI", locale: "vi-VN" },
  ];

  var TIMEZONES = ["auto", "Europe/London", "Europe/Lisbon", "Europe/Paris", "Europe/Berlin", "Europe/Madrid", "Europe/Rome",
    "Europe/Istanbul", "Europe/Moscow", "UTC", "Asia/Dubai", "Asia/Ho_Chi_Minh", "America/New_York", "America/Sao_Paulo"];

  // Thu tu ngon ngu moi khoa: en, fr, es, de, it, vi
  function L(en, fr, es, de, it, vi) { return { en: en, fr: fr, es: es, de: de, it: it, vi: vi }; }
  var T = {
    season: L("2026–2027 Season", "Saison 2026–2027", "Temporada 2026–2027", "Saison 2026–2027", "Stagione 2026–2027", "2026-2027 Season"),
    stage: L("S", "É", "F", "S", "F", "GĐ"),
    tab1: L("Today", "Aujourd'hui", "Hoy", "Heute", "Oggi", "Kèo Hôm Nay"),
    tab2: L("Tracking", "Suivi", "Seguimiento", "Verlauf", "Monitoraggio", "Tracking"),
    tab3: L("Lock-in", "Verrouillage", "Cierre", "Festlegung", "Blocco", "Lockin"),
    tab4: L("Audit", "Audit", "Auditoría", "Prüfung", "Verifica", "Audit"),
    title1: L("Today's odds", "Cotes du jour", "Cuotas de hoy", "Quoten heute", "Quote di oggi", "Kèo Hôm Nay"),
    sub1: L("Football day (UTC). Kick-off times in your time zone.", "Journée de football (UTC). Heures de coup d'envoi dans votre fuseau horaire.", "Jornada de fútbol (UTC). Horas de inicio en tu zona horaria.", "Fußballtag (UTC). Anstoßzeiten in Ihrer Zeitzone.", "Giornata calcistica (UTC). Orari di inizio nel tuo fuso orario.", "Ngày bóng đá (UTC). Giờ đá theo múi giờ bạn chọn."),
    title2: L("Market tracking", "Suivi du marché", "Seguimiento del mercado", "Marktverlauf", "Monitoraggio del mercato", "Tracking"),
    title3: L("Line-up lock-in", "Verrouillage des compositions", "Cierre de alineaciones", "Aufstellungen festlegen", "Blocco delle formazioni", "Chốt theo đội hình"),
    title4: L("Post-match audit", "Audit après match", "Auditoría posterior al partido", "Prüfung nach dem Spiel", "Verifica post-partita", "Kiểm toán sau trận"),
    soon: L("This stage arrives in a later step.", "Cette étape arrive dans une prochaine étape.", "Esta fase llegará en un paso posterior.", "Diese Stufe folgt in einem späteren Schritt.", "Questa fase arriverà in un passaggio successivo.", "Giai đoạn này sẽ có ở bước sau."),
    col1: L("Full time · 1X2", "Temps réglementaire · 1X2", "Tiempo completo · 1X2", "Spielende · 1X2", "Tempo pieno · 1X2", "Toàn Trận - 1X2"),
    col1note: L("(European)", "(européen)", "(europeo)", "(europäisch)", "(europeo)", "(Châu Âu)"),
    xgNoteGoals: L("Computed from each team's recent goals scored and conceded (Poisson model).", "Calculé à partir des buts marqués et encaissés récemment par chaque équipe (modèle de Poisson).", "Calculado con los goles a favor y en contra recientes de cada equipo (modelo de Poisson).", "Berechnet aus den zuletzt erzielten und kassierten Toren beider Teams (Poisson-Modell).", "Calcolato dai gol fatti e subiti di recente da ogni squadra (modello di Poisson).", "Tính từ số bàn thắng ghi và thủng lưới gần đây của mỗi đội (mô hình Poisson)."),
    xgNotePartial: L("Computed from the few matches collected so far; it becomes more accurate as more matches are collected.", "Calculé à partir des quelques matchs déjà collectés ; plus précis à mesure que les matchs s'accumulent.", "Calculado con los pocos partidos reunidos hasta ahora; será más preciso al recopilar más partidos.", "Berechnet aus den bisher wenigen gesammelten Spielen; wird mit mehr Spielen genauer.", "Calcolato con le poche partite raccolte finora; diventa più preciso con più partite.", "Tính từ số ít trận đã thu thập được; sẽ chính xác hơn khi có thêm trận."),
    curLine: L("Current line", "Ligne actuelle", "Línea actual", "Aktuelle Linie", "Linea attuale", "Kèo hiện tại"),
    ev: L("EV", "EV", "EV", "EV", "EV", "EV"),
    evNote: L("EV = model minus market probability (points %). Smart Money = line movement only.", "EV = probabilité modèle moins marché (points %). Smart Money = mouvement des lignes uniquement.", "EV = probabilidad del modelo menos mercado (puntos %). Smart Money = solo movimiento de líneas.", "EV = Modell- minus Marktwahrscheinlichkeit (Prozentpunkte). Smart Money = nur Linienbewegung.", "EV = probabilità modello meno mercato (punti %). Smart Money = solo movimento delle linee.", "EV = xác suất mô hình trừ thị trường (điểm %). Smart Money chỉ dựa trên dịch chuyển kèo."),
    hcShort: L("Handicap", "Handicap", "Hándicap", "Handicap", "Handicap", "Chấp"),
    need2: L("Needs 2 snapshots", "2 relevés requis", "Requiere 2 muestras", "2 Messpunkte nötig", "Servono 2 rilevazioni", "Chưa đủ 2 mốc"),
    noData: L("No data yet", "Pas encore de données", "Sin datos aún", "Noch keine Daten", "Nessun dato", "Chưa có dữ liệu"),
    ouShort: L("Over/Under", "Plus/Moins", "Más/Menos", "Über/Unter", "Over/Under", "Tài/Xỉu"),
    smAway: L("Moving towards away", "Vers l'équipe à l'extérieur", "Hacia el visitante", "Richtung Auswärts", "Verso la squadra ospite", "Nghiêng về khách"),
    smExplain: L("Based on how the lines moved between the two scans (about 3h and 2h before kick-off). No betting-volume data yet.", "Basé sur l'évolution des lignes entre les deux relevés (environ 3 h et 2 h avant le coup d'envoi). Pas encore de données de volume.", "Basado en el movimiento de las líneas entre las dos lecturas (unas 3 h y 2 h antes del inicio). Aún sin datos de volumen.", "Basiert auf der Linienbewegung zwischen den beiden Messungen (ca. 3 h und 2 h vor Anpfiff). Noch keine Volumendaten.", "Basato sul movimento delle linee tra le due rilevazioni (circa 3 h e 2 h prima del calcio d'inizio). Ancora nessun dato sui volumi.", "Dựa trên dịch chuyển kèo giữa hai mốc quét (khoảng T-3h và T-2h trước giờ đá). Chưa có dữ liệu khối lượng cược."),
    smHome: L("Moving towards home", "Vers l'équipe à domicile", "Hacia el local", "Richtung Heim", "Verso la squadra di casa", "Nghiêng về nhà"),
    smStable: L("Stable", "Stable", "Estable", "Stabil", "Stabile", "Ổn định"),
    smartMoney: L("Smart Money", "Smart Money", "Smart Money", "Smart Money", "Smart Money", "Smart Money"),
    sub2: L("Current lines, EV, smart money and odds traps.", "Lignes actuelles, EV, smart money et pièges de cotes.", "Líneas actuales, EV, smart money y trampas de cuotas.", "Aktuelle Linien, EV, Smart Money und Quoten-Fallen.", "Linee attuali, EV, smart money e trappole quote.", "Kèo hiện tại, EV, Smart Money, bẫy odds"),
    trapExplain: L("Flagged when the handicap shrinks but the price on the favourite rises unusually (rule R5).", "Signalé quand le handicap diminue alors que la cote du favori monte de façon inhabituelle (règle R5).", "Se marca cuando el hándicap baja pero la cuota del favorito sube de forma inusual (regla R5).", "Wird gemeldet, wenn das Handicap sinkt, aber die Quote des Favoriten ungewöhnlich steigt (Regel R5).", "Segnalata quando l'handicap scende ma la quota del favorito sale in modo anomalo (regola R5).", "Cảnh báo khi kèo chấp giảm nhưng giá cửa trên lại tăng bất thường (quy tắc R5)."),
    trapNo: L("None detected", "Aucun", "Ninguna", "Keine erkannt", "Nessuna", "Không phát hiện"),
    trapOdds: L("Odds trap", "Piège de cotes", "Trampa de cuotas", "Quoten-Falle", "Trappola quote", "Bẫy odds"),
    trapYes: L("Odds trap detected", "Piège détecté", "Trampa detectada", "Falle erkannt", "Trappola rilevata", "Phát hiện bẫy odds"),
    updatedAt: L("Updated", "Mis à jour", "Actualizado", "Aktualisiert", "Aggiornato", "Cập nhật"),
    xcDiff: L("Mismatch", "Divergent", "Difiere", "Abweichend", "Discordante", "Lệch"),
    xcNone: L("No 1X2", "Pas de 1X2", "Sin 1X2", "Kein 1X2", "Nessun 1X2", "Không có 1X2"),
    xcOk: L("Match", "Concordant", "Coincide", "Stimmt", "Coerente", "Khớp"),
    xcOne: L("Single source", "Source unique", "Una fuente", "Eine Quelle", "Una fonte", "1 nguồn"),
    xcheck: L("Source check", "Contrôle des sources", "Control de fuentes", "Quellenabgleich", "Controllo fonti", "Đối chiếu nguồn"),
    noOdds: L("Odds not available yet.", "Cotes pas encore disponibles.", "Cuotas aún no disponibles.", "Quoten noch nicht verfügbar.", "Quote non ancora disponibili.", "Chưa có tỷ lệ kèo."),
    oddsFrom: L("Odds", "Cotes", "Cuotas", "Quoten", "Quote", "Tỷ lệ"),
    col2: L("Full time · Handicap", "Temps réglementaire · Handicap", "Tiempo completo · Hándicap", "Spielende · Handicap", "Tempo pieno · Handicap", "Toàn Trận - Cược Chấp"),
    col3: L("Full time · Over/Under", "Temps réglementaire · Plus/Moins", "Tiempo completo · Más/Menos", "Spielende · Über/Unter", "Tempo pieno · Over/Under", "Toàn Trận - Tài/Xỉu"),
    home: L("Home", "Domicile", "Local", "Heim", "Casa", "Đội nhà"),
    draw: L("Draw", "Nul", "Empate", "Unentschieden", "Pareggio", "Hòa"),
    away: L("Away", "Extérieur", "Visitante", "Auswärts", "Trasferta", "Đội khách"),
    btnH2H: L("H2H", "H2H", "H2H", "H2H", "H2H", "Xem H2H"),
    btnXg: L("xG Base", "xG Base", "xG Base", "xG Base", "xG Base", "xG Base"),
    btnPoisson: L("Poisson", "Poisson", "Poisson", "Poisson", "Poisson", "Poisson"),
    pinned: L("PINNED", "ÉPINGLÉ", "FIJADO", "ANGEPINNT", "FISSATO", "ĐÃ GHIM"),
    pin: L("Pin match", "Épingler le match", "Fijar partido", "Spiel anpinnen", "Fissa la partita", "Ghim trận"),
    unpin: L("Unpin match", "Désépingler le match", "Quitar fijado", "Pin entfernen", "Rimuovi dai fissati", "Bỏ ghim"),
    loading: L("Loading…", "Chargement…", "Cargando…", "Wird geladen…", "Caricamento…", "Đang tải…"),
    errorLoad: L("Could not load data", "Impossible de charger les données", "No se pudieron cargar los datos", "Daten konnten nicht geladen werden", "Impossibile caricare i dati", "Không tải được dữ liệu"),
    errorNet: L("No connection to the server.", "Pas de connexion au serveur.", "Sin conexión con el servidor.", "Keine Verbindung zum Server.", "Nessuna connessione al server.", "Không kết nối được máy chủ."),
    empty: L("No upcoming matches right now.", "Aucun match à venir pour le moment.", "No hay partidos próximos por ahora.", "Derzeit keine anstehenden Spiele.", "Nessuna partita in programma al momento.", "Hiện chưa có trận sắp đá."),
    missing: L("Data missing: no prediction shown.", "Données manquantes : aucune prédiction affichée.", "Faltan datos: no se muestra predicción.", "Daten fehlen: keine Vorhersage angezeigt.", "Dati mancanti: nessuna previsione mostrata.", "Thiếu dữ liệu: chưa có dự đoán."),
    dayLabel: L("Football day (UTC)", "Journée (UTC)", "Jornada (UTC)", "Spieltag (UTC)", "Giornata (UTC)", "Ngày bóng đá (UTC)"),
    tzLabel: L("Time zone", "Fuseau horaire", "Zona horaria", "Zeitzone", "Fuso orario", "Múi giờ"),
    langLabel: L("Language", "Langue", "Idioma", "Sprache", "Lingua", "Ngôn ngữ"),
    tzAuto: L("My device", "Mon appareil", "Mi dispositivo", "Mein Gerät", "Il mio dispositivo", "Theo thiết bị"),
    prev: L("Previous day", "Jour précédent", "Día anterior", "Vortag", "Giorno precedente", "Ngày trước"),
    next: L("Next day", "Jour suivant", "Día siguiente", "Folgetag", "Giorno successivo", "Ngày sau"),
    todayBtn: L("Today", "Aujourd'hui", "Hoy", "Heute", "Oggi", "Hôm nay"),
    close: L("Close", "Fermer", "Cerrar", "Schließen", "Chiudi", "Đóng"),
    h2hTitle: L("Head-to-head", "Confrontations directes", "Enfrentamientos directos", "Direkter Vergleich", "Scontri diretti", "Lịch sử đối đầu"),
    h2hNone: L("No head-to-head data yet.", "Pas encore de données de confrontations.", "Aún no hay datos de enfrentamientos.", "Noch keine Daten zum direkten Vergleich.", "Ancora nessun dato sugli scontri diretti.", "Chưa có dữ liệu đối đầu."),
    xgTitle: L("xG baseline", "xG de base", "xG base", "xG-Basis", "xG di base", "xG nền"),
    xgHome: L("Home expected goals", "Buts attendus domicile", "Goles esperados local", "Erwartete Tore Heim", "Gol attesi casa", "Bàn thắng kỳ vọng đội nhà"),
    xgAway: L("Away expected goals", "Buts attendus extérieur", "Goles esperados visitante", "Erwartete Tore Auswärts", "Gol attesi trasferta", "Bàn thắng kỳ vọng đội khách"),
    xgSource: L("Source", "Source", "Fuente", "Quelle", "Fonte", "Nguồn"),
    xgGoals: L("Estimate based on recent goals (no xG data feed yet).", "Estimation basée sur les buts récents (pas encore de flux xG).", "Estimación basada en goles recientes (aún sin fuente de xG).", "Schätzung auf Basis der letzten Tore (noch keine xG-Daten).", "Stima basata sui gol recenti (ancora nessun feed xG).", "Ước tính từ bàn thắng gần đây (chưa có nguồn xG)."),
    poissonTitle: L("Poisson model", "Modèle de Poisson", "Modelo de Poisson", "Poisson-Modell", "Modello di Poisson", "Mô hình Poisson"),
    topScores: L("Most likely scores", "Scores les plus probables", "Marcadores más probables", "Wahrscheinlichste Ergebnisse", "Risultati più probabili", "Tỷ số có khả năng nhất"),
    result: L("Result", "Résultat", "Resultado", "Ergebnis", "Risultato", "Kết quả"),
    disclaimer: L(
      "Predictions are for information only. No bets are accepted and there are no bookmaker links. Missing data is shown as missing, never filled in.",
      "Les prédictions sont données à titre informatif. Aucun pari n'est accepté et il n'y a aucun lien vers un bookmaker. Les données manquantes sont signalées comme telles, jamais complétées.",
      "Las predicciones son solo informativas. No se aceptan apuestas ni hay enlaces a casas de apuestas. Los datos que faltan se muestran como faltantes, nunca se rellenan.",
      "Vorhersagen dienen nur der Information. Es werden keine Wetten angenommen und es gibt keine Links zu Buchmachern. Fehlende Daten werden als fehlend angezeigt, nie ergänzt.",
      "Le previsioni sono solo informative. Non si accettano scommesse e non ci sono link a bookmaker. I dati mancanti sono indicati come mancanti, mai compilati.",
      "Dự đoán chỉ để tham khảo. Không nhận cược và không liên kết nhà cái. Số liệu thiếu được ghi rõ là thiếu, không điền thay."),
  };
  var ATTRIBUTION = "Fixtures and results: Football data provided by the Football-Data.org API; API-Football.";

  function t(lang, key) {
    var e = T[key];
    if (!e) return key;
    return e[lang] || e.en;
  }

  // ---------- ngon ngu, mui gio, ngay bong da ----------
  function detectLang(navLang) {
    var c = String(navLang || "").slice(0, 2).toLowerCase();
    return LANGS.some(function (l) { return l.code === c; }) ? c : "en";
  }
  function localeOf(lang) {
    for (var i = 0; i < LANGS.length; i++) if (LANGS[i].code === lang) return LANGS[i].locale;
    return "en-GB";
  }
  function detectTz() {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch (e) { return "UTC"; }
  }
  function resolveTz(setting) { return !setting || setting === "auto" ? detectTz() : setting; }

  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  /** Ngay bong da = ngay UTC (dung cho Match_ID), dang YYYY-MM-DD. */
  function footballDayOf(isoOrDate) {
    var d = new Date(isoOrDate);
    return d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate());
  }
  function todayFootballDay(now) { return footballDayOf(now || new Date()); }
  function shiftDay(dashed, delta) {
    var p = dashed.split("-").map(Number);
    var d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + delta));
    return footballDayOf(d);
  }
  function toApiDate(dashed) { return dashed.replace(/-/g, ""); }

  /** Vi du "08 Dec · 00:30". Dung Intl voi mui gio nguoi dung chon. */
  function formatKickoff(iso, tz, lang) {
    if (!iso) return "";
    var fmt = new Intl.DateTimeFormat("en-GB", { timeZone: resolveTz(tz || "Asia/Ho_Chi_Minh"), day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    var parts = fmt.formatToParts(new Date(iso)), o = {};
    parts.forEach(function (p) { o[p.type] = p.value; });
    return o.day + "/" + o.month + " - " + o.hour + ":" + o.minute;
  }
  function tzOffsetLabel(tz, now) {
    try {
      var parts = new Intl.DateTimeFormat("en", { timeZone: resolveTz(tz), timeZoneName: "shortOffset" }).formatToParts(now || new Date());
      var n = parts.filter(function (p) { return p.type === "timeZoneName"; })[0];
      return n ? n.value.replace("GMT", "UTC").replace(/^UTC[+-]0$/, "UTC") : "";
    } catch (e) { return ""; }
  }
  function tzOptionLabel(tz, lang, now) {
    var name = tz === "auto" ? t(lang, "tzAuto") + " (" + detectTz() + ")" : tz.replace(/_/g, " ");
    return name + " · " + tzOffsetLabel(tz, now);
  }

  // ---------- dinh dang so ----------
  function pctText(x) {
    if (x === null || x === undefined || x === "" || isNaN(Number(x))) return "—";
    var v = Number(x);
    return Math.round(v <= 1 ? v * 100 : v) + "%";
  }
  function fmtOdd(x) { return x === null || x === undefined || x === "" || isNaN(Number(x)) ? "—" : Number(x).toFixed(2); }
  // Cua so van hanh theo gio Viet Nam: 16:30 hom nay den 04:00 sang hom sau (= 09:30 den 21:00 UTC). Phai khop src/time.ts.
  var VN_MS = 7 * 3600000, WIN_START_MIN = 16 * 60 + 30, WIN_LEN_MIN = 11 * 60 + 30;
  function scanWindow(nowMs) {
    var local = nowMs + VN_MS, day0 = Math.floor(local / 86400000) * 86400000;
    var startLocal = day0 + WIN_START_MIN * 60000;
    if (local < day0 + 4 * 3600000) startLocal -= 86400000;
    var from = startLocal - VN_MS;
    return { from: from, to: from + WIN_LEN_MIN * 60000 };
  }
  function windowDay(nowMs) { return footballDayOf(new Date(scanWindow(nowMs).from)); }
  /** Chi giu tran nam trong cua so hien tai va chua da (da bat dau thi an). */
  function visibleMatches(rows, nowMs) {
    var w = scanWindow(nowMs);
    return (rows || []).filter(function (m) { var k = Date.parse(m.kickoff_time_gmt7); return isFinite(k) && k > nowMs && k >= w.from && k <= w.to; });
  }
  function fmtLine(x) {
    if (x === null || x === undefined || x === "" || isNaN(Number(x))) return "—";
    var v = Number(x);
    return (v > 0 ? "+" : "") + v.toFixed(2);
  }
  function escapeHtml(s) {
    return String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  // ---------- Poisson (hien thi ti so kha nang nhat) ----------
  function poissonPmf(k, lambda) {
    var p = Math.exp(-lambda);
    for (var i = 1; i <= k; i++) p *= lambda / i;
    return p;
  }
  function topScorelines(lh, la, n, maxGoals) {
    n = n || 5; maxGoals = maxGoals || 8;
    var out = [];
    for (var h = 0; h <= maxGoals; h++) for (var a = 0; a <= maxGoals; a++) out.push({ score: h + "-" + a, p: poissonPmf(h, lh) * poissonPmf(a, la) });
    out.sort(function (x, y) { return y.p - x.p; });
    return out.slice(0, n);
  }

  // ---------- HTML (thuan, de kiem thu) ----------
  var ICON = {
    star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    bar: '<line x1="12" y1="20" x2="12" y2="10"/><line x1="18" y1="20" x2="18" y2="4"/><line x1="6" y1="20" x2="6" y2="16"/>',
    dice: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1"/><circle cx="15.5" cy="15.5" r="1"/><circle cx="15.5" cy="8.5" r="1"/><circle cx="8.5" cy="15.5" r="1"/>',
    flag: '<path d="M4 22V4"/><path d="M4 4h13l-2 4 2 4H4"/>',
    activity: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    audit: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><circle cx="11.5" cy="14.5" r="2.5"/><line x1="13.3" y1="16.3" x2="15" y2="18"/>',
    clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    clipboard: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
  };
  function svg(name, size, extra) {
    return '<svg class="ic' + (extra ? " " + extra : "") + '" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[name] + "</svg>";
  }

  // Chu "O" cua SopMaster la qua bong
  var BALL = '<svg class="ball" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.6" fill="#fff" stroke="#0f172a" stroke-width="1.6"/>' +
    '<polygon points="12,7.6 16,10.5 14.5,15.2 9.5,15.2 8,10.5" fill="#0f172a"/>' +
    '<g stroke="#0f172a" stroke-width="1.3" stroke-linecap="round"><line x1="12" y1="7.6" x2="12" y2="1.8"/><line x1="16" y1="10.5" x2="21.6" y2="8.7"/><line x1="14.5" y1="15.2" x2="18" y2="20.2"/><line x1="9.5" y1="15.2" x2="6" y2="20.2"/><line x1="8" y1="10.5" x2="2.4" y2="8.7"/></g></svg>';
  function logoHtml() { return 'S' + BALL + 'pMaster'; }

  function cell(label, value) {
    return '<div class="cell"><span class="cl">' + escapeHtml(label) + '</span><span class="cv">' + escapeHtml(value) + "</span></div>";
  }
  function ouLabel(prefix, line) { return line === null || line === undefined || isNaN(Number(line)) ? "—" : prefix + " " + fmtLine(line); }

  function cardHtml(m, ctx) {
    var lang = ctx.lang, pinned = !!ctx.pinned;
    var hasOdds = [m.odds_1x2_home_opening, m.odds_1x2_draw_opening, m.odds_1x2_away_opening, m.odds_home_opening, m.odds_over_opening].some(function (x) { return x !== null && x !== undefined; });
    var league = String(m.league_name || m.league_code || "").toUpperCase();
    var h = fmtOdd(m.odds_1x2_home_opening), d = fmtOdd(m.odds_1x2_draw_opening), a = fmtOdd(m.odds_1x2_away_opening);
    var id = escapeHtml(m.match_id);
    var out = '<li class="card' + (pinned ? " pinned" : "") + '" data-id="' + id + '">' +
      '<div class="cardhead"><span class="league">' + escapeHtml(league) + "</span>" +
      (pinned ? '<span class="pinlabel">' + escapeHtml(t(lang, "pinned")) + "</span>" : "") +
      '<button type="button" class="star' + (pinned ? " on" : "") + '" data-pin="' + id + '" aria-pressed="' + pinned + '" aria-label="' + escapeHtml(t(lang, pinned ? "unpin" : "pin")) + '">' + svg("star", 20) + "</button></div>" +
      '<div class="grid">' +
      '<div class="time">' + svg("clock", 14) + "<span>" + escapeHtml(formatKickoff(m.kickoff_time_gmt7, ctx.tz, lang)) + "</span></div>" +
      '<div class="colh">' + escapeHtml(t(lang, "col1")) + '<small>' + escapeHtml(t(lang, "col1note")) + "</small></div>" +
      '<div class="colh">' + escapeHtml(t(lang, "col2")) + "</div>" +
      '<div class="colh">' + escapeHtml(t(lang, "col3")) + "</div>" +
      '<div class="team">' + escapeHtml(m.home_team || m.match_title) + "</div>" +
      cell(t(lang, "home"), h) + cell(fmtLine(m.handicap_opening), fmtOdd(m.odds_home_opening)) + cell(ouLabel("o", m.overunder_opening), fmtOdd(m.odds_over_opening)) +
      '<div class="team">' + escapeHtml(m.away_team || "") + "</div>" +
      cell(t(lang, "draw"), d) +
      cell(m.handicap_opening === null || m.handicap_opening === undefined ? "—" : fmtLine(-Number(m.handicap_opening)), fmtOdd(m.odds_away_opening)) +
      cell(ouLabel("u", m.overunder_opening), fmtOdd(m.odds_under_opening)) +
      '<button type="button" class="act" data-modal="h2h" data-id="' + id + '">' + svg("eye", 18) + "<span>" + escapeHtml(t(lang, "btnH2H")) + "</span></button>" +
      cell(t(lang, "away"), a) +
      '<button type="button" class="act cyan" data-modal="xg" data-id="' + id + '">' + svg("bar", 18) + "<span>" + escapeHtml(t(lang, "btnXg")) + "</span></button>" +
      '<button type="button" class="act green" data-modal="poisson" data-id="' + id + '">' + svg("dice", 18) + "<span>" + escapeHtml(t(lang, "btnPoisson")) + "</span></button>" +
      "</div>" +
      (hasOdds ? (m.odds_bookmaker_opening ? '<div class="note src">' + escapeHtml(t(lang, "oddsFrom")) + ": " + escapeHtml(m.odds_bookmaker_opening) + "</div>" : "") : '<div class="note">' + escapeHtml(t(lang, "noOdds")) + "</div>") +
      (m.ft_score_actual ? '<div class="note ok">' + escapeHtml(t(lang, "result")) + ": " + escapeHtml(m.ft_score_actual) + "</div>" : "") +
      "</li>";
    return out;
  }

  function isBlank(x) { return x === null || x === undefined || x === ""; }
  function isMissingText(x) { return isBlank(x) || String(x).indexOf("[THIEU") === 0; }
  /** EV hien thi la edge: xac suat mo hinh tru xac suat thi truong, tinh bang diem %. */
  function evView(x) {
    if (isBlank(x) || isNaN(Number(x))) return { text: "—", tone: "muted" };
    var v = Number(x), pts = Math.abs(v) <= 1 ? v * 100 : v;
    return { text: (pts > 0 ? "+" : "") + pts.toFixed(1) + "%", tone: pts > 0 ? "ok" : "muted" };
  }
  function smartMoneyView(raw, lang) {
    if (isMissingText(raw)) return { text: t(lang, "noData"), tone: "muted" };
    var s = String(raw);
    if (s.indexOf("[BIEN DONG]") === 0) return { text: t(lang, /khach/i.test(s) ? "smAway" : "smHome"), tone: "warn" };
    if (/^On dinh/i.test(s)) return { text: t(lang, "smStable"), tone: "ok" };
    if (/^Chua du 2 moc/i.test(s)) return { text: t(lang, "need2"), tone: "muted" };
    return { text: s, tone: "muted" };
  }
  function trapView(raw, lang) {
    if (isMissingText(raw)) return { text: t(lang, "noData"), tone: "muted" };
    var s = String(raw);
    if (s.indexOf("[BAY ODDS") === 0) return { text: t(lang, "trapYes"), tone: "bad" };
    if (/^Khong phat hien/i.test(s)) return { text: t(lang, "trapNo"), tone: "ok" };
    if (/^Chua du 2 moc/i.test(s)) return { text: t(lang, "need2"), tone: "muted" };
    return { text: s, tone: "muted" };
  }
  function crossCheckText(raw, lang) {
    var k = { KHOP: "xcOk", LECH: "xcDiff", MOT_NGUON: "xcOne", KHONG_CO_1X2: "xcNone" }[raw];
    return k ? t(lang, k) : "";
  }
  function chip(kind, label, view, id) {
    return '<button type="button" class="act chip tone-' + view.tone + '" data-modal="' + kind + '" data-id="' + id + '"><span class="chl">' + escapeHtml(label) + '</span><span class="chv">' + escapeHtml(view.text) + "</span></button>";
  }

  /** The tran GD2 (Tracking): cung bo cuc voi GD1, nhung gia la gia HIEN TAI do GD2 quet, va 3 nut cuoi la EV / Smart Money / Bay odds. */
  function trackCardHtml(m, ctx) {
    var lang = ctx.lang, pinned = !!ctx.pinned, id = escapeHtml(m.match_id);
    var league = String(m.league_name || m.league_code || "").toUpperCase();
    var hc = m.handicap_current, ou = m.overunder_current;
    var hcAway = isBlank(hc) || isNaN(Number(hc)) ? "—" : fmtLine(-Number(hc));
    var upd = isBlank(m.tracking_updated_at) ? "" : '<div class="upd">' + escapeHtml(t(lang, "updatedAt")) + " " + escapeHtml(formatKickoff(m.tracking_updated_at, ctx.tz, lang).split(" - ")[1] || "") + "</div>";
    return '<li class="card track' + (pinned ? " pinned" : "") + '" data-id="' + id + '">' +
      '<div class="cardhead"><span class="league">' + escapeHtml(league) + "</span>" +
      (pinned ? '<span class="pinlabel">' + escapeHtml(t(lang, "pinned")) + "</span>" : "") +
      '<button type="button" class="star' + (pinned ? " on" : "") + '" data-pin="' + id + '" aria-pressed="' + pinned + '" aria-label="' + escapeHtml(t(lang, pinned ? "unpin" : "pin")) + '">' + svg("star", 20) + "</button></div>" +
      '<div class="grid">' +
      '<div class="timewrap"><div class="time">' + svg("clock", 14) + "<span>" + escapeHtml(formatKickoff(m.kickoff_time_gmt7, ctx.tz, lang)) + "</span></div>" + upd + "</div>" +
      '<div class="colh">' + escapeHtml(t(lang, "col1")) + "<small>" + escapeHtml(t(lang, "col1note")) + "</small></div>" +
      '<div class="colh">' + escapeHtml(t(lang, "col2")) + "</div>" +
      '<div class="colh">' + escapeHtml(t(lang, "col3")) + "</div>" +
      '<div class="team">' + escapeHtml(m.home_team || m.match_title) + "</div>" +
      cell(t(lang, "home"), fmtOdd(m.odds_1x2_home_current)) + cell(fmtLine(hc), fmtOdd(m.odds_home_current)) + cell(ouLabel("o", ou), fmtOdd(m.odds_over_current)) +
      '<div class="team">' + escapeHtml(m.away_team || "") + "</div>" +
      cell(t(lang, "draw"), fmtOdd(m.odds_1x2_draw_current)) + cell(hcAway, fmtOdd(m.odds_away_current)) + cell(ouLabel("u", ou), fmtOdd(m.odds_under_current)) +
      chip("ev", t(lang, "ev"), evView(m.expected_edge_current), id) +
      cell(t(lang, "away"), fmtOdd(m.odds_1x2_away_current)) +
      chip("smart", t(lang, "smartMoney"), smartMoneyView(m.smart_money_signal, lang), id) +
      chip("trap", t(lang, "trapOdds"), trapView(m.trap_odds_warning, lang), id) +
      "</div></li>";
  }

  function modalHtml(kind, m, ctx) {
    var lang = ctx.lang, body = "", title = "";
    var teams = escapeHtml((m.home_team || "") + " – " + (m.away_team || ""));
    if (kind === "h2h") {
      title = t(lang, "h2hTitle");
      var h = m.h2h_history;
      if (Array.isArray(h) && h.length) {
        body = "<ul class='list'>" + h.map(function (x) {
          if (x && typeof x === "object") return "<li>" + escapeHtml([x.date, x.home, x.score, x.away].filter(Boolean).join(" · ")) + "</li>";
          return "<li>" + escapeHtml(x) + "</li>";
        }).join("") + "</ul>";
      } else body = "<p class='muted'>" + escapeHtml(t(lang, "h2hNone")) + "</p>";
    } else if (kind === "xg") {
      title = t(lang, "xgTitle");
      var hx = m.xg_home_baseline, ax = m.xg_away_baseline;
      if (hx == null || ax == null) body = "<p class='muted'>" + escapeHtml(t(lang, "missing")) + "</p>";
      else {
        body = "<dl><dt>" + escapeHtml(m.home_team || "") + "</dt><dd>" + Number(hx).toFixed(2) + "</dd><dt>" + escapeHtml(m.away_team || "") + "</dt><dd>" + Number(ax).toFixed(2) + "</dd></dl>" +
          "<p class='muted'>" + escapeHtml(t(lang, m.xg_source === "goals_based_partial" ? "xgNotePartial" : "xgNoteGoals")) + "</p>";
      }
    } else if (kind === "poisson") {
      title = t(lang, "poissonTitle");
      var hp = [m.poisson_home_win_prob, m.poisson_draw_prob, m.poisson_away_win_prob];
      if (hp.some(function (x) { return x == null; })) body = "<p class='muted'>" + escapeHtml(t(lang, "missing")) + "</p>";
      else {
        var lh = Number(m.xg_home_baseline), la = Number(m.xg_away_baseline);
        body = "<dl><dt>" + escapeHtml(t(lang, "home")) + "</dt><dd>" + pctText(hp[0]) + "</dd><dt>" + escapeHtml(t(lang, "draw")) + "</dt><dd>" + pctText(hp[1]) + "</dd><dt>" + escapeHtml(t(lang, "away")) + "</dt><dd>" + pctText(hp[2]) + "</dd></dl>";
        if (isFinite(lh) && isFinite(la) && lh > 0 && la > 0) {
          if (m.xg_source === "goals_based_partial") body += "<p class='muted'>" + escapeHtml(t(lang, "xgNotePartial")) + "</p>";
          body += "<h3>" + escapeHtml(t(lang, "topScores")) + "</h3><ul class='list'>" + topScorelines(lh, la, 5).map(function (s) { return "<li><b>" + escapeHtml(s.score) + "</b> · " + (s.p * 100).toFixed(1) + "%</li>"; }).join("") + "</ul>";
        }
      }
    }
    if (kind === "ev" || kind === "smart" || kind === "trap") {
      var v = kind === "ev" ? evView(m.expected_edge_current) : kind === "smart" ? smartMoneyView(m.smart_money_signal, lang) : trapView(m.trap_odds_warning, lang);
      title = t(lang, kind === "ev" ? "ev" : kind === "smart" ? "smartMoney" : "trapOdds");
      var note = t(lang, kind === "ev" ? "evNote" : kind === "smart" ? "smExplain" : "trapExplain");
      var cc = crossCheckText(m.odds_cross_check_status, lang);
      body = '<p class="bigv tone-' + v.tone + '">' + escapeHtml(v.text) + '</p><p class="muted">' + escapeHtml(note) + "</p>";
      var rows = "";
      if (!isBlank(m.tracking_updated_at)) rows += "<dt>" + escapeHtml(t(lang, "updatedAt")) + "</dt><dd>" + escapeHtml(formatKickoff(m.tracking_updated_at, ctx.tz, lang)) + "</dd>";
      if (cc) rows += "<dt>" + escapeHtml(t(lang, "xcheck")) + "</dt><dd>" + escapeHtml(cc) + "</dd>";
      if (rows) body += "<dl>" + rows + "</dl>";
    }
    return "<h2>" + escapeHtml(title) + '</h2><div class="muted">' + teams + "</div>" + body;
  }

  return {
    LANGS: LANGS, TIMEZONES: TIMEZONES, T: T, ATTRIBUTION: ATTRIBUTION, ICON: ICON,
    t: t, detectLang: detectLang, localeOf: localeOf, detectTz: detectTz, resolveTz: resolveTz,
    footballDayOf: footballDayOf, todayFootballDay: todayFootballDay, shiftDay: shiftDay, toApiDate: toApiDate,
    formatKickoff: formatKickoff, tzOffsetLabel: tzOffsetLabel, tzOptionLabel: tzOptionLabel,
    pctText: pctText, fmtOdd: fmtOdd, scanWindow: scanWindow, windowDay: windowDay, visibleMatches: visibleMatches, fmtLine: fmtLine, escapeHtml: escapeHtml,
    poissonPmf: poissonPmf, topScorelines: topScorelines,
    svg: svg, logoHtml: logoHtml, trackCardHtml: trackCardHtml, evView: evView, smartMoneyView: smartMoneyView, trapView: trapView, cardHtml: cardHtml, modalHtml: modalHtml,
  };
});
