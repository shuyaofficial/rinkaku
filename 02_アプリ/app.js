/* 輪郭 / RINKAKU — コースプレイヤー（多コース共用エンジン）
   外部依存ゼロ。global `COURSE`（course-data.js）を読み、SPA内部状態で6画面を切替。
   状態は localStorage key `<COURSE.id>.v1`（コースごとに独立）。更新は必ず新オブジェクト生成（スプレッド）。 */
(function () {
  "use strict";

  /* ---------- COURSE 存在確認 ---------- */
  if (typeof COURSE === "undefined" || !COURSE || !COURSE.chapters) {
    document.addEventListener("DOMContentLoaded", showMissingData);
    return;
  }

  var STORAGE_KEY = COURSE.id + ".v1";

  /* ================= 状態 / 保存 ================= */
  function loadState() {
    var base = {
      lessonsDone: {}, quizScores: {}, pledges: {},
      lastPos: null, completedAt: null
    };
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) { return base; }
      var parsed = JSON.parse(raw);
      return {
        lessonsDone: parsed.lessonsDone || {},
        quizScores: parsed.quizScores || {},
        pledges: parsed.pledges || {},
        lastPos: parsed.lastPos || null,
        completedAt: parsed.completedAt || null
      };
    } catch (e) {
      return base;
    }
  }

  var state = loadState();

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) { /* localStorage 不可でも進行は続ける */ }
  }

  /* 新オブジェクト生成でのみ更新する（スプレッド） */
  function setLessonDone(lessonId) {
    var next = {};
    Object.keys(state.lessonsDone).forEach(function (k) { next[k] = state.lessonsDone[k]; });
    next[lessonId] = true;
    state = Object.assign({}, state, { lessonsDone: next });
  }
  function setQuizScore(chapterId, score) {
    var next = Object.assign({}, state.quizScores);
    next[chapterId] = score;
    state = Object.assign({}, state, { quizScores: next });
  }
  function setPledge(chapterId, value) {
    var next = Object.assign({}, state.pledges);
    next[chapterId] = value;
    state = Object.assign({}, state, { pledges: next });
  }
  function setLastPos(pos) {
    state = Object.assign({}, state, { lastPos: pos });
  }
  function setCompletedAt(dateStr) {
    state = Object.assign({}, state, { completedAt: dateStr });
  }
  function resetProgress() {
    state = {
      lessonsDone: {}, quizScores: {}, pledges: {},
      lastPos: null, completedAt: null
    };
    save();
  }

  /* ================= 進捗ヘルパ ================= */
  function allLessons() {
    var out = [];
    COURSE.chapters.forEach(function (ch) {
      ch.lessons.forEach(function (l) { out.push(l.id); });
    });
    return out;
  }
  function doneLessonCount() {
    return allLessons().filter(function (id) { return !!state.lessonsDone[id]; }).length;
  }
  function totalLessonCount() { return allLessons().length; }

  function chapterLessonDoneCount(ch) {
    return ch.lessons.filter(function (l) { return !!state.lessonsDone[l.id]; }).length;
  }
  function isChapterComplete(ch) {
    var allRead = ch.lessons.every(function (l) { return !!state.lessonsDone[l.id]; });
    var quizzed = Object.prototype.hasOwnProperty.call(state.quizScores, ch.id);
    return allRead && quizzed;
  }
  function allChaptersComplete() {
    return COURSE.chapters.every(isChapterComplete);
  }
  function firstUnreadLesson(ch) {
    for (var i = 0; i < ch.lessons.length; i++) {
      if (!state.lessonsDone[ch.lessons[i].id]) { return ch.lessons[i]; }
    }
    return ch.lessons[0];
  }
  function chapterById(id) {
    return COURSE.chapters.filter(function (c) { return c.id === id; })[0] || null;
  }
  function chapterIndex(id) {
    for (var i = 0; i < COURSE.chapters.length; i++) {
      if (COURSE.chapters[i].id === id) { return i; }
    }
    return -1;
  }

  /* ================= 章内ステップ列 ================= */
  /* 章の内部進行を線形化: 各レッスン→批判→演習→クイズ→章末サマリ */
  function chapterSteps(ch) {
    var steps = [];
    ch.lessons.forEach(function (l, i) {
      steps.push({ kind: "lesson", chapter: ch.id, lesson: l.id, index: i });
    });
    steps.push({ kind: "critique", chapter: ch.id });
    steps.push({ kind: "exercise", chapter: ch.id });
    steps.push({ kind: "quiz", chapter: ch.id });
    steps.push({ kind: "summary", chapter: ch.id });
    return steps;
  }
  function stepPos(ch, predicate) {
    var steps = chapterSteps(ch);
    for (var i = 0; i < steps.length; i++) {
      if (predicate(steps[i])) { return i; }
    }
    return 0;
  }

  /* ================= HTML 安全生成 ================= */
  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  /* ================= 描画基盤 ================= */
  var screenEl = null;
  var headerEl = null;
  var headerPosEl = null;
  var progressFillEl = null;
  var progressBarEl = null;

  var view = { screen: "home", chapter: null, lesson: null, quizIndex: 0 };

  function cacheDom() {
    screenEl = document.getElementById("screen");
    headerEl = document.getElementById("app-header");
    headerPosEl = document.getElementById("header-pos");
    progressFillEl = document.getElementById("progress-fill");
    progressBarEl = headerEl ? headerEl.querySelector(".progress") : null;
  }

  function updateHeader(showHeader, posText) {
    if (!headerEl) { return; }
    headerEl.hidden = !showHeader;
    if (headerPosEl) { headerPosEl.textContent = posText || ""; }
    var done = doneLessonCount();
    var total = totalLessonCount();
    if (progressFillEl) {
      progressFillEl.style.width = (total ? (done / total * 100) : 0) + "%";
    }
    if (progressBarEl) {
      progressBarEl.setAttribute("aria-valuenow", String(done));
      progressBarEl.setAttribute("aria-valuemax", String(total));
    }
  }

  function paint(html, headerCfg) {
    updateHeader(headerCfg.show, headerCfg.pos);
    screenEl.innerHTML = html;
    screenEl.classList.remove("view-enter");
    void screenEl.offsetWidth; /* reflow でアニメ再生 */
    screenEl.classList.add("view-enter");
    focusHeading();
    bindScreenEvents();
  }

  function focusHeading() {
    var h = screenEl.querySelector("[data-focus]");
    var target = h || screenEl;
    target.setAttribute("tabindex", "-1");
    try { target.focus({ preventScroll: false }); } catch (e) { target.focus(); }
    window.scrollTo(0, 0);
  }

  /* ================= 画面: 表紙 home ================= */
  function chapterStateMarkup(ch) {
    if (isChapterComplete(ch)) {
      return '<span class="ci-state state-done" aria-label="修了">✓</span>';
    }
    var d = chapterLessonDoneCount(ch);
    var t = ch.lessons.length;
    var cls = d > 0 ? "state-progress" : "state-todo";
    return '<span class="ci-state ' + cls + '">' + d + "/" + t + "</span>";
  }

  function chapterRow(ch) {
    var n = ("0" + ch.num).slice(-2);
    return '<button class="chapter-item" type="button" data-goto-chapter="' + esc(ch.id) + '">' +
      '<span class="ci-num">' + esc(n) + "</span>" +
      '<span class="ci-body">' +
        '<span class="ci-title">' + esc(ch.title) + "</span><br>" +
        '<span class="ci-sub">' + esc(ch.subtitle) + "</span>" +
      "</span>" +
      chapterStateMarkup(ch) +
    "</button>";
  }

  function homeCompletionCard() {
    if (!allChaptersComplete() || !state.completedAt) { return ""; }
    return '<div class="card card-done stack-sm">' +
      '<div class="eyebrow">修了</div>' +
      '<div class="h2">全' + COURSE.chapters.length + '章を修了しました</div>' +
      '<div class="done-date num">' + esc(state.completedAt) + "</div>" +
      '<div class="btn-row"><button class="btn-ghost" type="button" data-restart>もう一度最初から</button></div>' +
    "</div>";
  }

  function homeCtaLabel() {
    return state.lastPos ? "つづきから" : "はじめる";
  }

  function renderHome() {
    view = { screen: "home", chapter: null, lesson: null, quizIndex: 0 };
    var lessonTotal = COURSE.chapters.reduce(function (n, c) { return n + c.lessons.length; }, 0);
    var meta = "約" + COURSE.estimatedMinutes + "分 ・ " + COURSE.chapters.length + "章" + lessonTotal + "レッスン";
    var rows = COURSE.chapters.map(chapterRow).join("");
    var html =
      '<section class="stack-lg">' +
        '<div class="stack-md center">' +
          '<h1 class="display" data-focus tabindex="-1">' + esc(COURSE.title) + "</h1>" +
          '<p class="tagline">' + esc(COURSE.tagline) + "</p>" +
          '<p class="meta"><span class="num">' + esc(meta) + "</span></p>" +
        "</div>" +
        '<div class="btn-row center" style="justify-content:center">' +
          '<button class="btn-primary" type="button" data-primary>' + esc(homeCtaLabel()) + "</button>" +
        "</div>" +
        homeCompletionCard() +
        '<nav class="chapter-list" aria-label="章リスト">' + rows + "</nav>" +
      "</section>";
    paint(html, { show: false, pos: "" });
  }

  /* ================= 画面: 章とびら chapter ================= */
  function renderChapter(chapterId) {
    var ch = chapterById(chapterId);
    if (!ch) { return renderHome(); }
    view = { screen: "chapter", chapter: ch.id, lesson: null, quizIndex: 0 };
    persistPos();
    var n = ("0" + ch.num).slice(-2);
    var flow = ch.lessons.map(function (l, i) {
      return '<li><span class="fl-num">' + ch.num + "-" + (i + 1) + "</span>" + esc(l.title) + "</li>";
    }).join("");
    flow += '<li><span class="fl-num">—</span>批判と反論</li>';
    flow += '<li><span class="fl-num">—</span>演習</li>';
    flow += '<li><span class="fl-num">—</span>確認クイズ（3問）</li>';
    var html =
      '<section class="stack-lg">' +
        '<div class="stack-sm">' +
          '<div class="chapter-big-num" aria-hidden="true">' + esc(n) + "</div>" +
          '<h1 class="h1" data-focus tabindex="-1">' + esc(ch.title) + "</h1>" +
          '<p class="lead">' + esc(ch.subtitle) + "</p>" +
        "</div>" +
        '<p class="block-p">' + esc(ch.intro) + "</p>" +
        '<div class="stack-sm"><div class="eyebrow">この章のながれ</div>' +
          '<ul class="flow-list">' + flow + "</ul></div>" +
        '<div class="btn-row"><button class="btn-primary" type="button" data-primary>レッスンを始める</button></div>' +
      "</section>";
    paint(html, { show: true, pos: "" });
  }

  /* ================= 画面: レッスン lesson ================= */
  function blockMarkup(b) {
    if (b.t === "p") { return '<p class="block-p">' + esc(b.text) + "</p>"; }
    if (b.t === "list") {
      var items = (b.items || []).map(function (it) { return "<li>" + esc(it) + "</li>"; }).join("");
      return '<ul class="block-list">' + items + "</ul>";
    }
    if (b.t === "science") {
      return '<div class="block-science"><div class="b-label">科学的根拠</div>' +
        '<div class="b-title">' + esc(b.title) + "</div>" +
        '<div class="b-text">' + esc(b.text) + "</div></div>";
    }
    if (b.t === "example") {
      return '<div class="block-example"><div class="b-label">現場の例</div>' +
        '<div class="b-text">' + esc(b.text) + "</div></div>";
    }
    if (b.t === "key") {
      return '<div class="block-key"><div class="b-label">この1行</div>' +
        '<div class="b-text">' + esc(b.text) + "</div></div>";
    }
    return "";
  }

  function renderLesson(chapterId, lessonId) {
    var ch = chapterById(chapterId);
    if (!ch) { return renderHome(); }
    var lesson = ch.lessons.filter(function (l) { return l.id === lessonId; })[0] || ch.lessons[0];
    var lIndex = ch.lessons.indexOf(lesson);
    view = { screen: "lesson", chapter: ch.id, lesson: lesson.id, quizIndex: 0 };
    persistPos();
    var pos = ch.num + "-" + (lIndex + 1);
    var blocks = lesson.body.map(blockMarkup).join("");
    var html =
      '<article class="stack-lg">' +
        '<header class="stack-xs">' +
          '<div class="eyebrow">レッスン <span class="num">' + esc(pos) + "</span></div>" +
          '<h1 class="h1" data-focus tabindex="-1">' + esc(lesson.title) + "</h1>" +
        "</header>" +
        '<div class="stack-md">' + blocks + "</div>" +
        navFooter("次へ →") +
      "</article>";
    paint(html, { show: true, pos: pos });
  }

  /* ================= 画面: 批判と反論 critique ================= */
  function renderCritique(chapterId) {
    var ch = chapterById(chapterId);
    if (!ch) { return renderHome(); }
    view = { screen: "critique", chapter: ch.id, lesson: null, quizIndex: 0 };
    persistPos();
    var html =
      '<article class="stack-lg">' +
        '<header class="stack-xs">' +
          '<div class="eyebrow">批判と反論</div>' +
          '<h1 class="h1" data-focus tabindex="-1">この章への批判</h1>' +
        "</header>" +
        '<p class="critique-claim">' + esc(ch.critique.claim) + "</p>" +
        '<hr class="hr-soft">' +
        '<div class="stack-sm"><h2 class="h2">それでも使う理由</h2>' +
          '<p class="counter-text">' + esc(ch.critique.counter) + "</p></div>" +
        navFooter("次へ →") +
      "</article>";
    paint(html, { show: true, pos: chapterPosText(ch) });
  }

  /* ================= 画面: 演習 exercise ================= */
  function renderExercise(chapterId) {
    var ch = chapterById(chapterId);
    if (!ch) { return renderHome(); }
    view = { screen: "exercise", chapter: ch.id, lesson: null, quizIndex: 0 };
    persistPos();
    var ex = ch.exercise;
    var steps = ex.steps.map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("");
    var checked = !!state.pledges[ch.id];
    var html =
      '<article class="stack-lg">' +
        '<header class="stack-xs">' +
          '<div class="eyebrow">演習</div>' +
          '<h1 class="h1" data-focus tabindex="-1">' + esc(ex.title) + "</h1>" +
        "</header>" +
        '<ol class="exercise-steps">' + steps + "</ol>" +
        '<p class="caption">' + esc(ex.note) + "</p>" +
        '<label class="pledge' + (checked ? " checked" : "") + '" data-pledge>' +
          '<input type="checkbox"' + (checked ? " checked" : "") + '> 今週、実務で１回やる' +
        "</label>" +
        '<div class="btn-row"><button class="btn-primary" type="button" data-primary>確認クイズへ</button></div>' +
      "</article>";
    paint(html, { show: true, pos: chapterPosText(ch) });
  }

  /* ================= 画面: クイズ quiz ================= */
  var quizState = { chapter: null, index: 0, selected: null, locked: false, correctCount: 0 };

  function startQuiz(chapterId) {
    quizState = { chapter: chapterId, index: 0, selected: null, locked: false, correctCount: 0 };
    renderQuiz();
  }

  function renderQuiz() {
    var ch = chapterById(quizState.chapter);
    if (!ch) { return renderHome(); }
    view = { screen: "quiz", chapter: ch.id, lesson: null, quizIndex: quizState.index };
    persistPos();
    var q = ch.quiz[quizState.index];
    var total = ch.quiz.length;
    var options = q.options.map(function (opt, i) {
      return quizOptionMarkup(opt, i, q);
    }).join("");
    var html =
      '<article class="stack-lg">' +
        '<header class="stack-xs">' +
          '<div class="eyebrow">確認クイズ <span class="quiz-counter num">' +
            (quizState.index + 1) + " / " + total + "</span></div>" +
          '<h1 class="quiz-q" data-focus tabindex="-1">' + esc(q.q) + "</h1>" +
        "</header>" +
        '<div class="quiz-options" role="group" aria-label="選択肢">' + options + "</div>" +
        '<div class="quiz-feedback-slot" aria-live="polite">' + quizFeedbackMarkup(q) + "</div>" +
        quizActionMarkup() +
      "</article>";
    paint(html, { show: true, pos: chapterPosText(ch) });
  }

  function quizOptionMarkup(opt, i, q) {
    var cls = "quiz-option";
    var attrs = "";
    if (quizState.locked) {
      attrs = " disabled";
      if (i === q.answer) { cls += " is-correct"; }
      else if (i === quizState.selected) { cls += " is-wrong"; }
    } else if (quizState.selected === i) {
      cls += " selected";
    }
    return '<button class="' + cls + '" type="button" data-option="' + i + '"' + attrs + '>' +
      '<span class="qo-key num">' + (i + 1) + "</span>" +
      '<span class="qo-text">' + esc(opt) + "</span>" +
    "</button>";
  }

  function quizFeedbackMarkup(q) {
    if (!quizState.locked) { return ""; }
    var correct = quizState.selected === q.answer;
    var head = correct ? "そのとおりです。" : "正解は上の緑の選択肢です。";
    return '<div class="quiz-feedback stack-xs">' +
      '<div class="qf-head">' + head + "</div>" +
      '<div class="qf-explain">' + esc(q.explain) + "</div>" +
    "</div>";
  }

  function quizActionMarkup() {
    var ch = chapterById(quizState.chapter);
    var isLast = quizState.index === ch.quiz.length - 1;
    if (!quizState.locked) {
      var dis = quizState.selected === null ? " disabled" : "";
      return '<div class="btn-row"><button class="btn-primary" type="button" data-quiz-answer' + dis + '>回答する</button></div>';
    }
    var label = isLast ? "結果を見る" : "次の問題 →";
    return '<div class="btn-row"><button class="btn-primary" type="button" data-quiz-next>' + label + "</button></div>";
  }

  function selectOption(i) {
    if (quizState.locked) { return; }
    quizState.selected = i;
    renderQuiz();
  }

  function answerQuiz() {
    if (quizState.locked || quizState.selected === null) { return; }
    var ch = chapterById(quizState.chapter);
    var q = ch.quiz[quizState.index];
    if (quizState.selected === q.answer) { quizState.correctCount += 1; }
    quizState.locked = true;
    renderQuiz();
  }

  function nextQuiz() {
    var ch = chapterById(quizState.chapter);
    if (quizState.index < ch.quiz.length - 1) {
      quizState.index += 1;
      quizState.selected = null;
      quizState.locked = false;
      renderQuiz();
      return;
    }
    setQuizScore(ch.id, quizState.correctCount);
    maybeComplete();
    save();
    renderSummary(ch.id);
  }

  /* ================= 画面: 章末サマリ summary ================= */
  function renderSummary(chapterId) {
    var ch = chapterById(chapterId);
    if (!ch) { return renderHome(); }
    view = { screen: "summary", chapter: ch.id, lesson: null, quizIndex: 0 };
    persistPos();
    var score = state.quizScores[ch.id];
    var total = ch.quiz.length;
    var idx = chapterIndex(ch.id);
    var isLastChapter = idx === COURSE.chapters.length - 1;
    var nextLabel = isLastChapter ? "修了へ" : "次の章へ";
    var html =
      '<section class="stack-lg center">' +
        '<div class="eyebrow">章末</div>' +
        '<h1 class="h1" data-focus tabindex="-1">' + esc(ch.title) + " を終えました</h1>" +
        '<div class="summary-score"><span class="sc-accent">' + score + "</span> / " + total + " 問正解</div>" +
        '<div class="btn-row" style="justify-content:center">' +
          '<button class="btn-ghost" type="button" data-to-home>章リストへ</button>' +
          '<button class="btn-primary" type="button" data-next-chapter>' + nextLabel + "</button>" +
        "</div>" +
      "</section>";
    paint(html, { show: true, pos: chapterPosText(ch) });
  }

  /* ================= 画面: 修了 done ================= */
  function renderDone() {
    view = { screen: "done", chapter: null, lesson: null, quizIndex: 0 };
    setLastPos(null);
    save();
    var c = COURSE.closing;
    var html =
      '<section class="done-wrap">' +
        '<h1 class="done-message" data-focus tabindex="-1">' + esc(c.message) + "</h1>" +
        '<p class="lead">' + esc(c.sub) + "</p>" +
        '<p class="done-date num">' + esc(state.completedAt || todayISO()) + "</p>" +
        '<div class="btn-row" style="justify-content:center">' +
          '<button class="btn-ghost" type="button" data-to-home>表紙へ</button>' +
        "</div>" +
      "</section>";
    paint(html, { show: false, pos: "" });
  }

  /* ================= ナビ共通 ================= */
  function navFooter(nextLabel) {
    return '<footer class="btn-row between">' +
      '<button class="btn-ghost" type="button" data-prev>← 前へ</button>' +
      '<button class="btn-primary" type="button" data-primary>' + esc(nextLabel) + "</button>" +
    "</footer>";
  }

  function chapterPosText(ch) {
    return "第" + ch.num + "章";
  }

  /* ================= 遷移ロジック（前へ/次へ） ================= */
  function currentStepIndex(ch) {
    if (view.screen === "lesson") {
      return stepPos(ch, function (s) { return s.kind === "lesson" && s.lesson === view.lesson; });
    }
    if (view.screen === "critique") { return stepPos(ch, function (s) { return s.kind === "critique"; }); }
    if (view.screen === "exercise") { return stepPos(ch, function (s) { return s.kind === "exercise"; }); }
    if (view.screen === "quiz") { return stepPos(ch, function (s) { return s.kind === "quiz"; }); }
    return 0;
  }

  function goPrimary() {
    var ch = view.chapter ? chapterById(view.chapter) : null;
    if (view.screen === "home") { return startFromHome(); }
    if (view.screen === "chapter") {
      var target = firstUnreadLesson(ch);
      return renderLesson(ch.id, target.id);
    }
    if (view.screen === "lesson") { setLessonDone(view.lesson); save(); return advance(ch); }
    if (view.screen === "critique") { return advance(ch); }
    if (view.screen === "exercise") { return startQuiz(ch.id); }
  }

  function advance(ch) {
    var steps = chapterSteps(ch);
    var idx = currentStepIndex(ch);
    var next = steps[idx + 1];
    return renderStep(next);
  }

  function goPrev() {
    var ch = view.chapter ? chapterById(view.chapter) : null;
    if (!ch) { return; }
    var idx = currentStepIndex(ch);
    if (idx <= 0) { return renderChapter(ch.id); }
    var steps = chapterSteps(ch);
    return renderStep(steps[idx - 1]);
  }

  function renderStep(step) {
    if (!step) { return; }
    if (step.kind === "lesson") { return renderLesson(step.chapter, step.lesson); }
    if (step.kind === "critique") { return renderCritique(step.chapter); }
    if (step.kind === "exercise") { return renderExercise(step.chapter); }
    if (step.kind === "quiz") { return startQuiz(step.chapter); }
    if (step.kind === "summary") { return renderSummary(step.chapter); }
  }

  function nextChapter() {
    var idx = chapterIndex(view.chapter);
    if (idx === COURSE.chapters.length - 1) {
      if (allChaptersComplete()) { return renderDone(); }
      return renderHome();
    }
    return renderChapter(COURSE.chapters[idx + 1].id);
  }

  /* ================= 修了判定 ================= */
  function maybeComplete() {
    if (allChaptersComplete() && !state.completedAt) {
      setCompletedAt(todayISO());
    }
  }
  function todayISO() {
    var d = new Date();
    var m = ("0" + (d.getMonth() + 1)).slice(-2);
    var day = ("0" + d.getDate()).slice(-2);
    return d.getFullYear() + "-" + m + "-" + day;
  }

  /* ================= 位置保存 / 復帰 ================= */
  function persistPos() {
    if (view.screen === "home" || view.screen === "done") { return; }
    setLastPos({
      screen: view.screen, chapter: view.chapter,
      lesson: view.lesson, quizIndex: view.quizIndex
    });
    save();
  }

  function startFromHome() {
    if (state.lastPos) { return restoreLastPos(); }
    return renderChapter(COURSE.chapters[0].id);
  }

  function restoreLastPos() {
    var p = state.lastPos;
    var ch = chapterById(p.chapter);
    if (!ch) { return renderChapter(COURSE.chapters[0].id); }
    if (p.screen === "lesson" && p.lesson) { return renderLesson(ch.id, p.lesson); }
    if (p.screen === "critique") { return renderCritique(ch.id); }
    if (p.screen === "exercise") { return renderExercise(ch.id); }
    if (p.screen === "quiz") { return startQuiz(ch.id); }
    if (p.screen === "summary") { return renderSummary(ch.id); }
    return renderChapter(ch.id);
  }

  /* ================= イベント束ね ================= */
  function bindScreenEvents() {
    bindClick("[data-primary]", goPrimary);
    bindClick("[data-prev]", goPrev);
    bindClick("[data-quiz-answer]", answerQuiz);
    bindClick("[data-quiz-next]", nextQuiz);
    bindClick("[data-to-home]", renderHome);
    bindClick("[data-next-chapter]", nextChapter);
    bindClick("[data-restart]", handleRestart);
    bindChapterRows();
    bindQuizOptions();
    bindPledge();
  }

  function bindClick(selector, handler) {
    var el = screenEl.querySelector(selector);
    if (el) { el.addEventListener("click", handler); }
  }

  function bindChapterRows() {
    var rows = screenEl.querySelectorAll("[data-goto-chapter]");
    Array.prototype.forEach.call(rows, function (row) {
      row.addEventListener("click", function () {
        renderChapter(row.getAttribute("data-goto-chapter"));
      });
    });
  }

  function bindQuizOptions() {
    var opts = screenEl.querySelectorAll("[data-option]");
    Array.prototype.forEach.call(opts, function (o) {
      o.addEventListener("click", function () {
        selectOption(parseInt(o.getAttribute("data-option"), 10));
      });
    });
  }

  function bindPledge() {
    var label = screenEl.querySelector("[data-pledge]");
    if (!label) { return; }
    var input = label.querySelector("input");
    input.addEventListener("change", function () {
      setPledge(view.chapter, input.checked);
      save();
      label.classList.toggle("checked", input.checked);
    });
  }

  function handleRestart() {
    var ok = window.confirm("進捗をすべてリセットして最初からやり直します。よろしいですか？");
    if (!ok) { return; }
    resetProgress();
    renderHome();
  }

  /* ================= ワードマーク / キーボード ================= */
  function bindGlobal() {
    var wm = document.getElementById("wordmark");
    if (wm) { wm.addEventListener("click", renderHome); }
    document.addEventListener("keydown", onKey);
  }

  function onKey(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) { return; }
    if (view.screen === "quiz") { return onQuizKey(e); }
    if (e.key === "ArrowRight") { e.preventDefault(); return clickIf("[data-primary]"); }
    if (e.key === "ArrowLeft") { e.preventDefault(); return clickIf("[data-prev]"); }
    if (e.key === "Enter") { return clickIf("[data-primary]"); }
  }

  function onQuizKey(e) {
    if (/^[1-4]$/.test(e.key) && !quizState.locked) {
      var i = parseInt(e.key, 10) - 1;
      var ch = chapterById(quizState.chapter);
      if (ch && i < ch.quiz[quizState.index].options.length) { selectOption(i); }
      return;
    }
    if (e.key === "Enter" || e.key === "ArrowRight") {
      e.preventDefault();
      if (quizState.locked) { return clickIf("[data-quiz-next]"); }
      return clickIf("[data-quiz-answer]");
    }
  }

  function clickIf(selector) {
    var el = screenEl.querySelector(selector);
    if (el && !el.disabled) { el.click(); }
  }

  /* ================= コースデータ欠落 ================= */
  function showMissingData() {
    var main = document.getElementById("screen");
    if (!main) { return; }
    main.innerHTML =
      '<div class="card error-card stack-sm">' +
        '<h1 class="h2">コースデータが見つかりません</h1>' +
        '<p class="lead">course-data.js を読み込めませんでした。ファイルの場所を確認してください。</p>' +
      "</div>";
  }

  /* ================= 起動 ================= */
  function init() {
    cacheDom();
    bindGlobal();
    renderHome();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
