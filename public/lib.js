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
    season: L("2026–2027 Season", "Saison 2026–2027", "Temporada 2026–2027", "Saison 2026–2027", "Stagione 2026–2027", "Mùa giải 2026–2027"),
    stage: L("S", "É", "F", "S", "F", "GĐ"),
    tab1: L("Today", "Aujourd'hui", "Hoy", "Heute", "Oggi", "Hôm nay"),
    tab2: L("Tracking", "Suivi", "Seguimiento", "Verlauf", "Monitoraggio", "Theo dõi"),
    tab3: L("Lock-in", "Verrouillage", "Cierre", "Festlegung", "Blocco", "Chốt"),
    tab4: L("Audit", "Audit", "Auditoría", "Prüfung", "Verifica", "Audit"),
    title1: L("Today's matches", "Matchs du jour", "Partidos de hoy", "Spiele des Tages", "Partite di oggi", "Các trận hôm nay"),
    sub1: L("Football day (UTC). Kick-off times in your time zone.", "Journée de football (UTC). Heures de coup d'envoi dans votre fuseau horaire.", "Jornada de fútbol (UTC). Horas de inicio en tu zona horaria.", "Fußballtag (UTC). Anstoßzeiten in Ihrer Zeitzone.", "Giornata calcistica (UTC). Orari di inizio nel tuo fuso orario.", "Ngày bóng đá (UTC). Giờ đá theo múi giờ bạn chọn."),
    title2: L("Market tracking", "Suivi du marché", "Seguimiento del mercado", "Marktverlauf", "Monitoraggio del mercato", "Theo dõi biến động"),
    title3: L("Line-up lock-in", "Verrouillage des compositions", "Cierre de alineaciones", "Aufstellungen festlegen", "Blocco delle formazioni", "Chốt theo đội hình"),
    title4: L("Post-match audit", "Audit après match", "Auditoría posterior al partido", "Prüfung nach dem Spiel", "Verifica post-partita", "Kiểm toán sau trận"),
    soon: L("This stage arrives in a later step.", "Cette étape arrive dans une prochaine étape.", "Esta fase llegará en un paso posterior.", "Diese Stufe folgt in einem späteren Schritt.", "Questa fase arriverà in un passaggio successivo.", "Giai đoạn này sẽ có ở bước sau."),
    col1: L("Full time · 1X2", "Temps réglementaire · 1X2", "Tiempo completo · 1X2", "Spielende · 1X2", "Tempo pieno · 1X2", "Toàn trận · 1X2"),
    col1note: L("(model %)", "(modèle %)", "(modelo %)", "(Modell %)", "(modello %)", "(mô hình %)"),
    col2: L("Full time · Handicap", "Temps réglementaire · Handicap", "Tiempo completo · Hándicap", "Spielende · Handicap", "Tempo pieno · Handicap", "Toàn trận · Cược chấp"),
    col3: L("Full time · Over/Under", "Temps réglementaire · Plus/Moins", "Tiempo completo · Más/Menos", "Spielende · Über/Unter", "Tempo pieno · Over/Under", "Toàn trận · Tài/Xỉu"),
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
    empty: L("No matches for this day.", "Aucun match ce jour-là.", "No hay partidos este día.", "Keine Spiele an diesem Tag.", "Nessuna partita in questo giorno.", "Chưa có trận nào cho ngày này."),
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
    var fmt = new Intl.DateTimeFormat(localeOf(lang), { timeZone: resolveTz(tz), day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    var parts = fmt.formatToParts(new Date(iso)), o = {};
    parts.forEach(function (p) { o[p.type] = p.value; });
    return o.day + " " + String(o.month).replace(/\.$/, "") + " · " + o.hour + ":" + o.minute;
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
    var hasProb = [m.poisson_home_win_prob, m.poisson_draw_prob, m.poisson_away_win_prob].every(function (x) { return x !== null && x !== undefined; });
    var league = String(m.league_name || m.league_code || "").toUpperCase();
    var h = hasProb ? pctText(m.poisson_home_win_prob) : "—", d = hasProb ? pctText(m.poisson_draw_prob) : "—", a = hasProb ? pctText(m.poisson_away_win_prob) : "—";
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
      (hasProb ? "" : '<div class="note">' + escapeHtml(t(lang, "missing")) + "</div>") +
      (m.ft_score_actual ? '<div class="note ok">' + escapeHtml(t(lang, "result")) + ": " + escapeHtml(m.ft_score_actual) + "</div>" : "") +
      "</li>";
    return out;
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
      body = "<dl><dt>" + escapeHtml(t(lang, "xgHome")) + "</dt><dd>" + escapeHtml(m.xg_home_baseline == null ? "—" : m.xg_home_baseline) + "</dd>" +
        "<dt>" + escapeHtml(t(lang, "xgAway")) + "</dt><dd>" + escapeHtml(m.xg_away_baseline == null ? "—" : m.xg_away_baseline) + "</dd>" +
        "<dt>" + escapeHtml(t(lang, "xgSource")) + "</dt><dd>" + escapeHtml(m.xg_source === "goals_based" ? t(lang, "xgGoals") : (m.xg_source || "—")) + "</dd></dl>";
    } else if (kind === "poisson") {
      title = t(lang, "poissonTitle");
      var hp = [m.poisson_home_win_prob, m.poisson_draw_prob, m.poisson_away_win_prob];
      if (hp.some(function (x) { return x == null; })) body = "<p class='muted'>" + escapeHtml(t(lang, "missing")) + "</p>";
      else {
        var lh = Number(m.xg_home_baseline), la = Number(m.xg_away_baseline);
        body = "<dl><dt>" + escapeHtml(t(lang, "home")) + "</dt><dd>" + pctText(hp[0]) + "</dd><dt>" + escapeHtml(t(lang, "draw")) + "</dt><dd>" + pctText(hp[1]) + "</dd><dt>" + escapeHtml(t(lang, "away")) + "</dt><dd>" + pctText(hp[2]) + "</dd></dl>";
        if (isFinite(lh) && isFinite(la) && lh > 0 && la > 0) {
          body += "<h3>" + escapeHtml(t(lang, "topScores")) + "</h3><ul class='list'>" + topScorelines(lh, la, 5).map(function (s) { return "<li><b>" + escapeHtml(s.score) + "</b> · " + (s.p * 100).toFixed(1) + "%</li>"; }).join("") + "</ul>";
        }
      }
    }
    return "<h2>" + escapeHtml(title) + '</h2><div class="muted">' + teams + "</div>" + body;
  }

  return {
    LANGS: LANGS, TIMEZONES: TIMEZONES, T: T, ATTRIBUTION: ATTRIBUTION, ICON: ICON,
    t: t, detectLang: detectLang, localeOf: localeOf, detectTz: detectTz, resolveTz: resolveTz,
    footballDayOf: footballDayOf, todayFootballDay: todayFootballDay, shiftDay: shiftDay, toApiDate: toApiDate,
    formatKickoff: formatKickoff, tzOffsetLabel: tzOffsetLabel, tzOptionLabel: tzOptionLabel,
    pctText: pctText, fmtOdd: fmtOdd, fmtLine: fmtLine, escapeHtml: escapeHtml,
    poissonPmf: poissonPmf, topScorelines: topScorelines,
    svg: svg, logoHtml: logoHtml, cardHtml: cardHtml, modalHtml: modalHtml,
  };
});
