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
  var state = { lang: pickLang(), tz: pickTz(), tab: 1, day: 0, matches: [], parlays: [], auditParlays: null, week: null, status: "loading", errorMsg: "", pins: [] };
  try { state.pins = JSON.parse(store.get("sm_pins", "[]")); } catch (e) { state.pins = []; }
  var reqId = 0;

  function t(k) { return S.t(state.lang, k); }
  /** Nhan cua tab lich su (0 = hom nay, 1 = hom qua). */
  var PREV = { en: ["Yesterday", "No matches yesterday."], fr: ["Hier", "Aucun match hier."], es: ["Ayer", "No hubo partidos ayer."], de: ["Gestern", "Gestern keine Spiele."], it: ["Ieri", "Nessuna partita ieri."], vi: ["Hôm qua", "Hôm qua không có trận nào."] };
  function prevText(i) { return (PREV[state.lang] || PREV.en)[i]; }
  function dayOf(back) { var d = S.windowDay(Date.now()); return back ? S.shiftDay(d, -1) : d; }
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
    var prevDay = dayOf(1).split("-");
    $("title").innerHTML = [t("stage") + stageTab + " - " + t("title" + stageTab), prevText(0) + " " + prevDay[2] + "/" + prevDay[1]].map(function (label, i) {
      return '<button type="button" data-day="' + i + '" aria-pressed="' + (i === state.day) + '">' + S.escapeHtml(label) + "</button>";
    }).join("");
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
  /** Tab trai: ngay bong da hien tai. Tab phai: ngay lien truoc. Ap dung cho ca 4 GD. */
  function shown() { return S.visibleMatches(state.matches, Date.now() - state.day * 86400000); }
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
    if (!shown().length) { el.innerHTML = '<div class="empty">' + S.escapeHtml(state.tab === 4 ? G4.emptyText({ day: dayOf(state.day) }, { lang: state.lang }) : state.day ? prevText(1) : t("empty")) + "</div>"; return; }
    var make = state.tab === 4 ? G4.auditCardHtml : state.tab === 3 ? G3.lockCardHtml : state.tab === 2 ? S.trackCardHtml : S.cardHtml;
    var av = state.tab === 4 ? { list: shown(), day: dayOf(state.day) } : null;
    var html = (av ? G4.summaryHtml(av.list, { lang: state.lang, tz: state.tz, week: state.week }, dayTickets(av.day)) : "") + '<ul class="cards">' + sortedMatches().map(function (m) {
      return make(m, { lang: state.lang, tz: state.tz, pinned: isPinned(m.match_id) });
    }).join("") + "</ul>";
    if (av) html += G4.parlayHtml(dayTickets(av.day), { lang: state.lang, tz: state.tz });
    if (state.tab === 3) html += G3.boardHtml(dayParlays(), { lang: state.lang, tz: state.tz, matches: state.matches });
    el.innerHTML = html;
  }

  function dayParlays() { var day = dayOf(state.day); return (state.parlays || []).filter(function (k) { return k.ticket_date === day; }); }

  function dayTickets(day) { return state.auditParlays && state.auditParlays.filter(function (k) { return k.ticket_date === day; }); }

  /** Ngay bong da (UTC) can tai: chi ngay UTC hien tai. Het ngay UTC thi sang ngay moi. */
  function dayKeys() { var d = S.windowDay(Date.now()); return [S.toApiDate(d), S.toApiDate(S.shiftDay(d, -1))]; }   // hom nay + hom qua (GD4)

  /** Phieu xien (Tang 3, 4): ticket_date theo ngay bong da UTC. */
  function loadParlays() {
    var my = reqId;
    var get = function (d) { return fetch("/api/parlays?date=" + d).then(function (r) { return r.ok ? r.json() : { tickets: [], failed: true }; }).catch(function () { return { tickets: [], failed: true }; }); };
    Promise.all(dayKeys().map(get)).then(function (arr) {
      if (my !== reqId) return;
      state.parlays = [].concat(arr[0].tickets || [], arr[1].tickets || []);   // GD3: loc theo tab ngay
      // GD4: hom nay + hom qua; tai loi thi giu null de khong bao thieu xien
      state.auditParlays = arr.some(function (j) { return j.failed; }) ? null : [].concat(arr[0].tickets || [], arr[1].tickets || []);
      if (state.tab === 3 || state.tab === 4) render();
    });
  }

  /** Tong lai/lo tuan dang chay (07:00 thu Sau - 07:00 thu Sau, cung moc voi mail). Loi thi giu null: o tong tuan hien "- Coin". */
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
  function openModal(kind, id) {
    var ctx = { lang: state.lang, tz: state.tz, parlays: dayParlays(), matches: state.matches };
    if (G3.KINDS.indexOf(kind) >= 0) {
      var m = state.matches.filter(function (x) { return x.match_id === id; })[0];
      if (!m && kind !== "p3" && kind !== "p4") return;
      reveal(kind, id, function () { showSheet(G3.modalHtml(kind, m || {}, ctx)); });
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
    var el = e.target.closest ? e.target.closest("[data-pin],[data-modal],[data-tab],[data-day],#closebtn,#modal") : null;
    if (!el) return;
    if (el.id === "modal") { if (e.target === el) closeModal(); return; }
    if (el.id === "closebtn") { closeModal(); return; }
    if (el.hasAttribute("data-pin")) {
      var id = el.getAttribute("data-pin"), i = state.pins.indexOf(id);
      if (i >= 0) state.pins.splice(i, 1); else state.pins.push(id);
      store.set("sm_pins", JSON.stringify(state.pins)); render(); return;
    }
    if (el.hasAttribute("data-day")) { state.day = Number(el.getAttribute("data-day")); applyTexts(); render(); window.scrollTo(0, 0); return; }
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
