(function () {
  var S = window.SopLib, G3 = window.SopGd3, G4 = window.SopGd4;
  var VN = "Asia/Ho_Chi_Minh";   // ngay van hanh (nut Hom nay, truoc/sau) luon theo Viet Nam (GMT+7); mui gio nguoi dung chon chi doi GIO HIEN THI cua tran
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
  var state = { lang: pickLang(), tz: pickTz(), tab: 1, day: S.todayVn(), matches: [], parlays: [], status: "loading", errorMsg: "", pins: [] };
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
    $("subtitle").textContent = stageTab === 1 ? t("sub1") : stageTab === 2 ? t("sub2") : stageTab === 3 ? t("sub3") : t("sub4");
    $("evnote").textContent = stageTab === 2 ? t("evNote") : stageTab >= 3 ? t("simNote") : "";
    $("daynav").style.display = "flex";
    $("todaybtn").textContent = state.day === S.todayVn() ? t("todayBtn") : S.dayLabel(state.day);
    $("prev").setAttribute("aria-label", t("prev"));
    $("next").setAttribute("aria-label", t("next"));
    $("disclaimer").textContent = t("disclaimer");
    $("attr").textContent = S.ATTRIBUTION;
    var icons = ["flag", "activity", "lock", "audit"];
    $("nav").innerHTML = [1, 2, 3, 4].map(function (n) {
      return '<button type="button" data-tab="' + n + '"' + (n === state.tab ? ' aria-current="page"' : "") + ">" +
        S.svg(icons[n - 1], 24) + "<b>" + S.escapeHtml(t("stage") + n) + "</b><span>" + S.escapeHtml(t("tab" + n)) + "</span></button>";
    }).join("");
  }

  /** Ghim len dau, con lai xep theo gio da tang dan. */
  function sortedMatches() {
    var arr = state.matches.slice();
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
    if (!state.matches.length) { el.innerHTML = '<div class="empty">' + S.escapeHtml(t("empty")) + "</div>"; return; }
    var make = state.tab === 4 ? G4.auditCardHtml : state.tab === 3 ? G3.lockCardHtml : state.tab === 2 ? S.trackCardHtml : S.cardHtml;
    var html = (state.tab === 4 ? G4.summaryHtml(state.matches, { lang: state.lang }) : "") + '<ul class="cards">' + sortedMatches().map(function (m) {
      return make(m, { lang: state.lang, tz: state.tz, pinned: isPinned(m.match_id) });
    }).join("") + "</ul>";
    if (state.tab === 3) html += G3.boardHtml(state.parlays, { lang: state.lang, tz: state.tz });
    el.innerHTML = html;
  }

  /** Phieu xien (Tang 3, 4): ticket_date theo ngay bong da UTC, nen lay ngay hom nay va ngay truoc roi loc theo chan co gio da nam trong ngay GMT+7 dang xem. */
  function loadParlays() {
    var my = reqId, day = state.day, prev = S.toApiDate(S.shiftDay(day, -1)), cur = S.toApiDate(day);
    var get = function (d) { return fetch("/api/parlays?date=" + d).then(function (r) { return r.ok ? r.json() : { tickets: [] }; }).catch(function () { return { tickets: [] }; }); };
    Promise.all([get(prev), get(cur)]).then(function (arr) {
      if (my !== reqId) return;
      var seen = {}, list = [];
      arr.forEach(function (j) { (j.tickets || []).forEach(function (k) { if (!seen[k.ticket_id]) { seen[k.ticket_id] = 1; list.push(k); } }); });
      var start = Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))) - 7 * 3600 * 1000, end = start + 24 * 3600 * 1000;
      state.parlays = list.filter(function (k) {
        return (k.legs_detail || []).some(function (l) { var v = new Date(l.kickoff_time_gmt7).getTime(); return v >= start && v < end; });
      });
      if (state.tab === 3) render();
    });
  }

  function load(silent) {
    var my = ++reqId;
    if (!silent) { state.status = "loading"; render(); }
    fetch("/api/matches?day=" + S.toApiDate(state.day))
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        if (my !== reqId) return;
        if (!x.ok) { if (silent) return; state.status = "error"; state.errorMsg = x.j && x.j.error ? String(x.j.error) : ""; }
        else { state.status = "ok"; state.matches = x.j.matches || []; }
        render();
        if (x.ok) loadParlays();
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
    var ctx = { lang: state.lang, tz: state.tz, parlays: state.parlays };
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
  function goDay(d) { state.day = d; applyTexts(); load(false); }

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

  $("prev").addEventListener("click", function () { goDay(S.shiftDay(state.day, -1)); });
  $("next").addEventListener("click", function () { goDay(S.shiftDay(state.day, 1)); });
  $("todaybtn").addEventListener("click", function () { goDay(S.todayVn()); });

  // GD2 doi lien tuc: lam moi am tham moi 60 giay khi dang xem GD1/GD2 va tab dang hien.
  setInterval(function () { if (state.tab <= 4 && !document.hidden && $("modal").hidden) load(true); }, 60000);

  fillControls(); applyTexts(); load(false);
})();
