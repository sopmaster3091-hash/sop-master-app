/* SopMaster GD4 (Audit): toan bo giao dien GD4 nam trong file nay.
 * Quy tac: KHONG hien chi so noi bo (CLV, RCII, ma loi goc, bien thien xG, hieu chinh mo hinh). Chi hien ket qua: ty so, xG thuc te, lai/lo.
 * Lai/lo theo tung tang chi xem duoc khi bam nut (qua SopHooks.beforeReveal, de sau nay gan quang cao). */
(function (root) {
  var S = root.SopLib || (typeof SopLib !== "undefined" ? SopLib : null);
  var G3 = root.SopGd3 || (typeof SopGd3 !== "undefined" ? SopGd3 : null);
  var t = S.t, esc = S.escapeHtml, svg = S.svg, isBlank = S.isBlank;
  function L(en, fr, es, de, it, vi) { return { en: en, fr: fr, es: es, de: de, it: it, vi: vi }; }

  var STR = {
    simNote4: L("Simulated Coins are only for statistics and AI machine learning. Not real betting.", "Les Coins simulés servent uniquement aux statistiques et à l'apprentissage de l'IA. Aucun pari réel.", "Los Coins simulados son solo para estadísticas y aprendizaje de la IA. No son apuestas reales.", "Simulations-Coins dienen nur der Statistik und dem KI-Lernen. Keine echten Wetten.", "I Coin simulati servono solo a statistiche e apprendimento dell'IA. Non sono scommesse reali.", "Coin mô phỏng chỉ dùng để thống kê & học máy AI. Không phải cược thật."),
    auEmpty: L("No audit for {d} yet.", "Pas encore d'audit pour le {d}.", "Aún no hay auditoría del {d}.", "Noch keine Prüfung für den {d}.", "Nessuna verifica per il {d}.", "Chưa có kiểm toán cho ngày {d}."),
    auNone: L("NO RESULT YET", "PAS DE RÉSULTAT", "SIN RESULTADO", "NOCH KEIN ERGEBNIS", "NESSUN RISULTATO", "CHƯA CÓ KẾT QUẢ"),
    auDoing: L("AUDITING", "AUDIT EN COURS", "AUDITANDO", "PRÜFUNG LÄUFT", "VERIFICA IN CORSO", "ĐANG KIỂM TOÁN"),
    auDone: L("AUDITED", "AUDITÉ", "AUDITADO", "GEPRÜFT", "VERIFICATO", "ĐÃ KIỂM TOÁN"),
    auBtnResult: L("Result", "Résultat", "Resultado", "Ergebnis", "Risultato", "Kết quả"),
    auBtnPnl: L("Profit / loss", "Gain / perte", "Ganancia / pérdida", "Gewinn / Verlust", "Guadagno / perdita", "Lãi / lỗ"),
    auResultTitle: L("Match result", "Résultat du match", "Resultado del partido", "Spielergebnis", "Risultato della partita", "Kết quả trận đấu"),
    auPnlTitle: L("Profit / loss by tier", "Gain / perte par niveau", "Ganancia / pérdida por nivel", "Gewinn / Verlust je Stufe", "Guadagno / perdita per livello", "Lãi / lỗ theo tầng"),
    auFinal: L("Final score", "Score final", "Marcador final", "Endstand", "Punteggio finale", "Tỷ số cuối"),
    auXg: L("Real xG", "xG réel", "xG real", "Echtes xG", "xG reale", "xG thực tế"),
    auXgWait: L("Official xG is not available yet; it is added the next morning.", "Le xG officiel n'est pas encore disponible ; ajouté le lendemain matin.", "El xG oficial aún no está disponible; se añade a la mañana siguiente.", "Das offizielle xG liegt noch nicht vor; es wird am nächsten Morgen ergänzt.", "L'xG ufficiale non è ancora disponibile; viene aggiunto la mattina seguente.", "xG chính thức chưa có, sẽ cập nhật vào sáng hôm sau."),
    auStatus: L("Status", "Statut", "Estado", "Status", "Stato", "Trạng thái"),
    auNet: L("Net profit / loss", "Gain / perte net", "Ganancia / pérdida neta", "Netto-Ergebnis", "Risultato netto", "Lãi / lỗ ròng"),
    auTier: L("Tier", "Niveau", "Nivel", "Stufe", "Livello", "Tầng"),
    auParlay: L("Parlay", "Combiné", "Combinada", "Kombi", "Multipla", "Xiên"),
    auXienNet: L("Parlay profit / loss", "Gain / perte combinés", "Ganancia / pérdida combinadas", "Kombi-Ergebnis", "Risultato multiple", "Lãi / lỗ xiên"),
    auSumScore: L("Correct score P/L", "Gain/perte score exact", "G/P resultado exacto", "G/V genaues Ergebnis", "P/L risultato esatto", "Lãi / lỗ tỷ số"),
    auSumScoreWins: L("Correct scores won", "Scores exacts gagnants", "Resultados exactos ganados", "Treffer genaues Ergebnis", "Risultati esatti vinti", "Tỷ số có lãi"),
    auSumWeek: L("Week Fri–Fri", "Semaine ven.–ven.", "Semana vie.–vie.", "Woche Fr–Fr", "Settimana ven–ven", "Tuần T6–T6"),
    auCoin: L("Coin", "Coin", "Coin", "Coin", "Coin", "Coin"),
    auPnlNone: L("No profit or loss result yet.", "Pas encore de résultat gain/perte.", "Aún no hay resultado de ganancia/pérdida.", "Noch kein Gewinn-/Verlustergebnis.", "Nessun risultato di guadagno/perdita.", "Chưa có kết quả lãi lỗ."),
    auSumAudited: L("Audited", "Audités", "Auditados", "Geprüft", "Verificati", "Đã kiểm toán"),
    auSumWins: L("Winning matches", "Matchs gagnants", "Partidos ganadores", "Gewinnspiele", "Partite vincenti", "Trận có lãi"),
    auSumBets: L("Winning bets", "Paris gagnants", "Apuestas ganadoras", "Gewinnwetten", "Giocate vincenti", "Kèo có lãi"),
    auSumXienWins: L("Winning parlays", "Combinés gagnants", "Combinadas ganadoras", "Gewinn-Kombis", "Multiple vincenti", "Xiên có lãi"),
    auBannerPrev: L("Showing the audit of the previous day ({d})", "Audit de la veille affiché ({d})", "Mostrando la auditoría del día anterior ({d})", "Prüfung des Vortags wird angezeigt ({d})", "Verifica del giorno precedente ({d})", "Đang hiển thị kiểm toán ngày hôm trước ({d})"),
    auBannerNext: L("Switches to {d} when today's earliest match has a result.", "Passe au {d} dès que le premier match du jour a un résultat.", "Cambia al {d} cuando el primer partido de hoy tenga resultado.", "Wechselt auf den {d}, sobald das früheste Spiel von heute ein Ergebnis hat.", "Passa al {d} quando la prima partita di oggi ha un risultato.", "Tự chuyển sang {d} khi trận sớm nhất hôm nay có kết quả."),
    auBannerToday: L("Showing today's audit ({d})", "Audit du jour affiché ({d})", "Mostrando la auditoría de hoy ({d})", "Prüfung von heute wird angezeigt ({d})", "Verifica di oggi ({d})", "Đang hiển thị kiểm toán hôm nay ({d})"),
    auCorners: L("Corners", "Corners", "Córners", "Ecken", "Calci d'angolo", "Phạt góc"),
    auCards: L("Card points", "Points de cartons", "Puntos de tarjetas", "Kartenpunkte", "Punti cartellini", "Thẻ phạt"),
    auCardNote: L("Yellow = 1, red = 2, second yellow (red) = 3. Only players who took the pitch.", "Jaune = 1, rouge = 2, second jaune (rouge) = 3. Seulement les joueurs entrés sur le terrain.", "Amarilla = 1, roja = 2, segunda amarilla (roja) = 3. Solo jugadores que pisaron el campo.", "Gelb = 1, Rot = 2, Gelb-Rot = 3. Nur Spieler, die auf dem Platz standen.", "Giallo = 1, rosso = 2, doppio giallo (rosso) = 3. Solo giocatori scesi in campo.", "Vàng = 1, đỏ = 2, vàng thứ hai thành đỏ = 3. Chỉ tính cầu thủ đã vào sân."),
    auLegWin: L("Won", "Gagné", "Ganada", "Gewonnen", "Vinta", "Thắng"),
    auLegHalfWin: L("Half won", "Demi-gagné", "Media ganada", "Halb gewonnen", "Mezza vinta", "Thắng nửa"),
    auLegPush: L("Push", "Remboursé", "Nula", "Einsatz zurück", "Rimborso", "Hòa kèo"),
    auLegHalfLose: L("Half lost", "Demi-perdu", "Media perdida", "Halb verloren", "Mezza persa", "Thua nửa"),
    auLegLose: L("Lost", "Perdu", "Perdida", "Verloren", "Persa", "Thua"),
    auLegWait: L("Pending", "En attente", "Pendiente", "Offen", "In attesa", "Chờ kết quả"),
    tierWord: L("Tier", "Niveau", "Nivel", "Stufe", "Livello", "Tầng"),
    auSumNet: L("Net result", "Résultat net", "Resultado neto", "Netto-Ergebnis", "Risultato netto", "Lãi / lỗ ròng"),
  };
  Object.keys(STR).forEach(function (k) { S.T[k] = STR[k]; });
  S.T.title4.vi = "Kiểm toán";   // ngan de vua mot dong tren man hinh dien thoai

  function coinNum(x) { var v = Number(x); return isBlank(x) || isNaN(v) ? null : Math.round(v * 100) / 100; }
  function coinText(x) { var v = coinNum(x); return v === null ? "—" : (v > 0 ? "+" : "") + v + " " + "Coin"; }
  function tone(x) { var v = coinNum(x); return v === null || v === 0 ? "muted" : v > 0 ? "ok" : "bad"; }
  function scoreText(x) { var m = /^(\d+)-(\d+)$/.exec(String(x === null || x === undefined ? "" : x)); return m ? m[1] + " - " + m[2] : isBlank(x) ? "" : String(x); }
  function statusView(m, lang) {
    if (isBlank(m.ft_score_actual)) return { text: t(lang, "auNone"), tone: "muted" };
    return m.audit_verified === true ? { text: t(lang, "auDone"), tone: "ok" } : { text: t(lang, "auDoing"), tone: "cyan" };
  }
  function asObjSafe(v) { if (v && typeof v === "object") return v; try { var o = typeof v === "string" ? JSON.parse(v) : null; return o && typeof o === "object" ? o : null; } catch (e) { return null; } }
  function marketText(code, lang) { return G3 && G3.marketText ? G3.marketText(code, lang) : String(code || ""); }

  /** Lai/lo cua rieng keo don (Tang 1 + 2 + ky so Tang 4). Xien tinh o bang rieng de khong lap lai o tung tran. null = khong co keo. */
  function singleNet(m) {
    var a = coinNum(m.tier1_result_pnl), b = coinNum(m.tier2_result_pnl), c = coinNum(m.tier4_score_result_pnl);   // lai/lo rong gom ca ky so Tang 4 (don le); ty le "keo co lai" o duoi chi dem Tang 1+2
    return a === null && b === null && c === null ? null : coinNum((a || 0) + (b || 0) + (c || 0));
  }

  /** Khoang gio cua tuan theo mui gio dang chon tren app, vd "06:00 25/12 – 06:00 01/01". */
  function weekRange(week, ctx) {
    if (!week || !week.from || !week.to) return "";
    var at = function (iso) { var p = S.formatKickoff(iso, ctx.tz, ctx.lang).split(" - "); return p[1] + " " + p[0]; };
    return at(week.from) + " – " + at(week.to);
  }

  var LEG_RESULT = { WIN: ["auLegWin", "ok"], HALF_WIN: ["auLegHalfWin", "ok"], PUSH: ["auLegPush", "muted"], HALF_LOSE: ["auLegHalfLose", "bad"], LOSE: ["auLegLose", "bad"] };
  function xienName(k, lang) { return t(lang, "tierWord") + " " + k.tier + " · " + t(lang, "xien") + " " + k.legs; }
  function settled(k) { return k.status === "SETTLED" && coinNum(k.result_pnl) !== null; }
  function xienHead(k, lang) {
    var done = settled(k);
    return '<div class="thead"><b>' + esc(xienName(k, lang)) + " @ " + esc(S.fmtOdd(k.gross_odds)) + "</b>" +
      '<b class="tone-' + (done ? tone(k.result_pnl) : "muted") + '">' + esc(done ? coinText(k.result_pnl) : t(lang, "auLegWait")) + "</b></div>";
  }
  /** Cuoi GD4: moi phieu xien mot the gon, chi tiet tung tran mo trong popup (nhu lai/lo tung tran). */
  function parlayHtml(tickets, ctx) {
    var lang = ctx.lang;
    if (!tickets) return "";
    var body = tickets.length ? tickets.map(function (k) {
      return '<div class="ticket">' + xienHead(k, lang) + '<div class="gbtns" style="grid-template-columns:1fr">' +
        btn("a_xien", esc(k.ticket_id), "coins", t(lang, "auBtnPnl"), "green pred") + "</div></div>";
    }).join("") : '<p class="muted">' + esc(t(lang, "parlayNone")) + "</p>";
    return '<section class="board"><h2 class="boardtitle"><span>' + esc(t(lang, "parlayTitle")) + "</span></h2>" + body + "</section>";
  }
  function parlayModalHtml(k, ctx) {
    var lang = ctx.lang;
    return "<h2>" + esc(xienName(k, lang)) + '</h2><div class="ticket">' + xienHead(k, lang) +
      (k.legs_detail || []).map(function (l) {
        var r = LEG_RESULT[l.result] || ["auLegWait", "muted"];
        return '<div class="leg"><div class="lgt"><b>' + esc(l.match_title || l.match_id) + (l.ft ? " (" + esc(scoreText(l.ft)) + ")" : "") + '</b><span class="upd">' +
          esc(S.formatKickoff(l.kickoff_time_gmt7, ctx.tz, lang)) + " · " + esc(marketText(l.market_code, lang)) + " @ " + esc(S.fmtOdd(l.odds)) +
          '</span></div><b class="to tone-' + r[1] + '">' + esc(t(lang, r[0])) + "</b></div>";
      }).join("") +
      '<div class="tsum"><span>' + esc(t(lang, "stakeLabel")) + "</span><b>" + esc(coinNum(k.stake_coin) === null ? "—" : coinNum(k.stake_coin) + " Coin") + "</b></div></div>";
  }

  /** Tong ket trong ngay: so tran da kiem toan, lai/lo rong, so tran co lai.
   *  Hang 2: keo don co lai (tinh tung keo Tang 1, Tang 2), lai/lo xien, xien co lai (chi phieu da tat toan). Keo/phieu hoa von khong tinh vao ty le. */
  function summaryHtml(matches, ctx, tickets) {
    var lang = ctx.lang, list = matches || [], audited = 0, net = 0, counted = 0, wins = 0;
    list.forEach(function (m) {
      if (m.audit_verified === true) audited++;
      // chua tai duoc phieu xien thi dung so rong cua may chu (da gom phan xien)
      var v = coinNum(tickets ? singleNet(m) : m.net_pnl_coin);
      if (v !== null) { counted++; net += v; if (v > 0) wins++; }
    });
    var total = counted;
    var bets = 0, betWins = 0;
    list.forEach(function (m) {
      [m.tier1_result_pnl, m.tier2_result_pnl].forEach(function (x) { var v = coinNum(x); if (v !== null && v !== 0) { bets++; if (v > 0) betWins++; } });
    });
    var week = ctx && ctx.week && coinNum(ctx.week.net) !== null ? ctx.week : null;   // tong tuan T6-T6 (app.js lay tu /api/week)
    var scN = 0, scW = 0, scNet = 0;   // ky so Tang 4: o tong ket rieng (lai/lo ty so, ty so co lai)
    list.forEach(function (m) { var v = coinNum(m.tier4_score_result_pnl); if (v !== null) { scN++; scNet += v; if (v > 0) scW++; } });
    scNet = Math.round(scNet * 100) / 100;
    var xien = 0, xienDone = 0, xienWins = 0, xienNet = 0;
    (tickets || []).forEach(function (k) { var p = k.status === "SETTLED" ? coinNum(k.result_pnl) : null; if (p !== null) { net += p; total++; xienDone++; xienNet += p; if (p !== 0) xien++; if (p > 0) xienWins++; } });
    net = Math.round(net * 100) / 100;
    xienNet = Math.round(xienNet * 100) / 100;
    var pct = function (w, n) { var p = (Math.round(w / n * 1000) / 10).toFixed(1); p = p.replace(/\.0$/, ""); return lang === "en" ? p : p.replace(".", ","); };
    var ratio = function (w, n) { return n ? w + "/" + n + " (" + pct(w, n) + "%)" : "- (-%)"; };
    var tile = function (label, value, tn) { return '<div class="sum tone-' + tn + '"><span class="sl">' + esc(label) + '</span><span class="sv">' + esc(value) + "</span></div>"; };
    return '<div class="sums">' + tile(t(lang, "auSumAudited"), audited + "/" + list.length, "muted") + tile(t(lang, "auSumNet"), total ? coinText(net) : "—", total ? tone(net) : "muted") + tile(t(lang, "auSumWins"), counted ? wins + "/" + counted : "—", "muted") +
      tile(t(lang, "auSumBets"), ratio(betWins, bets), "muted") + tile(t(lang, "auXienNet"), xienDone ? coinText(xienNet) : "- Coin", xienDone ? tone(xienNet) : "muted") + tile(t(lang, "auSumXienWins"), ratio(xienWins, xien), "muted") +
      tile(t(lang, "auSumScore"), scN ? coinText(scNet) : "- Coin", scN ? tone(scNet) : "muted") + tile(t(lang, "auSumScoreWins"), ratio(scW, scN), "muted") +
      tile(weekRange(week, ctx) || t(lang, "auSumWeek"), week ? coinText(week.net) : "- Coin", week ? tone(week.net) : "muted") + "</div>";
  }

  /** Quy tac ngay: hien kiem toan hom truoc, den khi tran som nhat hom nay co ket qua thi doi sang hom nay.
   *  info = { today: boolean, day: "YYYY-MM-DD", nextDay: "YYYY-MM-DD" } do app.js tinh. */
  function dm(dashed) { var p = String(dashed || "").split("-"); return p.length === 3 ? p[2] + "/" + p[1] : ""; }
  function bannerHtml(info, ctx) {
    var lang = ctx.lang;
    return '<div class="banner"><b>' + esc(t(lang, info.today ? "auBannerToday" : "auBannerPrev").replace("{d}", dm(info.day))) + "</b>" +
      (info.today ? "" : "<span>" + esc(t(lang, "auBannerNext").replace("{d}", dm(info.nextDay))) + "</span>") + "</div>";
  }
  function emptyText(info, ctx) { return t(ctx.lang, "auEmpty").replace("{d}", dm(info.day)); }
  function btn(kind, id, icon, label, cls) {
    return '<button type="button" class="act ' + cls + '" data-modal="' + kind + '" data-id="' + id + '">' + svg(icon, 18) + "<span>" + esc(label) + "</span></button>";
  }
  function auditCardHtml(m, ctx) {
    var lang = ctx.lang, pinned = !!ctx.pinned, id = esc(m.match_id), st = statusView(m, lang);
    var league = String(m.league_name || m.league_code || "").toUpperCase(), sc = scoreText(m.ft_score_actual);
    return '<li class="card audit' + (pinned ? " pinned" : "") + '" data-id="' + id + '">' +
      '<div class="cardhead"><span class="league">' + esc(league) + "</span>" + (pinned ? '<span class="pinlabel">' + esc(t(lang, "pinned")) + "</span>" : "") + '<span class="badge tone-' + st.tone + '">' + esc(st.text) + "</span>" +
      '<button type="button" class="star' + (pinned ? " on" : "") + '" data-pin="' + id + '" aria-pressed="' + pinned + '" aria-label="' + esc(t(lang, pinned ? "unpin" : "pin")) + '">' + svg("star", 20) + "</button></div>" +
      '<div class="abody"><div class="timewrap"><div class="time">' + svg("clock", 14) + "<span>" + esc(S.formatKickoff(m.kickoff_time_gmt7, ctx.tz, lang)) + "</span></div></div>" +
      '<div class="ascore"><b class="at">' + S.teamLogo(m.home_logo, m.home_team || m.match_title) + esc(m.home_team || m.match_title) + '</b><span class="sc">' + esc(sc || "–") + '</span><b class="at">' + esc(m.away_team || "") + S.teamLogo(m.away_logo, m.away_team) + "</b></div>" +
      '<div class="anet tone-' + tone(singleNet(m)) + '"><span>' + esc(t(lang, "auNet")) + "</span><b>" + esc(coinText(singleNet(m))) + "</b></div>" +
      '<div class="gbtns">' + btn("a_res", id, "clipboard", t(lang, "auBtnResult"), "") + btn("a_pnl", id, "coins", t(lang, "auBtnPnl"), "green pred") + "</div></div></li>";
  }


  // ---- Phat goc va the phat (nguon: GD4a, cot corners_actual / cards_actual / g4a_players) ----
  var CARD_ICON = {
    y: '<svg class="cardico ck-y" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="2.5" fill="#facc15"/></svg>',
    r: '<svg class="cardico ck-r" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="2.5" fill="#e11d48"/></svg>',
    yr: '<svg class="cardico ck-yr" viewBox="0 0 24 24" aria-hidden="true"><rect x="10" y="1.5" width="11" height="16" rx="2.5" transform="rotate(12 15.5 9.5)" fill="#facc15"/><rect x="2.5" y="5" width="11" height="16" rx="2.5" transform="rotate(-10 8 13)" fill="#e11d48"/></svg>',
  };
  function norm(x) { return String(x === null || x === undefined ? "" : x).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim(); }
  function surname(x) { var p = norm(x).split(" ").filter(Boolean); return p.length ? p[p.length - 1] : ""; }
  function sideOf(team, m) {
    var t = norm(team), h = norm(m.home_team), a = norm(m.away_team);
    var eq = function (x) { return !!x && !!t && (x === t || x.indexOf(t) >= 0 || t.indexOf(x) >= 0); };
    var ih = eq(h), ia = eq(a);
    return ih && !ia ? "home" : ia && !ih ? "away" : null;
  }
  function cardKind(detail) {
    var d = String(detail || "").toLowerCase();
    if (/second.?yellow|yellow.?red|2nd.?yellow|two.?yellow/.test(d)) return "yr";
    if (/red/.test(d)) return "r";
    if (/yellow/.test(d)) return "y";
    return null;
  }
  /** The phat theo cau thu: vang 1, do 2, vang thu hai thanh do 3 (tinh luon the vang dau). Chi tinh cau thu da vao san:
   *  bo su kien khong co ten cau thu (huan luyen vien, ban huan luyen) va, khi co danh sach ra san, cau thu khong co ten trong do. null = chua co du lieu the. */
  function cardsOf(m) {
    // Nguon chua tra the lan danh sach cau thu thi la CHUA CO (hien "—"), khong phai 0-0.
    if (!Array.isArray(m.cards_actual) || (!m.cards_actual.length && !(Array.isArray(m.g4a_players) && m.g4a_players.length >= 22))) return null;
    var played = Array.isArray(m.g4a_players) ? m.g4a_players : [], useRoster = played.length >= 11;
    var roster = { home: {}, away: {}, any: {} };
    played.forEach(function (p) { var sn = surname(p && p.player), sd = sideOf(p && p.team, m); if (!sn) return; roster.any[sn] = 1; if (sd) roster[sd][sn] = 1; });
    var evs = m.cards_actual.filter(function (e) { return e && !isBlank(e.player) && cardKind(e.card); })
      .sort(function (a, b) { return (Number(a.minute) || 0) - (Number(b.minute) || 0); });
    var order = [], by = {};
    evs.forEach(function (e) {
      var sd = sideOf(e.team, m), sn = surname(e.player);
      if (useRoster && !(sd ? roster[sd][sn] : roster.any[sn])) return;
      var key = (sd || norm(e.team)) + "|" + norm(e.player), k = cardKind(e.card);
      if (!by[key]) { by[key] = { side: sd, team: e.team, player: e.player, minute: Number(e.minute) || 0, y: 0, r: 0, yr: 0 }; order.push(key); }
      var g = by[key]; g[k]++; g.minute = Number(e.minute) || g.minute;
    });
    var items = order.map(function (key) {
      var g = by[key], kind, pts;
      if (g.yr > 0 || g.y >= 2) { kind = "yr"; pts = 3; }
      else if (g.r > 0) { kind = "r"; pts = 2 + (g.y > 0 ? 1 : 0); }
      else { kind = "y"; pts = 1; }
      return { side: g.side, team: g.team, player: g.player, minute: g.minute, kind: kind, points: pts };
    });
    var tot = { home: 0, away: 0 };
    items.forEach(function (i) { if (i.side) tot[i.side] += i.points; });
    return { items: items, home: tot.home, away: tot.away };
  }
  function cardsListHtml(c, lang) {
    if (!c || !c.items.length) return "";
    return '<div class="cardlist">' + c.items.map(function (i) {
      return '<div class="cl ' + (i.side || "") + '">' + CARD_ICON[i.kind] + '<span class="cm">' + esc(String(i.minute)) + "'</span><b>" + esc(i.player) + '</b><span class="ct">' + esc(i.team || "") + "</span></div>";
    }).join("") + '<p class="muted small">' + esc(t(lang, "auCardNote")) + "</p></div>";
  }
  function cornersOf(m) {
    var c = m.corners_actual;
    return c && !isBlank(c.home) && !isBlank(c.away) && !isNaN(Number(c.home)) && !isNaN(Number(c.away)) ? Number(c.home) + " – " + Number(c.away) : "—";
  }

  function row(label, value, tn) { return "<dt>" + esc(label) + "</dt><dd" + (tn ? ' class="tone-' + tn + '"' : "") + ">" + esc(value) + "</dd>"; }
  function modalHtml(kind, m, ctx) {
    var lang = ctx.lang, sub = '<div class="muted">' + esc((m.home_team || "") + " – " + (m.away_team || "")) + "</div>";
    if (kind === "a_res") {
      var hx = coinNum(m.xg_home_actual), ax = coinNum(m.xg_away_actual), st = statusView(m, lang), sc = scoreText(m.ft_score_actual), cd = cardsOf(m);
      var body = "<dl>" + row(t(lang, "auFinal"), sc || "—") + row(t(lang, "auXg"), hx === null || ax === null ? "—" : hx.toFixed(2) + " – " + ax.toFixed(2)) + row(t(lang, "auStatus"), st.text, st.tone === "muted" ? "" : st.tone) +
        row(t(lang, "auCorners"), cornersOf(m)) + row(t(lang, "auCards"), cd ? cd.home + " – " + cd.away : "—") + "</dl>" + cardsListHtml(cd, lang);
      if ((hx === null || ax === null) && !isBlank(m.ft_score_actual)) body += '<p class="muted">' + esc(t(lang, "auXgWait")) + "</p>";
      return "<h2>" + esc(t(lang, "auResultTitle")) + "</h2>" + sub + body;
    }
    if (kind === "a_pnl") {
      // Keo don: Tang 1, Tang 2 va (neu co ket qua) ky so Tang 4. Lai/lo rong gom ca ba; ty le "keo co lai" chi dem Tang 1+2.
      var csp = asObjSafe(m.tier4_score_code_odds_stakes);
      var rows = [[1, m.tier1_result_pnl, m.tier1_market_code, false], [2, m.tier2_result_pnl, m.tier2_market_code, false], [4, m.tier4_score_result_pnl, csp && csp.selection ? "CS_" + csp.selection : null, true]]
        .filter(function (x) { return !x[3] || coinNum(x[1]) !== null; }).map(function (x) {
        return row(t(lang, "auTier") + " " + x[0] + (x[2] ? " · " + marketText(x[2], lang) : ""), coinText(x[1]), tone(x[1]));
      }).join("");
      var net = singleNet(m);
      return "<h2>" + esc(t(lang, "auPnlTitle")) + "</h2>" + sub + "<dl>" + rows + row(t(lang, "auNet"), coinText(net), tone(net)) + "</dl>";
    }
    return "";
  }

  var api = { emptyText: emptyText, bannerHtml: bannerHtml, auditCardHtml: auditCardHtml, summaryHtml: summaryHtml, parlayHtml: parlayHtml, parlayModalHtml: parlayModalHtml, modalHtml: modalHtml, statusView: statusView, scoreText: scoreText, cardsOf: cardsOf,
    KINDS: ["a_res", "a_pnl"], GATED: ["a_pnl", "a_xien"] };
  if (typeof module === "object" && module.exports) module.exports = api; else root.SopGd4 = api;
})(typeof self !== "undefined" ? self : this);
