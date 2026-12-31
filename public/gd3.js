/* SopMaster GD3 (Lockin): toan bo giao dien GD3 nam trong file nay, de sua GD3 khong phai doc lib.js.
 * Quy tac: KHONG hien chi so thuat toan (LFI, RQI, truc doc, canh bao da trai so truong...). Chi hien ket qua: doi hinh, du doan, xien.
 * Du doan (Top 3, Tang 1-4) chi xem duoc khi bam nut; app.js goi SopHooks.beforeReveal truoc khi mo de sau nay gan quang cao. */
(function (root) {
  var S = root.SopLib || (typeof SopLib !== "undefined" ? SopLib : null);
  var t = S.t, esc = S.escapeHtml, svg = S.svg, isBlank = S.isBlank, fmtOdd = S.fmtOdd, fmtLine = S.fmtLine, evView = S.evView;
  function L(en, fr, es, de, it, vi) { return { en: en, fr: fr, es: es, de: de, it: it, vi: vi }; }

  var STR = {
    
    simNote: L("Simulated Coins are only for predictions and algorithm testing. Not real betting.", "Les Coins simulés servent uniquement aux prédictions et au test de l'algorithme. Aucun pari réel.", "Los Coins simulados son solo para predicciones y pruebas del algoritmo. No son apuestas reales.", "Simulations-Coins dienen nur Prognosen und Algorithmustests. Keine echten Wetten.", "I Coin simulati servono solo a previsioni e test dell'algoritmo. Non sono scommesse reali.", "Coin mô phỏng chỉ phục vụ dự đoán & thử nghiệm thuật toán. Không phải cược thật."),
    stLocked: L("LOCKED", "VERROUILLÉ", "CERRADO", "FESTGELEGT", "BLOCCATO", "ĐÃ CHỐT"),
    stLineup: L("LINE-UP OK", "COMPO OK", "ALINEACIÓN OK", "AUFSTELLUNG OK", "FORMAZIONE OK", "CÓ ĐỘI HÌNH"),
    stMissed: L("LOCK MISSED", "VERROUILLAGE RATÉ", "CIERRE PERDIDO", "SPERRE VERPASST", "BLOCCO PERSO", "LỠ CHỐT"),
    stWait: L("WAITING FOR LINE-UP", "EN ATTENTE DE COMPO", "ESPERANDO ALINEACIÓN", "WARTE AUF AUFSTELLUNG", "IN ATTESA FORMAZIONE", "CHỜ ĐỘI HÌNH"),
    stBrake: L("MATCH BRAKE", "FREIN MATCH", "FRENO DE PARTIDO", "SPIELBREMSE", "FRENO PARTITA", "PHANH TRẬN"),
    riskLow: L("Low", "Faible", "Bajo", "Gering", "Basso", "Thấp"), riskMed: L("Medium", "Moyen", "Medio", "Mittel", "Medio", "Vừa"),
    riskHigh: L("High", "Élevé", "Alto", "Hoch", "Alto", "Cao"), riskNone: L("No signal", "Aucun signal", "Sin señal", "Kein Signal", "Nessun segnale", "Không có tín hiệu"),
    riskLabel: L("Risk", "Risque", "Riesgo", "Risiko", "Rischio", "Rủi ro"),
    btnLineup: L("Line-up", "Composition", "Alineación", "Aufstellung", "Formazione", "Đội hình"),
    lineupTitle: L("Official line-up", "Composition officielle", "Alineación oficial", "Offizielle Aufstellung", "Formazione ufficiale", "Đội hình chính thức"),
    lineupNone: L("The official line-up is not available yet.", "La composition officielle n'est pas encore disponible.", "La alineación oficial aún no está disponible.", "Die offizielle Aufstellung liegt noch nicht vor.", "La formazione ufficiale non è ancora disponibile.", "Chưa có đội hình chính thức."),
    tierWord: L("Tier", "Niveau", "Nivel", "Stufe", "Livello", "Tầng"),
    tierMain: L("Main", "Principal", "Principal", "Haupt", "Principale", "Chính"), tierBackup: L("Backup", "Secours", "Respaldo", "Backup", "Riserva", "Dự phòng"),
    tierParlay: L("Parlay", "Combiné", "Combinada", "Kombi", "Multipla", "Xiên"), tierLong: L("Longshot", "Outsider", "Arriesgada", "Außenseiter", "Rischiosa", "Xiên dài"),
    noPick: L("Does not meet the requirements.", "Ne remplit pas les conditions.", "No cumple los requisitos.", "Erfüllt die Anforderungen nicht.", "Non soddisfa i requisiti.", "Không đủ yêu cầu."),
    brakeNote: L("This match was stopped by the safety brake, so there is no pick.", "Ce match a été stoppé par le frein de sécurité : aucun choix.", "Este partido fue frenado por seguridad: no hay selección.", "Dieses Spiel wurde durch die Sicherheitsbremse gestoppt: kein Tipp.", "Questa partita è stata fermata dal freno di sicurezza: nessuna scelta.", "Trận này bị phanh an toàn nên không có kèo."),
    pickLabel: L("Pick", "Choix", "Selección", "Tipp", "Scelta", "Kèo"), oddsLabel: L("Odds", "Cote", "Cuota", "Quote", "Quota", "Giá"),
    stakeLabel: L("Stake", "Mise", "Apuesta", "Einsatz", "Puntata", "Số Coin"), coin: L("Coin", "Coin", "Coin", "Coin", "Coin", "Coin"),
    probShort: L("Probability", "Probabilité", "Probabilidad", "Wahrscheinlichkeit", "Probabilità", "Xác suất"), edgeShort: L("Edge", "Edge", "Edge", "Edge", "Edge", "Edge"),
    btnTop3: L("Top 3", "Top 3", "Top 3", "Top 3", "Top 3", "3 dự đoán"), top3Title: L("Top 3 model picks", "Top 3 du modèle", "Top 3 del modelo", "Top 3 des Modells", "Top 3 del modello", "3 dự đoán hàng đầu của mô hình"),
    parlayTitle: L("Parlay board", "Tableau des combinés", "Tablero de combinadas", "Kombi-Tafel", "Tabella multiple", "Bảng xiên"),
    parlayNone: L("No parlay ticket yet.", "Aucun combiné pour l'instant.", "Aún no hay combinadas.", "Noch kein Kombi-Schein.", "Nessuna multipla per ora.", "Chưa có phiếu xiên."),
    scoreShort: L("Score", "Score", "Resultado", "Ergebnis", "Risultato", "Tỷ số"),
    scoreNone: L("No score pick yet.", "Aucun score pour l'instant.", "Aún no hay resultado.", "Noch kein Ergebnistipp.", "Nessun risultato per ora.", "Chưa có kèo tỷ số."),
    scoreExact: L("Correct score", "Score exact", "Resultado exacto", "Genaues Ergebnis", "Risultato esatto", "Tỷ số chính xác"),
    legs: L("legs", "sélections", "selecciones", "Tipps", "selezioni", "chân"), deadline: L("Locks by", "Fermeture avant", "Cierra antes de", "Sperre bis", "Chiude entro", "Hạn chốt"),
    lockedAt: L("Locked at", "Verrouillé à", "Cerrado a las", "Festgelegt um", "Bloccato alle", "Chốt lúc"),
  };
  Object.keys(STR).forEach(function (k) { S.T[k] = STR[k]; });
  S.ICON.users = '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9"/><path d="M16 3.1a4 4 0 0 1 0 7.8"/>';
  S.ICON.shield = '<path d="M12 3l8 3v6c0 4.5-3.2 8.2-8 9-4.8-.8-8-4.5-8-9V6l8-3z"/><polyline points="9 12 11.2 14.2 15.5 9.8"/>';

  // ---------- ham nho ----------
  function asObj(x) {
    if (x && typeof x === "object") return x;
    if (typeof x === "string") { try { var o = JSON.parse(x); return o && typeof o === "object" ? o : null; } catch (e) { return null; } }
    return null;
  }
  function asArr(x) { var o = asObj(x); return Array.isArray(o) ? o : []; }
  function coinText(n) { var v = Number(n); return isNaN(v) ? "—" : (Math.round(v * 100) / 100).toString(); }
  function pctOf(x) { var v = Number(x); return isBlank(x) || isNaN(v) ? "—" : (v <= 1 ? v * 100 : v).toFixed(1) + "%"; }
  var STATUS = { FINAL_LOCKED: ["stLocked", "ok"], T1H_LINEUP_VERIFIED: ["stLineup", "cyan"], CIRCUIT_BREAKER_CANCELLED: ["stBrake", "bad"] };
  function statusView(raw, lang) { var k = STATUS[raw] || ["stWait", "muted"]; return { text: t(lang, k[0]), tone: k[1] }; }
  function riskView(raw, lang) {
    var map = { LOW: ["riskLow", "ok"], MEDIUM: ["riskMed", "warn"], HIGH: ["riskHigh", "bad"], NO_SIGNAL: ["riskNone", "muted"] }, k = map[raw];
    return k ? { text: t(lang, k[0]), tone: k[1] } : null;
  }
  /** "AH_HOME_-0.5" -> "Chấp · Đội nhà -0.50" (ma thi truong do engine tao: 1X2_HOME, AH_AWAY_0.5, OU_OVER_2.5). */
  function marketText(code, lang) {
    if (isBlank(code)) return "";
    var p = String(code).split("_"), mk = p[0], sel = p[1], line = p.length > 2 ? Number(p.slice(2).join("_")) : null;
    var side = { HOME: t(lang, "home"), AWAY: t(lang, "away"), DRAW: t(lang, "draw") }[sel];
    if (mk === "CS") return t(lang, "scoreExact") + " · " + String(sel || "").replace("-", " - ");
    if (mk === "1X2" && side) return "1X2 · " + side;
    // Ma thi truong luu duong chap TINH THEO DOI NHA (am = nha chap). Doi khach thi dao dau: Inter (khach) chap 1.5 -> "Doi khach -1.50".
    if (mk === "AH" && side) { var shown = line === null || isNaN(line) ? null : (sel === "AWAY" ? -line : line); return t(lang, "hcShort") + " · " + side + (shown === null ? "" : " " + fmtLine(shown === 0 ? 0 : shown)); }
    if (mk === "OU" && (sel === "OVER" || sel === "UNDER")) return t(lang, "ouShort") + " · " + t(lang, sel === "OVER" ? "sideOver" : "sideUnder") + (line === null || isNaN(line) ? "" : " " + Math.abs(line).toFixed(2));
    var x = /^(CORNER|CARD)_(AH|OU)_(HOME|AWAY|OVER|UNDER)_(-?[\d.]+)$/.exec(String(code));
    if (x) {
      var what = (x[1] === "CORNER" ? "Phạt góc" : "Thẻ phạt") + " · ", n = Number(x[4]);
      if (x[2] === "OU") return what + (x[3] === "OVER" ? "Tài " : "Xỉu ") + n;
      var v = x[3] === "AWAY" ? -n : n;
      return what + t(lang, x[3] === "HOME" ? "home" : "away") + " " + fmtLine(v === 0 ? 0 : v);
    }
    return String(code);
  }
  function tierName(n, lang) {
    var k = { 1: "tierMain", 2: "tierBackup", 3: "tierParlay", 4: "tierLong" }[n];
    return t(lang, "tierWord") + " " + n + " · " + (n === 4 ? t(lang, "scoreShort") + " & " : "") + t(lang, k);
  }
  function pickOf(m, n) { var p = asObj(n === 1 ? m.tier1_line_odds_stakes : m.tier2_line_odds_stakes); return p && !isBlank(p.market_code) ? p : null; }

  // ---------- the tran: chi co nut bam ----------
  function actBtn(kind, id, icon, label, cls) {
    return '<button type="button" class="act ' + (cls || "") + '" data-modal="' + kind + '" data-id="' + id + '">' + svg(icon, 18) + "<span>" + esc(label) + "</span></button>";
  }
  /** Ty so giua hai doi: "2 - 1" khi da ket thuc, "–" khi chua co. */
  function scoreMid(m) { var r = /^(\d+)\s*-\s*(\d+)$/.exec(String(isBlank(m.ft_score_actual) ? "" : m.ft_score_actual)); return r ? r[1] + " - " + r[2] : "–"; }
  function lockCardHtml(m, ctx) {
    var lang = ctx.lang, pinned = !!ctx.pinned, id = esc(m.match_id);
    var league = String(m.league_name || m.league_code || "").toUpperCase(), st = statusView(m.execution_status, lang);
    // Da qua gio da ma khong FINAL_LOCKED / khong bi phanh: khong con co hoi chot, dung hien "CO DOI HINH" gay hieu nham.
    var kt = Date.parse(m.kickoff_time_gmt7);
    if (m.execution_status !== "FINAL_LOCKED" && m.execution_status !== "CIRCUIT_BREAKER_CANCELLED" && !isNaN(kt) && kt < (ctx.now || Date.now())) st = { text: t(lang, "stMissed"), tone: "bad" };
    var lockedAt = isBlank(m.lock_timestamp) ? "" : esc(t(lang, "lockedAt")) + " " + esc(S.formatKickoff(m.lock_timestamp, ctx.tz, lang).split(" - ")[1] || "");
    return '<li class="card lock' + (pinned ? " pinned" : "") + '" data-id="' + id + '">' +
      '<div class="cardhead"><span class="league">' + esc(league) + '</span><span class="badge tone-' + st.tone + '">' + esc(st.text) + "</span>" +
      '<button type="button" class="star' + (pinned ? " on" : "") + '" data-pin="' + id + '" aria-pressed="' + pinned + '" aria-label="' + esc(t(lang, pinned ? "unpin" : "pin")) + '">' + svg("star", 20) + "</button></div>" +
      '<div class="lbody"><div class="lrow1"><div class="timewrap"><div class="time">' + svg("clock", 14) + "<span>" + esc(S.formatKickoff(m.kickoff_time_gmt7, ctx.tz, lang)) + "</span></div>" +
      (lockedAt ? '<div class="upd">' + lockedAt + "</div>" : "") + "</div>" +
      '<div class="lteams"><b>' + S.teamLogo(m.home_logo, m.home_team || m.match_title) + esc(m.home_team || m.match_title) + '</b><span class="lsc">' + esc(scoreMid(m)) + "</span><b>" + esc(m.away_team || "") + S.teamLogo(m.away_logo, m.away_team) + "</b></div></div>" +
      '<div class="gbtns">' + actBtn("lineup", id, "users", t(lang, "btnLineup"), "") + actBtn("top3", id, "trend", t(lang, "btnTop3"), "green pred" + (asArr(m.top3_predictions_summary).length ? "" : " off")) +
      actBtn("t1", id, "coins", t(lang, "tierWord") + " 1", "green pred" + (pickOf(m, 1) ? "" : " off")) + actBtn("t2", id, "coins", t(lang, "tierWord") + " 2", "green pred" + (pickOf(m, 2) ? "" : " off")) +
      "</div></div></li>";
  }

  /** Bang xien: hai nut Tang 3 va Tang 4, bam moi xem phieu. */
  function boardHtml(tickets, ctx) {
    var lang = ctx.lang, list = tickets || [];
    var n = function (tier) { return list.filter(function (k) { return Number(k.tier) === tier; }).length; };
    var b = function (tier) {
      return '<button type="button" class="act green pred" data-modal="p' + tier + '" data-id=""><span class="ptitle">' + esc(tierName(tier, lang)) + '</span><span class="cnt">' + (n(tier) + (tier === 4 ? scoreRows(ctx).length : 0)) + "</span></button>";
    };
    return '<section class="board"><h2 class="boardtitle">' + svg("shield", 18) + "<span>" + esc(t(lang, "parlayTitle")) + '</span></h2><div class="gbtns two">' + b(3) + b(4) + "</div></section>";
  }

  // ---------- noi dung cua so ----------
  var GROUP = { G: 0, D: 1, M: 2, F: 3 };
  /** Gom cau thu theo hang (o luoi "hang:cot" cua API-Football; thieu o luoi thi gom theo vi tri G, D, M, F). Hang dau = thu mon. */
  function rowsOf(list) {
    var players = list.filter(function (p) { return p && typeof p === "object"; });
    var useGrid = players.length > 0 && players.every(function (p) { return /^\d+:\d+$/.test(String(p.grid || "")); });
    var rows = {};
    players.forEach(function (p, i) {
      var r, c;
      if (useGrid) { var g = String(p.grid).split(":"); r = Number(g[0]); c = Number(g[1]); }
      else { r = GROUP[p.pos] === undefined ? 2 : GROUP[p.pos]; c = i; }
      (rows[r] = rows[r] || []).push({ p: p, c: c });
    });
    return Object.keys(rows).map(Number).sort(function (a, b) { return a - b; }).map(function (r) {
      return rows[r].sort(function (a, b) { return a.c - b.c; }).map(function (x) { return x.p; });
    });
  }
  function playerHtml(p) {
    var num = isBlank(p.number) ? "–" : String(p.number);
    var mark = (p.card === "yellow" ? '<i class="yc"></i>' : p.card === "red" ? '<i class="rc"></i>' : "") + (p.sub_out ? '<i class="so">↓</i>' : "");
    return '<div class="pl"><span class="num">' + esc(num) + mark + '</span><span class="pn">' + esc(p.name || "") + "</span></div>";
  }
  function crestHtml(url, name) {
    if (typeof url === "string" && /^https:\/\//.test(url)) return '<img class="crest" src="' + esc(url) + '" alt="" loading="lazy" referrerpolicy="no-referrer">';
    return '<span class="crestname">' + esc(name || "") + "</span>";
  }
  function sideHtml(list, away, formation, logo, name) {
    var rows = rowsOf(list);
    if (away) rows = rows.reverse().map(function (r) { return r.slice().reverse(); });   // doi khach nhin nguoc lai: tien dao gan vach giua san, thu mon o day san
    return '<div class="side ' + (away ? "away" : "home") + '"><div class="shead">' + crestHtml(logo, name) + (formation ? '<span class="fm">' + esc(formation) + "</span>" : "") + "</div>" +
      rows.map(function (r) { return '<div class="prow">' + r.map(playerHtml).join("") + "</div>"; }).join("") + "</div>";
  }
  var PITCH_LINES = '<svg class="lines" viewBox="0 0 100 150" preserveAspectRatio="none" aria-hidden="true"><g fill="none" stroke="rgba(255,255,255,.16)" stroke-width=".5">' +
    '<line x1="0" y1="75" x2="100" y2="75"/><circle cx="50" cy="75" r="11"/><rect x="27" y="0" width="46" height="15"/><rect x="39" y="0" width="22" height="6"/>' +
    '<rect x="27" y="135" width="46" height="15"/><rect x="39" y="144" width="22" height="6"/></g></svg>';
  /** San bong: doi nha o tren (thu mon sat vach tren), doi khach o duoi, giong anh mau. */
  function lineupHtml(m, ctx) {
    var hs = asArr(m.home_lineup_starters), as = asArr(m.away_lineup_starters), fm = asObj(m.lockin_formation) || {};
    if (!hs.length && !as.length) return '<p class="muted">' + esc(t(ctx.lang, "lineupNone")) + "</p>";
    return '<div class="pitch">' + PITCH_LINES + sideHtml(hs, false, fm.home, m.home_logo, m.home_team) + '<div class="mid"></div>' + sideHtml(as, true, fm.away, m.away_logo, m.away_team) + "</div>";
  }

  function pickBody(m, n, lang) {
    if (m.execution_status === "CIRCUIT_BREAKER_CANCELLED") return '<p class="muted">' + esc(t(lang, "brakeNote")) + "</p>";
    var p = pickOf(m, n);
    if (!p) return '<p class="muted">' + esc(t(lang, "noPick")) + "</p>";
    var rk = riskView(m.risk_level_label, lang);
    return '<p class="bigv tone-ok">' + esc(marketText(p.market_code, lang)) + "</p><dl>" +
      "<dt>" + esc(t(lang, "oddsLabel")) + "</dt><dd>" + esc(fmtOdd(p.odds)) + "</dd>" +
      "<dt>" + esc(t(lang, "stakeLabel")) + "</dt><dd>" + esc(coinText(p.stake)) + " " + esc(t(lang, "coin")) + "</dd>" +
      (isBlank(p.p_final) ? "" : "<dt>" + esc(t(lang, "probShort")) + "</dt><dd>" + esc(pctOf(p.p_final)) + "</dd>") +
      (isBlank(p.edge) ? "" : "<dt>" + esc(t(lang, "edgeShort")) + "</dt><dd>" + esc(evView(p.edge).text) + "</dd>") +
      (rk ? "<dt>" + esc(t(lang, "riskLabel")) + "</dt><dd>" + esc(rk.text) + "</dd>" : "") + "</dl>";
  }
  function ticketsBody(tickets, tier, ctx) {
    var lang = ctx.lang, list = (tickets || []).filter(function (k) { return Number(k.tier) === tier; });
    if (!list.length) return '<p class="muted">' + esc(t(lang, "parlayNone")) + "</p>";
    return list.map(function (k) {
      var dl = isBlank(k.deadline_at) ? "" : '<div class="upd">' + esc(t(lang, "deadline")) + " " + esc(S.formatKickoff(k.deadline_at, ctx.tz, lang)) + "</div>";
      return '<div class="ticket"><div class="thead"><b>' + esc(String(k.legs)) + " " + esc(t(lang, "legs")) + "</b><span>@ " + esc(fmtOdd(k.gross_odds)) + "</span></div>" +
        asArr(k.legs_detail).map(function (l) {
          return '<div class="leg"><div class="lgt"><b>' + esc(l.match_title || l.match_id) + '</b><span class="upd">' + esc(S.formatKickoff(l.kickoff_time_gmt7, ctx.tz, lang)) + " · " + esc(marketText(l.market_code, lang)) + '</span></div><span class="to">' + esc(fmtOdd(l.odds)) + "</span></div>";
        }).join("") +
        '<div class="tsum"><span>' + esc(t(lang, "edgeShort")) + " " + esc(evView(k.total_edge).text) + "</span><b>" + esc(coinText(k.stake_coin)) + " " + esc(t(lang, "coin")) + "</b></div>" + dl + "</div>";
    }).join("");
  }
  /** Keo ty so chinh xac (Tang 4) cua cac tran chua co ket qua. */
  function scoreRows(ctx) {
    var lang = ctx.lang;
    return (ctx.matches || []).map(function (m) {
      var p = asObj(m.tier4_score_code_odds_stakes);
      if (!p || isBlank(p.market_code) || !isBlank(m.ft_score_actual) || m.execution_status === "CIRCUIT_BREAKER_CANCELLED") return "";
      return '<div class="pk"><span>' + esc((m.home_team || "") + " – " + (m.away_team || "")) + " · " + esc(marketText(p.market_code, lang)) + " @ " + esc(fmtOdd(p.odds)) + "</span><b>" + esc(coinText(p.stake)) + " " + esc(t(lang, "coin")) + "</b></div>";
    }).filter(Boolean);
  }
  function scoreSections(ctx) {
    var lang = ctx.lang, rows = scoreRows(ctx);
    return "<h3>" + esc(t(lang, "scoreShort")) + "</h3>" + (rows.length ? '<div class="picks">' + rows.join("") + "</div>" : '<p class="muted">' + esc(t(lang, "scoreNone")) + "</p>") + "<h3>" + esc(t(lang, "tierLong")) + "</h3>";
  }
  /** Noi dung cua so cho cac nut GD3. kind: lineup | top3 | t1 | t2 | p3 | p4. Tang 3/4 dung ctx.parlays. */
  function modalHtml(kind, m, ctx) {
    var lang = ctx.lang, title = "", body = "", sub = "";
    if (kind === "p3" || kind === "p4") {
      var tier = kind === "p3" ? 3 : 4;
      return "<h2>" + esc(tierName(tier, lang)) + "</h2>" + (tier === 4 ? scoreSections(ctx) : "") + ticketsBody(ctx.parlays, tier, ctx);
    }
    sub = '<div class="muted">' + esc((m.home_team || "") + " – " + (m.away_team || "")) + "</div>";
    if (kind === "lineup") { title = t(lang, "lineupTitle"); body = lineupHtml(m, ctx); }
    else if (kind === "t1" || kind === "t2") { var n = kind === "t1" ? 1 : 2; title = tierName(n, lang); body = pickBody(m, n, lang); }
    else if (kind === "top3") {
      title = t(lang, "top3Title");
      var tp = asArr(m.top3_predictions_summary);
      body = tp.length ? '<div class="picks">' + tp.map(function (x) {
        return '<div class="pk"><span>' + esc(marketText(x.market_code, lang)) + " @ " + esc(fmtOdd(x.odds)) + "</span><b>" + esc(t(lang, "probShort")) + " " + esc(pctOf(x.p_final)) + " · " + esc(t(lang, "edgeShort")) + " " + esc(evView(x.edge).text) + "</b></div>";
      }).join("") + "</div>" : '<p class="muted">' + esc(t(lang, "noData")) + "</p>";
    }
    return "<h2>" + esc(title) + "</h2>" + sub + body;
  }

  var api = { lockCardHtml: lockCardHtml, boardHtml: boardHtml, modalHtml: modalHtml, lineupHtml: lineupHtml, rowsOf: rowsOf,
    statusView: statusView, riskView: riskView, marketText: marketText,
    KINDS: ["lineup", "top3", "t1", "t2", "p3", "p4"], GATED: ["top3", "t1", "t2", "p3", "p4"] };
  if (typeof module === "object" && module.exports) module.exports = api; else root.SopGd3 = api;
})(typeof self !== "undefined" ? self : this);
