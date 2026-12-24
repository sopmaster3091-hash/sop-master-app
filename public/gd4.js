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
    auCoin: L("Coin", "Coin", "Coin", "Coin", "Coin", "Coin"),
    auPnlNone: L("No profit or loss result yet.", "Pas encore de résultat gain/perte.", "Aún no hay resultado de ganancia/pérdida.", "Noch kein Gewinn-/Verlustergebnis.", "Nessun risultato di guadagno/perdita.", "Chưa có kết quả lãi lỗ."),
    auSumAudited: L("Audited", "Audités", "Auditados", "Geprüft", "Verificati", "Đã kiểm toán"),
    auSumWins: L("Winning matches", "Matchs gagnants", "Partidos ganadores", "Gewinnspiele", "Partite vincenti", "Trận có lãi"),
    auBannerPrev: L("Showing the audit of the previous day ({d})", "Audit de la veille affiché ({d})", "Mostrando la auditoría del día anterior ({d})", "Prüfung des Vortags wird angezeigt ({d})", "Verifica del giorno precedente ({d})", "Đang hiển thị kiểm toán ngày hôm trước ({d})"),
    auBannerNext: L("Switches to {d} when today's earliest match has a result.", "Passe au {d} dès que le premier match du jour a un résultat.", "Cambia al {d} cuando el primer partido de hoy tenga resultado.", "Wechselt auf den {d}, sobald das früheste Spiel von heute ein Ergebnis hat.", "Passa al {d} quando la prima partita di oggi ha un risultato.", "Tự chuyển sang {d} khi trận sớm nhất hôm nay có kết quả."),
    auBannerToday: L("Showing today's audit ({d})", "Audit du jour affiché ({d})", "Mostrando la auditoría de hoy ({d})", "Prüfung von heute wird angezeigt ({d})", "Verifica di oggi ({d})", "Đang hiển thị kiểm toán hôm nay ({d})"),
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
  function marketText(code, lang) { return G3 && G3.marketText ? G3.marketText(code, lang) : String(code || ""); }

  /** Tong ket trong ngay: so tran da kiem toan, lai/lo rong, so tran co lai. */
  function summaryHtml(matches, ctx) {
    var lang = ctx.lang, list = matches || [], audited = 0, net = 0, counted = 0, wins = 0;
    list.forEach(function (m) {
      if (m.audit_verified === true) audited++;
      var v = coinNum(m.net_pnl_coin);
      if (v !== null) { counted++; net += v; if (v > 0) wins++; }
    });
    net = Math.round(net * 100) / 100;
    var tile = function (label, value, tn) { return '<div class="sum tone-' + tn + '"><span class="sl">' + esc(label) + '</span><span class="sv">' + esc(value) + "</span></div>"; };
    return '<div class="sums">' + tile(t(lang, "auSumAudited"), audited + "/" + list.length, "muted") + tile(t(lang, "auSumNet"), counted ? coinText(net) : "—", counted ? tone(net) : "muted") + tile(t(lang, "auSumWins"), counted ? wins + "/" + counted : "—", "muted") + "</div>";
  }

  /** Quy tac ngay: hien kiem toan hom truoc, den khi tran som nhat hom nay co ket qua thi doi sang hom nay.
   *  info = { today: boolean, day: "YYYY-MM-DD", nextDay: "YYYY-MM-DD" } do app.js tinh. */
  function dm(dashed) { var p = String(dashed || "").split("-"); return p.length === 3 ? p[2] + "/" + p[1] : ""; }
  function bannerHtml(info, ctx) {
    var lang = ctx.lang;
    return '<div class="banner"><b>' + esc(t(lang, info.today ? "auBannerToday" : "auBannerPrev").replace("{d}", dm(info.day))) + "</b>" +
      (info.today ? "" : "<span>" + esc(t(lang, "auBannerNext").replace("{d}", dm(info.nextDay))) + "</span>") + "</div>";
  }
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
      '<div class="ascore"><b class="at">' + esc(m.home_team || m.match_title) + '</b><span class="sc">' + esc(sc || "–") + '</span><b class="at">' + esc(m.away_team || "") + "</b></div>" +
      '<div class="anet tone-' + tone(m.net_pnl_coin) + '"><span>' + esc(t(lang, "auNet")) + "</span><b>" + esc(coinText(m.net_pnl_coin)) + "</b></div>" +
      '<div class="gbtns">' + btn("a_res", id, "clipboard", t(lang, "auBtnResult"), "") + btn("a_pnl", id, "coins", t(lang, "auBtnPnl"), "green pred") + "</div></div></li>";
  }

  function row(label, value, tn) { return "<dt>" + esc(label) + "</dt><dd" + (tn ? ' class="tone-' + tn + '"' : "") + ">" + esc(value) + "</dd>"; }
  function modalHtml(kind, m, ctx) {
    var lang = ctx.lang, sub = '<div class="muted">' + esc((m.home_team || "") + " – " + (m.away_team || "")) + "</div>";
    if (kind === "a_res") {
      var hx = coinNum(m.xg_home_actual), ax = coinNum(m.xg_away_actual), st = statusView(m, lang), sc = scoreText(m.ft_score_actual);
      var body = "<dl>" + row(t(lang, "auFinal"), sc || "—") + row(t(lang, "auXg"), hx === null || ax === null ? "—" : hx.toFixed(2) + " – " + ax.toFixed(2)) + row(t(lang, "auStatus"), st.text, st.tone === "muted" ? "" : st.tone) + "</dl>";
      if ((hx === null || ax === null) && !isBlank(m.ft_score_actual)) body += '<p class="muted">' + esc(t(lang, "auXgWait")) + "</p>";
      return "<h2>" + esc(t(lang, "auResultTitle")) + "</h2>" + sub + body;
    }
    if (kind === "a_pnl") {
      var tiers = [[1, m.tier1_result_pnl, m.tier1_market_code], [2, m.tier2_result_pnl, m.tier2_market_code], [3, m.tier3_result_pnl, null], [4, m.tier4_result_pnl, null]];
      var any = tiers.some(function (x) { return coinNum(x[1]) !== null; }) || coinNum(m.net_pnl_coin) !== null;
      if (!any) return "<h2>" + esc(t(lang, "auPnlTitle")) + "</h2>" + sub + '<p class="muted">' + esc(t(lang, "auPnlNone")) + "</p>";
      var rows = tiers.map(function (x) {
        var name = t(lang, "auTier") + " " + x[0] + (x[0] >= 3 ? " · " + t(lang, "auParlay") : "") + (x[2] ? " · " + marketText(x[2], lang) : "");
        return row(name, coinText(x[1]), tone(x[1]));
      }).join("");
      return "<h2>" + esc(t(lang, "auPnlTitle")) + "</h2>" + sub + "<dl>" + rows + row(t(lang, "auNet"), coinText(m.net_pnl_coin), tone(m.net_pnl_coin)) + "</dl>";
    }
    return "";
  }

  var api = { bannerHtml: bannerHtml, auditCardHtml: auditCardHtml, summaryHtml: summaryHtml, modalHtml: modalHtml, statusView: statusView, scoreText: scoreText,
    KINDS: ["a_res", "a_pnl"], GATED: ["a_pnl"] };
  if (typeof module === "object" && module.exports) module.exports = api; else root.SopGd4 = api;
})(typeof self !== "undefined" ? self : this);
