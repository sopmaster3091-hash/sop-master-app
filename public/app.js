(function () {
  var S = window.SopLib, G3 = window.SopGd3, G4 = window.SopGd4;
  var $ = function (id) { return document.getElementById(id); };
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* bo qua */ } },
  };
  function pickLang() {
    var q = ""; try { q = new URLSearchParams(location.search).get("lang") || ""; } catch (e) { q = ""; }
    var ok = function (c) { return S.LANGS.some(function (l) { return l.code === c; }); };
    if (ok(q)) { store.set("sm_lang", q); return q; }
    var saved = store.get("sm_lang", "");
    if (ok(saved)) return saved;
    var d = S.detectLang(typeof navigator !== "undefined" ? navigator.language : "");
    return ok(d) ? d : "vi";
  }
  function pickTz() {
    var v = store.get("sm_tz", "auto");
    return S.TIMEZONES.indexOf(v) >= 0 ? v : "auto";
  }
  var state = { lang: pickLang(), tz: pickTz(), tab: 1, matches: [], parlays: [], auditParlays: null, week: null, status: "loading", errorMsg: "", pins: [] };
  try { state.pins = JSON.parse(store.get("sm_pins", "[]")); } catch (e) { state.pins = []; }
  var reqId = 0;

  function t(k) { return S.t(state.lang, k); }
  function isPinned(id) { return state.pins.indexOf(id) >= 0; }
  function ms(iso) { var v = new Date(iso).getTime(); return isNaN(v) ? Infinity : v; }

  function fillControls() {
    var now = new Date();
    $("lang").innerHTML = S.LANGS.map(function (l) { return '<option value="' + l.code + '">' + S.escapeHtml(l.short + " · " + l.name) + "</option>"; }).join("");
    $("lang").value = state.lang;
    $("tz").innerHTML = S.TIMEZONES.map(function (z) { return '<option value="' + S.escapeHtml(z) + '">' + S.escapeHtml(S.tzOptionLabel(z, state.lang, now)) + "</option>"; }).join("");
    $("tz").value = state.tz;
  }
  function applyTexts() {
    document.documentElement.lang = state.lang;
    $("lang").setAttribute("aria-label", t("langLabel"));
    $("tz").setAttribute("aria-label", t("tzLabel"));
    var opts = $("tz").options, now = new Date();
    for (var i = 0; i < opts.length; i++) opts[i].textContent = S.tzOptionLabel(opts[i].value, state.lang, now);
    $("tile").innerHTML = S.svg("clipboard", 26);
    $("logo").innerHTML = S.logoHtml();
    $("season").textContent = t("season");
    var stageTab = state.tab;
    $("title").textContent = t("stage") + stageTab + " - " + t("title" + stageTab);
    $("subtitle").textContent = "";
    $("evnote").textContent = stageTab === 3 ? t("simNote") : stageTab === 4 ? t("simNote4") : "";
    $("disclaimer").textContent = t("disclaimer");
    $("attr").textContent = t("attr");
    var icons = ["flag", "activity", "lock", "audit"];
    $("nav").innerHTML = [1, 2, 3, 4].map(function (n) {
      return '<button type="button" data-tab="' + n + '"' + (n === state.tab ? ' aria-current="page"' : "") + ">" +
        S.svg(icons[n - 1], 24) + "<b>" + S.escapeHtml(t("stage") + n) + "</b><span>" + S.escapeHtml(t("tab" + n)) + "</span></button>";
    }).join("");
  }

  /** GD1/GD2: chi tran trong cua so hien tai va chua da (tran rang sang da da tu an, tran rang sang hom sau tu hien khi cua so doi).
   *  GD3/GD4 can xem lai tran da da (khoa keo, kiem toan) nen giu ca hai ngay bong da vua tai. */
  function shown() { return state.tab === 4 ? auditView().list : S.visibleMatches(state.matches, Date.now()); }
  /** GD4: hien kiem toan HOM TRUOC cho den khi tran som nhat hom nay co ket qua, luc do moi doi sang hom nay. */
  function auditView() {
    var now = Date.now(), today = S.visibleMatches(state.matches, now).slice().sort(function (a, b) { return ms(a.kickoff_time_gmt7) - ms(b.kickoff_time_gmt7); });
    var first = today[0], todayKey = S.windowDay(now);
    var useToday = !!first && !S.isBlank(first.ft_score_actual);
    return useToday ? { list: today, today: true, day: todayKey, nextDay: todayKey }
      : { list: S.visibleMatches(state.matches, now - 86400000), today: false, day: S.shiftDay(todayKey, -1), nextDay: todayKey };
  }
  /** Ghim len dau, con lai xep theo gio da tang dan. */
  function sortedMatches() {
    var arr = shown().slice();
    arr.sort(function (a, b) {
      var pa = isPinned(a.match_id) ? 0 : 1, pb = isPinned(b.match_id) ? 0 : 1;
      if (pa !== pb) return pa - pb;
      var d = ms(a.kickoff_time_gmt7) - ms(b.kickoff_time_gmt7);
      if (d !== 0 && !isNaN(d)) return d;
      return String(a.match_id).localeCompare(String(b.match_id));
    });
    return arr;
  }

  function render() {
    var el = $("main");
    if (state.status === "loading") { el.innerHTML = '<div class="empty">' + S.escapeHtml(t("loading")) + "</div>"; return; }
    if (state.status === "error") { el.innerHTML = '<div class="empty">' + S.escapeHtml(t("errorLoad")) + (state.errorMsg ? ": " + S.escapeHtml(state.errorMsg) : "") + "</div>"; return; }
    if (!shown().length) { el.innerHTML = '<div class="empty">' + S.escapeHtml(state.tab === 4 ? G4.emptyText(auditView(), { lang: state.lang }) : t("empty")) + "</div>"; return; }
    var make = state.tab === 4 ? G4.auditCardHtml : state.tab === 3 ? G3.lockCardHtml : state.tab === 2 ? S.trackCardHtml : S.cardHtml;
    var av = state.tab === 4 ? auditView() : null;
    var html = (av ? G4.bannerHtml(av, { lang: state.lang }) + G4.summaryHtml(av.list, { lang: state.lang, tz: state.tz, week: state.week }, dayTickets(av.day)) : "") + '<ul class="cards">' + sortedMatches().map(function (m) {
      return make(m, { lang: state.lang, tz: state.tz, pinned: isPinned(m.match_id) });
    }).join("") + "</ul>";
    if (av) html += G4.parlayHtml(dayTickets(av.day), { lang: state.lang, tz: state.tz });
    if (state.tab === 3) html += G3.boardHtml(state.parlays, { lang: state.lang, tz: state.tz });
    el.innerHTML = html;
  }

  function dayTickets(day) { return state.auditParlays && state.auditParlays.filter(function (k) { return k.ticket_date === day; }); }

  /** Ngay bong da (UTC) can tai: chi ngay UTC hien tai. Het ngay UTC thi sang ngay moi. */
  function dayKeys() { var d = S.windowDay(Date.now()); return [S.toApiDate(d), S.toApiDate(S.shiftDay(d, -1))]; }   // hom nay + hom qua (GD4)

  /** Phieu xien (Tang 3, 4): ticket_date theo ngay bong da UTC. */
  function loadParlays() {
    var my = reqId;
    var get = function (d) { return fetch("/api/parlays?date=" + d).then(function (r) { return r.ok ? r.json() : { tickets: [], failed: true }; }).catch(function () { return { tickets: [], failed: true }; }); };
    Promise.all(dayKeys().map(get)).then(function (arr) {
      if (my !== reqId) return;
      state.parlays = arr[0].tickets || [];   // GD3: chi hom nay
      // GD4: hom nay + hom qua; tai loi thi giu null de khong bao thieu xien
      state.auditParlays = arr.some(function (j) { return j.failed; }) ? null : [].concat(arr[0].tickets || [], arr[1].tickets || []);
      if (state.tab === 3 || state.tab === 4) render();
    });
  }

  /** Tong lai/lo tuan dang chay (06:00 thu Sau - 06:00 thu Sau, cung moc voi mail). Loi thi giu null: o tong tuan hien "- Coin". */
  function loadWeek() {
    var my = reqId;
    fetch("/api/week").then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (j) {
      if (my !== reqId) return;
      state.week = j && typeof j.net === "number" ? j : null;
      if (state.tab === 4) render();
    });
  }

  function load(silent) {
    var my = ++reqId;
    if (!silent) { state.status = "loading"; render(); }
    Promise.all(dayKeys().map(function (d) { return fetch("/api/matches?date=" + d).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); }); }))
      .then(function (arr) {
        var bad = arr.filter(function (x) { return !x.ok; })[0];
        if (bad) return bad;
        var seen = {}, list = [];
        arr.forEach(function (x) { (x.j.matches || []).forEach(function (m) { if (!seen[m.match_id]) { seen[m.match_id] = 1; list.push(m); } }); });
        return { ok: true, j: { matches: list } };
      })
      .then(function (x) {
        if (my !== reqId) return;
        if (!x.ok) { if (silent) return; state.status = "error"; state.errorMsg = x.j && x.j.error ? String(x.j.error) : ""; }
        else { state.status = "ok"; state.matches = x.j.matches || []; }
        render();
        if (x.ok) { loadParlays(); loadWeek(); }
      })
      .catch(function () { if (my !== reqId || silent) return; state.status = "error"; state.errorMsg = t("errorNet"); render(); });
  }

  function showSheet(html) {
    $("sheet").innerHTML = html + '<button type="button" class="closebtn" id="closebtn">' + S.escapeHtml(t("close")) + "</button>";
    $("modal").hidden = false;
  }
  /** Moc de gan quang cao sau nay: SopHooks.beforeReveal(kind, id, tiepTuc) goi tiepTuc() khi cho phep xem du doan. */
  function reveal(kind, id, go) {
    var hooks = window.SopHooks;
    if ((G3.GATED.indexOf(kind) >= 0 || G4.GATED.indexOf(kind) >= 0) && hooks && typeof hooks.beforeReveal === "function") hooks.beforeReveal(kind, id, go); else go();
  }
  /** Ghi chu AI them vao popup (6 ngon ngu): giai thich keo o T1/T2 (sau cong quang cao), tin vang nguoi o doi hinh/top 3. */
  var AI_STR = {
    en: ["Team news", "Explanation", "AI, may be wrong", "out", "doubtful", "injury", "suspended", "illness", "personal", "", "Source"],
    fr: ["Nouvelles des équipes", "Explication", "IA, peut se tromper", "absent", "incertain", "blessure", "suspendu", "malade", "raison personnelle", "", "Source"],
    es: ["Noticias de los equipos", "Explicación", "IA, puede equivocarse", "baja", "duda", "lesión", "sancionado", "enfermedad", "motivo personal", "", "Fuente"],
    de: ["Teamnews", "Erklärung", "KI, kann falsch liegen", "fehlt", "fraglich", "verletzt", "gesperrt", "krank", "persönlich", "", "Quelle"],
    it: ["Notizie squadre", "Spiegazione", "IA, può sbagliare", "assente", "in dubbio", "infortunio", "squalificato", "malattia", "motivi personali", "", "Fonte"],
    vi: ["Tin đội bóng", "Giải thích", "AI, có thể sai", "vắng", "còn ngỏ", "chấn thương", "treo giò", "ốm", "việc riêng", "", "Nguồn"]
  };
  var AI_REASON = { chan_thuong: 5, treo_gio: 6, om: 7, ca_nhan: 8, khac: 9 };
  function addAiNote(kind, id) {
    var want = kind === "t1" || kind === "t2" ? "giai_thich" : kind === "lineup" || kind === "top3" ? "tin" : null;
    if (!want) return;
    var opened = $("sheet").firstChild, lang = state.lang, L = AI_STR[lang] || AI_STR.en;
    fetch("/api/ai?id=" + encodeURIComponent(id)).then(function (r) { return r.json(); }).then(function (d) {
      var n = (d.notes || []).filter(function (x) { return x.kind === want; })[0];
      if (!n || $("sheet").firstChild !== opened) return;
      var c = n.content || {}, e = S.escapeHtml, body = want === "giai_thich" ? e(c[lang] || c.en || "") : (c.vang || []).map(function (p) {
        var why = L[AI_REASON[p.ly_do]];
        return e(p.ten) + " (" + e(p.doi) + "): " + L[p.trang_thai === "vang" ? 3 : 4] + (why ? " · " + why : "");
      }).join("<br>") + (c.nguon || []).map(function (u) { return /^https:\/\/www\.livescore\.com\//.test(u) ? '<br><a href="' + e(u) + '" target="_blank" rel="noopener">' + L[10] + " LiveScore</a>" : ""; }).join("");
      if (!body) return;
      $("closebtn").insertAdjacentHTML("beforebegin", '<div class="ticket"><b>' + L[want === "tin" ? 0 : 1] + " (" + L[2] + ")</b><p>" + body + "</p></div>");
    }).catch(function () {});
  }
  function openModal(kind, id) {
    var ctx = { lang: state.lang, tz: state.tz, parlays: state.parlays, matches: state.matches };
    if (G3.KINDS.indexOf(kind) >= 0) {
      var m = state.matches.filter(function (x) { return x.match_id === id; })[0];
      if (!m && kind !== "p3" && kind !== "p4") return;
      reveal(kind, id, function () { showSheet(G3.modalHtml(kind, m || {}, ctx)); addAiNote(kind, id); });
      return;
    }
    if (kind === "a_xien") {
      var k = (state.auditParlays || []).filter(function (x) { return x.ticket_id === id; })[0];
      if (k) reveal(kind, id, function () { showSheet(G4.parlayModalHtml(k, ctx)); });
      return;
    }
    if (G4.KINDS.indexOf(kind) >= 0) {
      var m4 = state.matches.filter(function (x) { return x.match_id === id; })[0];
      if (m4) reveal(kind, id, function () { showSheet(G4.modalHtml(kind, m4, ctx)); });
      return;
    }
    var m2 = state.matches.filter(function (x) { return x.match_id === id; })[0];
    if (m2) showSheet(S.modalHtml(kind, m2, ctx));
  }
  function closeModal() { $("modal").hidden = true; }

  document.addEventListener("click", function (e) {
    var el = e.target.closest ? e.target.closest("[data-pin],[data-modal],[data-tab],#closebtn,#modal") : null;
    if (!el) return;
    if (el.id === "modal") { if (e.target === el) closeModal(); return; }
    if (el.id === "closebtn") { closeModal(); return; }
    if (el.hasAttribute("data-pin")) {
      var id = el.getAttribute("data-pin"), i = state.pins.indexOf(id);
      if (i >= 0) state.pins.splice(i, 1); else state.pins.push(id);
      store.set("sm_pins", JSON.stringify(state.pins)); render(); return;
    }
    if (el.hasAttribute("data-modal")) { openModal(el.getAttribute("data-modal"), el.getAttribute("data-id")); return; }
    if (el.hasAttribute("data-tab")) { state.tab = Number(el.getAttribute("data-tab")); applyTexts(); render(); window.scrollTo(0, 0); if (state.tab <= 4 && state.status !== "ok") load(false); }
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeModal(); });

  $("lang").addEventListener("change", function () { state.lang = this.value; store.set("sm_lang", state.lang); applyTexts(); render(); });
  $("tz").addEventListener("change", function () { state.tz = this.value; store.set("sm_tz", state.tz); render(); });

  // GD2 doi lien tuc: lam moi am tham moi 60 giay khi dang xem GD1/GD2 va tab dang hien.
  setInterval(function () { if (state.tab <= 4 && !document.hidden && $("modal").hidden) load(true); }, 60000);

  fillControls(); applyTexts(); load(false);
})();
