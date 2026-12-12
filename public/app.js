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
    $("attr").textContent = S.ATTRIBUTION;
  }

  function applyTexts() {
    document.documentElement.lang = state.lang;
    $("season").textContent = t("season");
    $("title").textContent = t("stage") + state.tab + " - " + t("title" + state.tab);
    $("subtitle").textContent = state.tab === 1 ? t("sub1") : state.tab === 2 ? t("sub2") : t("soon");
    if ($("evnote")) $("evnote").textContent = state.tab === 2 ? t("evNote") : "";
    $("disclaimer").textContent = t("disclaimer");
    $("lang").setAttribute("aria-label", t("langLabel"));
    $("tz").setAttribute("aria-label", t("tzLabel"));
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
    var arr = S.visibleMatches(state.matches, Date.now());
    arr.sort(function (a, b) {
      var pa = isPinned(a.match_id) ? 0 : 1, pb = isPinned(b.match_id) ? 0 : 1;
      if (pa !== pb) return pa - pb;
      return String(a.kickoff_time_gmt7).localeCompare(String(b.kickoff_time_gmt7));
    });
    return arr;
  }

  function render() {
    var el = $("main");
    if (state.tab > 2) { el.innerHTML = '<div class="empty">' + S.escapeHtml(t("soon")) + "</div>"; return; }
    if (state.status === "loading") { el.innerHTML = '<div class="empty">' + S.escapeHtml(t("loading")) + "</div>"; return; }
    if (state.status === "error") { el.innerHTML = '<div class="empty">' + S.escapeHtml(t("errorLoad")) + (state.errorMsg ? ": " + S.escapeHtml(state.errorMsg) : "") + "</div>"; return; }
    if (!S.visibleMatches(state.matches, Date.now()).length) { el.innerHTML = '<div class="empty">' + S.escapeHtml(t("empty")) + "</div>"; return; }
    el.innerHTML = '<ul class="cards">' + sortedMatches().map(function (m) {
      return (state.tab === 2 ? S.trackCardHtml : S.cardHtml)(m, { lang: state.lang, tz: state.tz, pinned: isPinned(m.match_id) });
    }).join("") + "</ul>";
  }

  function load(quiet) {
    var my = ++reqId;
    if (!quiet) { state.status = "loading"; render(); }
    fetch("/api/matches?date=" + S.toApiDate(S.windowDay(Date.now())))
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
    if (el.hasAttribute("data-tab")) { state.tab = Number(el.getAttribute("data-tab")); applyTexts(); render(); if (state.tab <= 2 && state.status !== "ok") load(); window.scrollTo(0, 0); }
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeModal(); });

  $("lang").addEventListener("change", function () { state.lang = this.value; store.set("sm_lang", state.lang); applyTexts(); render(); });
  $("tz").addEventListener("change", function () { state.tz = this.value; store.set("sm_tz", state.tz); render(); });

  buildStatic(); applyTexts(); load();
  // Tran da bat dau tu an theo gio; du lieu tu lam moi nhe moi 10 phut, khong can chon ngay.
  // GD1/GD2: lam moi am tham moi 60 giay (gia GD2 doi lien tuc), tran da da tu an. Khong lam gian doan khi dang mo cua so chi tiet.
  setInterval(function () { if (state.tab <= 2 && !document.hidden && $("modal").hidden) load(true); }, 60000);
})();
