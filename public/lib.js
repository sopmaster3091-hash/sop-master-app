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

  var TIMEZONES = ["auto", "Asia/Ho_Chi_Minh", "Europe/London", "Europe/Paris", "Europe/Madrid", "Europe/Berlin", "Europe/Rome"];
  // Ten hien thi mui gio theo ngon ngu (en, fr, es, de, it, vi)
  var TZ_NAMES = {
    "Asia/Ho_Chi_Minh": L("Ho Chi Minh City", "Hô Chi Minh-Ville", "Ciudad Ho Chi Minh", "Ho-Chi-Minh-Stadt", "Ho Chi Minh", "TP.HCM"),
    "Europe/London": L("London", "Londres", "Londres", "London", "Londra", "Anh"),
    "Europe/Paris": L("Paris", "Paris", "París", "Paris", "Parigi", "Pháp"),
    "Europe/Madrid": L("Madrid", "Madrid", "Madrid", "Madrid", "Madrid", "Tây Ban Nha"),
    "Europe/Berlin": L("Berlin", "Berlin", "Berlín", "Berlin", "Berlino", "Đức"),
    "Europe/Rome": L("Rome", "Rome", "Roma", "Rom", "Roma", "Ý"),
  };

  // Thu tu ngon ngu moi khoa: en, fr, es, de, it, vi
  function L(en, fr, es, de, it, vi) { return { en: en, fr: fr, es: es, de: de, it: it, vi: vi }; }
  var T = {
    season: L("2026–2027 Season", "Saison 2026–2027", "Temporada 2026–2027", "Saison 2026–2027", "Stagione 2026–2027", "Mùa giải 2026–2027"),
    stage: L("S", "É", "F", "S", "F", "GĐ"),
    tab1: L("Today", "Aujourd'hui", "Hoy", "Heute", "Oggi", "Kèo Hôm Nay"),
    tab2: L("Tracking", "Suivi", "Seguimiento", "Verlauf", "Monitoraggio", "Theo dõi kèo"),
    tab3: L("Lock-in", "Verrouillage", "Cierre", "Festlegung", "Blocco", "Chốt kèo"),
    tab4: L("Audit", "Audit", "Auditoría", "Prüfung", "Verifica", "Kiểm toán"),
    title1: L("Today's odds", "Cotes du jour", "Cuotas de hoy", "Quoten heute", "Quote di oggi", "Kèo Hôm Nay"),
    title2: L("Market tracking", "Suivi du marché", "Seguimiento del mercado", "Marktverlauf", "Monitoraggio del mercato", "Theo dõi kèo"),
    title3: L("Line-up lock-in", "Verrouillage des compositions", "Cierre de alineaciones", "Aufstellungen festlegen", "Blocco delle formazioni", "Chốt kèo"),
    title4: L("Post-match audit", "Audit après match", "Auditoría posterior al partido", "Prüfung nach dem Spiel", "Verifica post-partita", "Kiểm toán sau trận"),
    soon: L("This stage arrives in a later step.", "Cette étape arrive dans une prochaine étape.", "Esta fase llegará en un paso posterior.", "Diese Stufe folgt in einem späteren Schritt.", "Questa fase arriverà in un passaggio successivo.", "Giai đoạn này sẽ có ở bước sau."),
    col1: L("Full time · 1X2", "Temps réglementaire · 1X2", "Tiempo completo · 1X2", "Spielende · 1X2", "Tempo pieno · 1X2", "Toàn Trận - 1X2"),
    col1note: L("(European)", "(européen)", "(europeo)", "(europäisch)", "(europeo)", "(Châu Âu)"),
    col2: L("Full time · Handicap", "Temps réglementaire · Handicap", "Tiempo completo · Hándicap", "Spielende · Handicap", "Tempo pieno · Handicap", "Toàn Trận - Cược Chấp"),
    col3: L("Full time · Over/Under", "Temps réglementaire · Plus/Moins", "Tiempo completo · Más/Menos", "Spielende · Über/Unter", "Tempo pieno · Over/Under", "Toàn Trận - Tài/Xỉu"),
    home: L("Home", "Domicile", "Local", "Heim", "Casa", "Đội nhà"),
    draw: L("Draw", "Nul", "Empate", "Unentschieden", "Pareggio", "Hòa"),
    away: L("Away", "Extérieur", "Visitante", "Auswärts", "Trasferta", "Đội khách"),
    btnH2H: L("H2H", "H2H", "H2H", "H2H", "H2H", "H2H"),
    btnXg: L("xG Base", "xG Base", "xG Base", "xG Base", "xG Base", "xG Base"),
    btnPoisson: L("Poisson", "Poisson", "Poisson", "Poisson", "Poisson", "Poisson"),
    
    colSide: L("Side bets", "Paris annexes", "Apuestas extra", "Zusatzwetten", "Scommesse extra", "Kèo phụ"),
    colSideNote: L("(Corners · Cards)", "(Corners · Cartons)", "(Córners · Tarjetas)", "(Ecken · Karten)", "(Corner · Cartellini)", "(Góc · Thẻ)"),
    btnCorner: L("Corners", "Corners", "Córners", "Ecken", "Corner", "Phạt góc"),
    btnCard: L("Cards", "Cartons", "Tarjetas", "Karten", "Cartellini", "Thẻ phạt"),
    btnForm: L("Form", "Forme", "Forma", "Form", "Forma", "Phong độ"),
    btnMove: L("Movement", "Mouvement", "Movimiento", "Bewegung", "Movimento", "Biến động"),
    cornerTitle: L("Corners", "Corners", "Córners", "Ecken", "Corner", "Phạt góc"),
    cardTitle: L("Cards", "Cartons", "Tarjetas", "Karten", "Cartellini", "Thẻ phạt"),
    formTitle: L("Last 5 matches", "5 derniers matchs", "Últimos 5 partidos", "Letzte 5 Spiele", "Ultime 5 partite", "Phong độ 5 trận gần nhất"),
    formLegend: L("(Latest first, left to right)", "(Le plus récent à gauche, puis vers la droite)", "(Más reciente a la izquierda, hacia la derecha)", "(Neuestes links, dann nach rechts)", "(Più recente a sinistra, poi verso destra)", "(Mới nhất từ trái sang phải)"),
    moveTitle: L("Odds movement", "Mouvement des cotes", "Movimiento de cuotas", "Quotenbewegung", "Movimento delle quote", "Biến động kèo"),
    sideHome: L("Home", "Domicile", "Local", "Heim", "Casa", "Nhà"),
    sideAway: L("Away", "Extérieur", "Visitante", "Auswärts", "Ospite", "Khách"),
    sideOver: L("Over", "Plus", "Más", "Über", "Over", "Tài"),
    sideUnder: L("Under", "Moins", "Menos", "Unter", "Under", "Xỉu"),
    formGf: L("Goals scored (avg)", "Buts marqués (moy.)", "Goles a favor (media)", "Erzielte Tore (Ø)", "Gol fatti (media)", "Bàn thắng TB"),
    formGa: L("Goals conceded (avg)", "Buts encaissés (moy.)", "Goles en contra (media)", "Gegentore (Ø)", "Gol subiti (media)", "Bàn thua TB"),
    moveOpen: L("Open", "Ouverture", "Apertura", "Eröffnung", "Apertura", "Mở"),
    moveNow: L("Now", "Actuel", "Actual", "Aktuell", "Attuale", "Hiện tại"),
    moveChg: L("Change", "Var.", "Cambio", "Änd.", "Var.", "Đổi"),
    secFull: L("Full time", "Temps réglementaire", "Tiempo completo", "Spielende", "Tempo pieno", "Toàn trận"),
    secCorner: L("Corners", "Corners", "Córners", "Ecken", "Corner", "Phạt góc"),
    secCard: L("Cards", "Cartons", "Tarjetas", "Karten", "Cartellini", "Thẻ phạt"),
    finished: L("FINISHED", "TERMINÉ", "FINALIZADO", "BEENDET", "TERMINATA", "ĐÃ KẾT THÚC"),
    ev: L("EV", "EV", "EV", "EV", "EV", "EV"),
    smartMoney: L("Smart Money", "Smart Money", "Smart Money", "Smart Money", "Smart Money", "Smart Money"),
    trapOdds: L("Odds trap", "Piège de cotes", "Trampa de cuotas", "Quoten-Falle", "Trappola quote", "Bẫy Odds"),
    curLine: L("Current line", "Ligne actuelle", "Línea actual", "Aktuelle Linie", "Linea attuale", "Kèo hiện tại"),
    hcShort: L("Handicap", "Handicap", "Hándicap", "Handicap", "Handicap", "Chấp"),
    ouShort: L("Over/Under", "Plus/Moins", "Más/Menos", "Über/Unter", "Over/Under", "Tài/Xỉu"),
    smStable: L("Stable", "Stable", "Estable", "Stabil", "Stabile", "Ổn định"),
    smHome: L("Moving towards home", "Vers l'équipe à domicile", "Hacia el local", "Richtung Heim", "Verso la squadra di casa", "Nghiêng về nhà"),
    smAway: L("Moving towards away", "Vers l'équipe à l'extérieur", "Hacia el visitante", "Richtung Auswärts", "Verso la squadra ospite", "Nghiêng về khách"),
    smHomeWeak: L("Slightly towards home (unconfirmed)", "Légèrement vers le domicile (non confirmé)", "Ligeramente hacia el local (sin confirmar)", "Leicht Richtung Heim (unbestätigt)", "Leggermente verso la squadra di casa (non confermato)", "Nghiêng nhẹ về nhà (chưa xác nhận)"),
    smAwayWeak: L("Slightly towards away (unconfirmed)", "Légèrement vers l'extérieur (non confirmé)", "Ligeramente hacia el visitante (sin confirmar)", "Leicht Richtung Auswärts (unbestätigt)", "Leggermente verso la squadra ospite (non confermato)", "Nghiêng nhẹ về khách (chưa xác nhận)"),
    smConflict: L("Mixed signals (no conclusion)", "Signaux contradictoires (pas de conclusion)", "Señales opuestas (sin conclusión)", "Widersprüchliche Signale (kein Ergebnis)", "Segnali contrastanti (nessuna conclusione)", "Tín hiệu ngược chiều (chưa kết luận)"),
    need2: L("Needs 2 snapshots", "2 relevés requis", "Requiere 2 muestras", "2 Messpunkte nötig", "Servono 2 rilevazioni", "Chưa đủ 2 mốc"),
    trapYes: L("Odds trap detected", "Piège détecté", "Trampa detectada", "Falle erkannt", "Trappola rilevata", "Phát hiện bẫy Odds"),
    trapNo: L("None detected", "Aucun", "Ninguna", "Keine erkannt", "Nessuna", "Không phát hiện"),
    noData: L("No data yet", "Pas encore de données", "Sin datos aún", "Noch keine Daten", "Nessun dato", "Chưa có dữ liệu"),
    updatedAt: L("Updated", "Mis à jour", "Actualizado", "Aktualisiert", "Aggiornato", "Cập nhật"),
    xcheck: L("Source check", "Contrôle des sources", "Control de fuentes", "Quellenabgleich", "Controllo fonti", "Đối chiếu nguồn"),
    xcOk: L("Match", "Concordant", "Coincide", "Stimmt", "Coerente", "Khớp"),
    xcDiff: L("Mismatch", "Divergent", "Difiere", "Abweichend", "Discordante", "Lệch"),
    xcOne: L("Single source", "Source unique", "Una fuente", "Eine Quelle", "Una fonte", "1 nguồn"),
    xcNone: L("No 1X2", "Pas de 1X2", "Sin 1X2", "Kein 1X2", "Nessun 1X2", "Không có 1X2"),
    evNote: L("EV = model minus market probability (points %). Smart Money = line movement only.", "EV = probabilité modèle moins marché (points %). Smart Money = mouvement des lignes uniquement.", "EV = probabilidad del modelo menos mercado (puntos %). Smart Money = solo movimiento de líneas.", "EV = Modell- minus Marktwahrscheinlichkeit (Prozentpunkte). Smart Money = nur Linienbewegung.", "EV = probabilità modello meno mercato (punti %). Smart Money = solo movimento delle linee.", "EV = xác suất mô hình trừ thị trường (điểm %). Smart Money chỉ dựa trên dịch chuyển kèo."),
    smExplain: L("Based on how the lines moved: the last ~1h (3h vs 2h before kick-off) and versus the opening line. Only labelled when both agree. Not real betting money unless a money-flow source is attached.", "Basé sur le mouvement des lignes : la dernière heure (3 h et 2 h avant le coup d'envoi) et la ligne d'ouverture. Indiqué seulement si les deux concordent. Ce n'est pas de l'argent réel sans source de flux d'argent.", "Basado en el movimiento de las líneas: la última hora (3 h y 2 h antes) y la línea de apertura. Solo se etiqueta si coinciden. No es dinero real sin una fuente de flujo de dinero.", "Basiert auf der Linienbewegung: letzte ~1 Std. (3 Std. vs. 2 Std. vor Anpfiff) und Eröffnungslinie. Nur bei Übereinstimmung. Kein echtes Geld ohne Geldfluss-Quelle.", "Basato sul movimento delle linee: ultima ora (3 h e 2 h prima) e linea di apertura. Indicato solo se concordano. Non è denaro reale senza una fonte di flusso di denaro.", "Dựa trên dịch chuyển kèo: khoảng 1 giờ gần nhất (T-3h và T-2h) và so với kèo mở cửa GĐ1. Chỉ gắn nhãn khi hai hướng cùng chiều. Chưa phải tiền thật nếu chưa có nguồn dòng tiền."),
    trapExplain: L("Flagged when the handicap shrinks but the price on the favourite rises unusually (rule R5).", "Signalé quand le handicap diminue alors que la cote du favori monte de façon inhabituelle (règle R5).", "Se marca cuando el hándicap baja pero la cuota del favorito sube de forma inusual (regla R5).", "Wird gemeldet, wenn das Handicap sinkt, aber die Quote des Favoriten ungewöhnlich steigt (Regel R5).", "Segnalata quando l'handicap scende ma la quota del favorito sale in modo anomalo (regola R5).", "Cảnh báo khi kèo chấp giảm nhưng giá cửa trên lại tăng bất thường (quy tắc R5)."),
    pinned: L("PINNED", "ÉPINGLÉ", "FIJADO", "ANGEPINNT", "FISSATO", "ĐÃ GHIM"),
    pin: L("Pin match", "Épingler le match", "Fijar partido", "Spiel anpinnen", "Fissa la partita", "Ghim trận"),
    unpin: L("Unpin match", "Désépingler le match", "Quitar fijado", "Pin entfernen", "Rimuovi dai fissati", "Bỏ ghim"),
    loading: L("Loading…", "Chargement…", "Cargando…", "Wird geladen…", "Caricamento…", "Đang tải…"),
    errorLoad: L("Could not load data", "Impossible de charger les données", "No se pudieron cargar los datos", "Daten konnten nicht geladen werden", "Impossibile caricare i dati", "Không tải được dữ liệu"),
    errorNet: L("No connection to the server.", "Pas de connexion au serveur.", "Sin conexión con el servidor.", "Keine Verbindung zum Server.", "Nessuna connessione al server.", "Không kết nối được máy chủ."),
    empty: L("No matches for this day.", "Aucun match ce jour-là.", "No hay partidos este día.", "Keine Spiele an diesem Tag.", "Nessuna partita in questo giorno.", "Chưa có trận nào cho ngày này."),
    missing: L("Data missing: no prediction shown.", "Données manquantes : aucune prédiction affichée.", "Faltan datos: no se muestra predicción.", "Daten fehlen: keine Vorhersage angezeigt.", "Dati mancanti: nessuna previsione mostrata.", "Thiếu dữ liệu: chưa có dự đoán."),
    tzLabel: L("Time zone", "Fuseau horaire", "Zona horaria", "Zeitzone", "Fuso orario", "Múi giờ"),
    langLabel: L("Language", "Langue", "Idioma", "Sprache", "Lingua", "Ngôn ngữ"),
    tzAuto: L("My device", "Mon appareil", "Mi dispositivo", "Mein Gerät", "Il mio dispositivo", "Theo thiết bị"),
    close: L("Close", "Fermer", "Cerrar", "Schließen", "Chiudi", "Đóng"),
    h2hTitle: L("Head-to-head", "Confrontations directes", "Enfrentamientos directos", "Direkter Vergleich", "Scontri diretti", "Lịch sử đối đầu"),
    h2hNone3y: L("No head-to-head meetings in the last 3 years.", "Aucune confrontation au cours des 3 dernières années.", "Sin enfrentamientos directos en los últimos 3 años.", "Keine direkten Duelle in den letzten 3 Jahren.", "Nessun precedente negli ultimi 3 anni.", "Chưa có lịch sử đối đầu trong vòng 3 năm."),
    h2hNone: L("No head-to-head data yet.", "Pas encore de données de confrontations.", "Aún no hay datos de enfrentamientos.", "Noch keine Daten zum direkten Vergleich.", "Ancora nessun dato sugli scontri diretti.", "Chưa có dữ liệu đối đầu."),
    xgTitle: L("xG SopMaster", "xG SopMaster", "xG SopMaster", "xG SopMaster", "xG SopMaster", "xG SopMaster"),
    xgHome: L("Home expected goals", "Buts attendus domicile", "Goles esperados local", "Erwartete Tore Heim", "Gol attesi casa", "Bàn thắng kỳ vọng đội nhà"),
    xgAway: L("Away expected goals", "Buts attendus extérieur", "Goles esperados visitante", "Erwartete Tore Auswärts", "Gol attesi trasferta", "Bàn thắng kỳ vọng đội khách"),
    xgSource: L("Source", "Source", "Fuente", "Quelle", "Fonte", "Nguồn"),
    xgGoals: L("Calculated from goals (no xG)", "Calculé à partir des buts (sans xG)", "Calculado con goles recientes (sin xG)", "Aus Toren berechnet (ohne xG)", "Calcolato dai gol (senza xG)", "xG tính từ bàn thắng"),
    poissonTitle: L("Poisson model", "Modèle de Poisson", "Modelo de Poisson", "Poisson-Modell", "Modello di Poisson", "Mô hình Poisson"),
    topScores: L("Most likely scores", "Scores les plus probables", "Marcadores más probables", "Wahrscheinlichste Ergebnisse", "Risultati più probabili", "Tỷ số có khả năng nhất"),
    result: L("Result", "Résultat", "Resultado", "Ergebnis", "Risultato", "Kết quả"),
    attr: L("Fixtures and results: Football data provided by the Football-Data.org API.", "Calendrier et résultats : données fournies par Football-Data.org API.", "Calendario y resultados: datos de Football-Data.org API.", "Spielplan und Ergebnisse: Daten von Football-Data.org API.", "Calendario e risultati: dati forniti da Football-Data.org API.", "Lịch thi đấu và kết quả: dữ liệu bóng đá do Football-Data.org API cung cấp."),
    disclaimer: L(
      "Predictions are for information only. No bets are accepted and there are no bookmaker links. Missing data is shown as missing, never filled in.",
      "Les prédictions sont données à titre informatif. Aucun pari n'est accepté et il n'y a aucun lien vers un bookmaker. Les données manquantes sont signalées comme telles, jamais complétées.",
      "Las predicciones son solo informativas. No se aceptan apuestas ni hay enlaces a casas de apuestas. Los datos que faltan se muestran como faltantes, nunca se rellenan.",
      "Vorhersagen dienen nur der Information. Es werden keine Wetten angenommen und es gibt keine Links zu Buchmachern. Fehlende Daten werden als fehlend angezeigt, nie ergänzt.",
      "Le previsioni sono solo informative. Non si accettano scommesse e non ci sono link a bookmaker. I dati mancanti sono indicati come mancanti, mai compilati.",
      "Dự đoán chỉ để tham khảo, không phải lời khuyên cá cược, không liên kết nhà cái. Chỉ thuần phân tích thống kê."),
  };
  var ATTRIBUTION = "Fixtures and results: Football data provided by the Football-Data.org API.";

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

  /** Dinh dang "08/12 - 00:30" theo mui gio chon (mac dinh GMT+7). */
  function formatKickoff(iso, tz, lang) {
    if (!iso) return "";
    var fmt = new Intl.DateTimeFormat("en-GB", { timeZone: resolveTz(tz || "Asia/Ho_Chi_Minh"), day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    var parts = fmt.formatToParts(new Date(iso)), o = {};
    parts.forEach(function (p) { o[p.type] = p.value; });
    return o.day + "/" + o.month + " - " + o.hour + ":" + o.minute;
  }
  /** Ngay dang YYYY-MM-DD thanh dd/mm/yyyy. */
  function tzOffsetLabel(tz, now) {
    try {
      var parts = new Intl.DateTimeFormat("en", { timeZone: resolveTz(tz), timeZoneName: "shortOffset" }).formatToParts(now || new Date());
      var n = parts.filter(function (p) { return p.type === "timeZoneName"; })[0];
      return n ? n.value.replace("GMT", "UTC").replace(/^UTC[+-]0$/, "UTC") : "";
    } catch (e) { return ""; }
  }
  function tzName(tz, lang) {
    var key = tz === "Asia/Saigon" ? "Asia/Ho_Chi_Minh" : tz;   // trinh duyet cu van bao ten "Saigon"
    var e = TZ_NAMES[key];
    return e ? e[lang] || e.en : key.replace(/_/g, " ");
  }
  function tzOptionLabel(tz, lang, now) {
    var name = tz === "auto" ? t(lang, "tzAuto") + " (" + tzName(detectTz(), lang) + ")" : tzName(tz, lang);
    return name + " · " + tzOffsetLabel(tz, now);
  }

  // ---------- dinh dang so ----------
  function pctText(x) {
    if (x === null || x === undefined || x === "" || isNaN(Number(x))) return "—";
    var v = Number(x);
    return Math.round(v <= 1 ? v * 100 : v) + "%";
  }
  function fmtOdd(x) { return x === null || x === undefined || x === "" || isNaN(Number(x)) ? "—" : Number(x).toFixed(2); }
  // Chap va Tai/Xiu duoc LUU kieu HK (thap phan - 1, xem hongKong() trong openingOdds.ts); hien thi doi lai thap phan (0.86 -> 1.86) de dong bo voi 1X2.
  function fmtHk(x) { return x === null || x === undefined || x === "" || isNaN(Number(x)) ? "—" : (Number(x) + 1).toFixed(2); }
  // Cua so van hanh = ca ngay UTC (trung ngay trong Match_ID). Gio VN chi de hien thi gio da. Phai khop src/time.ts.
  function scanWindow(nowMs) { var d0 = Math.floor(nowMs / 86400000) * 86400000; return { from: d0, to: d0 + 86400000 }; }
  /** Ngay bong da (UTC, dang YYYY-MM-DD): chi doi khi qua 00:00 UTC. */
  function windowDay(nowMs) { return footballDayOf(new Date(nowMs)); }
  /** Chi giu tran cua ngay UTC hien tai. Tran da da xong VAN HIEN, het ngay UTC moi mat. */
  function visibleMatches(rows, nowMs) {
    var w = scanWindow(nowMs);
    return (rows || []).filter(function (m) { var k = Date.parse(m.kickoff_time_gmt7); return isFinite(k) && k >= w.from && k < w.to; });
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
    swords: '<path d="M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2M14.5 6.5 18 3h3v3l-3.5 3.5M5 14l4 4M7 17l-3 3M3 19l2 2"/>',
    bar: '<line x1="12" y1="20" x2="12" y2="10"/><line x1="18" y1="20" x2="18" y2="4"/><line x1="6" y1="20" x2="6" y2="16"/>',
    dice: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1"/><circle cx="15.5" cy="15.5" r="1"/><circle cx="15.5" cy="8.5" r="1"/><circle cx="8.5" cy="15.5" r="1"/>',
    flag: '<path d="M4 22V4"/><path d="M4 4h13l-2 4 2 4H4"/>',
    activity: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    audit: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><circle cx="11.5" cy="14.5" r="2.5"/><line x1="13.3" y1="16.3" x2="15" y2="18"/>',
    alert: '<path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    coins: '<circle cx="12" cy="12" r="9"/><path d="M12 7v10"/><path d="M14.5 9.5h-3.2a1.6 1.6 0 0 0 0 3.2h1.4a1.6 1.6 0 0 1 0 3.2H9.5"/>',
    card: '<rect x="8" y="3" width="8" height="18" rx="2"/>',
    trend: '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
    clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    clipboard: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
  };
  function svg(name, size, extra) {
    return '<svg class="ic' + (extra ? " " + extra : "") + '" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[name] + "</svg>";
  }

  // Chu "O" cua SopMaster la qua bong (anh nguoi dung cung cap: qua bong bay co vet quet). PNG nen trong suot, mau #0f172a, nhung thang trong SVG.
  // Tam qua bong nam o ~70 phan tram chieu ngang, ~30 phan tram chieu cao cua anh; index.html can chinh de tam qua bong ngang hang voi chu thuong.
  var BALL = '<svg class="ball" viewBox="0 0 240 222" aria-hidden="true" focusable="false"><image href="data:image/png;base64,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" width="240" height="222"/></svg>';

  function logoHtml() { return 'S' + BALL + 'pMaster'; }

  /** Logo CLB (chi nhan https); chua co logo thi ve khien co chu cai dau. */
  function teamLogo(url, name) {
    if (typeof url === "string" && /^https:\/\//.test(url)) return '<img class="tlogo" src="' + escapeHtml(url) + '" alt="" loading="lazy" referrerpolicy="no-referrer">';
    return '<svg class="tlogo" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 3 5v7c0 5 4 8.5 9 10 5-1.5 9-5 9-10V5z" fill="#334155" stroke="#94a3b8"/><text x="12" y="16" text-anchor="middle" font-size="11" font-weight="800" fill="#fff">' + escapeHtml(String(name || "?").charAt(0).toUpperCase()) + "</text></svg>";
  }

  function cell(label, value) {
    return '<div class="cell"><span class="cl">' + escapeHtml(label) + '</span><span class="cv">' + escapeHtml(value) + "</span></div>";
  }
  /** Dong tai/xiu: khong dau +, bo so 0 thua (3.00 -> "3", 2.50 -> "2.5", 2.75 -> "2.75"). */
  function fmtTotal(x) { return String(Math.round(Number(x) * 100) / 100); }
  function ouLabel(prefix, line) { return line === null || line === undefined || line === "" || isNaN(Number(line)) ? "—" : prefix + fmtTotal(line); }

  // ---------- the tran: ty so, nut keo phu ----------
  /** "2-1" -> [2, 1]; chua co ket qua -> null. Ty so chi hien khi tran da ket thuc. */
  function scoreParts(m) {
    var r = /^(\d+)\s*-\s*(\d+)$/.exec(String(m.ft_score_actual === null || m.ft_score_actual === undefined ? "" : m.ft_score_actual));
    return r ? [r[1], r[2]] : null;
  }
  /** Ten doi + ty so xep doc ngay sau ten (GD1, GD2). */
  function teamHtml(name, goals, logo) {
    return '<div class="team">' + teamLogo(logo, name) + '<span class="tn">' + escapeHtml(name) + "</span>" + (goals === null || goals === undefined || goals === false ? "" : '<b class="tsc">' + escapeHtml(goals) + "</b>") + "</div>";
  }
  function finBadge(m, lang) { return scoreParts(m) ? '<span class="badge tone-muted">' + escapeHtml(t(lang, "finished")) + "</span>" : ""; }
  function sideBtn(kind, id, icon, label, cls) {
    return '<button type="button" class="act ' + cls + '" data-modal="' + kind + '" data-id="' + id + '">' + svg(icon, 18) + "<span>" + escapeHtml(label) + "</span></button>";
  }

  function cardHtml(m, ctx) {
    var lang = ctx.lang, pinned = !!ctx.pinned;
    var hasProb = [m.poisson_home_win_prob, m.poisson_draw_prob, m.poisson_away_win_prob].every(function (x) { return x !== null && x !== undefined; });
    var league = String(m.league_name || m.league_code || "").toUpperCase();
    var h = fmtOdd(m.odds_1x2_home_opening), d = fmtOdd(m.odds_1x2_draw_opening), a = fmtOdd(m.odds_1x2_away_opening);
    var id = escapeHtml(m.match_id), sc = scoreParts(m);
    var out = '<li class="card' + (pinned ? " pinned" : "") + '" data-id="' + id + '">' +
      '<div class="cardhead"><span class="league">' + escapeHtml(league) + "</span>" +
      (pinned ? '<span class="pinlabel">' + escapeHtml(t(lang, "pinned")) + "</span>" : "") +
      finBadge(m, lang) + '<button type="button" class="star' + (pinned ? " on" : "") + '" data-pin="' + id + '" aria-pressed="' + pinned + '" aria-label="' + escapeHtml(t(lang, pinned ? "unpin" : "pin")) + '">' + svg("star", 20) + "</button></div>" +
      '<div class="grid">' +
      '<div class="time">' + svg("clock", 14) + "<span>" + escapeHtml(formatKickoff(m.kickoff_time_gmt7, ctx.tz, lang)) + "</span></div>" +
      '<div class="colh">' + escapeHtml(t(lang, "col1")) + '<small>' + escapeHtml(t(lang, "col1note")) + "</small></div>" +
      '<div class="colh">' + escapeHtml(t(lang, "col2")) + "</div>" +
      '<div class="colh">' + escapeHtml(t(lang, "col3")) + "</div>" +
      '<div class="colh">' + escapeHtml(t(lang, "colSide")) + "<small>" + escapeHtml(t(lang, "colSideNote")) + "</small></div>" +
      teamHtml(m.home_team || m.match_title, sc && sc[0], m.home_logo) +
      cell(t(lang, "home"), h) + cell(fmtLine(m.handicap_opening), fmtHk(m.odds_home_opening)) + cell(ouLabel("o", m.overunder_opening), fmtHk(m.odds_over_opening)) +
      sideBtn("corner", id, "flag", t(lang, "btnCorner"), "violet") +
      teamHtml(m.away_team || "", sc && sc[1], m.away_logo) +
      cell(t(lang, "draw"), d) +
      cell(m.handicap_opening === null || m.handicap_opening === undefined ? "—" : fmtLine(-Number(m.handicap_opening)), fmtHk(m.odds_away_opening)) +
      cell(ouLabel("u", m.overunder_opening), fmtHk(m.odds_under_opening)) +
      sideBtn("card", id, "card", t(lang, "btnCard"), "amber") +
      '<button type="button" class="act" data-modal="h2h" data-id="' + id + '">' + svg("swords", 18) + "<span>" + escapeHtml(t(lang, "btnH2H")) + "</span></button>" +
      cell(t(lang, "away"), a) +
      '<button type="button" class="act cyan" data-modal="xg" data-id="' + id + '">' + svg("bar", 18) + "<span>" + escapeHtml(t(lang, "btnXg")) + "</span></button>" +
      '<button type="button" class="act green" data-modal="poisson" data-id="' + id + '">' + svg("dice", 18) + "<span>" + escapeHtml(t(lang, "btnPoisson")) + "</span></button>" +
      sideBtn("form", id, "trend", t(lang, "btnForm"), "pink") +
      "</div>" +
      (hasProb ? "" : '<div class="note">' + escapeHtml(t(lang, "missing")) + "</div>") +
      "</li>";
    return out;
  }

  // ---------- GD2: EV, Smart Money, bay odds ----------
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
    if (s.indexOf("[BIEN DONG NHE]") === 0) return { text: t(lang, /khach/i.test(s) ? "smAwayWeak" : "smHomeWeak"), tone: "muted" };
    if (/^Bien dong nguoc/i.test(s)) return { text: t(lang, "smConflict"), tone: "muted" };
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
    return '<button type="button" class="act chip tone-' + view.tone + '" data-modal="' + kind + '" data-id="' + id + '"><span class="chl">' + escapeHtml(label) + '</span></button>';
  }

  /** The tran GD2 (Tracking): cung bo cuc voi GD1, nhung gia la gia HIEN TAI do GD2 quet, va 3 nut cuoi la EV / Smart Money / Bay odds. */
  function trackCardHtml(m, ctx) {
    var lang = ctx.lang, pinned = !!ctx.pinned, id = escapeHtml(m.match_id), sc = scoreParts(m);
    var league = String(m.league_name || m.league_code || "").toUpperCase();
    var hc = m.handicap_current, ou = m.overunder_current;
    var hcAway = isBlank(hc) || isNaN(Number(hc)) ? "—" : fmtLine(-Number(hc));
    var upd = isBlank(m.tracking_updated_at) ? "" : '<div class="upd">' + escapeHtml(t(lang, "updatedAt")) + " " + escapeHtml(formatKickoff(m.tracking_updated_at, ctx.tz, lang).split(" - ")[1] || "") + "</div>";
    return '<li class="card track' + (pinned ? " pinned" : "") + '" data-id="' + id + '">' +
      '<div class="cardhead"><span class="league">' + escapeHtml(league) + "</span>" +
      (pinned ? '<span class="pinlabel">' + escapeHtml(t(lang, "pinned")) + "</span>" : "") +
      finBadge(m, lang) + '<button type="button" class="star' + (pinned ? " on" : "") + '" data-pin="' + id + '" aria-pressed="' + pinned + '" aria-label="' + escapeHtml(t(lang, pinned ? "unpin" : "pin")) + '">' + svg("star", 20) + "</button></div>" +
      '<div class="grid">' +
      '<div class="timewrap"><div class="time">' + svg("clock", 14) + "<span>" + escapeHtml(formatKickoff(m.kickoff_time_gmt7, ctx.tz, lang)) + "</span></div>" + upd + "</div>" +
      '<div class="colh">' + escapeHtml(t(lang, "col1")) + "<small>" + escapeHtml(t(lang, "col1note")) + "</small></div>" +
      '<div class="colh">' + escapeHtml(t(lang, "col2")) + "</div>" +
      '<div class="colh">' + escapeHtml(t(lang, "col3")) + "</div>" +
      '<div class="colh">' + escapeHtml(t(lang, "colSide")) + "<small>" + escapeHtml(t(lang, "colSideNote")) + "</small></div>" +
      teamHtml(m.home_team || m.match_title, sc && sc[0], m.home_logo) +
      cell(t(lang, "home"), fmtOdd(m.odds_1x2_home_current)) + cell(fmtLine(hc), fmtHk(m.odds_home_current)) + cell(ouLabel("o", ou), fmtHk(m.odds_over_current)) +
      sideBtn("corner", id, "flag", t(lang, "btnCorner"), "violet") +
      teamHtml(m.away_team || "", sc && sc[1], m.away_logo) +
      cell(t(lang, "draw"), fmtOdd(m.odds_1x2_draw_current)) + cell(hcAway, fmtHk(m.odds_away_current)) + cell(ouLabel("u", ou), fmtHk(m.odds_under_current)) +
      sideBtn("card", id, "card", t(lang, "btnCard"), "amber") +
      chip("ev", t(lang, "ev"), evView(m.expected_edge_current), id) +
      cell(t(lang, "away"), fmtOdd(m.odds_1x2_away_current)) +
      chip("smart", t(lang, "smartMoney"), smartMoneyView(m.smart_money_signal, lang), id) +
      chip("trap", t(lang, "trapOdds"), trapView(m.trap_odds_warning, lang), id) +
      sideBtn("move", id, "trend", t(lang, "btnMove"), "pink") +
      "</div></li>";
  }

  /** Nhan bien dong luu bang tieng Anh ("1X2 Home", "AH away", "Under 2.75") -> doi sang ngon ngu dang chon. */
  function moveLabel(label, lang) {
    var words = { Home: "home", home: "home", Draw: "draw", Away: "away", away: "away", AH: "hcShort", Over: "sideOver", Under: "sideUnder" };
    return String(label || "").replace("AH line (home)", t(lang, "hcShort") + " (" + t(lang, "home") + ")").replace("O/U line", t(lang, "ouShort"))
      .replace(/\b(Home|home|Draw|Away|away|AH|Over|Under)\b/g, function (w) { return t(lang, words[w]); });
  }

  function modalHtml(kind, m, ctx) {
    var lang = ctx.lang, body = "", title = "";
    var teams = escapeHtml((m.home_team || "") + " – " + (m.away_team || ""));
    if (kind === "h2h") {
      title = t(lang, "h2hTitle");
      var h = m.h2h_history;
      if (Array.isArray(h) && h.length) {
        body = '<div class="h2h">' + h.map(function (x) {
          if (x && typeof x === "object") {
            var sc2 = isBlank(x.score) ? "–" : String(x.score).replace(/\s*-\s*/, " - ");
            return '<span class="hd">' + escapeHtml(x.date || "") + '</span><span class="hh">' + escapeHtml(x.home || "") + '</span><b class="hs">' + escapeHtml(sc2) + '</b><span class="ha">' + escapeHtml(x.away || "") + "</span>";
          }
          return '<span class="hw">' + escapeHtml(x) + "</span>";
        }).join("") + "</div>";
      } else body = "<p class='muted'>" + escapeHtml(t(lang, Array.isArray(h) && h.length === 0 ? "h2hNone3y" : "h2hNone")) + "</p>";
    } else if (kind === "xg") {
      title = t(lang, "xgTitle");
      body = "<dl><dt>" + escapeHtml(t(lang, "xgHome")) + "</dt><dd>" + escapeHtml(m.xg_home_baseline == null ? "—" : m.xg_home_baseline) + "</dd>" +
        "<dt>" + escapeHtml(t(lang, "xgAway")) + "</dt><dd>" + escapeHtml(m.xg_away_baseline == null ? "—" : m.xg_away_baseline) + "</dd>" +
        "<dt>" + escapeHtml(t(lang, "xgSource")) + "</dt><dd>" + escapeHtml(m.xg_source === "goals_based" ? t(lang, "xgGoals") : m.xg_source === "xg_manual" ? "xG" : (m.xg_source || "—")) + "</dd></dl>";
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
    else if (kind === "corner" || kind === "card") {
      var cr = kind === "corner", rowsK = [];
      title = t(lang, cr ? "cornerTitle" : "cardTitle");
      var nz = function (k) { return m[k] === undefined ? null : m[k]; };
      if (cr) {
        var chl = nz("corner_handicap_line"), cou = nz("corner_ou_line");
        // Dong goc luu duong khi NHA la cua tren (nguon kqbd), nguoc voi keo chinh (cua tren = am). Hien thi dao dau de dong bo voi keo chinh; Khach la dau doi.
        var cornerSigned = function (v) { return v === null || v === undefined || isNaN(Number(v)) ? "—" : fmtLine(Number(v) === 0 ? 0 : v); };
        var chlHome = chl === null || chl === undefined || isNaN(Number(chl)) ? null : (Number(chl) === 0 ? 0 : -Number(chl));
        var chlAway = chlHome === null ? null : (chlHome === 0 ? 0 : -chlHome);
        rowsK = [[t(lang, "sideHome"), cornerSigned(chlHome), fmtOdd(nz("corner_odds_home"))], [t(lang, "sideAway"), cornerSigned(chlAway), fmtOdd(nz("corner_odds_away"))],
          [t(lang, "sideOver"), ouLabel("o", cou), fmtOdd(nz("corner_odds_over"))], [t(lang, "sideUnder"), ouLabel("u", cou), fmtOdd(nz("corner_odds_under"))]];
      } else {
        var kou = nz("card_ou_line");
        var khl = nz("card_handicap_line"), kh = khl === null || isNaN(Number(khl)) ? null : Number(khl);
        rowsK = [[t(lang, "sideHome"), kh === null ? "—" : fmtLine(kh), fmtOdd(nz("card_odds_home"))], [t(lang, "sideAway"), kh === null ? "—" : fmtLine(kh === 0 ? 0 : -kh), fmtOdd(nz("card_odds_away"))],
          [t(lang, "sideOver"), ouLabel("o", kou), fmtOdd(nz("card_odds_over"))], [t(lang, "sideUnder"), ouLabel("u", kou), fmtOdd(nz("card_odds_under"))]];
      }
      body = '<div class="kv3">' + rowsK.map(function (r) { return "<span>" + escapeHtml(r[0]) + "</span><b>" + escapeHtml(r[1]) + "</b><b>" + escapeHtml(r[2]) + "</b>"; }).join("") + "</div>";
    } else if (kind === "form") {
      title = t(lang, "formTitle");
      var NORM = { W: "W", D: "D", L: "L", T: "W", H: "D", B: "L" }, FL = lang === "vi" ? { W: "T", D: "H", L: "B" } : { W: "W", D: "D", L: "L" };
      var formOf = function (arr, gf, ga, name) {
        var dots = Array.isArray(arr) && arr.length ? arr.slice(0, 5).map(function (r) { var k = NORM[String(r).toUpperCase()] || "D"; return '<i class="fr f' + k + '">' + escapeHtml(FL[k]) + "</i>"; }).join("") : '<span class="muted">' + escapeHtml(t(lang, "noData")) + "</span>";
        return '<div class="formrow"><b>' + escapeHtml(name) + '</b><span class="dots">' + dots + "</span></div><dl><dt>" + escapeHtml(t(lang, "formGf")) + "</dt><dd>" + escapeHtml(isBlank(gf) ? "—" : gf) + "</dd><dt>" + escapeHtml(t(lang, "formGa")) + "</dt><dd>" + escapeHtml(isBlank(ga) ? "—" : ga) + "</dd></dl>";
      };
      body = formOf(m.form_home, m.form_home_gf, m.form_home_ga, m.home_team || "") + '<hr class="sep">' + formOf(m.form_away, m.form_away_gf, m.form_away_ga, m.away_team || "") + '<p class="muted legend">' + escapeHtml(t(lang, "formLegend")) + "</p>";
    } else if (kind === "move") {
      title = t(lang, "moveTitle");
      var mv = Array.isArray(m.odds_movement) ? m.odds_movement : [];
      var num = function (v) { return isBlank(v) || isNaN(Number(v)) ? null : Number(v); };
      var sign = function (v, k) { return v === null ? "" : " " + fmtLine(v * k || 0); };
      var total = function (v) { return v === null ? "" : " " + fmtTotal(v); };
      var moved = function (g, label) { return mv.filter(function (x) { return x.group === g && x.label === label; })[0] || {}; };
      var row = function (label, open, now, fmt, was, nowAt) {
        var o = num(open), n = num(now), up = o !== null && n !== null && n > o, dn = o !== null && n !== null && n < o;
        return '<span class="ml">' + escapeHtml(label) + '</span><span class="mo">' + fmt(open) + (was ? "<small> (" + escapeHtml(was.trim()) + ")</small>" : "") + '</span><b class="mn">' + fmt(now) + (nowAt ? "<small> (" + escapeHtml(nowAt.trim()) + ")</small>" : "") + '</b><i class="' + (up ? "up" : dn ? "dn" : "") + '">' + (up ? "▲" : dn ? "▼" : "–") + "</i>";
      };
      // Keo chinh: dong hien tai nam o nhan; dong mo khac thi ghi trong ngoac canh gia mo.
      var h0 = num(m.handicap_opening), h1 = num(m.handicap_current), hn = h1 === null ? h0 : h1;
      var u0 = num(m.overunder_opening), u1 = num(m.overunder_current), un = u1 === null ? u0 : u1;
      var was = function (a, b, f) { return a !== null && a !== b ? f(a) : ""; };
      var hc = t(lang, "hcShort"), home = t(lang, "home"), away = t(lang, "away"), over = t(lang, "sideOver"), under = t(lang, "sideUnder");
      // Goc: gia hien tai nam o cot keo, gia mo nam trong odds_movement.
      var four = function (g, hl, k, ou, now) {
        var one = function (label, key, n, side) { var r = moved(g, key), ol = num(r.openLine); return row(label, r.open, n, fmtOdd, ol === null ? "" : side ? sign(ol, side) : total(ol)); };
        return one(hc + " (" + home + ")" + sign(hl, k), "AH home", now[0], 1) + one(hc + " (" + away + ")" + sign(hl, -k), "AH away", now[1], -1) +
          one(over + total(ou), "Over", now[2], 0) + one(under + total(ou), "Under", now[3], 0);
      };
      // The: gia mo va gia hien tai lay tu odds_movement; chua co bien dong thi cot card_* la gia mo.
      var cards = function (hl, ou) {
        var one = function (label, key, open, k) { var r = moved("card", key), nl = num(r.nowLine); var ol = num(r.openLine); return row(label, r.open === undefined ? open : r.open, r.now, fmtOdd, ol === null ? "" : k ? sign(ol, k) : total(ol), nl === null ? "" : k ? sign(nl, k) : total(nl)); };
        return one(hc + " (" + home + ")" + sign(hl, 1), "AH home", m.card_odds_home, 1) + one(hc + " (" + away + ")" + sign(hl, -1), "AH away", m.card_odds_away, -1) +
          one(over + total(ou), "Over", m.card_odds_over, 0) + one(under + total(ou), "Under", m.card_odds_under, 0);
      };
      var head = function (k) { return '<h3 class="mvh">' + escapeHtml(t(lang, k)) + "</h3>"; };
      body = '<div class="mvg"><span></span><i>' + escapeHtml(t(lang, "moveOpen")) + "</i><i>" + escapeHtml(t(lang, "moveNow")) + "</i><i>" + escapeHtml(t(lang, "moveChg")) + "</i>" +
        head("secFull") +
        row("1X2 " + home, m.odds_1x2_home_opening, m.odds_1x2_home_current, fmtOdd) + row("1X2 " + t(lang, "draw"), m.odds_1x2_draw_opening, m.odds_1x2_draw_current, fmtOdd) + row("1X2 " + away, m.odds_1x2_away_opening, m.odds_1x2_away_current, fmtOdd) +
        row(hc + " (" + home + ")" + sign(hn, 1), m.odds_home_opening, m.odds_home_current, fmtHk, was(h0, hn, function (v) { return sign(v, 1); })) +
        row(hc + " (" + away + ")" + sign(hn, -1), m.odds_away_opening, m.odds_away_current, fmtHk, was(h0, hn, function (v) { return sign(v, -1); })) +
        row(over + total(un), m.odds_over_opening, m.odds_over_current, fmtHk, was(u0, un, total)) +
        row(under + total(un), m.odds_under_opening, m.odds_under_current, fmtHk, was(u0, un, total)) +
        // Goc luu dong duong khi NHA chap (dao dau); the luu theo doi nha.
        head("secCorner") + four("corner", num(m.corner_handicap_line), -1, num(m.corner_ou_line), [m.corner_odds_home, m.corner_odds_away, m.corner_odds_over, m.corner_odds_under]) +
        head("secCard") + cards(num(m.card_handicap_line), num(m.card_ou_line)) + "</div>";
    }
    else if (kind === "ev" || kind === "smart" || kind === "trap") {
      var v = kind === "ev" ? evView(m.expected_edge_current) : kind === "smart" ? smartMoneyView(m.smart_money_signal, lang) : trapView(m.trap_odds_warning, lang);
      title = t(lang, kind === "ev" ? "ev" : kind === "smart" ? "smartMoney" : "trapOdds");
      body = '<p class="bigv tone-' + v.tone + '">' + escapeHtml(v.text) + "</p>";
      if (!isBlank(m.tracking_updated_at)) body += "<dl><dt>" + escapeHtml(t(lang, "updatedAt")) + "</dt><dd>" + escapeHtml(formatKickoff(m.tracking_updated_at, ctx.tz, lang)) + "</dd></dl>";
    }
    return "<h2>" + escapeHtml(title) + '</h2><div class="muted">' + teams + "</div>" + body;
  }

  return {
    LANGS: LANGS, TIMEZONES: TIMEZONES, T: T, ATTRIBUTION: ATTRIBUTION, ICON: ICON,
    t: t, detectLang: detectLang, localeOf: localeOf, detectTz: detectTz, resolveTz: resolveTz,
    footballDayOf: footballDayOf, todayFootballDay: todayFootballDay, shiftDay: shiftDay, toApiDate: toApiDate,
    formatKickoff: formatKickoff, tzOffsetLabel: tzOffsetLabel, tzOptionLabel: tzOptionLabel,
    pctText: pctText, fmtOdd: fmtOdd, fmtHk: fmtHk, fmtLine: fmtLine, escapeHtml: escapeHtml,
    poissonPmf: poissonPmf, topScorelines: topScorelines,
    svg: svg, logoHtml: logoHtml, teamLogo: teamLogo, cardHtml: cardHtml, trackCardHtml: trackCardHtml, modalHtml: modalHtml,
    isBlank: isBlank, isMissingText: isMissingText,
    scanWindow: scanWindow, windowDay: windowDay, visibleMatches: visibleMatches, evView: evView, smartMoneyView: smartMoneyView, trapView: trapView,
  };
});
