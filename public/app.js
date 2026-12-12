(function () {
  var S = window.SopLib;
  var $ = function (id) { return document.getElementById(id); };
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* bo qua */ } },
  };
  var state = {
    lang: store.get("sm_lang", S.detectLang(navigator.language)),
    tz: store.get("sm_tz", "auto"),
    tab: 1,
    day: S.todayFootballDay(),
    matches: [],
    status: "loading",
    errorMsg: "",
    pins: [],
  };
  try { state.pins = JSON.parse(store.get("sm_pins", "[]")); } catch (e) { state.pins = []; }
  var reqId = 0;

  function t(k) { return S.t(state.lang, k); }
  function isPinned(id) { return state.pins.indexOf(id) >= 0; }

  function buildStatic() {
    $("tile").innerHTML = S.svg("clipboard", 26);
    $("logo").innerHTML = S.logoHtml();
    var lang = $("lang");
    lang.innerHTML = S.LANGS.map(function (l) { return '<option value="' + l.code + '">' + S.escapeHtml(l.short + " · " + l.name) + "</option>"; }).join("");
    lang.value = state.lang;
    var now = new Date();
    $("tz").innerHTML = S.TIMEZONES.map(function (z) { return '<option value="' + S.escapeHtml(z) + '">' + S.escapeHtml(S.tzOptionLabel(z, state.lang, now)) + "</option>"; }).join("");
    $("tz").value = state.tz;
    $("day").value = state.day;
    $("attr").textContent = S.ATTRIBUTION;
  }

  function applyTexts() {
    document.documentElement.lang = state.lang;
    $("season").textContent = t("season");
    $("title").textContent = t("title" + state.tab);
    $("subtitle").textContent = state.tab === 1 ? t("sub1") : t("soon");
    $("todaybtn").textContent = t("todayBtn");
    $("prev").setAttribute("aria-label", t("prev"));
    $("next").setAttribute("aria-label", t("next"));
    $("daylabel").textContent = t("dayLabel");
    $("disclaimer").textContent = t("disclaimer");
    $("lang").setAttribute("aria-label", t("langLabel"));
    $("tz").setAttribute("aria-label", t("tzLabel"));
    $("daybar").style.display = state.tab === 1 ? "flex" : "none";
    $("daylabel").style.display = state.tab === 1 ? "block" : "none";
    var icons = ["flag", "activity", "lock", "audit"];
    $("nav").innerHTML = [1, 2, 3, 4].map(function (n) {
      return '<button type="button" data-tab="' + n + '"' + (n === state.tab ? ' aria-current="page"' : "") + ">" +
        S.svg(icons[n - 1], 24) + "<b>" + S.escapeHtml(t("stage") + n) + "</b><span>" + S.escapeHtml(t("tab" + n)) + "</span></button>";
    }).join("");
    var now = new Date();
    var opts = $("tz").options;
    for (var i = 0; i < opts.length; i++) opts[i].textContent = S.tzOptionLabel(opts[i].value, state.lang, now);
  }

  function sortedMatches() {
    var arr = state.matches.slice();
    arr.sort(function (a, b) {
      var pa = isPinned(a.match_id) ? 0 : 1, pb = isPinned(b.match_id) ? 0 : 1;
      if (pa !== pb) return pa - pb;
      return String(a.kickoff_time_gmt7).localeCompare(String(b.kickoff_time_gmt7));
    });
    return arr;
  }

  function render() {
    var el = $("main");
    if (state.tab !== 1) { el.innerHTML = '<div class="empty">' + S.escapeHtml(t("soon")) + "</div>"; return; }
    if (state.status === "loading") { el.innerHTML = '<div class="empty">' + S.escapeHtml(t("loading")) + "</div>"; return; }
    if (state.status === "error") { el.innerHTML = '<div class="empty">' + S.escapeHtml(t("errorLoad")) + (state.errorMsg ? ": " + S.escapeHtml(state.errorMsg) : "") + "</div>"; return; }
    if (!state.matches.length) { el.innerHTML = '<div class="empty">' + S.escapeHtml(t("empty")) + "</div>"; return; }
    el.innerHTML = '<ul class="cards">' + sortedMatches().map(function (m) {
      return S.cardHtml(m, { lang: state.lang, tz: state.tz, pinned: isPinned(m.match_id) });
    }).join("") + "</ul>";
  }

  function load() {
    var my = ++reqId;
    state.status = "loading"; render();
    fetch("/api/matches?date=" + S.toApiDate(state.day))
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        if (my !== reqId) return;
        if (!x.ok) { state.status = "error"; state.errorMsg = x.j && x.j.error ? String(x.j.error) : ""; }
        else { state.status = "ok"; state.matches = x.j.matches || []; }
        render();
      })
      .catch(function () { if (my !== reqId) return; state.status = "error"; state.errorMsg = t("errorNet"); render(); });
  }

  function openModal(kind, id) {
    var m = state.matches.filter(function (x) { return x.match_id === id; })[0];
    if (!m) return;
    $("sheet").innerHTML = S.modalHtml(kind, m, { lang: state.lang, tz: state.tz }) + '<button type="button" class="closebtn" id="closebtn">' + S.escapeHtml(t("close")) + "</button>";
    $("modal").hidden = false;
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
    if (el.hasAttribute("data-tab")) { state.tab = Number(el.getAttribute("data-tab")); applyTexts(); render(); if (state.tab === 1 && state.status !== "ok") load(); }
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeModal(); });

  $("lang").addEventListener("change", function () { state.lang = this.value; store.set("sm_lang", state.lang); applyTexts(); render(); });
  $("tz").addEventListener("change", function () { state.tz = this.value; store.set("sm_tz", state.tz); render(); });
  $("day").addEventListener("change", function () { if (this.value) { state.day = this.value; load(); } });
  $("prev").addEventListener("click", function () { state.day = S.shiftDay(state.day, -1); $("day").value = state.day; load(); });
  $("next").addEventListener("click", function () { state.day = S.shiftDay(state.day, 1); $("day").value = state.day; load(); });
  $("todaybtn").addEventListener("click", function () { state.day = S.todayFootballDay(); $("day").value = state.day; load(); });

  buildStatic(); applyTexts(); load();
})();
