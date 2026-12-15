(function () {
  "use strict";

  var fontSizePx = 28;
  var lineHeightVal = "1.65";
  var marginPx = 60;
  var fontFamilyVal = '"Bookerly", Georgia, "Noto Serif CJK SC", "Songti SC", "SimSun", serif';

  function byId(id) { return document.getElementById(id); }
  function show(el) { if (el) el.className = el.className.replace(/\bhidden\b/g, "").trim(); }
  function hide(el) { if (el && el.className.indexOf("hidden") < 0) el.className += " hidden"; }

  function setActiveTab(tabId) {
    var tabs = ["tab-home", "tab-review", "tab-audio", "tab-answer"], i, el;
    for (i = 0; i < tabs.length; i += 1) {
      el = byId(tabs[i]);
      if (!el) continue;
      el.className = tabs[i] === tabId ? "proto-tab active" : "proto-tab";
    }
  }

  function openScreen(mode) {
    hide(byId("screen-home"));
    hide(byId("screen-review"));
    hide(byId("screen-answer"));
    hide(byId("audio-banner"));
    hide(byId("audio-skipped-toast"));

    if (mode === "home") {
      show(byId("screen-home"));
      setActiveTab("tab-home");
    } else if (mode === "review") {
      byId("review-deck-name").innerHTML = "ALC :: Core Engineering";
      show(byId("screen-review"));
      setActiveTab("tab-review");
    } else if (mode === "audio") {
      byId("review-deck-name").innerHTML = "ALC :: Listening &amp; Pronunciation";
      show(byId("audio-banner"));
      show(byId("screen-review"));
      setActiveTab("tab-audio");
    } else if (mode === "answer") {
      show(byId("screen-answer"));
      setActiveTab("tab-answer");
    }
  }

  // Tab bindings
  byId("tab-home").onclick = function () { openScreen("home"); };
  byId("tab-review").onclick = function () { openScreen("review"); };
  byId("tab-audio").onclick = function () { openScreen("audio"); };
  byId("tab-answer").onclick = function () { openScreen("answer"); };

  byId("btn-start-review").onclick = function () { openScreen("review"); };
  byId("btn-back-home").onclick = function () { openScreen("home"); };
  byId("btn-back-home-2").onclick = function () { openScreen("home"); };
  byId("btn-show-answer").onclick = function () { openScreen("answer"); };

  // Trusted client-side progressive hints (declarative, zero arbitrary card JS)
  var toggles = document.getElementsByClassName("hint-toggle");
  var i;
  for (i = 0; i < toggles.length; i += 1) {
    toggles[i].onclick = function () {
      var body = this.parentNode.getElementsByClassName("hint-body")[0];
      if (!body) return;
      if (body.className.indexOf("hidden") >= 0) {
        show(body);
        this.innerHTML = this.innerHTML.replace("▸ Show", "▾ Hide");
      } else {
        hide(body);
        this.innerHTML = this.innerHTML.replace("▾ Hide", "▸ Show");
      }
    };
  }

  // Audio-required temporary session skip (never grades/suspends/alters FSRS)
  byId("btn-skip-audio").onclick = function () {
    hide(byId("audio-banner"));
    show(byId("audio-skipped-toast"));
    byId("review-deck-name").innerHTML = "ALC :: Core Engineering";
  };

  // Kindle-style Aa Reading Settings Popover (UX-001, UX-003, UX-005)
  function applyTypography() {
    var articles = document.getElementsByClassName("card-article");
    var mains = document.getElementsByClassName("review-main");
    var j;
    for (j = 0; j < articles.length; j += 1) {
      articles[j].style.fontSize = fontSizePx + "px";
      articles[j].style.lineHeight = lineHeightVal;
      articles[j].style.fontFamily = fontFamilyVal;
    }
    for (j = 0; j < mains.length; j += 1) {
      mains[j].style.paddingLeft = marginPx + "px";
      mains[j].style.paddingRight = marginPx + "px";
    }
    if (byId("font-size-val")) byId("font-size-val").innerHTML = fontSizePx + " px";
  }

  function setGroupActive(attrName, value) {
    var btns = document.getElementsByClassName("aa-opt"), j;
    for (j = 0; j < btns.length; j += 1) {
      if (btns[j].getAttribute(attrName) !== null) {
        btns[j].className = btns[j].getAttribute(attrName) === value ? "aa-opt active" : "aa-opt";
      }
    }
  }

  if (byId("btn-aa-review")) {
    byId("btn-aa-review").onclick = function () {
      var pop = byId("aa-popover");
      if (pop.className.indexOf("hidden") >= 0) show(pop); else hide(pop);
    };
  }
  byId("btn-font-inc").onclick = function () {
    fontSizePx = Math.min(38, fontSizePx + 2);
    applyTypography();
  };
  byId("btn-font-dec").onclick = function () {
    fontSizePx = Math.max(20, fontSizePx - 2);
    applyTypography();
  };
  var aaOpts = document.getElementsByClassName("aa-opt");
  for (i = 0; i < aaOpts.length; i += 1) {
    aaOpts[i].onclick = function () {
      var f = this.getAttribute("data-font");
      var lh = this.getAttribute("data-lh");
      var m = this.getAttribute("data-margin");
      if (f) {
        if (f === "serif") fontFamilyVal = '"Bookerly", Georgia, "Noto Serif CJK SC", "Songti SC", serif';
        else if (f === "sans") fontFamilyVal = '"Amazon Ember", Arial, "PingFang SC", "Microsoft YaHei", sans-serif';
        else fontFamilyVal = 'inherit';
        setGroupActive("data-font", f);
      }
      if (lh) { lineHeightVal = lh; setGroupActive("data-lh", lh); }
      if (m) { marginPx = parseInt(m, 10) || 60; setGroupActive("data-margin", m); }
      applyTypography();
    };
  }
  applyTypography();

  // URL hash support for automated screenshot capture (#home, #review, #audio, #answer)
  var hash = (window.location.hash || "").replace("#", "");
  if (hash === "review" || hash === "audio" || hash === "answer") {
    openScreen(hash);
    if (hash === "review" && toggles.length > 0) toggles[0].onclick();
  } else {
    openScreen("home");
  }
}());
