(function () {
  "use strict";

  var HOUR0 = 6;
  var HOUR1 = 23;
  var tlHour0 = 6;
  var tlHour1 = 22;
  var WX_H0 = 6;
  var WX_H1 = 21;
  var WD = ["日", "月", "火", "水", "木", "金", "土"];
  var weekOffset = 0;
  var focusDayOffset = 0;
  var viewMode = "focus";
  var showAllFocus = true;
  var showAllWeek = false;
  var uiMode = "event";
  var filterSel = 0;
  var wxCol = 0;
  var wxRow = 0;
  var wxDetailDate = null;
  var eventsByCol = [];
  var tlCol = 0;
  var tlIdx = 0;
  var evDetailOpen = false;
  var fetchLock = false;
  // 取得が固まってもロックが残り続けないよう時刻を持つ（2026-10-08: ダイニングTVで
  // 「取得失敗」のまま更新されなくなった件の再発防止）。
  var fetchLockAt = 0;
  var FETCH_LOCK_MAX_MS = 150 * 1000;
  var DASH_REQ_TIMEOUT_MS = 100 * 1000;
  var loadFailCount = 0;
  var loadRetryTimer = 0;
  var lastLoadOkAt = 0;
  var weekBusyWhich = "";
  var cbSeq = 0;
  var pending = {};
  var lastData = null;
  var cacheFocus = null;
  var cacheWeek = null;
  // cacheWeek（今週の予定。今週のHLの週末予定ボード等が読む）は5分ごとの load() では更新されない
  // （load() は cacheFocus / cacheWeekTl に入れる）。取得時刻を持ち、古ければ取り直す。
  var WEEK_CACHE_TTL_MS = 5 * 60 * 1000;
  var WEEK_RETRY_MS = 60 * 1000;
  var weekFetchedAt = 0;
  var weekTriedAt = 0;
  var cacheWeekTl = null;
  var kioskOn = false;
  var kioskPaused = false;
  var phoneWantSpeak = false;
  var kioskPage = 0;
  var kioskKey = "focus";
  var phoneSlice = "";
  var phoneSpeakRun = "";
  var PAGE_KEYS = ["brief", "focus", "wx", "weekHead", "week"];
  var PAGE_BTNS = ["btn-brief", "btn-focus", "btn-wx", "btn-week-head", "btn-week"];
  var pageKey = "focus";
  var kioskQueue = PAGE_KEYS.slice();
  var homeBriefing = null;
  var homeTransit = null;
  var boardOpen = false;
  var eatKey = false;
  var idleTimer = null;
  var kioskTimer = null;
  var IDLE_MS = 30 * 1000;
  var PAGE_MS = 15 * 1000;
  // 一時停止したまま再開を忘れることが増えたため、TV/PCは無入力5分で自動的に巡回を再開する（2026-12-29）
  var pauseAutoResumeTimer = null;
  var pauseAutoResumeTickTimer = null;
  var pauseAutoResumeDeadline = 0;
  var PAUSE_AUTO_RESUME_MS = 5 * 60 * 1000;
  var SPEAK_HOLD_MS = 5 * 1000;
  var SPEAK_FAILSAFE_MS = 90 * 1000;
  // WHY (v0.3.189 RCA): 上限48だと「…GROUP Bの試合結果です。」が単独チャンクになり、
  // 早過ぎる onDone→次チャンクの QUEUE_FLUSH/cancel で「B」「バオム」が途中切れする。
  // 120ならグループイントロ＋1試合文が同居し、句点分割だけで足りる。下げないこと。
  // 回帰: scripts/test_standings_speak.js / .github/workflows/test-standings-speak.yml
  var SPEAK_CHUNK_MAX = 120;
  // WHY: 旧 60ms/字では minElapsed が実読み上げより短く、早過ぎる onDone を受理してしまう。
  // 日本語 TTS はおおよそ 120〜160ms/字。140ms/字＋下駄800ms。短くしないこと。
  var SPEAK_MS_PER_CHAR = 140;
  var SPEAK_MIN_BASE_MS = 800;
  var SPEAK_MIN_SHORT_MS = 600; // 4字以下でも無音スキップに見せない下限
  var hushSpeak = false;
  var quietSpeakLatch = null;
  var clockDay = "";
  var kioskAwaitSpeak = false;
  var speakSeq = 0;
  var speakChunks = [];
  var speakChunkI = 0;
  var speakChunkAt = 0;
  var lastSpeakText = "";
  var weekPastStamp = "";
  var briefPastStamp = "";
  var BRIEF_SPEAK_MS = 60 * 60 * 1000;
  var settingsSel = 0;
  var VEIL_HOLD_MS = 700;
  var VEIL_OUT_MS = 220;
  var BAR_SCALE_MM = 5;
  var BRIEF_RAIN_MAX_MM = 7;
  var fxBusy = false;
  var fxGen = 0;
  var KIOSK_META = {
    brief: { title: "今日のHL", sub: "TODAY" },
    tomo: { title: "明日のHL", sub: "TOMORROW" },
    focus: { title: "予定(2日)", sub: "TIMELINE" },
    wx: { title: "天気(3日)", sub: "FORECAST" },
    weekHead: { title: "今週のHL", sub: "THIS WEEK" },
    nextWeekHead: { title: "来週のHL", sub: "NEXT WEEK" },
    week: { title: "週TL", sub: "TIMELINE" },
    study: { title: "試験Result", sub: "RESULT" },
    standings: { title: "順位", sub: "順位" },
    takumi: { title: "Takumi", sub: "TAKUMI" },
    todo: { title: "やること", sub: "TODO" },
    studyHome: { title: "学習アプリ", sub: "STUDY APP" },
    winter: { title: "冬休み", sub: "WINTER" }
  };
  var studyData = null;
  var studyLoadErr = "";
  var studyCbSeq = 0;
  var studyPending = {};
  var standingsData = null;
  var standingsLoadErr = "";
  var standingsCbSeq = 0;
  var standingsPending = {};

  function afterSixPm() {
    return new Date().getHours() >= 18;
  }
  function isSunday() {
    return new Date().getDay() === 0;
  }
  // 来週のHLは日曜固定ではなく、今週のHL（REGALIA週末予定）が連休で伸びている
  // 場合はその最終日から表示する（例: 9/19-23の5連休なら9/23水曜から。
  // 混乱を避けるためユーザー指示、2026-09-20）。月曜0:00には「今週」の週範囲
  // 自体が翌週へ進むため、weekendMatchDays("weekHead")の最終日も未来日へ
  // 動き、todayStr() >= 最終日 が自然にfalseへ戻り追加処理なしで消える。
  function nextWeekHeadAvailable() {
    var days = weekendMatchDays("weekHead");
    if (!days.length) return isSunday();
    return todayStr() >= days[days.length - 1];
  }
  function isWeekHeadPage(k) {
    var p = parentPage(k || pageKey);
    return p === "weekHead" || p === "nextWeekHead";
  }
  function isNextWeekHead(parent) {
    return parentPage(parent || pageKey) === "nextWeekHead";
  }
  function weekHeadWord(parent) {
    return isNextWeekHead(parent) ? "来週" : "今週";
  }
  function insertNextWeekHeadPages(keys, btns) {
    if (!nextWeekHeadAvailable()) return { keys: keys, btns: btns };
    var k = [];
    var b = [];
    var i;
    for (i = 0; i < keys.length; i++) {
      k.push(keys[i]);
      b.push(btns[i]);
      if (keys[i] === "weekHead") {
        k.push("nextWeekHead");
        b.push("btn-next-week-head");
      }
    }
    return { keys: k, btns: b };
  }
  function studyDebug() {
    try {
      var q = new URLSearchParams(window.location.search || "");
      var v = q.get("studyDebug");
      return v === "1" || v === "true";
    } catch (e) {}
    return false;
  }
  // 試験Resultページは廃止（2026-12-10、ユーザー指示。試験終了済み）。studyDebug時のみ残す。
  function studyPagesOn() {
    if (studyDebug()) return true;
    return false;
    if (studyData && studyData.active) return true;
    if (studyData && studyData.active === false) return false;
    var end = studyData && (studyData.examEnd || studyData.examDate);
    return !!end && todayStr() <= end;
  }
  function studyActive() {
    return !!(studyData && studyData.active);
  }
  function isStudyPage(k) {
    var p = parentPage(k);
    return p === "study";
  }
  function isStandingsPage(k) {
    return parentPage(k) === "standings";
  }
  function insertStandingsPages(keys, btns) {
    if (isPhone()) return { keys: keys, btns: btns };
    keys = keys.slice().concat(["standings"]);
    btns = btns.slice().concat(["btn-standings"]);
    return { keys: keys, btns: btns };
  }
  // Takumi は学校データなので家の TV/PC のみ（外出先LIFF・iPhone には出さない）
  function insertTakumiPages(keys, btns) {
    if (!takumiAvailable()) return { keys: keys, btns: btns };
    return { keys: keys.slice().concat(["takumi"]), btns: btns.slice().concat(["btn-takumi"]) };
  }
  // やること（TakumiDailyTodo の「きょう」）と学習アプリ（生徒トップ＝科目選択）。家のTV/PCのみ（2026-12-27）
  function insertTodoPages(keys, btns) {
    if (!takumiAvailable()) return { keys: keys, btns: btns };
    return {
      keys: keys.slice().concat(["todo", "studyHome"]),
      btns: btns.slice().concat(["btn-todo", "btn-study-home"])
    };
  }
  function insertStudyPages(keys, btns) {
    if (!studyPagesOn()) return { keys: keys, btns: btns };
    var at = keys.indexOf("tomo");
    if (at < 0) at = keys.indexOf("brief");
    if (at < 0) return { keys: keys, btns: btns };
    keys = keys.slice();
    btns = btns.slice();
    if (isPhone()) {
      if (!studyDebug() && !studyTodaySpeakItems().length) return { keys: keys, btns: btns };
      keys.splice(at + 1, 0, "study");
      btns.splice(at + 1, 0, "btn-study");
    } else {
      keys.splice(at + 1, 0, "study");
      btns.splice(at + 1, 0, "btn-study");
    }
    return { keys: keys, btns: btns };
  }
  function hidePageBtn(id, hide) {
    var b = $(id);
    if (b) b.hidden = !!hide;
  }
  function rebuildPageLists() {
    if (studyDebug()) {
      PAGE_KEYS = ["study"];
      PAGE_BTNS = ["btn-study"];
      hidePageBtn("btn-brief", true);
      hidePageBtn("btn-tomo", true);
      hidePageBtn("btn-focus", true);
      hidePageBtn("btn-wx", true);
      hidePageBtn("btn-week-head", true);
      hidePageBtn("btn-next-week-head", true);
      hidePageBtn("btn-week", true);
      hidePageBtn("btn-standings", true);
      hidePageBtn("btn-takumi", true);
      hidePageBtn("btn-todo", true);
      hidePageBtn("btn-study-home", true);
      hidePageBtn("btn-winter", true);
      hidePageBtn("btn-study", false);
      return;
    }
    if (isPhone()) {
      if (afterSixPm()) {
        PAGE_KEYS = ["brief", "tomo", "wx", "weekHead"];
        PAGE_BTNS = ["btn-brief", "btn-tomo", "btn-wx", "btn-week-head"];
      } else {
        PAGE_KEYS = ["brief", "wx", "weekHead"];
        PAGE_BTNS = ["btn-brief", "btn-wx", "btn-week-head"];
      }
    } else if (afterSixPm()) {
      PAGE_KEYS = ["brief", "tomo", "focus", "wx", "weekHead", "week"];
      PAGE_BTNS = ["btn-brief", "btn-tomo", "btn-focus", "btn-wx", "btn-week-head", "btn-week"];
    } else {
      PAGE_KEYS = ["brief", "focus", "wx", "weekHead", "week"];
      PAGE_BTNS = ["btn-brief", "btn-focus", "btn-wx", "btn-week-head", "btn-week"];
    }
    var packed = insertNextWeekHeadPages(PAGE_KEYS, PAGE_BTNS);
    packed = insertStudyPages(packed.keys, packed.btns);
    packed = insertStandingsPages(packed.keys, packed.btns);
    packed = insertTakumiPages(packed.keys, packed.btns);
    packed = insertTodoPages(packed.keys, packed.btns);
    packed = insertWinterPages(packed.keys, packed.btns);
    PAGE_KEYS = packed.keys;
    PAGE_BTNS = packed.btns;
    var tb = $("btn-tomo");
    if (tb) tb.hidden = !afterSixPm();
    var fb = $("btn-focus");
    if (fb) fb.hidden = isPhone();
    var wb = $("btn-week");
    if (wb) wb.hidden = isPhone();
    var nwb = $("btn-next-week-head");
    if (nwb) nwb.hidden = !nextWeekHeadAvailable();
    var sb = $("btn-study");
    if (sb) sb.hidden = !studyPagesOn();
    hidePageBtn("btn-standings", isPhone());
    hidePageBtn("btn-takumi", !takumiAvailable());
    hidePageBtn("btn-todo", !takumiAvailable());
    hidePageBtn("btn-study-home", !takumiAvailable());
    hidePageBtn("btn-winter", !winterPageOn());
  }
  function filterSelMax() {
    rebuildPageLists();
    return 1 + PAGE_KEYS.length;
  }
  function isBriefPage(k) {
    return parentPage(k) === "brief" || parentPage(k) === "tomo";
  }
  function isPhone() { return !!window.PHONE_KIOSK; }
  // 外出先ダイニングTV（LIFF。REGALIA_schedule_management の home-terminal.html）。
  // remote/bridge.js が立てる。自動巡回なし・読み上げなし・スワイプで1ページずつ（2026-10-05）。
  function isRemote() { return !!window.REMOTE_LIFF; }
  function parentPage(key) {
    var s = String(key || "");
    var i = s.indexOf("|");
    return i < 0 ? s : s.slice(0, i);
  }
  function sliceOf(key) {
    var s = String(key || "");
    var i = s.indexOf("|");
    return i < 0 ? "" : s.slice(i + 1);
  }
  function phoneQueueKey(parent, slice) {
    if (!isPhone() || !slice) return parent;
    return parent + "|" + slice;
  }
  function headlineParent(k) {
    var p = parentPage(k);
    return p === "brief" || p === "tomo" || p === "weekHead" || p === "nextWeekHead" || p === "study" ||
      p === "standings" || p === "takumi";   // todo / studyHome は読み上げしない
  }
  function phoneSlicesFor(parent) {
    if (!isPhone()) return [parent];
    if (parent === "brief" || parent === "tomo") {
      var iso = parent === "tomo" ? addDaysIso(todayStr(), 1) : todayStr();
      var rows = briefDayEvents(iso);
      var out = [parent + "|wx"];
      if (rows.filter(function (ev) { return canonicalKind(ev.kind) === "塾"; }).length) {
        out.push(parent + "|juku");
      }
      if (rows.filter(isSoccerEv).length) out.push(parent + "|soccer");
      if (rows.filter(isMiscEv).length) out.push(parent + "|misc");
      if (parent === "brief") out.push(parent + "|transit");
      return out;
    }
    if (parent === "focus" || parent === "week") return [];
    if (parent === "wx") return ["wx|today", "wx|tomo", "wx|asatte"];
    if (parent === "weekHead" || parent === "nextWeekHead") {
      var h = weekHeadData(parent);
      var prefix = parent + "|";
      var outW = [];
      if ((h.juku || []).length) outW.push(prefix + "juku");
      if ((h.u13Activity || []).length) outW.push(prefix + "u13");
      weekendMatchDays(parent).forEach(function (iso) {
        if (weekendEventsForIso(iso, parent).length) outW.push(prefix + weekendSliceKey(iso));
      });
      if ((h.misc || []).length || (h.marinos || []).length) outW.push(prefix + "miscMarinos");
      outW.push(prefix + "wx");
      return outW;
    }
    if (parent === "study") {
      if (isPhone()) return (studyTodaySpeakItems().length || studyDebug()) ? ["study"] : [];
      return (studyData && studyData.subjects || []).filter(function (s) {
        return (s.videos && s.videos.total) || (s.quizFirst && s.quizFirst.total) || (s.paper && s.paper.total);
      }).map(function (s) { return "study|" + s.key; });
    }
    return [parent];
  }
  function kioskMeta(key) {
    var p = parentPage(key);
    var s = sliceOf(key);
    var day = p === "tomo" ? "明日" : "今日";
    var subDay = p === "tomo" ? "TOMORROW" : "TODAY";
    if (p === "brief" || p === "tomo") {
      if (s === "juku") return { title: day + "の塾", sub: subDay };
      if (s === "soccer") return { title: day + "のサッカー", sub: subDay };
      if (s === "misc") return { title: day + "の単発・私用", sub: subDay };
      if (s === "wx") return { title: day + "の天気", sub: subDay };
      if (s === "transit") return { title: "運行", sub: "TRANSIT" };
    }
    if (p === "focus") {
      if (s === "today") return { title: "今日", sub: "TIMELINE" };
      if (s === "tomo") return { title: "明日", sub: "TIMELINE" };
    }
    if (p === "wx") {
      if (s === "today") return { title: "今日の天気", sub: "FORECAST" };
      if (s === "tomo") return { title: "明日の天気", sub: "FORECAST" };
      if (s === "asatte") return { title: "明後日の天気", sub: "FORECAST" };
    }
    if (p === "weekHead" || p === "nextWeekHead") {
      var w = weekHeadWord(p);
      var sub = p === "nextWeekHead" ? "NEXT WEEK" : "THIS WEEK";
      if (s === "juku") return { title: w + "の塾", sub: sub };
      if (s === "u13") {
        return { title: (p === "nextWeekHead" ? "来週の" : "") + "U13平日の活動", sub: sub };
      }
      if (isWeekendPhoneSlice(s)) {
        var d = parseLocalDate(weekendIsoForSlice(s, p));
        var t = "週末予定";
        if (d) t = (d.getMonth() + 1) + "/" + d.getDate() + " " + WD[d.getDay()] + "曜日の予定";
        if (p === "nextWeekHead") t = "来週の" + t;
        return { title: t, sub: sub };
      }
      if (s === "miscMarinos") return { title: w + "のその他予定", sub: sub };
      if (s === "wx") return { title: w + "の天気", sub: sub };
    }
    if (p === "study") {
      if (isPhone()) return { title: "今日のやること", sub: "STUDY" };
      var subj = studySubject(s);
      if (subj) return { title: subj.label + "の試験Result", sub: "RESULT" };
    }
    return KIOSK_META[p] || KIOSK_META.focus;
  }
  function syncPhoneLayout() {
    if (!isPhone()) return;
    document.documentElement.classList.remove("phone-scale");
    if (window.DashPhoneFit) window.DashPhoneFit();
  }
  function phoneViewData(data) {
    if (!isPhone() || !data || pageKey !== "focus") return data;
    var iso = phoneSlice === "tomo" ? addDaysIso(data.today || todayStr(), 1) : (data.today || todayStr());
    return clipDashboard(data, [iso]);
  }
  function phoneRangeTitle() {
    var meta = kioskMeta(kioskKey);
    if (isPhone() && sliceOf(kioskKey)) return meta.title;
    return "";
  }
  var STUDY_KIND = {
    video: "動画",
    quizFirst: "初回Quiz",
    wrongVideo: "誤答動画",
    quizRetry: "誤答Quiz",
    paper: "紙テスト"
  };
  // 動画・Quiz・紙テストのアイコン（絵文字は TV の WebView で出ないことがあるため、インラインSVG。色は文字色に従う）
  var STUDY_ICON = {
    video: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="3" fill="currentColor" opacity="0.28"/><path d="M10 9l6 3-6 3z" fill="currentColor"/></svg>',
    quiz: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9.3 9.4a2.7 2.7 0 1 1 3.9 2.4c-.8.5-1.2 1-1.2 1.9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="17" r="1.3" fill="currentColor"/></svg>',
    paper: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2.5h8l5 5v14H6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 12h7M9 16h7" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'
  };
  function studyIconKey(kind) {
    if (kind === "video" || kind === "wrongVideo") return "video";
    if (kind === "quizFirst" || kind === "quizRetry") return "quiz";
    if (kind === "paper") return "paper";
    return "";
  }
  // その日のカードの合計（動画・Quiz・紙テストの枚数。紙は束ねる前の1枚ずつ数える。完了済みも含めた Total）
  function studySubject(key) {
    var list = (studyData && studyData.subjects) || [];
    var i;
    for (i = 0; i < list.length; i++) {
      if (list[i].key === key) return list[i];
    }
    return null;
  }
  function studyRangeLine() {
    if (!studyData) return studyDebug() ? "試験デバッグ　読み込み中" : "試験";
    var left = studyData.daysLeft;
    var exam = studyExamSpan();
    if (isPhone()) {
      return phoneRangeTitle() || ((studyDebug() ? "試験デバッグ　" : "") + "試験　" + left + "日（当日含む）　" + exam);
    }
    return (studyDebug() ? "試験デバッグ　" : "") + "試験Result　" + exam + (studyData.examOver ? "（終了）" : "");
  }
  // 100% 完了の目印（TV の WebView で絵文字が出ないことがあるため、インラインSVGのチェックマーク）
  var STUDY_CHECK = '<svg class="ck" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="currentColor"/><path d="M6.6 12.4l3.7 3.8 7.2-8" fill="none" stroke="#052e16" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  // メーター1枠の「完了!」判定（2026-11-11）。本体が全部終わっていて、かつ枠の中の誤答（動画・クイズ）も
  // 全部終わっているときだけ完了。誤答が未了・未作成・作成待ちなら完了にしない。
  // 誤答の動画・クイズ（kind wrongVideo / quizRetry）。同じ日・同じ教科の紙テストカードがあれば、その左に点線でつなぐ
  function studyWrongPack(list) {
    return {
      kind: "wrongPack", subjectKey: list[0].subjectKey, subjectLabel: list[0].subjectLabel, items: list,
      done: list.every(function (it) { return !!it.done; })
    };
  }
  function studyWrongCardHtml(pack, joined) {
    var lines = pack.items.map(function (it) {
      var isV = it.kind === "wrongVideo";
      return '<div class="wl' + (it.done ? " done" : "") + '">' + STUDY_ICON[isV ? "video" : "quiz"] +
        (isV ? "誤答動画" : "誤答クイズ") + "<b>" + (it.done ? "完了" : "未") + "</b></div>";
    }).join("");
    return '<article class="study-task k-wrong sub-' + esc(pack.subjectKey) + (pack.done ? " done" : "") +
      (joined ? " joined" : "") + '"><div class="kind">誤答克服</div>' + lines + "</article>";
  }
  function studyTaskCard(it, withSubject, overdueDay) {
    if (it && it.kind === "wrongPack") return studyWrongCardHtml(it, false);
    var base = studyTaskCardBase(it, withSubject, overdueDay);
    if (it && it._wrong && it._wrong.length) {
      return '<div class="study-combo">' + studyWrongCardHtml(studyWrongPack(it._wrong), true) + base + "</div>";
    }
    return base;
  }
  function studyTaskCardBase(it, withSubject, overdueDay) {
    var kind = (it && it.kindLabel) || STUDY_KIND[(it && it.kind) || ""] || "";
    var unit = (it && it.unitLabel) || (it && it.unitId) || "";
    var title = (it && it.title) || "";
    var k = (it && it.kind) || "";
    var subj = (it && it.subjectLabel) || "";
    var subKey = (it && it.subjectKey) || "";
    // 教科名は色つきのバッジ（.sj）にして、近い色でも見分けやすくする
    var kindHtml = withSubject && subj ? '<span class="sj">' + esc(subj) + "</span>" + esc(kind) : esc(kind);
    var miss = it && (it.missing || title === "未作成");
    var done = !!(it && it.done);
    var overdue = !!(overdueDay && !done && k !== "reopenGhost");
    var badge = done ? '<div class="badge done">完了</div>' : (overdue ? '<div class="badge due">未了</div>' : "");
    var ro = it && it.reopen;
    var rbadge = ro
      ? '<div class="badge reopen ' + (ro.open ? "open" : "cleared") + '">' +
        (ro.open ? "再オープン" : "再オープン済" + (Number(ro.count) > 1 ? "×" + Number(ro.count) : "")) + "</div>"
      : "";
    // 聞き切っていない動画は、どこまで聞いたかを添える
    if (!done && it && typeof it.listenPct === "number") kind += "（途中" + it.listenPct + "%）";
    kindHtml = withSubject && subj ? '<span class="sj">' + esc(subj) + "</span>" + esc(kind) : esc(kind);
    return '<article class="study-task k-' + esc(k) + ' sub-' + esc(subKey) +
      (miss ? " missing" : "") + (done ? " done" : "") + (overdue ? " active" : "") +
      (ro && ro.open ? " reopen-open" : "") +
      (it && it._bundle ? " bundle" : "") + '">' + badge + rbadge +
      '<div class="kind">' + (k === "videoQuiz" ? STUDY_ICON.video + STUDY_ICON.quiz : (studyIconKey(k) ? STUDY_ICON[studyIconKey(k)] : "")) + kindHtml +
      '</div><div class="unit">' + esc(unit) + '</div><div class="ttl">' + esc(title) + "</div></article>";
  }
  function studyExamSpan() {
    var a = studyData.examDate;
    var b = studyData.examEnd;
    return fmtMd(a) + (b && b !== a ? "〜" + fmtMd(b) : "");
  }
  // 試験Result の教科カード（2026-11-13）: 初回（動画・クイズ・紙テスト）の下に誤答（動画・クイズ）を同じ列で並べ、その下に点数。
  // 教材が無い枠はグラフを出さず「教材無し」と書く。再オープンの表示は出さない。
  function studyTileNums(pack) {
    var tot = pack && pack.total != null ? Number(pack.total) : 0;
    var done = pack && pack.done != null ? Number(pack.done) : 0;
    return { tot: isNaN(tot) ? 0 : tot, done: isNaN(done) ? 0 : done };
  }
  function studyTile(label, pack) {
    var n = studyTileNums(pack);
    if (n.tot <= 0) {
      var wait = pack && (pack.missing || pack.blocked) ? "作成待ち" : "教材無し";
      return '<div class="rs-tile none"><div class="k">' + esc(label) + '</div><div class="mnone">' + wait + "</div></div>";
    }
    var full = n.done >= n.tot;
    var pct = Math.min(100, Math.round((100 * n.done) / n.tot));
    return '<div class="rs-tile ' + (full ? "ok" : "warn") + '"><div class="k">' + esc(label) + (full ? STUDY_CHECK : "") + "</div>" +
      '<div class="v"><b>' + n.done + "</b><span>/" + n.tot + "</span><em>" + pct + "%</em></div>" +
      '<div class="pb"><i style="width:' + pct + '%"></i></div></div>';
  }
  function studySubjectMeters(s) {
    var hint = s.basicOnly ? '<span class="hint">基本・追補のみ</span>' : "";
    var wv = s.wrongVideos || { total: 0, done: 0 };
    var wq = s.quizRetry || { total: 0, done: 0 };
    // 教科全体の「全部完了!」: 教材のある枠（初回の動画・クイズ・紙テスト、誤答の動画・クイズ）が全部終わっているとき
    var packs = [s.videos, s.quizFirst, s.paper, wv, wq];
    var active = 0;
    var fullN = 0;
    packs.forEach(function (p) {
      var n = studyTileNums(p);
      if (n.tot > 0) {
        active++;
        if (n.done >= n.tot && !(p && (p.missing || p.blocked))) fullN++;
      } else if (p && (p.missing || p.blocked)) {
        active++;
      }
    });
    var subjFull = active > 0 && fullN === active;
    var fin = subjFull ? '<span class="sfin">' + STUDY_CHECK + "<span>全部完了!</span></span>" : "";
    return '<section class="study-panel sub-' + esc(s.key) + (subjFull ? " all-full" : "") + '"><h2><span class="sj">' + esc(s.label) + "</span>" + (subjFull ? fin : hint) + "</h2>" +
      '<div class="rs-body">' +
      '<div class="rs-row first"><span class="tag">初回</span><div class="cells">' +
      studyTile("動画", s.videos) + studyTile("クイズ", s.quizFirst) + studyTile("紙テスト", s.paper) + "</div></div>" +
      '<div class="rs-row wrong"><span class="tag">誤答</span><div class="cells">' +
      studyTile("動画", wv) + studyTile("クイズ", wq) + '<div class="rs-tile empty"></div></div></div>' +
      "</div>" + studyScoresHtml(s.key) + "</section>";
  }
  // 計画に入れない教科の枠（英語=別枠／数学・美術=準備中）。試験日が分かるものは日付を添える
  // 計画に入れない教科の枠（数学・美術など）。教材が無いのでグラフは出さず「教材無し」。点数は出す
  function studySubjectIdle(a) {
    var d = a.examDate ? "試験 " + fmtMd(a.examDate) : "試験日 未定";
    return '<section class="study-panel idle sub-' + esc(a.key) + '"><h2><span class="sj">' + esc(a.label) + "</span>" +
      '<span class="hint">' + esc(d) + "</span></h2>" +
      '<div class="rs-none">教材無し</div>' + studyScoresHtml(a.key) + "</section>";
  }
  // 並びは ESA の「やること」で本人・管理者が保存したもの（row.order）。TV は表示だけで入れ替えはしない
  function studyDayItems(row) {
    var items = [];
    ((studyData && studyData.subjects) || []).forEach(function (s) {
      var pack = ((row && row.subjects) || {})[s.key] || {};
      items = items.concat(pack.items || []);
    });
    var order = (row && row.order) || [];
    if (!order.length) return items;
    var rank = {};
    order.forEach(function (k, i) { rank[k] = i; });
    var keyOf = function (it) {
      return (it && it.key) || ((it && it.kind) || "") + ":" + ((it && (it.testFile || it.videoId || it.unitId || it.title)) || "");
    };
    return items.map(function (it, i) {
      var r = rank[keyOf(it)];
      return { it: it, r: r === undefined ? order.length + i : r };
    }).sort(function (a, b) { return a.r - b.r; }).map(function (x) { return x.it; });
  }
  // 紙テストは、その日・その科目の分を1枚へ束ねる（案B: 試験の前々日と前日に分かれて置かれる。前日の束だけ「前日まとめ」）
  // 役割（基本・応用・追補）。動画のタイトル・ID と Quiz のファイル名から判定する
  // 同じ日の同じ教科・Unit・役割の「動画」と「初回Quiz」は、1枚のカードにまとめる（動画の位置に置く）
  // 誤答の点線カードを合わせた分も数えて列数を決める（つないだカードは2マス分）
  function setStudyBoardMode(oneRow) {
    var board = $("study-board");
    if (board) {
      board.classList.toggle("study-one", !!oneRow);
      board.classList.remove("study-nine");
    }
  }
  function studyTodayDens(n) {
    if (n <= 2) return "d2";
    if (n <= 4) return "d4";
    if (n <= 6) return "d6";
    if (n <= 9) return "d9";
    return "d12";
  }
  function renderPhoneStudyToday() {
    var el = $("study-board");
    if (!el) return;
    setStudyBoardMode(true);
    if (!studyData) {
      el.innerHTML = '<div class="study-note">' + (studyLoadErr ? "試験データを取得できません" : "読み込み中…") + "</div>";
      return;
    }
    if (!studyActive() && !studyDebug()) {
      el.innerHTML = '<div class="study-note">試験期間外です</div>';
      return;
    }
    if (studyData.examOver && !studyDebug()) {
      el.innerHTML = '<div class="study-note">試験は終了しました</div>';
      return;
    }
    var items = studyTodaySpeakItems();
    var n = items.length;
    el.innerHTML = '<div class="study-today-only dens-' + studyTodayDens(n) + '"><h2>今日のやること<span class="hint">' + n + "件</span></h2>" +
      (n
        ? '<div class="study-tasks">' + items.map(function (it) {
          return studyTaskCard(it, true);
        }).join("") + "</div>"
        : '<div class="study-empty">今日の残りはありません</div>') +
      "</div>";
  }
  // 試験Result（2026-11-13）: 9教科のカード。進捗（動画・初回クイズ・紙テスト）の下に、目標点数・試験後予測点数・実点数をグラフと数値で出す
  function studyScoreOf(key) {
    var all = (studyData && studyData.scores) || {};
    return all[key] || null;
  }
  function studyScoreNum(v) {
    return v != null && v !== "" && !isNaN(Number(v)) ? Number(v) : null;
  }
  // 点数の欄（2026-11-16）: 左に3本の棒（目標・自己予測・実点数）。目標・自己予測の数字は棒の右端に小さく、
  // 実点数は棒グラフの右に大きく1つ出す（目標との差を添える。未返却は「—」）。
  function studyScoreRow(cls, label, val, max, target, noneNote) {
    var v = studyScoreNum(val);
    var m = studyScoreNum(max) > 0 ? studyScoreNum(max) : 100;
    var tg = studyScoreNum(target);
    var w = v === null ? 0 : Math.max(0, Math.min(100, (v / m) * 100));
    // 自己予測・実点数のバーには、目標の位置に白い目印を立てる（届いたか一目で分かる）
    var mark = tg !== null && cls.charAt(0) !== "t"
      ? '<u style="left:' + Math.max(0, Math.min(100, (tg / m) * 100)) + '%"></u>' : "";
    var hit = "";
    if (cls.charAt(0) === "a" && v !== null && tg !== null) hit = v - tg >= 0 ? " hit" : " miss";
    // 値の無い目標・自己予測は、比べる相手も無いのでバーを出さない（実点数は目標があれば返却待ちの枠を残す）
    var showBar = v !== null || (cls.charAt(0) === "a" && tg !== null);
    // 目標・自己予測だけ、棒の右端に小さく数字（実点数の数字は右の大きな表示に出す）
    var small = cls.charAt(0) === "a" ? "" : (v === null ? esc(noneNote || "") : "<b>" + v + "</b>点");
    return '<div class="sc ' + cls + (v === null ? " none" : "") + hit + '"><span class="l">' + esc(label) + "</span>" +
      (showBar ? '<div class="sb"><i style="width:' + w + '%"></i>' + mark + "</div>" : '<div class="sb nobar"></div>') +
      '<span class="n">' + small + "</span></div>";
  }
  function studyScoresHtml(key) {
    var sc = studyScoreOf(key) || {};
    var a = studyScoreNum(sc.actual);
    var tg = studyScoreNum(sc.target);
    var big;
    if (a === null) {
      big = '<div class="sbig none"><b>—</b><span>未返却</span></div>';
    } else {
      var d = tg === null ? null : a - tg;
      big = '<div class="sbig ' + (d === null ? "" : (d >= 0 ? "hit" : "miss")) + '"><b>' + a + "</b><span>点" +
        (d === null ? "" : "<em>目標" + (d >= 0 ? "+" : "") + d + "</em>") + "</span></div>";
    }
    return '<div class="study-scores"><div class="sbars">' +
      studyScoreRow("t", "目標", sc.target, sc.max, null, "未設定") +
      studyScoreRow("p", "自己予測", sc.predicted, sc.max, sc.target, "未設定") +
      studyScoreRow("a", "実点数", sc.actual, sc.max, sc.target, "未返却") +
      "</div>" + big + "</div>";
  }
  function studyResultBannerHtml() {
    var over = !!studyData.examOver;
    return '<div class="study-banner"><div class="n">Result</div><div class="lab"></div><div class="sub">試験 ' +
      esc(studyExamSpan()) + (over ? "（終了）" : "") + "　目標点数・自己予測点数・実点数　" +
      esc(studyData.subjectsLine || "") + "</div></div>";
  }
  // 段の左に出す「Day1 11/11（水）」。段の試験日は、その段の教科（試験日が決まっているもの）から決める
  function studyDayLabel(row) {
    var iso = "";
    row.forEach(function (a) { if (!iso && a.examDate) iso = a.examDate; });
    var first = studyData.examDate || iso;
    var dow = ["日", "月", "火", "水", "木", "金", "土"];
    if (!iso || !first) return '<div class="rs-day"><b>Day</b></div>';
    var n = Math.round((parseLocalDate(iso) - parseLocalDate(first)) / 86400000) + 1;
    return '<div class="rs-day"><b>Day' + n + "</b><span>" + esc(fmtMd(iso)) + "（" + dow[parseLocalDate(iso).getDay()] + "）</span></div>";
  }
  function renderStudyResult() {
    var el = $("study-board");
    if (!el) return;
    setStudyBoardMode(false);
    if (!studyData) {
      el.innerHTML = '<div class="study-note">' + (studyLoadErr ? "試験データを取得できません" : "読み込み中…") + "</div>";
      return;
    }
    if (!studyActive()) {
      el.innerHTML = '<div class="study-note">試験期間外です</div>';
      return;
    }
    // 試験科目は9教科を常に並べる（計画のない教科は進捗の代わりに「準備中」「別枠」を小さく出し、点数は出す）
    var all = studyData.allSubjects || [];
    var boardEl = $("study-board");
    if (boardEl) boardEl.classList.toggle("study-nine", all.length >= 9);
    var deck = '<div class="study-deck result many' + (all.length >= 9 ? " nine" : "") + '">';
    all.forEach(function (a, i) {
      if (i % 3 === 0) deck += studyDayLabel(all.slice(i, i + 3));
      var sj = studySubject(a.key);
      deck += sj ? studySubjectMeters(sj) : studySubjectIdle(a);
    });
    el.innerHTML = studyResultBannerHtml() + deck + "</div>";
  }

  function renderStudy() {
    $("range-line").textContent = studyRangeLine();
    if (isPhone()) renderPhoneStudyToday();
    else renderStudyResult();
  }
  window.DashStudyDone = function (id, err, payload) {
    var cb = studyPending[id];
    delete studyPending[id];
    if (!cb) return;
    if (err) cb(err, null);
    else cb(null, payload);
  };
  function applyStudyPayload(d) {
    var firstStudy = !studyData;
    studyData = d || null;
    studyLoadErr = "";
    var meterSnap = (d && d.subjects || []).map(function (s) {
      return {
        k: s.key,
        v: s.videos && s.videos.left,
        q: s.quizFirst && s.quizFirst.left,
        wv: s.wrongVideos && { left: s.wrongVideos.left, missing: s.wrongVideos.missing },
        qr: s.quizRetry && { left: s.quizRetry.left, blocked: s.quizRetry.blocked },
        p: s.paper && s.paper.left
      };
    });
    appLog({
      event: "study_ok",
      today: d && d.today,
      daysLeft: d && d.daysLeft,
      meters: meterSnap,
      todayCounts: (d && d.subjects || []).map(function (s) {
        return s.key + ":" + ((((d.todayPlan || {})[s.key] || {}).items || []).length);
      })
    });
    var was = PAGE_KEYS.indexOf("study") >= 0;
    rebuildPageLists();
    var now = PAGE_KEYS.indexOf("study") >= 0;
    if (isStudyPage(pageKey)) {
      if (!now) selectPage(isPhone() ? "brief" : "focus");
      else {
        renderStudy();
        if (firstStudy && !kioskOn && !hushSpeak && studySpeakText()) maybeSpeakPage(kioskKey);
      }
    } else if (was !== now) {
      syncFilterUi();
      if (kioskOn || isPhone()) refreshKioskQueue();
    } else {
      syncFilterUi();
    }
  }
  function applyStudyFail(err) {
    studyData = null;
    studyLoadErr = String(err || "fail");
    appLog({ event: "study_err", msg: studyLoadErr.slice(0, 160) });
    rebuildPageLists();
    if (isStudyPage(pageKey) && !studyPagesOn()) selectPage(isPhone() ? "brief" : "focus");
    else if (isStudyPage(pageKey)) renderStudy();
    else syncFilterUi();
  }
  function loadStudy() {
    if (window.SonyBridge && typeof SonyBridge.fetchStudy === "function") {
      studyCbSeq += 1;
      studyPending[studyCbSeq] = function (err, payload) {
        if (err) applyStudyFail(err);
        else applyStudyPayload(payload);
      };
      SonyBridge.fetchStudy(studyCbSeq);
      return;
    }
    fetch("/api/study", { cache: "no-store" }).then(function (res) {
      if (!res.ok) throw new Error("study " + res.status);
      return res.json();
    }).then(applyStudyPayload).catch(function (e) {
      applyStudyFail(e && e.message);
    });
  }
  function studySpeakKind(it) {
    var k = (it && it.kind) || "";
    var slot = (it && it.slot) || "";
    var n = slot === "①" ? "1" : (slot === "②" ? "2" : "");
    if (k === "video") return "動画";
    if (k === "quizFirst") return "クイズ";
    if (k === "wrongVideo") return "誤答動画" + n;
    if (k === "quizRetry") return "誤答クイズ" + n;
    if (k === "paper") return "紙テスト";
    if (k === "exam") return "試験";
    var lab = (it && it.kindLabel) || STUDY_KIND[k] || "";
    return String(lab).replace(/Quiz/g, "クイズ").replace(/①/g, "1").replace(/②/g, "2");
  }
  function studyTodaySpeakItems() {
    if (!studyData) return [];
    var today = studyData.today;
    var row = (studyData.plan || []).filter(function (p) { return p.date === today; })[0];
    if (!row) return [];
    return (row.examCards || []).concat(studyDayItems(row).filter(function (it) {
      return it && !it.done && !it.placeholder && !it.missing;
    }));
  }
  function studySpeakUnit(it) {
    var u = String((it && it.unitLabel) || "").replace(/\s+/g, "");
    if (!u || u === "—" || /進捗/.test(u)) return "";
    if (u === String((it && it.subjectLabel) || "")) return "";
    return u;
  }
  function studySpeakText() {
    if (!studyActive()) return "";
    if (studyData && studyData.examOver) return ""; // 試験終了後は最終日の残課題を読み続けない
    if (!isPhone()) return ""; // TV・PC の試験Result は読み上げない（読み上げは iPhone の「今日のやること」のみ）
    var items = studyTodaySpeakItems();
    if (!items.length) return "";
    var groups = [];
    var map = {};
    items.forEach(function (it) {
      var subj = it.subjectLabel || "";
      var unit = studySpeakUnit(it);
      var kind = studySpeakKind(it);
      if (!subj || !kind) return;
      var key = (it.subjectKey || subj) + "\t" + (it.unitId || unit || kind);
      if (!map[key]) {
        map[key] = { subj: subj, unit: unit, kinds: [] };
        groups.push(map[key]);
      }
      if (map[key].kinds.indexOf(kind) < 0) map[key].kinds.push(kind);
    });
    if (!groups.length) return "";
    var bits = ["本日はやることが" + items.length + "件あります。"];
    groups.forEach(function (g) {
      var mid = g.kinds.join("と");
      if (g.unit) bits.push(g.subj + "の" + g.unit + "の" + mid + "です、");
      else bits.push(g.subj + "の" + mid + "です、");
    });
    bits.push("遅れるとテストまでに間に合いません。");
    bits.push("確実に終わらせましょう。");
    return bits.join("");
  }
  var STANDINGS_ZONE_NUMS = ["①", "②", "③", "④", "⑤", "⑥"];
  function standingsCatByCode(code) {
    if (!standingsData) return null;
    var list = standingsData.categories || [];
    var i;
    for (i = 0; i < list.length; i++) {
      if (list[i].category_code === code) return list[i];
    }
    return null;
  }
  function standingsRegaliaTeam(cat) {
    return (cat.teams || []).filter(function (t) { return /REGALIA|レガリア/i.test(t.club || ""); })[0];
  }
  // 星取り表（results-matrix、2026-09-20新設）のセル値エンコード:
  // null/undefined=自分自身、""=未対戦、"W1-0"/"L0-1"/"D0-0"=対戦済み（先頭が結果、
  // 続けてrow側チームの得点-column側チームの得点）。REGALIA_ChkMatchScheduleの
  // api/standingsから取得（IMPLEMENTATION.md参照）。
  // 2回戦総当たり（U15L）の1マスは公式HPと同じく上段=行チームのホーム戦・下段=アウェイ戦の
  // 2枠固定で表示し、未消化の枠は空けたまま残す（2026-10-19。APIのcellsが配列[上,下]になった
  // ため。配列を文字列として扱い崩れていた）。changed/weekend は true（マス全体）か
  // 枠番号の配列（2回戦総当たりの該当枠だけ）。
  function standingsLegCls(s) {
    var m = /^([WLD])/.exec(s || "");
    return !m ? "" : m[1] === "W" ? "stg-mx-w" : m[1] === "L" ? "stg-mx-l" : "stg-mx-d";
  }
  function standingsMatrixCellHtml(v, changed, weekend, double) {
    if (v === null || v === undefined) return '<td class="stg-mx-cell stg-mx-self"></td>';
    if (double) {
      var legs = Array.isArray(v) ? v.slice(0, 2) : [v];
      while (legs.length < 2) legs.push("");
      var inner = legs.map(function (s, k) {
        var m = /^([WLD])(.*)$/.exec(s || "");
        var cls = "stg-mx-leg" + (m ? " " + standingsLegCls(s) : " stg-mx-leg-empty") +
          (changed && changed.indexOf(k) >= 0 ? " stg-mx-changed" : "") +
          (weekend && weekend.indexOf(k) >= 0 ? " stg-mx-wk" : "");
        return '<span class="' + cls + '">' + (m ? esc(m[2]) : "&nbsp;") + "</span>";
      }).join("");
      return '<td class="stg-mx-cell stg-mx-multi">' + inner + "</td>";
    }
    var chCls = (changed ? " stg-mx-changed" : "") + (weekend ? " stg-mx-wk" : "");
    var val = Array.isArray(v) ? (v.filter(function (x) { return x; })[0] || "") : v;
    var m = /^([WLD])(.*)$/.exec(val || "");
    if (!m) return '<td class="stg-mx-cell' + chCls + '"></td>';
    return '<td class="stg-mx-cell ' + standingsLegCls(val) + chCls + '">' + esc(m[2]) + "</td>";
  }
  // 2回戦総当たりか（APIのdoubleRoundRobin。無ければ2件入ったマスの有無で判定）
  function standingsIsDouble(cat) {
    if (typeof cat.doubleRoundRobin === "boolean") return cat.doubleRoundRobin;
    return (cat.matrix || []).some(function (r) {
      return (r.cells || []).some(function (c) { return Array.isArray(c) && c.length >= 2; });
    });
  }
  // セル値を枠の配列にそろえる（旧形式の文字列は上段のみとみなす）
  function standingsLegsOf(v) {
    var legs = Array.isArray(v) ? v.slice(0, 2) : (v ? [v] : []);
    while (legs.length < 2) legs.push("");
    return legs;
  }
  // 星取り表の列ヘッダー用チーム名省略（2026-09-20、ユーザーレビュー・修正済み）。
  // 機械的な「組織種別語を除去して先頭2文字」だけだと同一枠内で衝突するケース
  // （横浜FTAR FC/横浜ジュニオールJY、エストレーラ/エスペランサ）があったため、
  // 手動で確認・調整した一覧をハードコードする（シーズンが変わりチーム構成が
  // 変わったら見直しが必要。マップに無いチームはstandingsAbbrevTeamName()の
  // フォールバックで機械的に生成するが衝突チェックはしないため、判明次第この
  // マップへ追記すること）。キーはteams[].clubの正式名称（matrix[].clubの
  // 短縮名ではない。公式サイトの星取り表自体が使う短縮名は一貫性が無いため）。
  var STANDINGS_TEAM_ABBREV = {
    "FC Kanaloa B": "Ka",
    "FC HORTENCIA": "HO",
    "FC厚木ジュニアユースDREAMS": "厚木D",
    "AC等々力": "A等",
    "大豆戸FC JY A": "大豆",
    "SC相模原": "S相",
    "横浜FC JY B": "横B",
    "FC湘南JY": "湘南",
    "F.C.REGALIA": "RE",
    "和光ユナイテッド 川崎FC": "和光",
    "湘南リーヴレ・エスチーロJY": "湘南",
    "SCH.FC": "SCH",
    "Fスタジオ": "Fス",
    "横浜ジュニオールJY": "ジュニ",
    "エストレーラFC インファンチル": "エスト",
    "SUERTE FC Chigasaki": "SU",
    "エスペランサSC JY A": "エスペ",
    "横浜FTAR FC": "FTR",
    "FC. vinculo": "vi",
    "FC厚木ジュニアユースMELLIZO": "厚木M",
    "シュートJrユースFC": "シュ",
    "クラブテアトロJY": "テア",
    "FC川崎CHAMP JY": "川崎",
    "カルぺソール湘南": "カル",
    "MGFアカデミー": "MGF",
    "P.S.T.C. LONDRINA": "LO",
    "AZ FCエスペランサ": "AZ",
    "横須賀シーガルズFC": "横須",
    "SC相模原JY": "S相",
    "BANFF横浜": "BAF",
    "JFC FUTURO": "FUT",
    "バオムFC川崎": "バオ",
    "FC CLIO川崎": "CLI",
    "FCパルピターレJrユース": "パル"
  };
  function standingsAbbrevTeamName(name) {
    var s = String(name || "").trim();
    if (STANDINGS_TEAM_ABBREV[s]) return STANDINGS_TEAM_ABBREV[s];
    var core = s
      .replace(/^(F\.?C\.?|クラブ|A\.?C\.?|S\.?C\.?)\s*/i, "")
      .replace(/\s*(F\.?C\.?|JY(\s*[A-Z])?|Jrユース|ジュニアユース)\s*$/i, "")
      .trim();
    return (core || s).slice(0, 2);
  }
  // 列ヘッダーはアイコン＋省略名（2026-09-20。行のクラブ名の表示終わり付近から
  // 星取り表を開始できるよう列幅を確保したため、アイコンのみからアイコン＋
  // 文字に変更。teamsをmatrixと同じ順位順インデックスで対応付けて省略名を引く
  // （matrix[].club自体は公式サイトの短縮名で一貫性が無いため使わない）。
  function standingsMatrixHeaderHtml(matrix, teams) {
    if (!matrix || !matrix.length) return "";
    return matrix.map(function (r, i) {
      var name = (teams && teams[i] && teams[i].club) || r.club;
      var abbr = esc(standingsAbbrevTeamName(name));
      return '<th class="stg-mx-h">' + (r.icon ? stgIconImg(r.icon, "") : "") +
        '<div class="stg-mx-h-txt">' + abbr + "</div></th>";
    }).join("");
  }
  // 週末（土日・祝）に更新があった試合の星取り表セル（2026-10-13）。公式HP結果エリアの
  // 試合一覧（cat.matches: dt/home/away）のうち、直近の連続した休日ブロックに当たる試合を、
  // 行=ホーム・列=アウェイのセルとして点滅させる。ブロック終了から5日（金曜まで）表示。
  // 週末ブロックは「過去の」祝日（例: 今日が金曜のとき月曜の体育の日）も判定する必要があるが、
  // APIの holiday_isos は今日以降の週しか含まないため、固定の祝日表も併用する（2026-10-16。
  // これが無く10/12(月・祝)の試合が週末扱いにならず、点滅が出なかった）。年1回追記する。
  var JP_HOLIDAYS = ["2026-01-01","2026-01-12","2026-02-11","2026-02-23","2026-03-20","2026-04-29","2026-05-03","2026-05-04","2026-05-05","2026-05-06","2026-07-20","2026-08-11","2026-09-21","2026-09-22","2026-09-23","2026-10-12","2026-11-03","2026-11-23","2027-01-01","2027-01-11","2027-02-11","2027-02-23","2027-03-21","2027-03-22","2027-04-29","2027-05-03","2027-05-04","2027-05-05","2027-07-19","2027-08-11","2027-09-20","2027-09-23","2027-10-11","2027-11-03","2027-11-23"];
  function weekendBlockRange() {
    var hol = holidaySet();
    JP_HOLIDAYS.forEach(function (x) { hol[x] = 1; });
    function isOff(iso) {
      var d = parseLocalDate(iso);
      if (!d) return false;
      return d.getDay() === 0 || d.getDay() === 6 || !!hol[iso];
    }
    var today = todayStr();
    var end = today;
    var n = 0;
    while (!isOff(end) && n < 8) { end = addDaysIso(end, -1); n += 1; }
    if (!isOff(end)) return null;
    var start = end;
    n = 0;
    while (isOff(addDaysIso(start, -1)) && n < 8) { start = addDaysIso(start, -1); n += 1; }
    var age = (parseLocalDate(today) - parseLocalDate(end)) / 86400000;
    if (age > 5) return null;
    return { start: start, end: end };
  }
  function standingsWeekendCells(cat) {
    var out = {};
    var ms = cat.matches || [];
    var matrix = cat.matrix || null;
    var teams = cat.teams || [];
    if (!ms.length || !matrix || !teams.length) return out;
    var double = standingsIsDouble(cat);
    var win = weekendBlockRange();
    if (!win) return out;
    function norm(s) { return String(s || "").replace(/\s+/g, ""); }
    var idxOf = {};
    teams.forEach(function (t, i) { idxOf[norm(t.club)] = i; });
    ms.forEach(function (m) {
      var iso = String(m.dt || "").slice(0, 10);
      if (iso < win.start || iso > win.end) return;
      var i = idxOf[norm(m.home)];
      var j = idxOf[norm(m.away)];
      if (i === undefined || j === undefined) return;
      var row = matrix[i];
      var c = row && row.cells && row.cells[j];
      if (double) {
        // ホーム側の行の上段がこの試合（相手側の行では下段に同じ試合が出る）
        if (Array.isArray(c) && c[0]) out[i + ":" + j] = [0];
        return;
      }
      if (Array.isArray(c) ? !c.some(function (x) { return x; }) : !c) return;
      out[i + ":" + j] = true;
    });
    return out;
  }
  function standingsRowsHtml(cat, changedCells) {
    var matrix = cat.matrix || null;
    var double = standingsIsDouble(cat);
    // changedCells は "i:j"（マス全体）か "i:j:k"（2回戦総当たりの枠k）
    var changedSet = {};
    (changedCells || []).forEach(function (k) {
      var p = String(k).split(":");
      var key = p[0] + ":" + p[1];
      if (p.length > 2) {
        if (changedSet[key] !== true) (changedSet[key] = changedSet[key] || []).push(Number(p[2]));
      } else {
        changedSet[key] = true;
      }
    });
    var wkSet = standingsWeekendCells(cat);
    var footnoteOrder = [];
    var footnoteIdx = {};
    (cat.teams || []).forEach(function (t) {
      var zone = (cat.zones || {})[String(t.rank)];
      if (zone && footnoteIdx[zone.kind] === undefined) {
        footnoteIdx[zone.kind] = footnoteOrder.length;
        footnoteOrder.push(zone);
      }
    });
    var rows = (cat.teams || []).map(function (t, i) {
      var isRegalia = /REGALIA|レガリア/i.test(t.club || "");
      var zone = (cat.zones || {})[String(t.rank)];
      var zoneHtml = zone
        ? '<span class="stg-zone"><span class="stg-dot" style="background:' + zone.color + '"></span><span class="stg-num">' +
          (STANDINGS_ZONE_NUMS[footnoteIdx[zone.kind]] || "") + "</span></span>"
        : "";
      // 星取り表の行は勝点表と同じ順位順（配列インデックス=順位-1）で並ぶことを
      // スクレイパー側で保証済み（IMPLEMENTATION.md参照）、そのままインデックスで対応付ける。
      var mxRow = matrix && matrix[i];
      var iconHtml = mxRow && mxRow.icon ? stgIconImg(mxRow.icon, "stg-club-icon") : "";
      var mxCellsHtml = mxRow ? (mxRow.cells || []).map(function (v, j) {
        var ch = changedSet[i + ":" + j], wk = wkSet[i + ":" + j];
        if (double) return standingsMatrixCellHtml(v, ch === true ? [0, 1] : ch, wk === true ? [0, 1] : wk, true);
        return standingsMatrixCellHtml(v, !!ch, !!wk, false);
      }).join("") : "";
      return '<tr class="' + (isRegalia ? "is-regalia" : "") + '">' +
        '<td class="stg-c-rank">' + t.rank + "</td>" +
        '<td class="stg-c-club">' + iconHtml + esc(t.club) + (isRegalia ? " ★" : "") + "</td>" +
        mxCellsHtml +
        '<td class="stg-c-pts">' + t.points + "</td>" +
        '<td class="stg-c-played">' + t.played + "</td>" +
        '<td class="stg-c-wdl">' + t.win + "-" + t.draw + "-" + t.lose + "</td>" +
        '<td class="stg-c-diff">' + (t.diff > 0 ? "+" + t.diff : t.diff) + "</td>" +
        '<td class="stg-c-remain">' + t.remaining + "</td>" +
        '<td class="stg-c-zone">' + zoneHtml + "</td>" +
        "</tr>";
    }).join("");
    var legend = footnoteOrder.length
      ? '<div class="stg-legend">' + footnoteOrder.map(function (z, i) {
          return '<span class="stg-legend-item"><span class="stg-dot" style="background:' + z.color + '"></span>' +
            (STANDINGS_ZONE_NUMS[i] || "") + " " + esc(z.label) + "</span>";
        }).join("") + "</div>"
      : "";
    return { rows: rows, legend: legend, matrixHeader: standingsMatrixHeaderHtml(matrix, cat.teams) };
  }
  function standingsSimHtml(sim) {
    if (!sim || !sim.blocks || !sim.blocks.length) return "";
    var typeLabel = { relegation: "残留/降格", promotion: "昇格" };
    var sentiment = { good: "stg-sim-good", bad: "stg-sim-bad", mixed: "stg-sim-mixed" };
    var blocks = sim.blocks.map(function (b) {
      return '<div class="stg-sim-block ' + (sentiment[b.sentiment] || "stg-sim-mixed") + '">' +
        '<div class="stg-sim-head">' + (typeLabel[b.type] || b.type) + "：<strong>" + esc(b.verdict) + "</strong></div>" +
        '<div class="stg-sim-detail">' + esc(b.detail) + "</div></div>";
    }).join("");
    return '<div class="stg-sim"><div class="stg-sim-title">昇格/降格シミュレーション（残り' + sim.remaining +
      "試合、勝点" + sim.regaliaMin + "〜" + sim.regaliaMax + "点の範囲）</div>" + blocks + "</div>";
  }
  function standingsUpcomingHtml(cat) {
    var all = cat.regaliaUpcoming || [];
    if (!all.length) return "";
    var rows = all.slice(0, 2).map(function (m) {
      return '<div class="stg-up-row"><span class="stg-up-date">' + (m.match_date ? esc(fmtMd(m.match_date)) : "日程未定") +
        '</span><span class="stg-up-opp">vs ' + esc(m.opponent || "未定") + '</span><span class="stg-up-venue">' +
        esc(m.venue || "") + "</span></div>";
    }).join("");
    return '<div class="stg-upcoming"><h3>残り対戦相手（' + all.length + '試合）</h3>' + rows + "</div>";
  }
  // 公式ソースはGitHub Actions cron（JST 3/9/15/21時）で6時間ごとにスクレイプされるが、
  // scraped_atは成功する度に更新される（内容が変わっていなくても）。「直近6時間以内に
  // 取得できたか」ではなく「直近のスクレイプで表の中身が実際に変わったか」をNewバッジの
  // 条件にする（ユーザー指示、2026-09-26。取得はできたが内容が変わらない場合はNewにしない）。
  // 前回見た中身の署名をlocalStorageへ保存し、次回取得時に差分があれば変わった時刻を
  // 記録、その時刻からSTANDINGS_NEW_WINDOW_MS以内はNewを立て続ける（次のサイクルの
  // 目安である6時間で自然に消える）。初回（保存が無い状態）はNewにしない。
  var STANDINGS_NEW_WINDOW_MS = 6 * 60 * 60 * 1000;
  function standingsScrapedAtMs(cat) {
    var m = String((cat && cat.scraped_at) || "").match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
    if (!m) return null;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5])).getTime();
  }
  function standingsContentSig(cat) {
    var copy = {};
    Object.keys(cat || {}).forEach(function (k) {
      if (k !== "scraped_at") copy[k] = cat[k];
    });
    try { return JSON.stringify(copy); } catch (e) { return ""; }
  }
  // 変わったセル（試合結果）だけを特定する。星取表の行・列は現在の順位順なので、
  // 配列インデックスは順位が動くたびに別カードを指す（2026-10-04。インデックス比較は
  // 結果が入っているマスの大半を更新扱いにしていた）。同一性は
  // 「行の matrix.club × 列の matrix.club」（公式短縮名。列 j の相手は matrix[j]）。
  // 順位だけ入れ替わったセルは差分にしない。新規結果は勝側・敗側が別値なので両方残る。
  var STANDINGS_DIFF_VER = 3;
  function standingsMatrixDiffCells(prevMatrix, curMatrix) {
    var out = [];
    if (!prevMatrix || !curMatrix) return out;
    var prevMap = {};
    var i, j;
    for (i = 0; i < prevMatrix.length; i++) {
      var prevRow = prevMatrix[i];
      if (!prevRow || !prevRow.cells || prevRow.club == null) continue;
      for (j = 0; j < prevRow.cells.length; j++) {
        var prevCol = prevMatrix[j];
        if (!prevCol || prevCol.club == null) continue;
        prevMap[prevRow.club + "\t" + prevCol.club] = prevRow.cells[j];
      }
    }
    for (i = 0; i < curMatrix.length; i++) {
      var curRow = curMatrix[i];
      if (!curRow || !curRow.cells || curRow.club == null) continue;
      for (j = 0; j < curRow.cells.length; j++) {
        var curCol = curMatrix[j];
        if (!curCol || curCol.club == null) continue;
        var key = curRow.club + "\t" + curCol.club;
        var curVal = curRow.cells[j];
        if (curVal === null || curVal === undefined) continue;
        var had = Object.prototype.hasOwnProperty.call(prevMap, key);
        if (Array.isArray(curVal)) {
          // 2回戦総当たり: 枠ごとに比べ、変わった枠だけを "i:j:k" で返す（配列は参照比較できない）
          var curLegs = standingsLegsOf(curVal);
          var prevLegs = standingsLegsOf(had ? prevMap[key] : "");
          for (var k = 0; k < 2; k++) {
            if (curLegs[k] !== prevLegs[k] && (had || curLegs[k])) out.push(i + ":" + j + ":" + k);
          }
          continue;
        }
        if (!had) {
          if (curVal) out.push(i + ":" + j);
          continue;
        }
        var prevVal = prevMap[key];
        if (Array.isArray(prevVal)) prevVal = prevVal.filter(function (x) { return x; })[0] || "";
        if (curVal !== prevVal) out.push(i + ":" + j);
      }
    }
    return out;
  }
  function standingsCheckNew(storeKey, cat) {
    var sig = standingsContentSig(cat);
    var lsKey = "dashStgNew:" + storeKey;
    var prev = null;
    try { prev = JSON.parse(localStorage.getItem(lsKey) || "null"); } catch (e) { prev = null; }
    if (!prev) {
      // 保存が無い＝比較対象が無いので「変わった」とは判定しない。changedAtMs は
      // 十分に古い値（0）で保存し、次回以降の実際の差分だけをNew判定の起点にする。
      try { localStorage.setItem(lsKey, JSON.stringify({ sig: sig, changedAtMs: 0, changedCells: [], matrix: cat.matrix || null, diffVer: STANDINGS_DIFF_VER })); } catch (e) {}
      return { isNew: false, changedCells: [] };
    }
    // 旧差分（diffVer 無し）は順位インデックスで changedCells を保存しており、
    // 変化前の matrix は上書き済みで復元できない。誤ハイライトだけ捨て、New の時刻は残す。
    if (prev.diffVer !== STANDINGS_DIFF_VER) {
      prev.changedCells = [];
      prev.diffVer = STANDINGS_DIFF_VER;
      try { localStorage.setItem(lsKey, JSON.stringify(prev)); } catch (e) {}
    }
    var changedAtMs = Number(prev.changedAtMs) || 0;
    var changedCells = prev.changedCells || [];
    if (prev.sig !== sig) {
      changedAtMs = standingsScrapedAtMs(cat) || Date.now();
      changedCells = standingsMatrixDiffCells(prev.matrix, cat.matrix);
      try { localStorage.setItem(lsKey, JSON.stringify({ sig: sig, changedAtMs: changedAtMs, changedCells: changedCells, matrix: cat.matrix || null, diffVer: STANDINGS_DIFF_VER })); } catch (e) {}
    }
    var age = Date.now() - changedAtMs;
    var isNew = age >= 0 && age <= STANDINGS_NEW_WINDOW_MS;
    return { isNew: isNew, changedCells: isNew ? changedCells : [] };
  }
  function standingsColHtml(cat, storeKey) {
    if (!cat || !cat.ok) {
      return '<div class="stg-col"><div class="study-note">' + esc((cat && cat.error) || "データがありません") + "</div></div>";
    }
    var noteHtml = cat.note ? '<div class="stg-note">' + esc(cat.note) + "</div>" : "";
    var newInfo = storeKey ? standingsCheckNew(storeKey, cat) : { isNew: false, changedCells: [] };
    var newBadge = newInfo.isNew ? '<span class="stg-new-badge">New</span>' : "";
    var metaHtml = '<div class="stg-meta">' + esc(cat.group_name || "") + " ／ 最終取得: " + esc(cat.scraped_at || "") + newBadge + "</div>";
    var titleText = esc(cat.label || "") + (cat.group_name ? "（" + esc(cat.group_name) + "）" : "");
    var built = standingsRowsHtml(cat, newInfo.changedCells);
    return '<div class="stg-col"><h2 class="stg-title">' + titleText + "</h2>" + noteHtml + metaHtml +
      '<table class="stg-table"><thead><tr>' +
      '<th class="stg-c-rank">#</th><th class="stg-c-club">クラブ</th>' + built.matrixHeader +
      '<th class="stg-c-pts">勝点</th><th class="stg-c-played">試合</th><th class="stg-c-wdl">勝分敗</th>' +
      '<th class="stg-c-diff">差</th><th class="stg-c-remain">残り</th><th class="stg-c-zone">状況</th>' +
      "</tr></thead><tbody>" + built.rows + "</tbody></table>" +
      built.legend + standingsSimHtml(cat.simulation) + standingsUpcomingHtml(cat) + "</div>";
  }
  // U15L2部の隣にREGALIA非所属の参考グループ（extraGroup、GAS側でハードコード）を
  // 表示する（ユーザー指示、2026-09-17）。REGALIA不在のためsimulation/残り対戦相手は無く、
  // standingsColHtmlに渡す形だけ合わせて表・凡例のみ描画する。
  // 描画と読み上げで同じオブジェクトを使う（standingsCheckNew の署名がズレると誤ハイライトになる）。
  function standingsExtraViewCat(parentCat, extra) {
    if (!extra) return null;
    return {
      ok: true,
      label: (parentCat && parentCat.label) || "",
      group_name: extra.group_name,
      scraped_at: parentCat && parentCat.scraped_at,
      teams: extra.teams,
      zones: extra.zones || {},
      note: "",
      simulation: null,
      regaliaUpcoming: [],
      matrix: extra.matrix || null,
      doubleRoundRobin: parentCat ? parentCat.doubleRoundRobin : undefined,
      matches: (parentCat && parentCat.extraMatches) || []
    };
  }
  function standingsExtraColHtml(parentCat, extra, storeKey) {
    if (!extra) return '<div class="stg-col"></div>';
    return standingsColHtml(standingsExtraViewCat(parentCat, extra), storeKey);
  }
  // 左列: U15L2部REGALIA所属グループ（上）／その参考グループ（下）。
  // 右列: U13L2部REGALIA所属グループ（上）／その参考グループ（下）。
  // 2分割のまま各列を上下に割る2x2構成（ユーザー指示、2026-09-17。U14L表示案からの変更）。
  function renderStandings() {
    var el = $("standings-board");
    if (!el) return;
    if (!standingsData) {
      el.innerHTML = '<div class="study-note">' + (standingsLoadErr ? "順位データを取得できません" : "読み込み中…") + "</div>";
      return;
    }
    var u15 = standingsCatByCode("U-15");
    var u13 = standingsCatByCode("U-13L");
    var leftTop = standingsColHtml(u15, "U-15");
    var leftBottom = standingsExtraColHtml(u15, u15 && u15.extraGroup, "U-15:extra");
    var rightTop = standingsColHtml(u13, "U-13L");
    var rightBottom = standingsExtraColHtml(u13, u13 && u13.extraGroup, "U-13L:extra");
    el.innerHTML = '<div class="stg-grid">' + leftTop + rightTop + leftBottom + rightBottom + "</div>";
  }
  window.DashStandingsDone = function (id, err, payload) {
    var cb = standingsPending[id];
    delete standingsPending[id];
    if (!cb) return;
    if (err) cb(err, null);
    else cb(null, payload);
  };
  function applyStandingsPayload(d) {
    standingsData = d || null;
    standingsLoadErr = "";
    if (isStandingsPage(pageKey)) renderStandings();
  }
  function applyStandingsFail(err) {
    standingsData = null;
    standingsLoadErr = String(err || "fail");
    if (isStandingsPage(pageKey)) renderStandings();
  }
  function loadStandings() {
    if (window.SonyBridge && typeof SonyBridge.fetchStandings === "function") {
      standingsCbSeq += 1;
      standingsPending[standingsCbSeq] = function (err, payload) {
        if (err) applyStandingsFail(err);
        else applyStandingsPayload(payload);
      };
      SonyBridge.fetchStandings(standingsCbSeq);
      return;
    }
    fetch("/api/standings", { cache: "no-store" }).then(function (res) {
      if (!res.ok) throw new Error("standings " + res.status);
      return res.json();
    }).then(applyStandingsPayload).catch(function (e) {
      applyStandingsFail(e && e.message);
    });
  }
  // ---- Takumi（TakumiDailyTodo の時間割・行事。2026-10-09）----
  // 学校データは非公開のため、家のTV・PC・iPhoneだけに出す。外出先LIFFには出さない
  // （取得もトークンも持たせない）。取得はTV=Kotlin(fetchTakumi) / PC=/api/takumi。
  var takumiData = null;
  var takumiLoadErr = "";
  var takumiLoadedAt = 0;
  var takumiCbSeq = 0;
  var takumiPending = {};
  var takumiRetryTimer = 0;
  var TAKUMI_REQ_TIMEOUT_MS = 100 * 1000;
  var TAKUMI_COLORS = {
    "英語": ["#DCE8FB", "#1D4E9E"], "数学": ["#FCE4CF", "#8F430A"], "国語": ["#F8DDE1", "#952237"],
    "理科": ["#D8EFE0", "#1C6436"], "社会": ["#F5EBC4", "#6E5200"], "体育": ["#D3EEEE", "#0B5E5E"],
    "音楽": ["#EAE0F7", "#55298A"], "美術": ["#F7DEEE", "#86245F"], "音美": ["#EEEAF4", "#4E3F66"],
    "技術": ["#E3E7EC", "#334050"], "家庭": ["#E3E7EC", "#334050"], "行事": ["#FFF0D9", "#7A4300"],
    "授業なし": ["#F1F3F5", "#8A96A1"]
  };
  var TAKUMI_MARKS = ["①", "②", "③", "④", "⑤", "⑥"];
  function takumiAvailable() { return !isRemote() && !isPhone(); }
  function isTakumiPage(k) { return parentPage(k) === "takumi"; }
  window.DashTakumiDone = function (id, err, payload) {
    var cb = takumiPending[id];
    delete takumiPending[id];
    if (cb) cb(err, payload);
  };
  function scheduleTakumiRetry() {
    if (takumiRetryTimer) return;
    takumiRetryTimer = setTimeout(function () {
      takumiRetryTimer = 0;
      loadTakumi();
    }, 60 * 1000);
  }
  function applyTakumiPayload(d) {
    if (!d || d.error || !d.school || !d.school.days) {
      applyTakumiFail((d && d.error) || "empty");
      return;
    }
    takumiData = d;
    takumiLoadErr = "";
    takumiLoadedAt = Date.now();
    if (takumiRetryTimer) { clearTimeout(takumiRetryTimer); takumiRetryTimer = 0; }
    if (isTakumiPage(pageKey)) renderTakumi();
  }
  // 失敗しても前回取れた学校データは消さない（読み込み中の表示に戻さない）
  function applyTakumiFail(err) {
    takumiLoadErr = String(err || "fail");
    appLog({ event: "takumi_err", msg: takumiLoadErr.slice(0, 120) });
    scheduleTakumiRetry();
    if (isTakumiPage(pageKey)) renderTakumi();
  }
  function loadTakumi() {
    if (!takumiAvailable()) return;
    if (window.SonyBridge && typeof SonyBridge.fetchTakumi === "function") {
      takumiCbSeq += 1;
      var id = takumiCbSeq;
      var timer = setTimeout(function () {
        if (!takumiPending[id]) return;
        delete takumiPending[id];
        applyTakumiFail("timeout");
      }, TAKUMI_REQ_TIMEOUT_MS);
      takumiPending[id] = function (err, payload) {
        clearTimeout(timer);
        if (err) applyTakumiFail(err);
        else applyTakumiPayload(payload);
      };
      try { SonyBridge.fetchTakumi(id); } catch (e) {
        clearTimeout(timer);
        delete takumiPending[id];
        applyTakumiFail(String((e && e.message) || e));
      }
      return;
    }
    fetch("/api/takumi", { cache: "no-store" }).then(function (res) {
      if (!res.ok) throw new Error("takumi " + res.status);
      return res.json();
    }).then(applyTakumiPayload).catch(function (e) {
      applyTakumiFail(e && e.message);
    });
  }
  function takumiDay(iso) {
    var s = takumiData && takumiData.school;
    return (s && s.days && s.days[iso]) || null;
  }
  function takumiIsOff(iso) {
    var d = takumiDay(iso);
    if (d) return !!d.holiday;
    var dow = parseLocalDate(iso).getDay();
    return dow === 0 || dow === 6;
  }
  function takumiPeriods(iso) {
    var d = takumiDay(iso);
    if (!d || d.holiday || !d.periods) return [];
    var slots = (takumiData.school && takumiData.school.slots) || {};
    var ov = takumiData.overrides || {};
    return d.periods.map(function (code, i) {
      var name = code === null ? "授業なし" : (slots[code] || code);
      var o = ov[iso + "#" + (i + 1)];
      if (code === "14" && o) name = o;
      return { name: name, otobi: code === "14" };
    });
  }
  // 土日は翌週の月〜金を出す（TakumiDailyApp の時間割と同じ）
  function takumiWeekMonday() {
    var today = todayStr();
    var dow = parseLocalDate(today).getDay();
    return addDaysIso(today, dow === 0 ? 1 : dow === 6 ? 2 : 1 - dow);
  }
  function takumiMd(iso) {
    var p = iso.split("-");
    return Number(p[1]) + "/" + Number(p[2]);
  }
  function takumiMdw(iso) {
    return takumiMd(iso) + "(" + WD[parseLocalDate(iso).getDay()] + ")";
  }
  // 明らかに他学年だけの予定（「3年：5校時まで」等）は出さない（TakumiDailyApp と同じ判定）
  function takumiOtherGrade(t) { return /[23]年/.test(t) && !/1年/.test(t); }
  function takumiEventsHtml() {
    var today = todayStr();
    var dow = parseLocalDate(today).getDay();
    var start = addDaysIso(today, dow === 0 ? -6 : 1 - dow);
    var out = [];
    var i;
    for (i = 0; i < 14; i++) {
      var iso = addDaysIso(start, i);
      var d = takumiDay(iso);
      var evs = ((d && d.events) || []).filter(function (t) { return !takumiOtherGrade(t); });
      if (!evs.length) continue;
      var cls = iso === today ? " is-today" : (iso < today ? " is-past" : "");
      var wd = parseLocalDate(iso).getDay();
      var dcls = wd === 6 ? " is-sat" : (wd === 0 || (d && d.holiday) ? " is-sun" : "");
      out.push('<div class="tk-ev' + cls + '"><div class="tk-ev-d' + dcls + '">' + esc(takumiMdw(iso)) + "</div>" +
        '<div class="tk-ev-t">' + evs.map(esc).join("<br>") + "</div></div>");
    }
    if (!out.length) return '<div class="brief-empty-ico">' + uiIco("cal") + '<div class="st-cap">なし</div></div>';
    return '<div class="tk-ev-list">' + out.join("") + "</div>";
  }
  function takumiTableHtml(mon) {
    var today = todayStr();
    var days = [0, 1, 2, 3, 4].map(function (i) { return addDaysIso(mon, i); });
    // 行: 見出し / ①〜④ / 昼 / ⑤⑥ / 清
    var rowOf = [2, 3, 4, 5, 7, 8];
    var LUNCH_ROW = 6;
    var CLEAN_ROW = 9;
    var h = '<div class="tk-wk">';
    function cell(r, c, cls, style, html) {
      return '<div class="tk-c ' + cls + '" style="grid-row:' + r + ";grid-column:" + c + ";" + (style || "") + '">' + html + "</div>";
    }
    h += cell(1, 1, "tk-lab", "", "");
    TAKUMI_MARKS.forEach(function (m, i) { h += cell(rowOf[i], 1, "tk-lab", "", m); });
    h += cell(LUNCH_ROW, 1, "tk-lab", "", "昼");
    h += cell(CLEAN_ROW, 1, "tk-lab", "", "清");
    days.forEach(function (iso, di) {
      var c = di + 2;
      var st = iso === today ? " is-today" : (iso < today ? " is-past" : "");
      h += cell(1, c, "tk-h" + st, "", "<b>" + Number(iso.slice(8)) + "</b><span>" + WD[parseLocalDate(iso).getDay()] + "</span>");
      var d = takumiDay(iso);
      if (!d || d.holiday || takumiIsOff(iso)) {
        var lab = d && d.holiday ? ((d.events || [])[0] || "休み") : (d ? "休み" : "未登録");
        h += cell(2, c, "tk-off" + st, "grid-row:2 / span 8;", esc(lab));
        return;
      }
      var ps = takumiPeriods(iso);
      TAKUMI_MARKS.forEach(function (m, i) {
        var p = ps[i];
        if (!p) { h += cell(rowOf[i], c, "tk-s" + st, "", ""); return; }
        var col = TAKUMI_COLORS[p.name] || ["#EEF0F3", "#46525F"];
        var nm = p.name === "授業なし" ? "—" : p.name;
        h += cell(rowOf[i], c, "tk-s" + (p.otobi ? " tk-otobi" : "") + st, "background:" + col[0] + ";color:" + col[1] + ";", esc(nm));
      });
      var lt = { "○": "給食", "△": "弁当", "?": "？" }[d.lunch] || "";
      h += cell(LUNCH_ROW, c, "tk-m" + (d.lunch !== "○" ? " warn" : "") + st, "", lt);
      var ct = { "○": "あり", "×": "なし", "△": "簡単" }[d.cleaning] || "";
      h += cell(CLEAN_ROW, c, "tk-m" + (d.cleaning !== "○" ? " warn" : "") + st, "", ct);
    });
    return h + "</div>";
  }
  // Takumiページの読み上げ（2026-10-11）: ①今日の時間割 ②今週（今日以降〜日曜）の行事のサマリ。
  var TAKUMI_WD_WORD = ["日曜日", "月曜日", "火曜日", "水曜日", "木曜日", "金曜日", "土曜日"];
  function takumiSpeakDay(iso) {
    return Number(iso.slice(8)) + "日" + TAKUMI_WD_WORD[parseLocalDate(iso).getDay()];
  }
  function takumiSpeakClean(t) {
    return String(t || "").replace(/[①-⑥]/g, function (c) { return (c.charCodeAt(0) - 0x245f) + "校時"; })
      .replace(/[：:]/g, "、");
  }
  function takumiSpeakText() {
    if (!takumiData) return "";
    var today = todayStr();
    var d = takumiDay(today);
    var out = "";
    if (!d || d.holiday || takumiIsOff(today)) {
      out += "今日は学校はお休みです。";
    } else {
      var ps = takumiPeriods(today);
      var names = [];
      var i;
      for (i = 0; i < 6; i++) {
        var pp = ps[i];
        if (pp) names.push((i + 1) + "時間目は" + (pp.name === "授業なし" ? "授業なし" : pp.name));
      }
      out += "今日の時間割です。" + (names.length ? names.join("、") + "です。" : "登録がありません。");
      var lunch = { "○": "給食です。", "△": "お弁当です。" }[d.lunch];
      if (lunch) out += "お昼は" + lunch;
      var clean = { "○": "掃除はあります。", "×": "掃除はありません。", "△": "掃除は簡単にです。" }[d.cleaning];
      if (clean) out += clean;
    }
    var dow = parseLocalDate(today).getDay();
    // 土日は表示が来週に切り替わるので、行事も来週分（月〜日）を読む
    var weekend = dow === 0 || dow === 6;
    var word = weekend ? "来週" : "今週";
    var iso = weekend ? takumiWeekMonday() : today;
    var end = weekend ? addDaysIso(iso, 6) : addDaysIso(today, 7 - dow);
    var evs = [];
    var guard = 0;
    while (iso <= end && guard++ < 8) {
      var dd = takumiDay(iso);
      var list = ((dd && dd.events) || []).filter(function (t) { return !takumiOtherGrade(t); });
      if (list.length) evs.push(takumiSpeakDay(iso) + "、" + list.map(takumiSpeakClean).join("、"));
      iso = addDaysIso(iso, 1);
    }
    if (evs.length) out += word + "の行事です。" + evs.join("。") + "。";
    else out += word + "の行事はありません。";
    return out;
  }
/* ===== 冬休み特設View 共通描画（REGALIA_schedule_management / Sony_HomeTerminal で同一コード）===== */
  var WT_W = ["日", "月", "火", "水", "木", "金", "土"];
  var WT_HOL = { "2027-01-01": 1, "2027-01-11": 1 };
  function wtPad(n) { return ("0" + n).slice(-2); }
  function wtIsoAdd(iso, n) {
    var p = iso.split("-");
    var d = new Date(+p[0], +p[1] - 1, +p[2] + n);
    return d.getFullYear() + "-" + wtPad(d.getMonth() + 1) + "-" + wtPad(d.getDate());
  }
  function wtDow(iso) { var p = iso.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]).getDay(); }
  function wtFmt(m) { return Math.floor(m / 60) + ":" + wtPad(m % 60); }
  function wtEsc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }
  function wtKind(k) {
    k = String(k || "");
    var l = k.toLowerCase();
    if (l === "tr" || k === "練習") return "tr";
    if (k === "塾") return "juku";
    if (k === "合宿") return "camp";
    if (l === "match" || k === "試合") return "match";
    return "other";
  }
  function wtJukuSub(t) {
    t = String(t || "");
    if (/英/.test(t)) return " wt-eng";
    if (/数/.test(t)) return " wt-math";
    if (/国/.test(t)) return " wt-jp";
    if (/理/.test(t)) return " wt-sci";
    if (/社/.test(t)) return " wt-soc";
    return "";
  }
  // 期間(from,to)の日付配列
  function wtDays(from, to) {
    var out = [];
    var d = from;
    while (d <= to && out.length < 60) { out.push(d); d = wtIsoAdd(d, 1); }
    return out;
  }
  // 重なる予定を横に分割（レーン割当）
  function wtLanes(list) {
    list.sort(function (a, b) { return a.start - b.start || a.end - b.end; });
    var clusters = [];
    var cur = null;
    list.forEach(function (it) {
      if (!cur || it.start >= cur.end) { cur = { end: it.end, items: [] }; clusters.push(cur); }
      cur.items.push(it);
      if (it.end > cur.end) cur.end = it.end;
    });
    clusters.forEach(function (cl) {
      var lanes = [];
      cl.items.forEach(function (it) {
        var i = 0;
        while (i < lanes.length && lanes[i] > it.start) i++;
        lanes[i] = it.end;
        it.lane = i;
      });
      cl.items.forEach(function (it) { it.lanes = lanes.length; });
    });
    return list;
  }
  function wtMarksHtml(marks) {
  return marks.map(function (x) { return "<span>" + wtFmt(x.m) + " " + wtEsc(x.label) + "</span>"; }).join("");
}
// 終わったイベント（日付が今日より前、または今日で最終時刻(post含む)を過ぎた）かどうか
function wtItemPast(it) {
  var today = todayStr();
  if (it.date < today) return true;
  if (it.date > today) return false;
  var n = new Date();
  return it.end <= n.getHours() * 60 + n.getMinutes();
}
function wtColHtml(items, o) {
  var span = o.h1 - o.h0;
  var h = "";
  var off = !items.length;
  function pct(m) { return (Math.min(Math.max(m, o.h0 * 60), o.h1 * 60) - o.h0 * 60) / (span * 60) * 100; }
  wtLanes(items).forEach(function (it) {
    var ms = it.ms != null ? it.ms : it.start;
    var me = it.me != null ? it.me : it.end;
    var s = Math.max(ms, o.h0 * 60);
    var e = Math.min(Math.max(me, ms + 30), o.h1 * 60);
    var top = (s - o.h0 * 60) / (span * 60) * 100;
    var ht = (e - s) / (span * 60) * 100;
    var w = 100 / it.lanes;
    var pos = "left:calc(" + (w * it.lane).toFixed(2) + "% + 2px);width:calc(" + w.toFixed(2) + "% - 4px)";
    var done = !it.cancel && wtItemPast(it);
    var cls = "wt-ev wt-k-" + it.kind + (it.kind === "juku" ? wtJukuSub(it.title) : "") + (it.cancel ? " wt-cancel" : "") + (done ? " wt-done" : "");
    // pre-event（集合・出発）／post-event（解散・帰着）は本編の前後に別帯で表示（本編の時刻とは混ぜない）
    if (it.pre && it.pre.length) {
      var p0 = pct(it.pre[0].m), p1 = pct(ms);
      h += '<div class="wt-seg wt-seg-pre' + (it.cancel ? " wt-cancel" : "") + (done ? " wt-done" : "") + '" style="top:' + p0.toFixed(2) + "%;height:" + Math.max(p1 - p0, 1).toFixed(2) + "%;" + pos + '">' + wtMarksHtml(it.pre) + "</div>";
    }
    if (it.post && it.post.length) {
      var q0 = pct(me), q1 = pct(it.post[it.post.length - 1].m);
      h += '<div class="wt-seg wt-seg-post' + (it.cancel ? " wt-cancel" : "") + (done ? " wt-done" : "") + '" style="top:' + q0.toFixed(2) + "%;height:" + Math.max(q1 - q0, 1).toFixed(2) + "%;" + pos + '">' + wtMarksHtml(it.post) + "</div>";
    }
    h += '<div class="' + cls + '" style="top:' + top.toFixed(2) + "%;height:" + ht.toFixed(2) + "%;" + pos + '">' +
      "<b>" + wtEsc(it.title) + "</b>" +
      '<span class="wt-t">' + wtFmt(ms) + "–" + wtFmt(me) + "</span>" +
      (it.sub ? '<span class="wt-s">' + wtEsc(it.sub) + "</span>" : "") + "</div>";
  });
  if (off) h += '<div class="wt-offtxt">' + (o.print ? "" : "予定なし") + "</div>";
  return '<div class="wt-col' + (off ? " wt-off" : "") + '">' + h + "</div>";
}
// 1段分（days配列）のタイムライン
  function wtTierHtml(days, byDay, o) {
    var span = o.h1 - o.h0;
    var ncol = Math.max(days.length, o.perTier || 0);
  var h = '<div class="wt-tl" style="--n:' + ncol + ";--hn:" + span + '">';
    h += '<div class="wt-hd wt-corner"></div>';
    days.forEach(function (d) {
      var w = wtDow(d);
      var c = WT_HOL[d] || w === 0 ? " wt-sun" : w === 6 ? " wt-sat" : "";
      var t = d === o.today ? " wt-today" : "";
      var p = d.split("-");
      var tag = d === o.from ? " ・開始" : d === o.to ? " ・最終" : "";
      h += '<div class="wt-hd' + c + t + '"><div class="wt-d">' + (+p[1]) + "/" + (+p[2]) + '</div><div class="wt-w">' + WT_W[w] + tag + "</div></div>";
    });
    for (var pi = days.length; pi < ncol; pi++) h += '<div class="wt-hd"></div>';
  h += '<div class="wt-hours">';
    for (var t = o.h0; t <= o.h1; t += 2) {
      h += '<span style="top:' + ((t - o.h0) / span * 100).toFixed(2) + '%">' + t + "</span>";
    }
    h += "</div>";
    days.forEach(function (d) { h += wtColHtml((byDay[d] || []).slice(), o); });
    for (var pj = days.length; pj < ncol; pj++) h += '<div class="wt-col wt-off"></div>';
    return h + "</div>";
  }
  // items: {date,start,end,kind,title,sub,cancel}  o: {from,to,today,h0,h1,perTier,print}
  function wtBuild(items, o) {
    var days = wtDays(o.from, o.to);
    var byDay = {};
    items.forEach(function (it) { (byDay[it.date] = byDay[it.date] || []).push(it); });
    var per = o.perTier || days.length;
    var html = "";
    for (var i = 0; i < days.length; i += per) {
      html += '<div class="wt-tier">' + wtTierHtml(days.slice(i, i + per), byDay, o) + "</div>";
    }
    return html;
  }
  
  // ---- 冬休みページ（2026-12-10。12/20〜1/6だけ表示。1ページで12日間を一覧） ----
  var WINTER_FROM = "2026-12-28";
  var WINTER_TO = "2027-01-11"; // 既定値。GAS(api/dashboard week_offset=900)が返す from/to があればそちらが優先（loadWinter）
  var WINTER_SHOW_FROM = "2026-12-10";
  var winterData = null;
  var winterLoadErr = "";
  var winterLoadedAt = 0;
  var winterLoading = false;
  function winterPageOn() {
    if (isPhone()) return false;
    try {
      if (new URLSearchParams(window.location.search || "").get("winter") === "1") return true;
    } catch (e) {}
    var t = todayStr();
    return t >= WINTER_SHOW_FROM && t <= WINTER_TO;
  }
  function isWinterPage(k) { return parentPage(k) === "winter"; }
  function insertWinterPages(keys, btns) {
    if (!winterPageOn()) return { keys: keys, btns: btns };
    return { keys: keys.slice().concat(["winter"]), btns: btns.slice().concat(["btn-winter"]) };
  }
  function loadWinter() {
    if (winterLoading || !window.SonyBridge || !SonyBridge.fetchDashboard) return;
    winterLoading = true;
    requestDashboard(900, function (err, data) {
      winterLoading = false;
      if (err || !data || data.error || !data.winter) {
        winterLoadErr = String(err || (data && data.error) || "fail");
        if (isWinterPage(pageKey)) renderWinter();
        return;
      }
      winterData = data;
      if (/^\d{4}-\d\d-\d\d$/.test(data.from || "") && /^\d{4}-\d\d-\d\d$/.test(data.to || "")) { WINTER_FROM = data.from; WINTER_TO = data.to; }
      winterLoadErr = "";
      winterLoadedAt = Date.now();
      if (isWinterPage(pageKey)) renderWinter();
    });
  }
  function winterItems(events) {
    var items = [];
    (events || []).forEach(function (ev) {
      var d = eventIso(ev);
      if (d < WINTER_FROM || d > WINTER_TO) return;
      var kind = wtKind(canonicalKind(ev.event_kind || ev.kind));
      var f = categoryFlags(ev.category_code || ev.category || "");
      // 表示対象: 拓実=U-13＋全体＋塾（U-14/U-15だけの予定は出さない）
      if (!(kind === "juku" || f.hasU13 || f.isAll)) return;
      var r = displayRange(ev);
      if (!r) return;
      // 本編の時刻は event_time のみ。pre/post は別帯（集合・出発／解散・帰着）で表示する
      var ms = r.core.start, me = Math.max(r.core.end, r.core.start + 30);
      var preMarks = [], postMarks = [];
      if (kind !== "juku") {
        if (!preSrcIsFallback(ev)) preMarks = labeledTimes(preSrc(ev)).filter(function (x) { return x.m < ms; }).sort(function (a, b) { return a.m - b.m; });
        postMarks = labeledTimes(postSrc(ev)).filter(function (x) { return x.m > me; }).sort(function (a, b) { return a.m - b.m; });
      }
      var title = ev.title || (kind === "tr" ? "練習" : "");
      if (kind === "tr") title = "練習" + (ev.title && ev.title !== "練習" ? " " + ev.title : "");
      if (kind === "match" && title) title = "vs " + String(title).replace(/^vs\s*/i, "");
      // 汎用タイトル「練習」「TR」は大会名欄（蹴り納め等）で補う（2026-12-22）
      var lg = String(ev.league_or_competition || "").trim();
      if (kind === "tr" && lg && title === "練習" && lg !== "練習") title = "練習 " + lg;
      var sub = ev.venue || "";
      if (f.isAll && kind !== "juku") sub = (sub ? sub + " " : "") + "(全体)";
      if (kind !== "juku") {
        // 時刻つきで帯に出せなかった pre/post だけ文章で残す
        var note = [];
        if (!preMarks.length && !preSrcIsFallback(ev)) note.push([ev.pre_event_coach, ev.pre_event_user].filter(Boolean).join(" / "));
        if (!postMarks.length) note.push([ev.post_event_coach, ev.post_event_user].filter(Boolean).join(" / "));
        note = note.filter(Boolean).join(" / ");
        if (note) sub = (sub ? sub + " ｜ " : "") + note;
      }
      var st = preMarks.length ? preMarks[0].m : ms;
      var en = postMarks.length ? postMarks[postMarks.length - 1].m : me;
      items.push({ date: d, start: st, end: en, ms: ms, me: me, pre: preMarks, post: postMarks, kind: kind, title: title, sub: sub, cancel: isCancelledEv(ev) });
    });
    return items;
  }
  function winterRangeLabel() {
    function f(iso) { var p = iso.split("-"); return (+p[1]) + "/" + (+p[2]) + "(" + WT_W[wtDow(iso)] + ")"; }
    return f(WINTER_FROM) + "〜" + f(WINTER_TO);
  }
  function renderWinter() {
    var el = $("winter-board");
    if (!el) return;
    if (!winterData) {
      el.innerHTML = '<div class="study-note">' + (winterLoadErr ? "冬休みのデータを取得できません（" + esc(winterLoadErr.slice(0, 60)) + "）" : "読み込み中…") + "</div>";
      return;
    }
    var legend = '<div class="wt-legend"><span><i style="background:#3fb27f"></i>練習</span><span><i style="background:#ec6a8d"></i>試合</span><span><i style="background:#b48cf2"></i>合宿・遠征</span><span><i style="background:#6fa8ff"></i>塾（青=英語 橙=数学 桃=国語 緑=理科 黄=社会）</span><span><i style="background:repeating-linear-gradient(135deg,#6f86a8 0 2px,#33465f 2px 4px)"></i>集合・出発／解散・帰着（点線の帯）</span></div>';
    var left = Math.max(0, Math.round((new Date(WINTER_TO + "T23:59:00") - new Date()) / 86400000));
    var head = '<div class="wt-head"><b>拓実の冬休み</b><span>' + winterRangeLabel() + '</span>' + (todayStr() <= WINTER_TO ? "<em>冬休み終了まで あと" + left + "日</em>" : "") + "</div>";
    el.innerHTML = head + legend + wtBuild(winterItems(winterData.events), { from: WINTER_FROM, to: WINTER_TO, today: todayStr(), h0: 6, h1: 22 });
  }
  function renderTakumi() {
    var el = $("takumi-board");
    if (!el) return;
    if (!takumiData) {
      el.innerHTML = '<div class="study-note">' + (takumiLoadErr ? "Takumiのデータを取得できません（" + esc(takumiLoadErr.slice(0, 60)) + "）" : "読み込み中…") + "</div>";
      return;
    }
    var mon = takumiWeekMonday();
    var fri = addDaysIso(mon, 4);
    var wx = weekHeadWxSrc("weekHead");
    var stale = takumiLoadErr ? '<span class="tk-stale">更新失敗・前回データ</span>' : "";
    el.innerHTML = '<div class="wh-grid tk-grid">' +
      '<div class="wh-sec tk-events"><div class="wh-h">今週〜来週の行事</div>' + takumiEventsHtml() + "</div>" +
      '<div class="wh-sec tk-table"><div class="wh-h">時間割 ' + esc(takumiMd(mon) + "〜" + takumiMd(fri)) + stale + "</div>" + takumiTableHtml(mon) + "</div>" +
      '<div class="wh-sec wh-wx"><div class="wh-h">今週の週間天気予報</div>' + whWxDaysHtml(wx) + "</div>" +
      "</div>";
  }

  // ---- やること／学習アプリ（2026-12-27）----
  // やること: TakumiDailyTodo GAS の api/todos（きょうのやること。読み取りのみ）。取得は Takumi と同じ
  // トークン・経路（TV=Kotlin fetchTodos / PC=/api/todos）。完了・時間記録は TakumiDailyTodo 側で行う。
  // 学習アプリ: 生徒トップ（科目選択）。TV では StudyAppOnTV（com.regalia.sony.studyappontv）を
  // 科目の route 付きで起動する。PC は Study App の Web を新しいタブで開く。
  var ESA_WEB = "https://english-study-app-ashen.vercel.app";
  var STUDY_SUBJECTS = [
    { k: "eng", p: "/herewego1", q: "herewego", l: "英語", i: "E", c: "#2563eb" },
    { k: "sug", p: "/sugaku1", q: "sugaku", l: "数学", i: "数", c: "#4338ca" },
    { k: "kok", p: "/kokugo1", q: "kokugo", l: "国語", i: "国", c: "#be123c" },
    { k: "rik", p: "/rika1", q: "rika", l: "理科", i: "理", c: "#0e7490" },
    { k: "sha", p: "/shakai1", q: "shakai", l: "社会", i: "社", c: "#b45309" },
    { k: "ong", p: "/ongaku1", q: "ongaku", l: "音楽", i: "音", c: "#db2777" },
    { k: "gik", p: "/gika1", q: "gika", l: "技術家庭", i: "技", c: "#6d28d9" },
    { k: "hok", p: "/hoken1", q: "hoken", l: "保健体育", i: "保", c: "#059669" }
  ];
  var todoData = null;
  var todoLoadErr = "";
  var todoTomorrowData = null;
  var todoTomorrowErr = "";
  var todoLoadedAt = 0;
  var todoCbSeq = 0;
  var todoPending = {};
  var todoOpenItems = [];
  var pageSel = 0;
  window.DashTodosDone = function (id, err, payload) {
    var cb = todoPending[id];
    delete todoPending[id];
    if (cb) cb(err, payload);
  };
  function todoApply(d) {
    if (!d || d.error || !d.items) { todoApplyFail((d && d.error) || "empty"); return; }
    todoData = d;
    todoLoadErr = "";
    todoLoadedAt = Date.now();
    if (parentPage(pageKey) === "todo") renderTodo();
  }
  function todoApplyFail(err) {
    todoLoadErr = String(err || "fail");
    appLog({ event: "todo_err", msg: todoLoadErr.slice(0, 120) });
    if (parentPage(pageKey) === "todo") renderTodo();
  }
  function todoTomorrowApply(d) {
    if (!d || d.error || !d.items) { todoTomorrowFail((d && d.error) || "empty"); return; }
    var expected = addDaysIso(todayStr(), 1);
    if (d.date && d.date !== expected) {
      todoTomorrowFail("日付不一致(" + d.date + ")・サーバ再起動が必要");
      return;
    }
    todoTomorrowData = d;
    todoTomorrowErr = "";
    todoLoadedAt = Date.now();
    if (parentPage(pageKey) === "todo") renderTodo();
  }
  function todoTomorrowFail(err) {
    todoTomorrowErr = String(err || "fail");
    appLog({ event: "todo_tomo_err", msg: todoTomorrowErr.slice(0, 120) });
    if (parentPage(pageKey) === "todo") renderTodo();
  }
  function fetchTodosOne(dateIso, onOk, onErr) {
    if (window.SonyBridge && (dateIso ? typeof SonyBridge.fetchTodosDate === "function" : typeof SonyBridge.fetchTodos === "function")) {
      todoCbSeq += 1;
      var id = todoCbSeq;
      var t = setTimeout(function () {
        if (!todoPending[id]) return;
        delete todoPending[id];
        onErr("timeout");
      }, 100000);
      todoPending[id] = function (err, payload) {
        clearTimeout(t);
        if (err) onErr(err); else onOk(payload);
      };
      try {
        if (dateIso) SonyBridge.fetchTodosDate(id, dateIso);
        else SonyBridge.fetchTodos(id);
      } catch (e) {
        clearTimeout(t);
        delete todoPending[id];
        onErr(String((e && e.message) || e));
      }
      return;
    }
    if (window.SonyBridge && typeof SonyBridge.fetchTodos === "function" && dateIso) {
      onErr("APK更新が必要");
      return;
    }
    var url = dateIso ? "/api/todos?date=" + encodeURIComponent(dateIso) : "/api/todos";
    fetch(url, { cache: "no-store" }).then(function (res) {
      if (!res.ok) throw new Error("todos " + res.status);
      return res.json();
    }).then(onOk).catch(function (e) { onErr(e && e.message); });
  }
  function loadTodos() {
    if (!takumiAvailable()) return;
    fetchTodosOne("", todoApply, todoApplyFail);
    fetchTodosOne(addDaysIso(todayStr(), 1), todoTomorrowApply, todoTomorrowFail);
  }
  // Study App の URL → 科目（なければ null）。/herewego1 など科目ページと、/quiz?...&subject=herewego
  function studySubjectOfUrl(url) {
    var u = String(url || "");
    if (u.indexOf("english-study-app") < 0) return null;
    var i;
    for (i = 0; i < STUDY_SUBJECTS.length; i++) {
      if (u.indexOf(STUDY_SUBJECTS[i].p) >= 0 || u.indexOf("subject=" + STUDY_SUBJECTS[i].q) >= 0) return STUDY_SUBJECTS[i];
    }
    return null;
  }
  // やることの行 → StudyAppOnTV の route。Quiz のファイル指定は /quiz/<科目>/<testId>（その Quiz を直接始める）、
  // タイトルに「Unit6」等があれば /subject/<科目>/unit/unit-6（Unit を展開して動画・Quiz を出す）、どちらも無ければ科目ページ
  function studyRouteOf(t, sub) {
    if (!sub) return "/";
    var url = String((t && t.url) || "");
    var m = /[?&]file=([A-Za-z0-9_.-]+?)(?:\.html)?(?:&|$)/.exec(url);
    if (m) return "/quiz/" + sub.k + "/" + m[1];
    var u = /Unit\s*(\d+)/i.exec(String((t && t.title) || ""));
    if (u && sub.k === "eng") return "/subject/eng/unit/unit-" + u[1];
    return "/subject/" + sub.k;
  }
  function openStudy(sub, webUrl, route) {
    noteInput(true);
    var st = $("status");
    if (window.SonyBridge && typeof SonyBridge.openStudyApp === "function") {
      var ok = false;
      try { ok = SonyBridge.openStudyApp(route || (sub ? "/subject/" + sub.k : "/")); } catch (e) {}
      if (!ok && st) {
        st.textContent = "StudyAppOnTV が見つかりません（アプリ一覧から入れてください）";
      }
      return;
    }
    try { window.open(webUrl || ESA_WEB + (sub ? sub.p : "/"), "_blank"); } catch (e) {}
  }
  // やること／任意枠は四角いカードで並べる（2026-12-28 島田さん「任意項目と分からない。四角いカードで1ページに収めて」）
  // 上半分を今日・明日の縦2分割、下に任意項目を表示（2026-12-30）
  // 科目・Unit・種別をカラーコーディングして一目で判別できるようにする（2027-01-01）
  function todoSubjMeta(t, sub) {
    var title = String((t && t.title) || "");
    var url = String((t && t.url) || "");
    if (sub) {
      var shortLabel = sub.k === "gik" ? "技家" : (sub.k === "hok" ? "保体" : sub.l);
      return { k: sub.k, l: shortLabel };
    }
    if (/英検|単語帳/.test(title) || url.indexOf("Simpleflashcard") >= 0) return { k: "eiken", l: "英検" };
    if (/^(?:英語|英語の)/.test(title)) return { k: "eng", l: "英語" };
    if (/^(?:数学|数学の)/.test(title)) return { k: "sug", l: "数学" };
    if (/^(?:国語|国語の)/.test(title)) return { k: "kok", l: "国語" };
    if (/^(?:理科|理科の)/.test(title)) return { k: "rik", l: "理科" };
    if (/^(?:社会|社会の)/.test(title)) return { k: "sha", l: "社会" };
    if (/^(?:音楽|音楽の)/.test(title)) return { k: "ong", l: "音楽" };
    if (/^(?:美術|美術の)/.test(title)) return { k: "bij", l: "美術" };
    if (/^(?:技術|技家)/.test(title)) return { k: "gik", l: "技家" };
    if (/^(?:保健|保体)/.test(title)) return { k: "hok", l: "保体" };
    return null;
  }
  // 科目グループ順（2027-01-02 島田さん指定）: 英検 → 英語・数学・国語・理科・社会 → 音楽・美術・技術家庭・保健体育 → その他
  var TODO_SUBJ_ORDER = [
    { k: "eiken", l: "英検", cat: "" },
    { k: "eng", l: "英語", cat: "主要5教科" },
    { k: "sug", l: "数学", cat: "主要5教科" },
    { k: "kok", l: "国語", cat: "主要5教科" },
    { k: "rik", l: "理科", cat: "主要5教科" },
    { k: "sha", l: "社会", cat: "主要5教科" },
    { k: "ong", l: "音楽", cat: "副教科" },
    { k: "bij", l: "美術", cat: "副教科" },
    { k: "gik", l: "技家", cat: "副教科" },
    { k: "hok", l: "保体", cat: "副教科" },
    { k: "other", l: "その他", cat: "" }
  ];
  function todoGroupKey(t) {
    var sm = todoSubjMeta(t, studySubjectOfUrl(t && t.url));
    return sm ? sm.k : "other";
  }
  function todoUnitMeta(title) {
    var m = /(物理|化学|生物|地学|地理|歴史|公民)?\s*(Unit\s*(\d+)|Special(?:\s*(\d+))?)/i.exec(String(title || ""));
    if (!m) return null;
    var field = m[1] || "";
    var isSp = /^Special/i.test(m[2]);
    var label;
    var cls;
    if (isSp) {
      label = field + "Special" + (m[4] ? " " + m[4] : "");
      cls = "td-u-sp";
    } else {
      var num = parseInt(m[3], 10) || 0;
      label = field ? (field + "Unit" + num) : ("Unit " + num);
      cls = "td-u-" + (num % 6);
    }
    return { label: label, cls: cls };
  }
  function todoKindMeta(t) {
    var title = String((t && t.title) || "");
    var url = String((t && t.url) || "");
    if (/単語帳/.test(title) || url.indexOf("Simpleflashcard") >= 0) return { k: "vocab", l: "■ 単語帳" };
    if (/紙テスト/.test(title)) return { k: "paper", l: "■ 紙テスト" };
    if (/復習テスト/.test(title) || /[?&]review=/.test(url)) return { k: "review", l: "★ 復習テスト" };
    if (/補習|誤答動画/.test(title) || /video=review-/.test(url)) return { k: "remedial", l: "▶ 補習動画" };
    if (/動画/.test(title) || /[?&]video=/.test(url)) return { k: "video", l: "▶ 動画" };
    if (/ノック/.test(title) || /knock/i.test(url)) return { k: "knock", l: "◆ ノック" };
    if (/クイズ|確認テスト/.test(title) || url.indexOf("/quiz") >= 0) return { k: "quiz", l: "◆ クイズ" };
    return null;
  }
  function todoCleanTitle(title, hasSubj, hasUnit, hasKind) {
    var raw = String(title || "").trim();
    if (!hasSubj && !hasUnit && !hasKind) return raw;
    var s = raw;
    // 「理科の動画「補習1 — 物理Unit9 まちがい直し（...）」を見る」→「補習1 — まちがい直し（...）」
    var mv = /^(?:英語|数学|国語|理科|社会|音楽|技術家庭|保健体育)の動画「(.+?)」を見る$/.exec(s);
    if (mv) {
      s = mv[1];
      if (hasUnit) {
        s = s.replace(/(?:物理|化学|生物|地学|地理|歴史|公民)?\s*(?:Unit\s*\d+|Special(?:\s*\d+)?)\s*/i, "");
      }
      return s.trim() || raw;
    }
    if (hasSubj) {
      s = s.replace(/^(?:英語|数学|国語|理科|社会|音楽|技術家庭|技家|保健体育|保体)\s*/, "");
    }
    if (hasUnit) {
      s = s.replace(/^(?:物理|化学|生物|地学|地理|歴史|公民)?\s*(?:Unit\s*\d+|Special(?:\s*\d+)?)\s*/i, "");
    }
    if (hasKind) {
      s = s.replace(/^動画\s*[:：]\s*/, "");
      var mq = /^「(.+?)」(?:の)?(?:動画を見る|クイズを実施する|を実施する)$/.exec(s);
      if (mq) s = mq[1];
      else s = s.replace(/(?:の)?(?:動画を見る|クイズを実施する|を実施する)$/, "");
    }
    s = s.trim();
    return s || raw;
  }
  function todoEstMin(t) {
    var v = Number(t && (t.est_min != null ? t.est_min : t.estMin));
    if (v > 0) return Math.round(v);
    if (t && t.daily && /英検|単語帳/.test(String(t.title || ""))) return 15;
    return 0;
  }
  function todoCardHtml(t, label) {
    var sub = studySubjectOfUrl(t.url);
    var ext = t.url && !sub;
    var sm = todoSubjMeta(t, sub);
    var um = t.optional ? null : todoUnitMeta(t.title);
    var km = todoKindMeta(t);
    var est = todoEstMin(t);
    var subjCls = sm ? (" td-s-" + sm.k) : "";
    var pills = "";
    if (t.from) pills += '<span class="td-tag">' + esc(t.from.slice(5).replace("-", "/")) + "から</span>";
    if (t.locked) pills += '<span class="td-tag lock">🔒</span>';
    if (!t.optional && sm) pills += '<span class="td-p-subj">' + esc(sm.l) + "</span>";
    if (um) pills += '<span class="td-p-unit ' + um.cls + '">' + esc(um.label) + "</span>";
    if (km) pills += '<span class="td-p-kind td-k-' + km.k + '">' + esc(km.l) + "</span>";
    var dispTitle = label
      ? (t.optional ? String(label).replace(/\s*(?:動画|クイズ)\s*$/, "").trim() || label : label)
      : todoCleanTitle(t.title, !!sm, !!um, !!km);
    var estHtml = est ? '<span class="td-est">' + (t.optional ? est + "分" : "⏱ 見積 " + est + "分") + "</span>" : "";
    var mins = t.minutes ? '<span class="td-min">記録 ' + t.minutes + " 分</span>" : "";
    if (t.running_since > 0) mins = '<span class="td-min run">⏱ 計測中</span>';
    var act = "";
    var canOpen = sub && !t.done && !t.locked;
    var openAttr = "";
    if (canOpen) {
      openAttr = ' data-open="' + todoOpenItems.length + '"';
      todoOpenItems.push(t);
      act = '<span class="td-open">▶ ' + esc(sub.l) + "を開く</span>";
    } else if (ext && !t.done) {
      act = '<span class="td-ext">スマホで開く</span>';
    }
    var metaHtml = pills ? '<div class="td-meta">' + pills + "</div>" : "";
    return '<div class="td-card' + subjCls + (t.done ? " done" : "") + (t.optional ? " opt" : "") + (t.locked ? " locked" : "") + '"' + openAttr + ">" +
      '<div class="td-c1"><span class="td-box">' + (t.done ? "✓" : "") + "</span>" +
      '<div class="td-body">' + metaHtml +
      '<span class="td-ttl">' + esc(dispTitle) + (t.auto ? "（自動で完了）" : "") + "</span></div></div>" +
      '<div class="td-c2"><span class="td-c2-l">' + estHtml + mins + "</span>" + act + "</div></div>";
  }
  function todoDayPaneHtml(kind, dateIso, d, err) {
    var badge = kind === "today" ? "今日" : "明日";
    var cls = "td-day td-day-" + kind;
    var stale = (d && err) ? '<span class="tk-stale">前回データ</span>' : "";
    if (!d) {
      var msg = err ? "取得できません（" + esc(err.slice(0, 40)) + "）" : "読み込み中…";
      return '<div class="' + cls + '"><div class="td-head">' +
        '<span class="td-day-badge ' + kind + '">' + badge + "</span>" +
        '<span class="td-date">' + esc(takumiMdw(dateIso)) + "</span>" +
        '</div><div class="td-empty">' + msg + "</div></div>";
    }
    var regItems = (d.items || []).filter(function (t) { return !t.optional; });
    var left = regItems.filter(function (t) { return !t.done && !t.carried_to; }).length;
    var totEst = 0, leftEst = 0, k;
    for (k = 0; k < regItems.length; k++) {
      var m = todoEstMin(regItems[k]);
      totEst += m;
      if (!regItems[k].done && !regItems[k].carried_to) leftEst += m;
    }
    var headEstHtml = totEst
      ? '<span class="td-head-est' + (leftEst ? "" : " ok") + '">⏱ 見積 <b>' + leftEst + "</b>/" + totEst + "分</span>"
      : "";
    var leftHtml = !regItems.length
      ? '<span class="td-left ok">予定なし</span>'
      : (left ? '<span class="td-left">あと ' + left + " 件</span>" : '<span class="td-left ok">ぜんぶ終わり！</span>');
    var buckets = {}, i, j;
    for (i = 0; i < regItems.length; i++) {
      var gk = todoGroupKey(regItems[i]);
      if (!buckets[gk]) buckets[gk] = [];
      buckets[gk].push(regItems[i]);
    }
    var groupsHtml = "";
    for (i = 0; i < TODO_SUBJ_ORDER.length; i++) {
      var def = TODO_SUBJ_ORDER[i];
      var list = buckets[def.k];
      if (!list || !list.length) continue;
      // 同一科目内は未完了を上、完了済みを下（元の順を保持）
      var active = list.filter(function (t) { return !t.done; });
      var done = list.filter(function (t) { return t.done; });
      var ordered = active.concat(done);
      var gLeft = ordered.filter(function (t) { return !t.done && !t.carried_to; }).length;
      var gTotEst = 0, gLeftEst = 0;
      var cards = "";
      for (j = 0; j < ordered.length; j++) {
        var gm = todoEstMin(ordered[j]);
        gTotEst += gm;
        if (!ordered[j].done && !ordered[j].carried_to) gLeftEst += gm;
        cards += todoCardHtml(ordered[j]);
      }
      var gEstHtml = gTotEst
        ? '<span class="td-grp-est' + (gLeftEst ? "" : " ok") + '">見積 ' + gLeftEst + "/" + gTotEst + "分</span>"
        : "";
      var cntHtml = gLeft
        ? '<span class="td-grp-cnt">あと ' + gLeft + " 件</span>"
        : '<span class="td-grp-cnt ok">✓ 完了</span>';
      groupsHtml += '<div class="td-grp td-s-' + def.k + '">' +
        '<div class="td-grp-h"><span class="td-grp-name">' + esc(def.l) + "</span>" +
        (def.cat ? '<span class="td-grp-cat">' + esc(def.cat) + "</span>" : "") +
        '<span class="td-grp-r">' + gEstHtml + cntHtml + "</span></div>" +
        '<div class="td-grid">' + cards + "</div></div>";
    }
    return '<div class="' + cls + '"><div class="td-head">' +
      '<span class="td-day-badge ' + kind + '">' + badge + "</span>" +
      '<span class="td-date">' + esc(takumiMdw(d.date || dateIso)) + "</span>" +
      '<span class="td-head-r">' + headEstHtml + leftHtml + stale + "</span>" +
      '</div><div class="td-groups">' + (groupsHtml || '<div class="td-empty">やることはありません</div>') + "</div></div>";
  }
  function renderTodo() {
    var el = $("todo-board");
    if (!el) return;
    todoOpenItems = [];
    var todayIso = todayStr();
    var tomoIso = addDaysIso(todayIso, 1);
    var tmr = (todoTomorrowData && todoTomorrowData.date === tomoIso) ? todoTomorrowData : null;
    if (!todoData && !tmr) {
      el.innerHTML = '<div class="study-note">' + (todoLoadErr ? "やることを取得できません（" + esc(todoLoadErr.slice(0, 60)) + "）" : "読み込み中…") + "</div>";
      return;
    }
    var h = '<div class="td-days">' +
      todoDayPaneHtml("today", todayIso, todoData, todoLoadErr) +
      todoDayPaneHtml("tomo", tomoIso, tmr, todoTomorrowErr) +
      "</div>";
    var items = (todoData && todoData.items) || [];
    var i, j, optN = 0, optDone = 0, rows = {}, order = [];
    for (i = 0; i < items.length; i++) {
      var t = items[i];
      if (!t.optional) continue;
      optN++; if (t.done) optDone++;
      // 「理科 Unit8（光）基本の動画を見る」→ 行「理科 Unit8（光）」＋カード「基本 動画」
      var m = /^(.+?\s*Unit\s*\d+（[^）]*）)(基本|応用)の(動画|クイズ)/.exec(String(t.title || ""));
      var key = m ? m[1] : "任意";
      if (!rows[key]) { rows[key] = { items: [], allDone: true }; order.push(key); }
      rows[key].items.push({ t: t, label: m ? m[2] + "　" + m[3] : t.title });
      if (!t.done) rows[key].allDone = false;
    }
    var visibleOrder = order.filter(function (k) { return !rows[k].allDone; });
    if (visibleOrder.length) {
      h += '<div class="td-opt"><div class="td-opt-h"><span class="td-opt-b">任意</span>時間があるなら進める事' +
        '<span class="td-opt-n">やらなくてOK・やった分は完了に数えます　' + optDone + "/" + optN + "</span></div>";
      for (i = 0; i < visibleOrder.length; i++) {
        var rowKey = visibleOrder[i];
        var r = rows[rowKey], cards = "";
        for (j = 0; j < r.items.length; j++) cards += todoCardHtml(r.items[j].t, r.items[j].label);
        var firstT = r.items[0] && r.items[0].t;
        var optSm = todoSubjMeta(firstT, firstT && studySubjectOfUrl(firstT.url));
        var optUm = todoUnitMeta(rowKey);
        var optRest = rowKey;
        if (optSm) optRest = optRest.replace(/^(?:英語|数学|国語|理科|社会|音楽|技術家庭|技家|保健体育|保体)\s*/, "");
        if (optUm) optRest = optRest.replace(/^(?:物理|化学|生物|地学|地理|歴史|公民)?\s*(?:Unit\s*\d+|Special(?:\s*\d+)?)\s*/i, "");
        optRest = optRest.replace(/^（(.+)）$/, "$1").trim();
        var optLabelHtml = (optSm ? '<span class="td-p-subj td-s-' + optSm.k + '">' + esc(optSm.l) + "</span>" : "") +
          (optUm ? '<span class="td-p-unit ' + optUm.cls + '">' + esc(optUm.label) + "</span>" : "") +
          (optRest ? '<span>' + esc(optRest) + "</span>" : (!optSm && !optUm ? esc(rowKey) : ""));
        h += '<div class="td-opt-row"><span class="td-opt-l">' + optLabelHtml + '</span><div class="td-opt-cards">' + cards + "</div></div>";
      }
      h += "</div>";
    }
    el.innerHTML = h;
    syncPageSel();
    fitTodoColumns();
    requestAnimationFrame(fitTodoColumns);
    setTimeout(fitTodoColumns, 400);
  }
  // 件数に応じて列ごとにカードの大きさを変え、1画面に収める（2027-01-02 島田さん）。
  // 件数が少ない列は等倍のまま。収まらない列だけ zoom で縮め、縮みすぎる（読めない）ときは3列並びにして縮み幅を抑える。
  function fitTodoColumns() {
    var groups = document.querySelectorAll("#todo-board .td-groups");
    for (var i = 0; i < groups.length; i++) {
      var g = groups[i];
      if (!g.clientHeight) continue; // 非表示中は測れない（表示時の再描画で測る）
      var fit = function (cols) {
        g.classList.toggle("td-cols3", cols === 3);
        g.style.zoom = "1";
        var z = 1;
        for (var n = 0; n < 6; n++) {
          if (g.scrollHeight <= g.clientHeight + 1) break;
          z = Math.max(0.4, z * (g.clientHeight / g.scrollHeight) * 0.985);
          g.style.zoom = String(z);
        }
        return g.scrollHeight <= g.clientHeight + 1 ? z : z * 0.9;
      };
      var z2 = fit(2);
      if (z2 < 0.78) {
        var z3 = fit(3);
        if (z3 <= z2) fit(2);
      }
    }
  }
  window.addEventListener("resize", function () { fitTodoColumns(); });
  // 学習アプリページ = StudyApp の生徒トップの中身を、この枠に直接出す（2026-12-30 島田さん指示。中継の1枚はやめた）。
  // web/study/ は StudyAppOnTV（shared/）のコピーを ?embed=1 で iframe 表示する（生徒プロファイル studyMode=son）。
  // 機械トークンは親（このページ）が持つ: TV=SonyBridge.getStudyToken / PC=pc_server の /api/esa/ プロキシ（トークンはサーバ側だけ）。
  // リモコンは親の DashKey から iframe の StudyKey へ渡す。動画・Quiz の決定は親へ postMessage → StudyAppOnTV を起動する。
  var studyToken = "";
  var studyFocused = false;
  var studyLoadedAt = 0;
  // TV は file:// の WebView なので Cloud Functions を直接読む（機械トークンは APK の BuildConfig）。
  // PC は localhost 配信で CORS が通らないため、pc_server の /api/esa/ 経由（トークンはサーバ側だけ。iframe にはダミー）。
  window.DashStudyToken = function () { return studyToken; };
  window.DashStudyBase = function () { return window.SonyBridge && typeof SonyBridge.getStudyToken === "function" ? "" : "/api/esa"; };
  function studyFrame() { return $("study-embed"); }
  function studyApi() {
    var f = studyFrame();
    try { return f && f.contentWindow; } catch (e) { return null; }
  }
  function loadStudyToken() {
    if (window.SonyBridge && typeof SonyBridge.getStudyToken === "function") {
      try { studyToken = String(SonyBridge.getStudyToken() || "").trim(); } catch (e) { studyToken = ""; }
    } else {
      studyToken = "pc-proxy";
    }
  }
  function renderStudyHome() {
    var el = $("study-home-board");
    if (!el) return;
    var old = studyFrame();
    if (old) {
      // 作り済み。再描画で作り直さない（取得・フォーカスを失わない）。ただし5分以上前の表示は読み直す（進捗が古くならないように）
      if (Date.now() - studyLoadedAt > 300000) {
        studyLoadedAt = Date.now();
        studyFocused = false;
        try { old.contentWindow.location.reload(); } catch (e) { old.src = old.src; }
      }
      return;
    }
    el.innerHTML = '<iframe id="study-embed" class="sh-embed" title="学習アプリ（生徒トップ）"></iframe>';
    loadStudyToken();
    if (!studyToken) {
      el.innerHTML = '<div class="sh-note">学習アプリのトークンを取得できません</div>';
      return;
    }
    studyLoadedAt = Date.now();
    var th = document.documentElement.classList.contains("theme-night") ? "night" : "day";
    studyFrame().src = "study/index.html?embed=1&theme=" + th + "#/?mode=son";
  }
  function syncStudyTheme() {
    var f = studyFrame();
    if (!f) return;
    var th = document.documentElement.classList.contains("theme-night") ? "night" : "day";
    try {
      if (f.contentWindow && typeof f.contentWindow.StudySetTheme === "function") {
        f.contentWindow.StudySetTheme(th);
      }
    } catch (e) {}
  }
  window.addEventListener("message", function (ev) {
    var d = ev && ev.data;
    if (!d || d.type !== "study-open" || typeof d.route !== "string" || d.route.charAt(0) !== "/") return;
    openStudy(null, ESA_WEB + "/", d.route);
  });
  function pageSelEls() {
    var pp = parentPage(pageKey);
    if (pp !== "todo" && pp !== "studyHome") return [];
    var b = $(parentPage(pageKey) === "todo" ? "todo-board" : "study-home-board");
    return b ? Array.prototype.slice.call(b.querySelectorAll("[data-open]")) : [];
  }
  function syncPageSel() {
    var els = pageSelEls();
    if (pageSel >= els.length) pageSel = Math.max(0, els.length - 1);
    var i;
    for (i = 0; i < els.length; i++) els[i].classList.toggle("sel", uiMode !== "filter" && i === pageSel && !kioskOn);
  }
  // やること／学習アプリの行・タイルを選んでいるとき、決定キーは起動に使う（巡回再開にしない）。
  // 巡回を止めた後は kioskPaused のままなので、従来は決定キーが常に「再開」に取られ、行・タイルを開けなかった（2026-12-27 v0.3.210）。
  function pageSelOwnsOk() {
    var p = parentPage(pageKey);
    if (p !== "todo") return false;
    return !!pageSelEls()[pageSel];
  }
  // 戻り値 true = このキーを処理した
  function pageSelKey(dir) {
    var p = parentPage(pageKey);
    if (p === "studyHome") {
      if (dir === "up") {
        uiMode = "filter";
        filterSel = 2 + Math.max(0, PAGE_KEYS.indexOf(pageKey));
        syncFilterUi();
        return true;
      }
      return false;
    }
    if (p !== "todo") return false;
    var els = pageSelEls();
    var cols = p === "studyHome" ? 4 : 1;
    if (dir === "ok") {
      var el = els[pageSel];
      if (!el) return true;
      var n = Number(el.getAttribute("data-open"));
      if (p === "studyHome") {
        openStudy(null, ESA_WEB + "/", "/?mode=son");
      }
      else {
        var it = todoOpenItems[n];
        var isub = it ? studySubjectOfUrl(it.url) : null;
        openStudy(isub, it && it.url, it && isub ? studyRouteOf(it, isub) : "");
      }
      return true;
    }
    var d = { up: -1, down: 1, left: -1, right: 1 }[dir];
    if (d === undefined) return true;
    var nx = pageSel + d;
    if (nx < 0) {
      if (dir === "up") {
        uiMode = "filter";
        filterSel = 2 + Math.max(0, PAGE_KEYS.indexOf(pageKey));
        syncFilterUi();
        syncPageSel();
      }
      return true;
    }
    if (nx >= els.length) return true;
    pageSel = nx;
    syncPageSel();
    return true;
  }
  // 順位表のチームアイコンは web/icons/ に同梱（scripts/fetch_standings_icons.py）。
  // 2026-10-09 に配信元の証明書が新ルート(Sectigo R46)へ変わり、TV(Android 9)のWebViewが
  // ERR_CERT_AUTHORITY_INVALID で外部画像を読めなくなったため。同梱が無い/LIFFは元URLへ。
  function stgIconKey(url) {
    var h = 5381;
    var i;
    for (i = 0; i < url.length; i++) h = ((h * 33) + url.charCodeAt(i)) >>> 0;
    return h.toString(16);
  }
  function stgIconImg(url, cls) {
    var c = cls ? ' class="' + cls + '"' : "";
    if (isRemote()) return "<img" + c + ' src="' + esc(url) + '" alt="">';
    return "<img" + c + ' src="icons/' + stgIconKey(url) + '.png" data-o="' + esc(url) +
      '" onerror="this.onerror=null;this.src=this.dataset.o" alt="">';
  }
  // 読み上げは U13L のハイライト試合結果のみ（2026-11-16、ユーザー指示）。
  // ハイライトは画面と同じ判定を流用: 週末点滅（standingsWeekendCells / .stg-mx-wk）と
  // New の琥珀色（standingsCheckNew / .stg-mx-changed）。U15L・順位・残り試合・ゾーン・
  // ハイライトされていない試合は読まない。ハイライトが無ければ無音。
  // 「U13L」の L はリーグと読む（表示は変えない）。
  function standingsSpeakLabel(label) {
    return String(label || "").replace(/U(\d+)L/, "U$1リーグ");
  }
  // WHY: 英字のまま "GROUP B" を渡すと TTS が "B" で区切って途切れ／英語読みになる（v0.3.189）。
  // 表示は GROUP B のまま、読み上げだけ「グループビー」。A〜E も同様。戻さないこと。
  function standingsSpeakGroup(name) {
    var s = String(name || "").trim();
    var m = /^GROUP\s*([A-Z])$/i.exec(s);
    if (m) {
      var letter = m[1].toUpperCase();
      var yomi = { A: "エー", B: "ビー", C: "シー", D: "ディー", E: "イー" };
      return "グループ" + (yomi[letter] || letter);
    }
    return s.replace(/GROUP/ig, "グループ");
  }
  function standingsSpeakClub(name) {
    var s = String(name || "").trim();
    if (/REGALIA|レガリア/i.test(s)) return "レガリア";
    // 長い正式名は短い読みに（途中切れしにくく、聞き取りやすい）。
    if (/バオム/.test(s)) return "バオム";
    if (/BANFF/i.test(s)) return "バンフ横浜";
    if (/FUTURO/i.test(s)) return "フトゥロ";
    s = s.replace(/\bF\.?\s*C\.?\b/gi, "エフシー");
    return s;
  }
  function standingsScoreSpeech(v) {
    var s = "";
    if (Array.isArray(v)) s = v.filter(function (x) { return x; })[0] || "";
    else s = v || "";
    var m = /^([WLD])(\d+)-(\d+)$/.exec(s);
    if (!m) return "";
    return m[2] + "対" + m[3];
  }
  function standingsHighlightKeySet(cat, storeKey) {
    var set = {};
    var wk = standingsWeekendCells(cat);
    Object.keys(wk).forEach(function (k) { set[k] = true; });
    var info = storeKey ? standingsCheckNew(storeKey, cat) : { changedCells: [] };
    (info.changedCells || []).forEach(function (k) {
      var p = String(k).split(":");
      if (p.length >= 2) set[p[0] + ":" + p[1]] = true;
    });
    return set;
  }
  function standingsSpeakHighlighted(cat, storeKey) {
    if (!cat || !cat.ok) return "";
    var teams = cat.teams || [];
    var matrix = cat.matrix || [];
    var set = standingsHighlightKeySet(cat, storeKey);
    if (!Object.keys(set).length) return "";
    function norm(s) { return String(s || "").replace(/\s+/g, ""); }
    var idxOf = {};
    teams.forEach(function (t, i) { idxOf[norm(t.club)] = i; });
    var spoken = {};
    var lines = [];
    function pairKey(i, j) {
      return i < j ? i + ":" + j : j + ":" + i;
    }
    function pushMatch(i, j) {
      if (i === undefined || j === undefined || i === j || isNaN(i) || isNaN(j)) return;
      var pk = pairKey(i, j);
      if (spoken[pk]) return;
      var row = matrix[i];
      var cell = row && row.cells && row.cells[j];
      var home = teams[i];
      var away = teams[j];
      var empty = cell === null || cell === undefined || cell === "" ||
        (Array.isArray(cell) && !cell.some(Boolean));
      if (empty && matrix[j] && matrix[j].cells) {
        cell = matrix[j].cells[i];
        home = teams[j];
        away = teams[i];
      }
      var score = standingsScoreSpeech(cell);
      if (!score) return;
      spoken[pk] = true;
      lines.push(standingsSpeakClub(home && home.club) + "対" + standingsSpeakClub(away && away.club) + "、" + score + "です。");
    }
    (cat.matches || []).forEach(function (m) {
      var i = idxOf[norm(m.home)];
      var j = idxOf[norm(m.away)];
      if (set[i + ":" + j] || set[j + ":" + i]) pushMatch(i, j);
    });
    Object.keys(set).forEach(function (k) {
      var p = String(k).split(":");
      pushMatch(Number(p[0]), Number(p[1]));
    });
    if (!lines.length) return "";
    return standingsSpeakLabel(cat.label) + "、" + standingsSpeakGroup(cat.group_name) +
      "の試合結果です。" + lines.join("");
  }
  function standingsSpeakText() {
    var u13 = standingsCatByCode("U-13L");
    if (!u13) return "";
    var parts = [standingsSpeakHighlighted(u13, "U-13L")];
    if (u13.extraGroup) {
      parts.push(standingsSpeakHighlighted(standingsExtraViewCat(u13, u13.extraGroup), "U-13L:extra"));
    }
    // グループ間は句点で区切り、チャンク分割がイントロだけを切り出さないようにする。
    return parts.filter(Boolean).join("");
  }
  function dayKey(v) { return String(v || "").slice(0, 10); }
  function $(id) { return document.getElementById(id); }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function esc(s) {
    return String(s || "")
      .replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function toast(msg) {
    var el = $("toast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.hidden = true; }, 2500);
  }
  function parseLocalDate(iso) {
    var p = String(iso || "").split("-");
    if (p.length < 3) return null;
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  }
  function ymd(d) {
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }
  function todayStr() { return ymd(new Date()); }
  function addDaysIso(iso, n) {
    var d = parseLocalDate(iso) || new Date();
    d.setDate(d.getDate() + n);
    return ymd(d);
  }
  function mondayIso(iso) {
    var d = parseLocalDate(iso);
    if (!d) return iso;
    var dow = d.getDay();
    d.setDate(d.getDate() + (dow === 0 ? -6 : 1 - dow));
    return ymd(d);
  }
  // 今週のHLは、連休で土日の翌週末まで祝日が連続する場合、その連休が終わるまで
  // 前週のまま据え置く（例: 2026-09-21 敬老の日(月)〜9/23秋分の日(水)の5連休。
  // 月曜0:00の通常の週次ロールオーバーでheadWeekMondayが先に進んでしまうと、
  // まだ連休中なのに今週のHLが来週の内容に置き換わって見える不具合になっていた。
  // ユーザー指摘で2026-09-21修正。GAS側`_dashboardHeadlineWeekAnchor()`と同じ
  // 判定ロジックをミラーする＝weekendMatchDays()と同じ「土日、または前後を祝日に
  // 挟まれた平日(国民の休日)を含む祝日」の連続日数を、直近の土曜日から前方向へ
  // 数える方式）。
  function headWeekAnchorMonday() {
    var mon = mondayIso(todayStr());
    var prevMon = addDaysIso(mon, -7);
    var prevSat = addDaysIso(prevMon, 5);
    var today = todayStr();
    if (today < prevSat) return mon;
    var hol = holidaySet();
    var blockEnd = prevSat;
    var cur = addDaysIso(prevSat, 1);
    var guard = 0;
    while (guard < 10 && isRenkyuOffDay(cur, hol)) {
      blockEnd = cur;
      cur = addDaysIso(cur, 1);
      guard++;
    }
    if (today >= prevSat && today <= blockEnd) return prevMon;
    return mon;
  }
  function headWeekMonday(parent) {
    var mon = headWeekAnchorMonday();
    if (isNextWeekHead(parent)) return addDaysIso(mon, 7);
    return mon;
  }
  function headWeekDays(parent) {
    var mon = headWeekMonday(parent);
    var days = [];
    var i;
    for (i = 0; i < 7; i++) days.push(addDaysIso(mon, i));
    return days;
  }
  function headWeekSet(parent) {
    var s = {};
    headWeekDays(parent).forEach(function (iso) { s[iso] = 1; });
    return s;
  }
  function clipRowsToWeek(rows, parent) {
    var set = headWeekSet(parent);
    return (rows || []).filter(function (e) {
      var iso = eventIso(e);
      return iso && set[iso];
    });
  }
  function clipHeadlineToWeek(h, parent) {
    if (!h) return h;
    var out = {
      juku: clipRowsToWeek(h.juku, parent),
      u13Activity: clipRowsToWeek(h.u13Activity, parent),
      u13Match: clipRowsToWeek(h.u13Match, parent),
      misc: clipRowsToWeek(h.misc, parent),
      marinos: clipRowsToWeek(h.marinos, parent),
      weather: h.weather
    };
    return out;
  }
  function weekOffsetOf(iso) {
    var t0 = parseLocalDate(mondayIso(todayStr())).getTime();
    var t1 = parseLocalDate(mondayIso(iso)).getTime();
    return Math.round((t1 - t0) / (7 * 86400000));
  }
  // 週TLは暦の月曜始まりではなく、本日から7日間（weekOffset は7日ブロック。
  // 0=今日〜+6日、+1=その次の7日。2026-10-04）。今週のHLの週境界とは別。
  function weekTlDays() {
    var start = addDaysIso(todayStr(), (weekOffset || 0) * 7);
    var out = [];
    var i;
    for (i = 0; i < 7; i++) out.push(addDaysIso(start, i));
    return out;
  }
  function weekTlOffsetContaining(iso) {
    var t0 = parseLocalDate(todayStr());
    var t1 = parseLocalDate(iso);
    if (!t0 || !t1) return 0;
    var days = Math.round((t1.getTime() - t0.getTime()) / 86400000);
    return Math.floor(days / 7);
  }
  function weekTlCacheOk(c) {
    var want = weekTlDays();
    var days = (c && c.days) || [];
    if (days.length !== want.length) return false;
    var i;
    for (i = 0; i < want.length; i++) if (days[i] !== want[i]) return false;
    return true;
  }
  function focusDays() {
    var t = todayStr();
    return [addDaysIso(t, focusDayOffset), addDaysIso(t, focusDayOffset + 1)];
  }
  function wxDays() {
    var t = todayStr();
    return [t, addDaysIso(t, 1), addDaysIso(t, 2)];
  }
  function uniqueIsos(list) {
    var seen = {};
    var out = [];
    (list || []).forEach(function (iso) {
      if (!iso || seen[iso]) return;
      seen[iso] = 1;
      out.push(iso);
    });
    out.sort();
    return out;
  }
  function focusFetchDays() {
    return uniqueIsos(focusDays().concat(wxDays()));
  }
  function cacheHasDays(cache, wanted) {
    var days = (cache && cache.days) || [];
    return !!(wanted && wanted.length && wanted.every(function (iso) {
      return days.indexOf(iso) >= 0;
    }));
  }
  function fmtMd(iso) {
    var p = String(iso || "").split("-");
    if (p.length < 3) return iso || "";
    return Number(p[1]) + "/" + Number(p[2]);
  }
  function hm(min) {
    var h = Math.floor(min / 60);
    var m = min % 60;
    return pad(h) + ":" + pad(m);
  }

  function categoryFlags(code) {
    var t = String(code || "").trim();
    return {
      raw: t,
      hasU13: /U-?13/i.test(t),
      hasU14: /U-?14/i.test(t),
      hasU15: /U-?15/i.test(t),
      hasGk: /GK/i.test(t) || /ゴールキーパー|キーパー/.test(t),
      isAll: /^all$/i.test(t) || t === "全" || t === "全体" || t === "すべて" || /^全.*(カテゴリ|カテゴリー)/.test(t)
    };
  }
  function categoryTier(code) {
    var f = categoryFlags(code);
    if (!f.raw) return "other";
    if (f.isAll || (f.hasU13 && f.hasU14 && f.hasU15)) return "all";
    if (f.hasU13) return "u13";
    if (f.hasU14) return "u14";
    if (f.hasU15) return "u15";
    if (f.hasGk) return "all";
    return "other";
  }
  // ALLカテゴリは「まだ実カテゴリが未確定」という意味合いで、U13自身の予定とは
  // 限らない（例: category_code="all"だが実際はU-15の相模原市リーグ戦、という
  // データが実在。2026-09-28、ユーザー指摘で確認）。週タイムライン等の「U-13のみ」
  // 表示ではALLを含めない（HL週末予定ボードのALL→仮U15集約と同じ考え方）。
  function includesU13(code) {
    var f = categoryFlags(code);
    return !!(f.hasU13 || f.hasGk);
  }
  // 2026-12-16: 「U-13のみ」でもALLの試合以外（ミーティング・練習等）は出す。
  // ALLの試合は従来どおり除外（実際はU-15のリーグ戦、というデータが混ざるため）。
  function includesU13Ev(ev) {
    var code = ev && (ev.category_code || ev.category);
    if (includesU13(code)) return true;
    return categoryFlags(code).isAll && canonicalKind(ev.event_kind) !== "match";
  }
  function isU14U15Only(ev) {
    var f = categoryFlags((ev && (ev.category || ev.category_code)) || "");
    if (f.hasU13 || f.isAll || f.hasGk) return false;
    return !!(f.hasU14 || f.hasU15);
  }

  function canonicalKind(kind) {
    var k = String(kind || "").trim();
    var low = k.toLowerCase();
    if (low === "tr" || k === "練習") return "TR";
    if (low === "match" || k === "試合") return "match";
    if (low === "adhoc" || k === "単発") return "adhoc";
    if (k === "塾" || k === "私用" || k === "合宿" || k === "マリノス戦") return k;
    return k || "match";
  }
  function kindClass(kind) {
    var k = canonicalKind(kind);
    if (k === "adhoc") return "tl-kind-adhoc";
    if (k === "TR") return "tl-kind-tr";
    if (k === "塾") return "tl-kind-juku";
    if (k === "私用") return "tl-kind-private";
    if (k === "合宿") return "tl-kind-gasshuku";
    if (k === "マリノス戦") return "tl-kind-marinos";
    if (k === "日本代表戦") return "tl-kind-japan";
    return "tl-kind-match";
  }
  function mainSub(ev) {
    var league = String(ev.league_or_competition || "").trim();
    var title = String(ev.title || "").trim();
    if (!title && canonicalKind(ev.event_kind) === "TR") title = "練習";
    if (league) return league + " · " + title;
    return title;
  }
  function matchCardText(ev) {
    var card = String(ev.regalia_match_text || "").trim();
    if (card) return card;
    var opp = String(ev.opponent || "").trim();
    if (!opp) return "";
    return /^vs\s/i.test(opp) ? opp : ("vs " + opp);
  }
  function eventLeague(ev) {
    return String((ev && (ev.league_or_competition || ev.league)) || "").trim();
  }
  function leagueLabel(ev) {
    var lg = eventLeague(ev);
    if (!lg) return "";
    var title = String((ev && ev.title) || "").trim();
    var vs = matchOpponentName(ev);
    if (lg === title || lg === vs) return "";
    return lg;
  }
  function speakLeagueText(ev) {
    var lg = leagueLabel(ev);
    if (!lg) return "";
    return lg.replace(/U-(\d+)/gi, "U$1") + "です。";
  }
  function segClassForLabel(label, isPost) {
    var s = String(label || "");
    if (/出発/.test(s)) return "tl-block-seg--departure";
    if (/集合/.test(s)) return "tl-block-seg--assembly";
    if (isPost) return "tl-block-seg--postmark tl-block-seg--match-post1";
    return "tl-block-seg--match-pre1";
  }

  function stripNotes(s) {
    return String(s || "").replace(/（[^（）]*）/g, " ").replace(/\([^()]*\)/g, " ").replace(/\s+/g, " ").trim();
  }
  function parseCore(ev) {
    var s = String(ev.event_time || "").trim();
    s = s.replace(/(\d{1,2}\s*[:：]\s*[0-5]\d)\s*TR/gi, "$1");
    var ko = s.match(/([01]?\d|2[0-3])\s*[:：]\s*([0-5]\d)\s*k\s*[/／]\s*o/i);
    if (ko) {
      var ks = Number(ko[1]) * 60 + Number(ko[2]);
      return { start: ks, end: ks + 120 };
    }
    var stripped = stripNotes(s);
    var m = stripped.match(/([01]?\d|2[0-3])\s*[:：]\s*([0-5]\d)\s*[-–—〜~]\s*([01]?\d|2[0-3])\s*[:：]\s*([0-5]\d)/)
      || s.match(/([01]?\d|2[0-3])\s*[:：]\s*([0-5]\d)\s*[-–—〜~]\s*([01]?\d|2[0-3])\s*[:：]\s*([0-5]\d)/);
    if (m) {
      var st = Number(m[1]) * 60 + Number(m[2]);
      var en = Number(m[3]) * 60 + Number(m[4]);
      if (en <= st) en += 24 * 60;
      return { start: st, end: en };
    }
    var m2 = stripped.match(/([01]?\d|2[0-3])\s*[:：]\s*([0-5]\d)/);
    if (!m2) return null;
    var st2 = Number(m2[1]) * 60 + Number(m2[2]);
    return { start: st2, end: st2 + 120 };
  }

  function trimFreeformAuxLabel(raw) {
    var s = String(raw || "");
    s = s.replace(/（[^（）]*）/g, " ").replace(/\([^()]*\)/g, " ");
    s = s.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim();
    s = s.replace(/^[\s·・、,，/／\-–—〜~:：]+/, "");
    s = s.replace(/[\s·・、,，/／]+$/, "");
    if (!s || /^[-–—〜~:：]+$/.test(s) || /^(k\s*[/／]?\s*o|ko)$/i.test(s) || /^まで[）)]?$/.test(s)) return "";
    if (/^([01]?\d|2[0-3])[:：][0-5]\d$/.test(s)) return "";
    return s;
  }
  function labeledTimes(src) {
    var s = String(src || "");
    var out = [];
    var re = /([01]?\d|2[0-3])\s*[:：]\s*([0-5]\d)/g;
    var hits = [];
    var m;
    while ((m = re.exec(s))) {
      hits.push({ start: m.index, end: re.lastIndex, m: Number(m[1]) * 60 + Number(m[2]) });
    }
    var i;
    for (i = 0; i < hits.length; i++) {
      var cur = hits[i];
      var prevEnd = i > 0 ? hits[i - 1].end : 0;
      var nextStart = i + 1 < hits.length ? hits[i + 1].start : s.length;
      var after = trimFreeformAuxLabel(s.slice(cur.end, nextStart));
      var before = trimFreeformAuxLabel(s.slice(prevEnd, cur.start));
      if (before && before.indexOf(" ") >= 0) before = before.split(/\s+/).pop() || "";
      var label = after || before;
      if (label) out.push({ m: cur.m, label: label });
    }
    return out;
  }
  function allMins(src) {
    var s = String(src || "");
    var out = [];
    var re = /([01]?\d|2[0-3])\s*[:：]\s*([0-5]\d)/g;
    var m;
    while ((m = re.exec(s))) out.push(Number(m[1]) * 60 + Number(m[2]));
    return out;
  }
  function preSrc(ev) {
    return [ev.pre_event_coach, ev.pre_event_user, ev.parent_time].filter(Boolean).join(" · ") || String(ev.event_time || "");
  }
  function postSrc(ev) {
    return [ev.post_event_coach, ev.post_event_user].filter(Boolean).join(" · ");
  }
  // preSrc が pre_event_coach/pre_event_user/parent_time すべて空で event_time 自体に
  // フォールバックしているかどうか（displayRange() の allMins() 総当たり誤爆防止用）。
  function preSrcIsFallback(ev) {
    return !([ev.pre_event_coach, ev.pre_event_user, ev.parent_time].filter(Boolean).join(" · "));
  }
  // 保護者レーン判定用。親LIFFと同じ分割:
  // 左=コーチ+ユーザー前段（観戦出発以外）／右=parent_time + 観戦出発。
  // pre_event_user の「自宅出発」は選手側（送迎）なので左列。右列に出さない（2026-11-03修正）。
  function isSpectateLabel(label) {
    return /観戦/.test(String(label || ""));
  }
  function marksBefore(src, mainStart) {
    return labeledTimes(src).filter(function (x) { return x.m < mainStart; })
      .sort(function (a, b) { return a.m - b.m; });
  }
  function joinPlayerPreSrc(ev) {
    return [ev && ev.pre_event_coach, ev && ev.pre_event_user].filter(Boolean).join(" · ");
  }
  // 左列=選手（コーチ＋ユーザー前段。観戦出発は除外）
  function playerPreMarks(ev, mainStart) {
    return marksBefore(joinPlayerPreSrc(ev), mainStart)
      .filter(function (x) { return !isSpectateLabel(x.label); });
  }
  // 右列=保護者（parent_time + 観戦出発のみ）
  function parentPreMarks(ev, mainStart) {
    var out = [];
    var seen = {};
    function add(list) {
      (list || []).forEach(function (x) {
        var k = x.m + "\t" + x.label;
        if (seen[k]) return;
        seen[k] = 1;
        out.push(x);
      });
    }
    add(marksBefore(String((ev && ev.parent_time) || ""), mainStart));
    add(marksBefore(joinPlayerPreSrc(ev), mainStart)
      .filter(function (x) { return isSpectateLabel(x.label); }));
    out.sort(function (a, b) { return a.m - b.m; });
    return out;
  }
  function hasDualPre(ev, mainStart) {
    return parentPreMarks(ev, mainStart).length > 0;
  }
  function departMinFromMarks(marks) {
    var meet = null;
    (marks || []).forEach(function (x) {
      if (meet === null && /集合/.test(x.label)) meet = x.m;
    });
    var dep = null;
    (marks || []).forEach(function (x) {
      if (dep !== null || !/出発/.test(x.label)) return;
      if (meet === null || x.m <= meet) dep = x.m;
    });
    return dep;
  }
  function playerDepartMin(ev) {
    var core = parseCore(ev);
    var mainStart = core ? core.start : 24 * 60;
    return departMinFromMarks(playerPreMarks(ev, mainStart));
  }
  function parentDepartMin(ev) {
    var core = parseCore(ev);
    var mainStart = core ? core.start : 24 * 60;
    return departMinFromMarks(parentPreMarks(ev, mainStart));
  }
  function displayRange(ev) {
    var core = parseCore(ev);
    if (!core) return null;
    var start = core.start;
    var end = core.end;
    var pre = preSrc(ev);
    var post = postSrc(ev);
    labeledTimes(pre).forEach(function (x) { if (x.m < start) start = x.m; });
    // pre が専用フィールド欠落で event_time 自体にフォールバックしている場合、生HH:MM総当たり
    // 抽出にそのレンジ自身の終了時刻を混入させない（日またぎレンジで終了時刻の時計表記が開始
    // より小さい値になり、開始を大幅に繰り上げてしまうバグの対策。2026-11-12、日本代表戦 vs
    // パラグアイ「22:10-00:10」でタイムラインの帯がほぼ終日に伸びる形で発覚。親アプリ
    // REGALIA_schedule_management の docs/index.html・renderer/server.js の同一バグと同時修正）。
    if (!preSrcIsFallback(ev)) allMins(pre).forEach(function (t) { if (t < start) start = t; });
    labeledTimes(post).forEach(function (x) { if (x.m > end) end = x.m; });
    allMins(post).forEach(function (t) { if (t > end) end = t; });
    return { start: start, end: end, core: core };
  }

  // 親アプリで削除（display_status: off/removed）された予定は、完全に消えるまでは
  // 訂正線表示＋読み上げ「中止です」で残す（2026-09-20、ユーザー指示）。
  // 親アプリでさらに完全消去された予定はAPIレスポンスの配列自体から消えるため、
  // 特別な扱いは不要（自然に表示も読み上げもされない）。
  function isCancelledEv(ev) {
    var ds = String((ev && ev.display_status) || "").toLowerCase();
    return ds === "removed" || ds === "off";
  }
  // 拓実は試験期間中のため2026-11-10・11-11のU-13サッカー活動(定期練習等、本人が参加するもの)を
  // 不参加（ユーザー指示 2026-11-09）。このアプリ上でのみ非表示にし、親アプリ
  // (REGALIA_CHECK_MATCH / REGALIA_schedule_management)のデータは変更しない。
  // 11/13(金)は参加するため対象外。塾は活動ではないため対象外。
  // マリノス戦観戦は本人が参加する活動ではない（観戦イベント）ため対象外（2026-11-09、ユーザー指摘）。
  var TAKUMI_SKIP_U13_SOCCER_DATES = ["2026-11-10", "2026-11-11"];
  function isTakumiSkipU13SoccerEv(ev) {
    if (!ev) return false;
    if (TAKUMI_SKIP_U13_SOCCER_DATES.indexOf(eventIso(ev)) === -1) return false;
    var f = categoryFlags(ev.category || ev.category_code || "");
    if (!f.hasU13 || f.hasU14 || f.hasU15 || f.hasGk) return false;
    var k = canonicalKind(ev.kind || ev.event_kind);
    return k !== "塾" && k !== "マリノス戦";
  }
  function activeEvents(events) {
    return (events || []).filter(function (ev) { return !isTakumiSkipU13SoccerEv(ev); });
  }
  function pageShowAll() {
    return viewMode === "week" ? showAllWeek : showAllFocus;
  }
  function visibleEvents(events) {
    return activeEvents(events).filter(function (ev) {
      if (pageShowAll()) return true;
      return includesU13Ev(ev);
    });
  }

  function packLanes(list) {
    var placed = [];
    list.sort(function (a, b) { return a._ds - b._ds || a._de - b._de; });
    list.forEach(function (ev) {
      var lane = 0;
      while (true) {
        var hit = placed.some(function (p) {
          return p._lane === lane && p._ds < ev._de && ev._ds < p._de;
        });
        if (!hit) break;
        lane += 1;
      }
      ev._lane = lane;
      placed.push(ev);
    });
    // 横幅(_lanes)は「時間が連結している塊(cluster)」ごとに数える。
    // 日全体の最大レーン数で割ると、夜の飲み会(17:30-23:00)が冬期・国語と重なって2レーンに
    // なっただけで、重ならない朝の島田塾ブロックまで半幅になる（2026-12-28 12/28表示で発覚）。
    // 再発防止: scripts/test_pack_lanes.js（CI test-standings-speak.yml と同居）。
    var byStart = placed.slice().sort(function (a, b) { return a._ds - b._ds || a._de - b._de; });
    var cluster = [];
    var clusterEnd = -1;
    var flush = function () {
      var n = 1;
      cluster.forEach(function (ev) { if (ev._lane + 1 > n) n = ev._lane + 1; });
      cluster.forEach(function (ev) { ev._lanes = n; });
      cluster = [];
    };
    byStart.forEach(function (ev) {
      if (cluster.length && ev._ds >= clusterEnd) { flush(); clusterEnd = -1; }
      cluster.push(ev);
      if (ev._de > clusterEnd) clusterEnd = ev._de;
    });
    flush();
    return placed;
  }

  function hourTop(minFromMidnight, canvasH) {
    var m0 = tlHour0 * 60;
    var span = Math.max(60, (tlHour1 - tlHour0) * 60);
    var padTop = 4;
    var padBot = Math.max(24, Math.round(canvasH * 0.08));
    var usable = Math.max(1, canvasH - padTop - padBot);
    return padTop + ((minFromMidnight - m0) / span) * usable;
  }
  function setHourWindow(events, days, today) {
    var minM = 24 * 60;
    var maxM = 0;
    var daySet = {};
    (days || []).forEach(function (d) { daySet[dayKey(d)] = 1; });
    (events || []).forEach(function (ev) {
      if (days && days.length && !daySet[dayKey(ev.event_date)]) return;
      var rng = displayRange(ev);
      if (!rng) return;
      minM = Math.min(minM, rng.start);
      maxM = Math.max(maxM, rng.end);
    });
    if (today && daySet[dayKey(today)]) {
      var n = new Date();
      var nowM = n.getHours() * 60 + n.getMinutes();
      minM = Math.min(minM, nowM);
      maxM = Math.max(maxM, nowM + 20);
    }
    if (maxM <= minM) {
      tlHour0 = HOUR0;
      tlHour1 = 22;
      return;
    }
    tlHour0 = Math.max(HOUR0, Math.floor(minM / 60));
    tlHour1 = Math.min(HOUR1, Math.max(tlHour0 + 3, Math.ceil((maxM + 50) / 60)));
  }
  function wxIcoHtml(name, size) {
    var n = name || "cloud";
    var sun = '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="6.5" fill="#fbbf24"/><g stroke="#f59e0b" stroke-width="2" stroke-linecap="round" fill="none"><path d="M16 3.5v3.5M16 25v3.5M3.5 16h3.5M25 16h3.5M7 7l2.4 2.4M22.6 22.6L25 25M7 25l2.4-2.4M22.6 9.4L25 7"/></g></svg>';
    var cloud = '<svg viewBox="0 0 32 32"><path fill="#cbd5e1" d="M9.5 22.5h14.2a4.8 4.8 0 0 0 .2-9.6 6.6 6.6 0 0 0-12.7-1.8A4.7 4.7 0 0 0 9.5 22.5z"/></svg>';
    var rain = '<svg viewBox="0 0 32 32"><path fill="#94a3b8" d="M9.2 18.2h14a4.6 4.6 0 0 0 .2-9.2 6.3 6.3 0 0 0-12.2-1.7A4.5 4.5 0 0 0 9.2 18.2z"/><g stroke="#38bdf8" stroke-width="1.8" stroke-linecap="round"><path d="M12 21.2v3.2M16.2 21.6v3.6M20.4 21.2v3.2"/></g></svg>';
    var mid = '<svg viewBox="0 0 32 32"><path fill="#64748b" d="M9.2 17.4h14a4.6 4.6 0 0 0 .2-9.2 6.3 6.3 0 0 0-12.2-1.7A4.5 4.5 0 0 0 9.2 17.4z"/><g stroke="#60a5fa" stroke-width="2" stroke-linecap="round"><path d="M11.6 21v4M16 21.4v4.4M20.4 21v4"/></g></svg>';
    var heavy = '<svg viewBox="0 0 32 32"><path fill="#475569" d="M8.8 16.8h15a5 5 0 0 0 .2-9.8 6.6 6.6 0 0 0-13-1.8A4.8 4.8 0 0 0 8.8 16.8z"/><g stroke="#f87171" stroke-width="2" stroke-linecap="round"><path d="M11 20.6v5M15.2 21v5.4M19.4 20.6v5M23 21.2v4.6"/></g></svg>';
    var svg = n === "sun" ? sun : (n === "light" ? rain : (n === "mid" ? mid : (n === "heavy" ? heavy : cloud)));
    var wh = size ? ' style="width:' + size + 'px;height:' + size + 'px"' : "";
    return '<span class="wx-ico wx-ico-' + n + '"' + wh + '>' + svg + "</span>";
  }

  // 前段1列（選手 or 単一レーン）。時刻位置に合わせて flex 帯を積む。
  function buildPreColFlexHtml(marks, preTop, preBot) {
    var filt = (marks || []).filter(function (x) { return x.m < preBot; })
      .sort(function (a, b) { return a.m - b.m; });
    var h = "";
    var lead = filt.length ? Math.max(0, Math.min(filt[0].m, preBot) - preTop) : 0;
    if (lead > 0 && filt.length) {
      h += '<div class="tl-block-seg" style="flex:' + lead + ' 1 0;min-height:0;padding:0" aria-hidden="true"></div>';
    }
    var i;
    for (i = 0; i < filt.length; i++) {
      var t0 = Math.max(preTop, filt[i].m);
      var t1 = i + 1 < filt.length ? filt[i + 1].m : preBot;
      t1 = Math.min(preBot, t1);
      if (t1 <= t0) continue;
      h += '<div class="tl-block-seg ' + segClassForLabel(filt[i].label, false) +
        '" style="flex:' + Math.max(1, t1 - t0) + ' 1 0">' +
        esc(hm(filt[i].m) + filt[i].label) + "</div>";
    }
    if (!filt.length && preBot > preTop) {
      h += '<div class="tl-block-seg" style="flex:' + Math.max(1, preBot - preTop) +
        ' 1 0;min-height:0;padding:0" aria-hidden="true"></div>';
    }
    return h;
  }
  // 保護者列は絶対配置（親LIFFと同じ。flex丸めで選手列と時刻がずれるのを避ける）
  function buildParentPreColHtml(marks, preTop, preBot) {
    var filt = (marks || []).filter(function (x) { return x.m < preBot; })
      .sort(function (a, b) { return a.m - b.m; });
    if (!filt.length) return "";
    var total = Math.max(1, preBot - preTop);
    var h = "";
    var i;
    for (i = 0; i < filt.length; i++) {
      var t0 = Math.max(preTop, filt[i].m);
      var t1 = i + 1 < filt.length ? filt[i + 1].m : preBot;
      t1 = Math.min(preBot, t1);
      if (t1 <= t0) continue;
      var topPct = ((t0 - preTop) / total * 100).toFixed(2);
      var heightPct = ((t1 - t0) / total * 100).toFixed(2);
      h += '<div class="tl-block-seg ' + segClassForLabel(filt[i].label, false) +
        '" style="position:absolute;top:' + topPct + "%;height:" + heightPct +
        '%;left:0;right:0;min-height:0">' + esc(hm(filt[i].m) + filt[i].label) + "</div>";
    }
    return h;
  }
  function stackedInner(ev, clip, badgeHtml) {
    var core = ev._range.core;
    var dual = hasDualPre(ev, core.start);
    var preMarks = dual
      ? playerPreMarks(ev, core.start)
      : labeledTimes(preSrc(ev)).filter(function (x) { return x.m < core.start; })
        .sort(function (a, b) { return a.m - b.m; });
    if (!dual && !preMarks.length && ev._range.start < core.start) {
      preMarks = [{ m: ev._range.start, label: "集合" }];
    }
    var parentMarks = dual ? parentPreMarks(ev, core.start) : [];
    var postMarks = labeledTimes(postSrc(ev)).filter(function (x) { return x.m > core.end; })
      .sort(function (a, b) { return a.m - b.m; });
    if (!postMarks.length && ev._range.end > core.end) {
      postMarks = [{ m: ev._range.end, label: "解散" }];
    }
    var h = '<div class="tl-block-inner tl-block-inner--stack">';
    var preTop = Math.max(clip.ds, 0);
    var preBot = Math.min(core.start, clip.de);
    if (preBot > preTop) {
      var totalPre = Math.max(1, preBot - preTop);
      if (dual) {
        h += '<div class="tl-match-pre-dual" style="flex:' + totalPre + ' 1 0;min-height:0">';
        h += '<div class="tl-match-pre-col">' + buildPreColFlexHtml(preMarks, preTop, preBot) + "</div>";
        h += '<div class="tl-match-pre-col" style="position:relative">' +
          buildParentPreColHtml(parentMarks, preTop, preBot) + "</div>";
        h += "</div>";
      } else {
        var cursor = clip.ds;
        var i;
        for (i = 0; i < preMarks.length; i++) {
          var next = i + 1 < preMarks.length ? preMarks[i + 1].m : core.start;
          var a = Math.max(cursor, clip.ds);
          var b = Math.min(next, clip.de, core.start);
          if (b > a) {
            h += '<div class="tl-block-seg ' + segClassForLabel(preMarks[i].label, false) +
              '" style="flex:' + Math.max(1, b - a) + ' 1 0">' +
              esc(hm(preMarks[i].m) + preMarks[i].label) + "</div>";
          }
          cursor = Math.max(cursor, next);
        }
      }
    }
    var mainS = Math.max(clip.ds, core.start);
    var mainE = Math.min(clip.de, core.end);
    if (mainE > mainS) {
      // フットサル併合カードは対戦カードが複数行になるため、実時間の比例配分だけでは
      // 縦が足りず文字が欠ける（2026-09-21確認）。行数分だけ比例配分を底上げし、
      // さらに冗長な sub（併合時はタイトルが空でリーグ名のみ）を省略、対戦カード行は
      // 専用の小さいフォントにして省スペース化する。
      var isGroup = !!(ev.groupEvents && ev.groupEvents.length > 1);
      var mainWeight = Math.max(1, mainE - mainS);
      if (isGroup) mainWeight *= ev.groupEvents.length;
      var cardText = matchCardTextGroup(ev);
      h += '<div class="tl-block-seg tl-block-seg--main' + (badgeHtml ? " tl-block-seg--wx" : "") +
        '" style="flex:' + mainWeight + ' 1 0">' +
        (badgeHtml || "") +
        '<span class="tl-block-seg-time">' + esc(hm(core.start) + (core.end > core.start ? "-" + hm(core.end) : "")) + "</span>" +
        (isGroup ? "" : '<span class="tl-block-seg-sub">' + esc(mainSub(ev)) + "</span>") +
        (ev.venue ? '<span class="tl-block-seg-venue">' + esc(ev.venue) + "</span>" : "") +
        (cardText ? '<span class="tl-block-seg-regalia' + (isGroup ? " tl-block-seg-regalia--multi" : "") + '">' + esc(cardText) + "</span>" : "") +
        "</div>";
    }
    var pi;
    for (pi = 0; pi < postMarks.length; pi++) {
      var pa = pi === 0 ? core.end : postMarks[pi - 1].m;
      var pb = postMarks[pi].m;
      var qa = Math.max(pa, clip.ds);
      var qb = Math.min(pb, clip.de);
      if (qb > qa) {
        h += '<div class="tl-block-seg ' + segClassForLabel(postMarks[pi].label, true) +
          '" style="flex:' + Math.max(1, qb - qa) + ' 1 0">' +
          esc(hm(postMarks[pi].m) + postMarks[pi].label) + "</div>";
      }
    }
    h += "</div>";
    return h;
  }

  function renderTimeline(data) {
    var days = data.days || [];
    var today = data.today || todayStr();
    var events = visibleEvents(data.events);
    setHourWindow(events, days, today);
    var root = $("tl");
    var html = '<div class="hours" id="hours"><div class="hours-head"></div><div class="hours-plot" id="hours-plot"></div>' +
      '<div class="wx-lab" data-wx-lab="0"></div><div class="wx-lab" data-wx-lab="1"></div></div><div class="days">';
    var hol = {};
    (data.holiday_isos || []).forEach(function (x) { hol[x] = 1; });
    var i;
    for (i = 0; i < days.length; i++) {
      var d = parseLocalDate(days[i]);
      var cls = "day";
      if (days[i] === today) cls += " is-today";
      else if (days[i] < today) cls += " is-past";
      if (hol[days[i]]) cls += " is-hol";
      else if (d && d.getDay() === 6) cls += " is-sat";
      else if (d && d.getDay() === 0) cls += " is-sun";
      html += '<div class="' + cls + '" data-day="' + days[i] + '" data-col="' + i + '">';
      html += '<div class="day-head"><div class="dow">' + (d ? WD[d.getDay()] : "") + "</div>";
      html += '<div class="dom">' + (d ? d.getDate() + "日" : "") + "</div></div>";
      html += '<div class="day-body"><div class="wx-rails">' +
        '<div class="wx-rail" data-wx-row="0" data-col="' + i + '" data-day="' + days[i] + '"></div>' +
        '<div class="wx-rail" data-wx-row="1" data-col="' + i + '" data-day="' + days[i] + '"></div></div>';
      html += '<div class="canvas"></div></div>';
      html += "</div>";
    }
    html += "</div>";
    root.innerHTML = html;
    var daysEl = root.querySelector(".days");
    if (daysEl) {
      daysEl.style.gridTemplateColumns = "repeat(" + Math.max(1, days.length) + ", minmax(0, 1fr))";
    }

    var canvas0 = root.querySelector(".canvas");
    var canvasH = canvas0 ? canvas0.clientHeight : 500;
    var plot = $("hours-plot");
    var h;
    var labStep = (tlHour1 - tlHour0) > 10 ? 2 : 1;
    for (h = tlHour0; h <= tlHour1; h += labStep) {
      plot.innerHTML += '<div class="hour-lab" style="top:' + hourTop(h * 60, canvasH) + 'px">' + h + "</div>";
    }

    var canvases = root.querySelectorAll(".canvas");
    eventsByCol = [];
    for (i = 0; i < canvases.length; i++) {
      var cnv = canvases[i];
      var ch = cnv.clientHeight;
      var dayEl = cnv.closest ? cnv.closest(".day") : cnv.parentNode.parentNode;
      var dayIso = dayEl.getAttribute("data-day");
      var grids = "";
      var hh;
      var slotH = Math.max(10, hourTop((tlHour0 + 1) * 60, ch) - hourTop(tlHour0 * 60, ch));
      var weekMark = "";
      if (viewMode === "week" && document.documentElement.classList.contains("pc")) {
        weekMark = "font-size:" + Math.round(slotH * 0.92) + "px;";
      }
      for (hh = tlHour0; hh <= tlHour1; hh++) {
        grids += '<div class="hgrid" style="top:' + hourTop(hh * 60, ch) + 'px"></div>';
        grids += '<div class="tl-hour-mark" style="top:' + hourTop(hh * 60, ch) + "px;" + weekMark + '">' + hh + "</div>";
      }
      if (dayIso === today) {
        var now = new Date();
        var mins = now.getHours() * 60 + now.getMinutes();
        if (mins >= tlHour0 * 60 && mins <= tlHour1 * 60) {
          grids += '<div class="now" style="top:' + hourTop(mins, ch) + 'px"></div>';
        }
      }
      var dayEventsRaw = collapseFutsalTimelineCards(
        events.filter(function (ev) { return dayKey(ev.event_date) === dayIso; })
      );
      var dayEvents = dayEventsRaw.map(function (ev) {
        var rng = displayRange(ev);
        if (!rng) return null;
        var ds = Math.max(tlHour0 * 60, rng.start);
        var de = Math.min(tlHour1 * 60, rng.end);
        if (de <= ds) return null;
        ev._range = rng;
        ev._ds = ds;
        ev._de = de;
        return ev;
      }).filter(Boolean);
      packLanes(dayEvents);
      dayEvents.sort(function (a, b) {
        if (a._ds !== b._ds) return a._ds - b._ds;
        return (a._lane || 0) - (b._lane || 0);
      });
      eventsByCol[i] = dayEvents;
      var blocks = "";
      dayEvents.forEach(function (ev, ei) {
        var top = hourTop(ev._ds, ch);
        var rawH = hourTop(ev._de, ch) - top;
        var ht = Math.max(viewMode === "focus" ? 44 : 28, rawH);
        ht = Math.min(ht, Math.max(12, ch - top - 8));
        var w = 100 / ev._lanes;
        var left = ev._lane * w;
        var cls = "tl-block tl-block--stacked " + kindClass(ev.event_kind) + " tl-cat-" + categoryTier(ev.category_code);
        if (isCancelledEv(ev)) cls += " is-cancelled";
        if (ev._lanes > 1) cls += " tl-block--narrow";
        if (ht < 48) cls += " tl-block--short";
        blocks += '<div class="' + cls + '" data-col="' + i + '" data-idx="' + ei + '" data-eid="' + esc(ev.id || "") +
          '" style="top:' + top + "px;height:" + ht +
          "px;left:calc(" + left + "% + 2px);width:calc(" + w + "% - 4px)\">" +
          stackedInner(ev, { ds: ev._ds, de: ev._de }, rainBadgeHtml(ev)) + "</div>";
      });
      cnv.innerHTML = grids + blocks;
    }
    bindTlBlocks();
    clampTlFocus();
  }

  // 常時表示の今日タイムライン帯（TV/PCのみ。週TLの今日列と同寸・表示専用。2026-10-11）。
  // 時間窓(tlHour0/1)・eventsByColはメインTLと共有のグローバルなので、描画中だけ差し替えて必ず戻す。
  var stripStamp = "";
  // 固定枠の上10%: 出発表示（2026-10-11）。①平日6:00-8:00は「8時まであと○分」
  // ②それ以外は次のU13の試合・TRの「集合の前の出発」時刻。音声は今日のHLの冒頭で読む。
  function departEvents() {
    var seen = {};
    var out = [];
    function add(list) {
      (list || []).forEach(function (ev) {
        var k = (ev.id || "") + "|" + dayKey(ev.event_date) + "|" + (ev.event_time || "");
        if (seen[k]) return;
        seen[k] = 1;
        out.push(ev);
      });
    }
    [cacheWeekTl, cacheWeek, cacheFocus, lastData].forEach(function (c) {
      if (!c) return;
      add(c.events);
      if (c.briefing) add(c.briefing.nextWeekEvents);
    });
    return out;
  }
  // 固定枠の「次の出発」用。選手側があればそれ、無ければ保護者側（自宅出発だけユーザー欄のケース）。
  function departMinOf(ev) {
    var p = playerDepartMin(ev);
    if (p !== null) return p;
    return parentDepartMin(ev);
  }
  function nextDeparture() {
    var now = new Date();
    var nowIso = todayStr();
    var nowM = now.getHours() * 60 + now.getMinutes();
    var best = null;
    departEvents().forEach(function (ev) {
      var k = canonicalKind(ev.event_kind);
      if (k !== "TR" && k !== "match") return;
      if (!includesU13(ev.category_code) || isCancelledEv(ev)) return;
      var iso = dayKey(ev.event_date);
      if (!iso || iso < nowIso) return;
      var m = departMinOf(ev);
      if (m === null) return;
      if (iso === nowIso && m <= nowM) return;
      var parentM = parentDepartMin(ev);
      var playerM = playerDepartMin(ev);
      if (!best || iso < best.iso || (iso === best.iso && m < best.m)) {
        best = { iso: iso, m: m, ev: ev, playerM: playerM, parentM: parentM };
      }
    });
    return best;
  }
  function isWeekdayNonHoliday() {
    var t = todayStr();
    var dow = parseLocalDate(t).getDay();
    if (dow === 0 || dow === 6) return false;
    var src = stripSource();
    var hol = {};
    ((src && src.holiday_isos) || []).forEach(function (x) { hol[x] = 1; });
    return !hol[t];
  }
  // 平日6:00-8:00のカウントダウン残り分（対象外は -1）
  function schoolCountdownMin() {
    if (!isWeekdayNonHoliday()) return -1;
    var n = new Date();
    var m = n.getHours() * 60 + n.getMinutes();
    if (m < 6 * 60 || m >= 8 * 60) return -1;
    return 8 * 60 - m;
  }
  function departDayWord(iso) {
    var t = todayStr();
    if (iso === t) return "今日";
    if (iso === addDaysIso(t, 1)) return "明日";
    return takumiMdw(iso);
  }
  function departHtml() {
    var cd = schoolCountdownMin();
    if (cd >= 0) {
      return '<div class="ts-dep-sub">8時まで</div><div class="ts-dep-big">あと' + cd + '分</div>';
    }
    var nd = nextDeparture();
    if (!nd) return '<div class="ts-dep-sub">出発</div><div class="ts-dep-none">予定なし</div>';
    var ttl = mainSub(nd.ev) || kindLabel(nd.ev.event_kind);
    // 2レーン時は選手側のあとに保護者側を括弧で併記（例: 12:15出(13:20出)）
    var big = esc(hm(nd.m)) + "出";
    if (nd.playerM !== null && nd.parentM !== null && nd.playerM !== nd.parentM) {
      big = esc(hm(nd.playerM)) + "出(" + esc(hm(nd.parentM)) + "出)";
    }
    return '<div class="ts-dep-sub">' + esc(departDayWord(nd.iso)) + "の出発 · " + esc(ttl) + "</div>" +
      '<div class="ts-dep-big">' + big + "</div>";
  }
  function departSpeakText() {
    var out = "";
    var cd = schoolCountdownMin();
    if (cd >= 0) out += "8時まであと" + cd + "分です。";
    var nd = nextDeparture();
    if (!nd) return out;
    var day = departDayWord(nd.iso).replace(/^(\d+)\/(\d+)\(.*$/, "$1月$2日");
    if (nd.playerM !== null && nd.parentM !== null && nd.playerM !== nd.parentM) {
      out += day + "は" + speakClock(hm(nd.playerM)) + "出発です。保護者は" + speakClock(hm(nd.parentM)) + "出発です。";
    } else {
      out += day + "は" + speakClock(hm(nd.m)) + "出発です。";
    }
    return out;
  }
  function stripAvailable() { return !isRemote() && !isPhone(); }
  function stripSource() {
    var t = todayStr();
    var cands = [cacheFocus, cacheWeekTl, cacheWeek, lastData];
    var i;
    for (i = 0; i < cands.length; i++) {
      var c = cands[i];
      if (c && (c.days || []).indexOf(t) >= 0) return c;
    }
    return null;
  }
  function renderTodayStrip(force) {
    var el = $("today-strip");
    if (!el) return;
    if (!stripAvailable()) { el.hidden = true; return; }
    var data = stripSource();
    if (!data) return;
    var n = new Date();
    var stamp = todayStr() + " " + n.getHours() + ":" + n.getMinutes() + " " + (data.events || []).length + " " + (data.fetched_at || data.version || "") + " " + showAllWeek;
    if (!force && stamp === stripStamp && !el.hidden) return;
    var saved = { h0: tlHour0, h1: tlHour1, ebc: eventsByCol, vm: viewMode };
    try {
      var today = todayStr();
      var d = parseLocalDate(today);
      var events = activeEvents(data.events).filter(function (ev) {
        return showAllWeek || includesU13Ev(ev);
      });
      setHourWindow(events, [today], today);
      var hol = {};
      (data.holiday_isos || []).forEach(function (x) { hol[x] = 1; });
      var cls = "day is-today";
      if (hol[today]) cls += " is-hol";
      else if (d && d.getDay() === 6) cls += " is-sat";
      else if (d && d.getDay() === 0) cls += " is-sun";
      el.hidden = false;
      el.innerHTML = '<div class="ts-dep">' + departHtml() + '</div><div class="ts-body">' +
        '<div class="hours"><div class="hours-head"></div><div class="hours-plot ts-plot"></div></div>' +
        '<div class="days"><div class="' + cls + '" data-day="' + today + '">' +
        '<div class="day-head"><div class="dow">' + (d ? WD[d.getDay()] : "") + '</div><div class="dom">' + (d ? d.getDate() + "日" : "") + "</div></div>" +
        '<div class="day-body"><div class="wx-rails">' +
        '<div class="wx-rail ts-rail" data-wx-row="0" data-day="' + today + '"></div>' +
        '<div class="wx-rail ts-rail" data-wx-row="1" data-day="' + today + '"></div></div>' +
        '<div class="canvas"></div></div></div></div></div>';
      var cnv = el.querySelector(".canvas");
      var ch = cnv.clientHeight || 500;
      var plot = el.querySelector(".ts-plot");
      var h;
      var ph = "";
      var labStep = (tlHour1 - tlHour0) > 10 ? 2 : 1;
      for (h = tlHour0; h <= tlHour1; h += labStep) {
        ph += '<div class="hour-lab" style="top:' + hourTop(h * 60, ch) + 'px">' + h + "</div>";
      }
      plot.innerHTML = ph;
      var grids = "";
      var hh;
      for (hh = tlHour0; hh <= tlHour1; hh++) {
        grids += '<div class="hgrid" style="top:' + hourTop(hh * 60, ch) + 'px"></div>';
        grids += '<div class="tl-hour-mark" style="top:' + hourTop(hh * 60, ch) + 'px">' + hh + "</div>";
      }
      var mins = n.getHours() * 60 + n.getMinutes();
      if (mins >= tlHour0 * 60 && mins <= tlHour1 * 60) {
        grids += '<div class="now" style="top:' + hourTop(mins, ch) + 'px"></div>';
      }
      var dayEvents = collapseFutsalTimelineCards(
        events.filter(function (ev) { return dayKey(ev.event_date) === today; })
      ).map(function (ev) {
        var rng = displayRange(ev);
        if (!rng) return null;
        var ds = Math.max(tlHour0 * 60, rng.start);
        var de = Math.min(tlHour1 * 60, rng.end);
        if (de <= ds) return null;
        ev._range = rng;
        ev._ds = ds;
        ev._de = de;
        return ev;
      }).filter(Boolean);
      packLanes(dayEvents);
      dayEvents.sort(function (a, b) {
        if (a._ds !== b._ds) return a._ds - b._ds;
        return (a._lane || 0) - (b._lane || 0);
      });
      var blocks = "";
      dayEvents.forEach(function (ev) {
        var top = hourTop(ev._ds, ch);
        var ht = Math.max(28, hourTop(ev._de, ch) - top);
        ht = Math.min(ht, Math.max(12, ch - top - 8));
        var w = 100 / ev._lanes;
        var c = "tl-block tl-block--stacked " + kindClass(ev.event_kind) + " tl-cat-" + categoryTier(ev.category_code);
        if (isCancelledEv(ev)) c += " is-cancelled";
        if (ev._lanes > 1) c += " tl-block--narrow";
        if (ht < 48) c += " tl-block--short";
        blocks += '<div class="' + c + '" style="top:' + top + "px;height:" + ht +
          "px;left:calc(" + (ev._lane * w) + "% + 2px);width:calc(" + w + '% - 4px)">' +
          stackedInner(ev, { ds: ev._ds, de: ev._de }, rainBadgeHtml(ev)) + "</div>";
      });
      cnv.innerHTML = grids + blocks;
      fillRailsIn(el.querySelectorAll(".wx-rail"), { weather: data.weather, today: today }, false);
      stripStamp = stamp;
    } catch (e) {
      appLog({ event: "strip_error", msg: String(e && e.message || e) });
    } finally {
      tlHour0 = saved.h0;
      tlHour1 = saved.h1;
      eventsByCol = saved.ebc;
    }
  }
  function stripReserve() {
    var el = $("today-strip");
    return el && !el.hidden ? el.offsetWidth + 10 : 0;
  }

  function locShort(name) {
    var s = String(name || "");
    if (/新磯/.test(s)) return "新磯野";
    if (/藤が丘/.test(s) || /青葉/.test(s)) return "藤が丘";
    if (/麻溝/.test(s) || /相模/.test(s)) return "麻溝台";
    return s;
  }
  function locByRe(locs, re) {
    var i;
    for (i = 0; i < (locs || []).length; i++) {
      if (re.test((locs[i] && locs[i].name) || "")) return locs[i];
    }
    return null;
  }
  function locForWxRow(locs, row) {
    var re = row === 0 ? /藤が丘|青葉/ : /麻溝/;
    return locByRe(locs, re) || (locs && locs[row]) || {};
  }
  function kindLabel(kind) {
    var k = canonicalKind(kind);
    if (k === "TR") return "練習";
    if (k === "match") return "試合";
    if (k === "adhoc") return "単発";
    return k || "予定";
  }
  function dayHourSlots(slots) {
    return (slots || []).filter(function (s) {
      var h = Number(s.h);
      return h >= WX_H0 && h <= WX_H1;
    });
  }
  function daytimeRainSum(slots) {
    var t = 0;
    dayHourSlots(slots).forEach(function (s) { t += Number(s.rainMm) || 0; });
    return parseFloat(t.toFixed(1));
  }
  function peakHourlyMm(slots) {
    var peak = 0;
    dayHourSlots(slots).forEach(function (s) {
      var n = Number(s.rainMm) || 0;
      if (n > peak) peak = n;
    });
    return peak;
  }
  function daytimeSkyCode(w, hourly) {
    var max = 0;
    var n = 0;
    dayHourSlots(hourly).forEach(function (s) {
      var c = Number(s.code) || 0;
      if (c > max) max = c;
      n += 1;
    });
    if (n) return max;
    return Number(w && w.code) || 0;
  }
  var RAIN_MIN_MM = 0.5;
  var RAIN_TRACE_POP = 51;
  function rainKind(mm, prob) {
    var n = Number(mm) || 0;
    if (n >= 3) return "heavy";
    if (n >= 1) return "mid";
    if (n >= RAIN_MIN_MM) return "light";
    if (n > 0 && (Number(prob) || 0) >= RAIN_TRACE_POP) return "light";
    return "none";
  }
  function rainIsTrace(mm, prob) {
    var n = Number(mm) || 0;
    return n > 0 && n < RAIN_MIN_MM && rainKind(n, prob) === "none";
  }
  function worseRainKind(a, b) {
    var o = { none: 0, light: 1, mid: 2, heavy: 3 };
    return (o[a] || 0) >= (o[b] || 0) ? (a || "none") : b;
  }
  function rainKindForDay(w, hourly) {
    var day = dayHourSlots(hourly);
    if (day.length >= 8) {
      var kind = "none";
      day.forEach(function (s) {
        kind = worseRainKind(kind, rainKind(s.rainMm, s.rainProb));
      });
      return kind;
    }
    return rainKind(Number(w && w.rainMm) || 0, w && w.rainProb);
  }
  function rainVisual(w, hourly) {
    var useH = dayHourSlots(hourly).length >= 8;
    var kind = useH ? rainKindForDay(w, hourly) : rainKind(Number(w && w.rainMm) || 0, w && w.rainProb);
    var shown = useH ? daytimeRainSum(hourly) : (Number(w && w.rainMm) || 0);
    var code = useH ? daytimeSkyCode(w, hourly) : Number(w && w.code);
    var rawPeak = useH ? peakHourlyMm(hourly) : (Number(w && w.rainMm) || 0);
    var sky = (code >= 3 || rainIsTrace(rawPeak)) ? "cloud" : "sun";
    if (kind === "heavy") {
      return { kind: kind, ico: "heavy", tag: "大雨", mm: shown };
    }
    if (kind === "mid") {
      return { kind: kind, ico: "mid", tag: "雨", mm: shown };
    }
    if (kind === "light") {
      return { kind: kind, ico: "light", tag: "弱雨", mm: shown };
    }
    return { kind: kind, ico: sky, tag: "", mm: 0 };
  }

  function wxCellInner(w, hourly) {
    if (!w) return wxIcoHtml("cloud");
    var rv = rainVisual(w, hourly);
    return wxIcoHtml(rv.ico) +
      '<div class="wx-temp">' + w.tmax + '° <span>/ ' + w.tmin + "°</span></div>" +
      '<div class="wx-tag">' + (rv.tag ? esc(rv.tag) : "") + "</div>" +
      '<div class="wx-mm">' + (rv.kind !== "none" ? rv.mm + "mm" : "") + "</div>";
  }
  function wxCellClass(w, iso, today, hourly) {
    var cls = "wx-cell";
    if (iso === today) cls += " is-today";
    if (!w) return cls;
    var k = rainKindForDay(w, hourly);
    if (k === "light") cls += " rain-light";
    if (k === "mid") cls += " rain-mid";
    if (k === "heavy") cls += " rain-heavy";
    return cls;
  }
  function locHourly(loc, iso) {
    var key = dayKey(iso);
    var hourly = (loc && loc.hourly) || {};
    if (hourly[key] && hourly[key].length) return hourly[key];
    var k;
    for (k in hourly) {
      if (dayKey(k) === key && hourly[k] && hourly[k].length) return hourly[k];
    }
    return hourly[key] || [];
  }
  function slotHour(s) {
    var v = s && (s.h != null ? s.h : s.hour);
    return parseInt(v, 10);
  }
  function binHourly(slots, step) {
    var byH = {};
    (slots || []).forEach(function (s) { byH[slotHour(s)] = s; });
    var out = [];
    var h;
    for (h = WX_H0; h <= WX_H1; h += step) {
      var rain = 0, prob = 0, tempSum = 0, n = 0, code = 0;
      var i;
      for (i = 0; i < step; i++) {
        var s = byH[h + i];
        if (!s) continue;
        n += 1;
        rain += Number(s.rainMm) || 0;
        if ((s.rainProb || 0) > prob) prob = s.rainProb;
        tempSum += Number(s.temp) || 0;
        if ((s.rainMm || 0) > 0 || code === 0) code = s.code;
      }
      if (!n) continue;
      out.push({
        h: h,
        temp: Math.round(tempSum / n),
        code: code,
        rainMm: parseFloat(rain.toFixed(1)),
        rainProb: prob
      });
    }
    return out;
  }
  function pickHourly(slots) {
    var one = binHourly(slots, 1);
    if (one.length >= 12) return { step: 1, label: "1時間", items: one };
    var three = binHourly(slots, 3);
    if (three.length >= 4) return { step: 3, label: "3時間", items: three };
    return { step: 6, label: "6時間", items: binHourly(slots, 6) };
  }
  function slotHtml(s) {
    var rv = rainVisual({ rainMm: s.rainMm, code: s.code, rainProb: s.rainProb });
    var cls = "wx-slot";
    if (rv.kind === "light") cls += " rain-light";
    if (rv.kind === "mid") cls += " rain-mid";
    if (rv.kind === "heavy") cls += " rain-heavy";
    var mm = (Number(s.rainMm) || 0).toFixed(1);
    return '<div class="' + cls + '"><div class="hh">' + s.h + "時</div>" +
      wxIcoHtml(rv.ico, 24) +
      '<div class="tt">' + s.temp + "°</div>" +
      '<div class="mm">' + (rv.kind !== "none" ? mm + "mm" : "") + "</div>" +
      (rv.tag ? '<div class="tg">' + esc(rv.tag) + "</div>" : "") +
      "</div>";
  }

  function renderWeather(data) {
    var days = data.days || [];
    var today = data.today || todayStr();
    var locs = (data.weather && data.weather.locations) || [];
    var r;
    for (r = 0; r < 2; r++) {
      var lab = document.querySelector('.wx-lab[data-wx-lab="' + r + '"]');
      var named = locForWxRow(locs, r);
      if (lab) lab.textContent = named && named.name ? locShort(named.name) : "";
    }
    days.forEach(function (iso, col) {
      var r;
      for (r = 0; r < 2; r++) {
        var cell = document.querySelector('.wx-cell[data-col="' + col + '"][data-wx-row="' + r + '"]');
        if (!cell) continue;
        var loc = locForWxRow(locs, r);
        var byDate = {};
        (loc.days || []).forEach(function (d) { byDate[d.date] = d; });
        var hourly = locHourly(loc, iso);
        var w = byDate[iso];
        cell.className = wxCellClass(w, iso, today, hourly);
        cell.innerHTML = wxCellInner(w, hourly);
        cell.setAttribute("data-day", iso);
      }
    });
    bindWxCells();
    syncWxFocus();
    fillWxRails(data);
    if (wxDetailDate) openWxDetail(wxDetailDate);
  }

  function fillWxRails(data) {
    if (viewMode !== "focus" && viewMode !== "week") return;
    fillRailsIn(document.querySelectorAll("#tl .wx-rail"), data, true);
  }
  function fillRailsIn(rails, data, clickable) {
    var locs = (data.weather && data.weather.locations) || [];
    var today = data.today || todayStr();
    var nowH = new Date().getHours();
    var i;
    for (i = 0; i < rails.length; i++) {
      (function (rail) {
        var row = parseInt(rail.getAttribute("data-wx-row"), 10) || 0;
        var iso = rail.getAttribute("data-day");
        var loc = locForWxRow(locs, row);
        var byH = {};
        locHourly(loc, iso).forEach(function (s) { byH[slotHour(s)] = s; });
        var hgt = rail.clientHeight;
        var tag = locShort(loc && loc.name) || (row === 0 ? "藤が丘" : "麻溝台");
        var html = '<div class="wx-rail-tag">' + esc(tag) + "</div>";
        var h;
        var hEnd = Math.min(WX_H1, tlHour1 - 1);
        var hStart = Math.max(WX_H0, tlHour0);
        for (h = hStart; h <= hEnd; h++) {
          var s = byH[h];
          var top = hourTop(h * 60, hgt);
          var ht = Math.max(8, hourTop((h + 1) * 60, hgt) - top);
          var cls = "wx-hour";
          if (iso === today && h === nowH) cls += " is-now";
          var inner = "";
          if (s) {
            var rv = rainVisual({ rainMm: s.rainMm, code: s.code, rainProb: s.rainProb });
            if (rv.kind === "light") cls += " rain-light";
            if (rv.kind === "mid") cls += " rain-mid";
            if (rv.kind === "heavy") cls += " rain-heavy";
            inner = wxIcoHtml(rv.ico, 20) +
              '<div class="wx-ht">' + s.temp + "°</div>" +
              (rv.kind !== "none" ? '<div class="wx-hmm">' + (Number(s.rainMm) || 0).toFixed(1) + "</div>" : "");
          }
          html += '<div class="' + cls + '" style="top:' + top + "px;height:" + ht + 'px">' + inner + "</div>";
        }
        rail.innerHTML = html;
        if (!clickable) return;
        rail.onclick = function () {
          noteInput(true);
          wxCol = parseInt(this.getAttribute("data-col"), 10) || 0;
          wxRow = parseInt(this.getAttribute("data-wx-row"), 10) || 0;
          uiMode = "wx";
          closeEvDetail();
          syncFilterUi();
          syncWxFocus();
          openWxDetail(this.getAttribute("data-day"));
        };
      })(rails[i]);
    }
  }

  function wxgHiLoHtml(loc, iso, hourlySlots, asText) {
    var byDate = {};
    ((loc && loc.days) || []).forEach(function (d) {
      if (d && d.date) byDate[dayKey(d.date)] = d;
    });
    var w = byDate[dayKey(iso)];
    var hi = (w && w.tmax != null && w.tmax !== "") ? Number(w.tmax) : NaN;
    var lo = (w && w.tmin != null && w.tmin !== "") ? Number(w.tmin) : NaN;
    if (isNaN(hi) || isNaN(lo)) {
      var temps = [];
      (hourlySlots || []).forEach(function (s) {
        var t = Number(s && s.temp);
        if (!isNaN(t)) temps.push(t);
      });
      if (temps.length) {
        if (isNaN(hi)) hi = Math.max.apply(null, temps);
        if (isNaN(lo)) lo = Math.min.apply(null, temps);
      }
    }
    if (isNaN(hi) && isNaN(lo)) return "";
    if (asText) {
      return '<span class="wxg-day-t">' + (!isNaN(hi) ? "最高" + hi + "°" : "") +
        (!isNaN(lo) ? " 最低" + lo + "°" : "") + "</span>";
    }
    return '<div class="wxg-tt">' +
      (!isNaN(hi) ? '<span class="wxg-hi">' + hi + "°</span>" : "") +
      (!isNaN(lo) ? '<span class="wxg-lo">' + lo + "°</span>" : "") +
      "</div>";
  }

  function renderWxBoard(data) {
    var el = $("wx-board");
    if (!el || !data) return;
    var today = data.today || todayStr();
    if (isPhone() && pageKey === "wx") {
      var iso = today;
      if (phoneSlice === "tomo") iso = addDaysIso(today, 1);
      else if (phoneSlice === "asatte") iso = addDaysIso(today, 2);
      el.classList.add("phone-wx-pair");
      el.innerHTML = briefWxPanelHtml(iso);
      return;
    }
    el.classList.remove("phone-wx-pair");
    var allLocs = (data.weather && data.weather.locations) || [];
    var locs = [locForWxRow(allLocs, 0), locForWxRow(allLocs, 1)];
    var nowH = new Date().getHours();
    var daysWanted = wxDays();
    var cols = daysWanted.map(function (iso) {
      var d = parseLocalDate(iso);
      var dayWord = iso === today ? "今日 " : iso === addDaysIso(today, 1) ? "明日 " : iso === addDaysIso(today, 2) ? "明後日 " : "";
      var title = d
        ? (dayWord + (d.getMonth() + 1) + "/" + d.getDate() + "（" + WD[d.getDay()] + "）")
        : iso;
      var locRows = locs.map(function (loc) {
        var byH = {};
        var hourlyList = binHourly(locHourly(loc, iso), 1);
        hourlyList.forEach(function (s) { byH[s.h] = s; });
        var dayT = wxgHiLoHtml(loc, iso, hourlyList, true);
        var hours = "";
        var h;
        for (h = WX_H0; h <= WX_H1; h++) {
          var s = byH[h];
          var cls = "wxg-h";
          if (iso === today && h === nowH) cls += " is-now";
          if (!s) {
            hours += '<div class="' + cls + '"><div class="wxg-hh">' + h + "</div></div>";
            continue;
          }
          var rv = rainVisual({ rainMm: s.rainMm, code: s.code, rainProb: s.rainProb });
          if (rv.kind === "light") cls += " rain-light";
          if (rv.kind === "mid") cls += " rain-mid";
          if (rv.kind === "heavy") cls += " rain-heavy";
          var mm = Number(s.rainMm) || 0;
          var showRain = rv.kind !== "none";
          hours += '<div class="' + cls + '"><div class="wxg-hh">' + h + "</div>" +
            '<div class="wxg-meta">' + wxIcoHtml(rv.ico, 0) +
            '<div class="wxg-tt"><span class="wxg-hi">' + s.temp + "°</span></div></div>" +
            '<div class="wxg-mm">' + (showRain ? mm.toFixed(1) : "") + "</div></div>";
        }
        return '<div class="wxg-loc"><div class="wxg-loc-name">' + esc(locShort(loc.name)) + dayT +
          '</div><div class="wxg-hours">' + hours + "</div></div>";
      }).join("");
      return '<div class="wxg-day' + (iso === today ? " is-today" : "") + '"><div class="wxg-day-head">' +
        esc(title) + "</div>" + locRows + "</div>";
    }).join("");
    el.innerHTML = '<div class="wxg-head"><div>' + esc(phoneRangeTitle() || "天気(3日)　1時間ごと") + "</div>" +
      '<div class="wxg-legend"><span class="rain-light">弱雨</span><span class="rain-mid">雨</span><span class="rain-heavy">大雨</span></div></div>' +
      '<div class="wxg-cols">' + cols + "</div>";
    requestAnimationFrame(function () {
      requestAnimationFrame(fitWxMmNums);
    });
  }

  function fitWxMmNums(tryN) {
    var root = $("wx-board");
    if (!root || root.hidden) return;
    var nums = root.querySelectorAll(".wxg-mm");
    if (!nums.length) return;
    var probe = document.createElement("span");
    var cs0 = window.getComputedStyle(nums[0]);
    probe.style.cssText = "position:absolute;left:-9999px;top:0;visibility:hidden;white-space:nowrap;font-weight:" +
      cs0.fontWeight + ";font-family:" + cs0.fontFamily + ";letter-spacing:" + cs0.letterSpacing +
      ";font-variant-numeric:tabular-nums;line-height:0.9";
    document.body.appendChild(probe);
    var i;
    var sized = false;
    for (i = 0; i < nums.length; i++) {
      var el = nums[i];
      var t = String(el.textContent || "").replace(/\s/g, "");
      if (!t) continue;
      var w = el.clientWidth;
      var h = el.clientHeight;
      if (w < 4 || h < 4) continue;
      sized = true;
      var lo = 8;
      var hi = Math.max(8, Math.min(36, Math.floor(h * 0.78)));
      var best = 8;
      probe.textContent = t;
      while (lo <= hi) {
        var mid = (lo + hi) >> 1;
        probe.style.fontSize = mid + "px";
        if (probe.offsetWidth <= w && probe.offsetHeight <= h) {
          best = mid;
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
      el.style.fontSize = best + "px";
    }
    document.body.removeChild(probe);
    if (!sized && (tryN || 0) < 8) {
      requestAnimationFrame(function () { fitWxMmNums((tryN || 0) + 1); });
    }
  }

  function bindWxCells() {
    var cells = document.querySelectorAll(".wx-cell");
    var i;
    for (i = 0; i < cells.length; i++) {
      cells[i].onclick = function () {
        wxCol = parseInt(this.getAttribute("data-col"), 10) || 0;
        wxRow = parseInt(this.getAttribute("data-wx-row"), 10) || 0;
        uiMode = "wx";
        noteInput(true);
        closeEvDetail();
        syncFilterUi();
        syncWxFocus();
        openWxDetail(this.getAttribute("data-day"));
      };
    }
  }

  function syncWxFocus() {
    var cells = document.querySelectorAll(".wx-cell, .wx-rail");
    var i;
    for (i = 0; i < cells.length; i++) {
      var col = parseInt(cells[i].getAttribute("data-col"), 10);
      var row = parseInt(cells[i].getAttribute("data-wx-row"), 10);
      if (!kioskOn && uiMode === "wx" && !wxDetailDate && !evDetailOpen && col === wxCol && row === wxRow) {
        cells[i].classList.add("nav");
      } else {
        cells[i].classList.remove("nav");
      }
    }
  }
  function syncWeekKeys() {
    var keys = document.querySelector(".week-keys");
    if (keys) {
      if (fetchLock) keys.classList.add("busy");
      else keys.classList.remove("busy");
    }
    var focus = viewMode === "focus";
    var todayOn = focus ? (focusDayOffset === 0) : (weekOffset === 0);
    if ($("wk-today")) {
      $("wk-today").textContent = "青 今日";
      $("wk-today").className = "wk wk-b" + (todayOn ? " on" : "") + (weekBusyWhich === "today" ? " wait" : "");
    }
    if ($("wk-prev")) {
      $("wk-prev").textContent = focus ? "緑 −2日" : "緑 −7日";
      $("wk-prev").className = "wk wk-g" + (weekBusyWhich === "prev" ? " wait" : "");
    }
    if ($("wk-next")) {
      $("wk-next").textContent = focus ? "黄 ＋2日" : "黄 ＋7日";
      $("wk-next").className = "wk wk-y" + (weekBusyWhich === "next" ? " wait" : "");
    }
  }
  function weekLabel(off) {
    if (!off) return "今日から7日";
    return (off > 0 ? "+" : "") + (off * 7) + "日";
  }
  function setWeekBusy(on, which) {
    weekBusyWhich = on ? (which || "") : "";
    var tl = $("tl");
    if (tl) {
      if (on) tl.classList.add("busy");
      else tl.classList.remove("busy");
    }
    syncWeekKeys();
  }
  function syncCursor() {
    syncWxFocus();
    syncWeekKeys();
    var blocks = document.querySelectorAll(".tl-block[data-col]");
    var i;
    for (i = 0; i < blocks.length; i++) {
      var col = parseInt(blocks[i].getAttribute("data-col"), 10);
      var idx = parseInt(blocks[i].getAttribute("data-idx"), 10);
      if (!kioskOn && uiMode === "event" && !evDetailOpen && col === tlCol && idx === tlIdx) {
        blocks[i].classList.add("nav");
      } else {
        blocks[i].classList.remove("nav");
      }
    }
  }
  function colCount() {
    return ((lastData && lastData.days) || []).length;
  }
  function colEvents(col) {
    return eventsByCol[col] || [];
  }
  function clampTlFocus() {
    var n = colCount();
    if (n <= 0) return;
    tlCol = Math.max(0, Math.min(n - 1, tlCol));
    var list = colEvents(tlCol);
    if (!list.length) {
      var c;
      for (c = 0; c < n; c++) {
        if (colEvents(c).length) { tlCol = c; list = colEvents(c); break; }
      }
    }
    if (!list.length) tlIdx = 0;
    else tlIdx = Math.max(0, Math.min(list.length - 1, tlIdx));
  }
  function currentEvent() {
    return colEvents(tlCol)[tlIdx] || null;
  }
  function bindTlBlocks() {
    var blocks = document.querySelectorAll(".tl-block[data-col]");
    var i;
    for (i = 0; i < blocks.length; i++) {
      blocks[i].onclick = function () {
        noteInput(true);
        closeWxDetail();
        tlCol = parseInt(this.getAttribute("data-col"), 10) || 0;
        tlIdx = parseInt(this.getAttribute("data-idx"), 10) || 0;
        uiMode = "event";
        syncFilterUi();
        openEvDetail();
      };
    }
  }
  function evRow(k, v) {
    if (!String(v || "").trim()) return "";
    return '<div class="ev-row"><div class="ev-k">' + esc(k) + '</div><div class="ev-v">' + esc(v) + "</div></div>";
  }
  function openEvDetail() {
    var ev = currentEvent();
    var el = $("ev-detail");
    if (!ev || !el) return;
    evDetailOpen = true;
    var d = parseLocalDate(ev.event_date);
    var dateStr = d ? (d.getFullYear() + "/" + (d.getMonth() + 1) + "/" + d.getDate() + "（" + WD[d.getDay()] + "）") : ev.event_date;
    var rng = ev._range || displayRange(ev);
    var timeStr = ev.event_time || (rng && rng.core ? hm(rng.core.start) + (rng.core.end > rng.core.start ? "-" + hm(rng.core.end) : "") : "");
    el.hidden = false;
    el.innerHTML = '<div class="ev-sheet"><h2>' + esc(mainSub(ev) || kindLabel(ev.event_kind)) + "</h2>" +
      '<div class="hint">戻るで閉じる</div>' +
      evRow("日付", dateStr) +
      evRow("種別", kindLabel(ev.event_kind)) +
      evRow("カテゴリ", ev.category_code) +
      evRow("時間", timeStr) +
      evRow("会場", ev.venue) +
      evRow("対戦", matchCardText(ev) || ev.opponent) +
      evRow("大会", ev.league_or_competition) +
      evRow("集合・出発", [ev.pre_event_coach, ev.pre_event_user].filter(Boolean).join(" · ")) +
      evRow("解散", [ev.post_event_coach, ev.post_event_user].filter(Boolean).join(" · ")) +
      evRow("メモ", ev.notes) +
      "</div>";
    syncCursor();
  }
  function closeEvDetail() {
    evDetailOpen = false;
    var el = $("ev-detail");
    if (el) { el.hidden = true; el.innerHTML = ""; }
    syncCursor();
  }
  function moveToCol(col, preferStart) {
    var n = colCount();
    if (n <= 0) return;
    tlCol = Math.max(0, Math.min(n - 1, col));
    wxCol = tlCol;
    var list = colEvents(tlCol);
    if (!list.length) {
      uiMode = "wx";
      wxRow = 0;
      return;
    }
    uiMode = "event";
    var best = 0;
    var i;
    var diff = 1e9;
    for (i = 0; i < list.length; i++) {
      var d = Math.abs((list[i]._ds || 0) - (preferStart || 0));
      if (d < diff) { diff = d; best = i; }
    }
    tlIdx = best;
  }

  function openWxDetail(iso) {
    if (!lastData || !iso) return;
    wxDetailDate = iso;
    var d = parseLocalDate(iso);
    var locs = (lastData.weather && lastData.weather.locations) || [];
    var packs = locs.map(function (loc) { return pickHourly(locHourly(loc, iso)); });
    var step = 6;
    var label = "6時間";
    if (packs[0] && packs[0].step === 1 && packs[1] && packs[1].step === 1) {
      step = 1; label = "1時間";
    } else if ((packs[0] && packs[0].step <= 3) || (packs[1] && packs[1].step <= 3)) {
      step = 3; label = "3時間";
    }
    var el = $("wx-detail");
    if (!el) return;
    var rows = locs.map(function (loc, idx) {
      var items = binHourly(locHourly(loc, iso), step);
      return '<div class="wx-detail-row"><div class="wx-detail-name">' + esc(locShort(loc.name)) +
        '</div><div class="wx-detail-slots">' + items.map(slotHtml).join("") + "</div></div>";
    }).join("");
    el.hidden = false;
    el.innerHTML = '<div class="wx-detail-head">' +
      (d ? (d.getMonth() + 1) + "/" + d.getDate() + "（" + WD[d.getDay()] + "）" : iso) +
      "　" + label + "予報<span>戻るで閉じる</span></div>" + rows;
    syncWxFocus();
  }

  function closeWxDetail() {
    wxDetailDate = null;
    var el = $("wx-detail");
    if (el) { el.hidden = true; el.innerHTML = ""; }
    syncWxFocus();
  }

  // ヘッダーのページボタンを常に1段に収める。ボタンが増えても（やること・学習アプリ等）縮めて収める
  var hdrFitQueued = false;
  function fitHdrView() {
    var hv = document.querySelector(".hdr-view");
    if (!hv) return;
    hv.classList.remove("wrap");
    var fs = 13;
    var pad = 8;
    hv.style.setProperty("--hv-fs", fs + "px");
    hv.style.setProperty("--hv-pad", pad + "px");
    while (hv.scrollWidth > hv.clientWidth + 1 && fs > 9) {
      fs -= 0.5;
      pad = Math.max(3, pad - 0.5);
      hv.style.setProperty("--hv-fs", fs + "px");
      hv.style.setProperty("--hv-pad", pad + "px");
    }
    if (hv.scrollWidth > hv.clientWidth + 1) hv.classList.add("wrap");
  }
  function queueFitHdr() {
    if (hdrFitQueued) return;
    hdrFitQueued = true;
    requestAnimationFrame(function () { hdrFitQueued = false; fitHdrView(); });
  }
  window.addEventListener("resize", queueFitHdr);

  function syncFilterUi() {
    rebuildPageLists();
    queueFitHdr();
    $("btn-u13").className = (pageShowAll() ? "" : "on") + (uiMode === "filter" && filterSel === 0 ? " nav" : "");
    $("btn-all").className = (pageShowAll() ? "on" : "") + (uiMode === "filter" && filterSel === 1 ? " nav" : "");
    var i;
    for (i = 0; i < PAGE_KEYS.length; i++) {
      var btn = $(PAGE_BTNS[i]);
      if (!btn) continue;
      btn.className = (pageKey === PAGE_KEYS[i] ? "on" : "") + (uiMode === "filter" && filterSel === i + 2 ? " nav" : "");
    }
    var nwb = $("btn-next-week-head");
    if (nwb && nwb.hidden) nwb.className = "";
    var sb = $("btn-study");
    if (sb && sb.hidden) sb.className = "";
    syncPageSel();
    syncTransitAlert();
  }

  function apply(data) {
    if (!data) return;
    data.events = activeEvents(data.events);
    if (data.briefing && data.briefing.nextWeekEvents) {
      data.briefing.nextWeekEvents = activeEvents(data.briefing.nextWeekEvents);
    }
    var src = data;
    if (pageKey === "wx") data = clipDashboard(src, wxDays());
    else if (pageKey === "focus") data = clipDashboard(src, focusDays());
    lastData = data;
    if (weekCacheOk(src)) cacheWeek = src;
    else if ((src.days || []).length) {
      var prevN = (cacheFocus && cacheFocus.days && cacheFocus.days.length) || 0;
      if ((src.days || []).length >= prevN) cacheFocus = src;
    }
    var from = data.from || "";
    var to = data.to || "";
    var vis = visibleEvents(data.events);
    if (pageKey === "wx") $("range-line").textContent = phoneRangeTitle() || "天気(3日)　1時間ごと";
    else if (isBriefPage(pageKey)) $("range-line").textContent = phoneRangeTitle() || briefRangeLine();
    else if (isWeekHeadPage(pageKey)) $("range-line").textContent = phoneRangeTitle() || (weekHeadWord() + "のHL");
    else if (isStudyPage(pageKey)) $("range-line").textContent = studyRangeLine();
    else $("range-line").textContent = phoneRangeTitle() || (viewMode === "focus"
      ? ("予定(2日)  " + fmtMd(from) + " – " + fmtMd(to))
      : (weekLabel(weekOffset) + "  " + fmtMd(from) + " – " + fmtMd(to)));
    syncBodyClass();
    if (!kioskOn) setPanelVisibility();
    var viewData = phoneViewData(data);
    renderTimeline(viewData);
    renderWeather(viewData);
    if (pageKey === "wx") renderWxBoard(viewMode === "focus" ? data : (cacheFocus || data));
    requestAnimationFrame(function () {
      if (pageKey === "focus" || pageKey === "week") {
        fillWxRails(viewData);
        requestAnimationFrame(function () { fillWxRails(viewData); });
      }
    });
    if (!apply._focused && !kioskOn) {
      apply._focused = true;
      var di = (data.days || []).indexOf(data.today);
      if (di < 0) di = 0;
      tlCol = di;
      wxCol = di;
      tlIdx = 0;
      uiMode = colEvents(tlCol).length ? "event" : "wx";
      clampTlFocus();
    }
    syncBodyClass();
    syncFilterUi();
    syncCursor();
    $("status").textContent = vis.length + " / " + (data.count || 0) + " 件 · " + (data.version || "");
    if (phoneWantSpeak && !kioskOn) enterKiosk();
    renderTodayStrip(true);
    requestAnimationFrame(function () { renderTodayStrip(true); });
  }

  window.DashDone = function (id, err, payload) {
    var cb = pending[id];
    delete pending[id];
    if (!cb) return;
    if (err) cb(err, null);
    else cb(null, payload);
  };

  // ネイティブ/ブリッジの応答が来ない（HTML混入でJS評価が失敗、スレッド詰まり等）と
  // コールバックもロックも永久に残り「更新されない」状態になるため、必ずタイムアウトさせる。
  // 遅れて届いた応答は pending から消してあるので DashDone 側で無視される。
  function requestDashboard(off, cb) {
    cbSeq += 1;
    var id = cbSeq;
    var timer = setTimeout(function () {
      if (!pending[id]) return;
      delete pending[id];
      appLog({ event: "dash_req_timeout", off: off, ms: DASH_REQ_TIMEOUT_MS });
      cb("timeout", null);
    }, DASH_REQ_TIMEOUT_MS);
    pending[id] = function (err, payload) {
      clearTimeout(timer);
      cb(err, payload);
    };
    try {
      SonyBridge.fetchDashboard(off, id);
    } catch (e) {
      clearTimeout(timer);
      delete pending[id];
      cb(String((e && e.message) || e), null);
    }
  }
  function fmtHm(ms) {
    var d = new Date(ms);
    return pad(d.getHours()) + ":" + pad(d.getMinutes());
  }
  // 失敗したら5分待たず短い間隔で取り直す（30秒→1分→2分→…最大5分）。成功で解除。
  function scheduleLoadRetry() {
    if (loadRetryTimer) return;
    loadFailCount += 1;
    var wait = Math.min(300, 30 * Math.pow(2, Math.min(loadFailCount - 1, 4))) * 1000;
    appLog({ event: "load_retry_scheduled", fails: loadFailCount, waitMs: wait });
    loadRetryTimer = setTimeout(function () {
      loadRetryTimer = 0;
      load();
    }, wait);
  }
  function friendlyFetchErr(err) {
    var s = String(err || "empty");
    if (/unresolved|UnknownHost|getaddrinfo|Unable to resolve|No address associated|ERR_NAME_NOT_RESOLVED/i.test(s)) {
      return "接続できません";
    }
    return s.length > 80 ? s.slice(0, 80) : s;
  }
  function focusViewData(src) {
    if (!src) return null;
    var wanted = focusDays();
    var days = src.days || [];
    if (days.length === wanted.length && wanted.every(function (iso, i) { return days[i] === iso; })) return src;
    return clipDashboard(src, wanted);
  }
  function wxViewData(src) {
    if (!src) return null;
    var wanted = wxDays();
    var days = src.days || [];
    if (days.length === wanted.length && wanted.every(function (iso, i) { return days[i] === iso; })) return src;
    return clipDashboard(src, wanted);
  }
  function clipDashboard(data, wanted) {
    var daySet = {};
    wanted.forEach(function (d) { daySet[d] = 1; });
    var events = activeEvents(data.events).filter(function (e) {
      return daySet[String(e.event_date || "").slice(0, 10)];
    });
    var weather = { locations: [] };
    ((data.weather && data.weather.locations) || []).forEach(function (loc) {
      var days = (loc.days || []).filter(function (d) { return daySet[d.date]; });
      var hourly = {};
      Object.keys(loc.hourly || {}).forEach(function (k) {
        var dk = String(k).slice(0, 10);
        if (daySet[dk]) hourly[dk] = loc.hourly[k];
      });
      wanted.forEach(function (iso) {
        if (!hourly[iso] && loc.hourly && loc.hourly[iso]) hourly[iso] = loc.hourly[iso];
      });
      weather.locations.push({ name: loc.name, lat: loc.lat, lon: loc.lon, days: days, hourly: hourly, query: loc.query });
    });
    weather.venues = ((data.weather && data.weather.venues) || []).map(function (loc) {
      var days = (loc.days || []).filter(function (d) { return daySet[d.date]; });
      var hourly = {};
      Object.keys(loc.hourly || {}).forEach(function (k) {
        var dk = String(k).slice(0, 10);
        if (daySet[dk]) hourly[dk] = loc.hourly[k];
      });
      wanted.forEach(function (iso) {
        if (!hourly[iso] && loc.hourly && loc.hourly[iso]) hourly[iso] = loc.hourly[iso];
      });
      return {
        name: loc.name, lat: loc.lat, lon: loc.lon, days: days, hourly: hourly,
        query: loc.query, url: loc.url, error: loc.error
      };
    });
    return {
      ok: true,
      version: data.version,
      today: data.today || todayStr(),
      from: wanted[0],
      to: wanted[wanted.length - 1],
      days: wanted,
      events: events,
      count: events.length,
      weather: weather,
      holiday_isos: (data.holiday_isos || []).filter(function (x) { return daySet[x]; }),
      week_offset: data.week_offset || 0,
      briefing: data.briefing,
      transit: data.transit
    };
  }
  function mergeDash(a, b) {
    var ids = {};
    var events = [];
    (a.events || []).concat((b && b.events) || []).forEach(function (e) {
      var id = e.id || (e.event_date + "|" + e.title + "|" + e.event_time);
      if (ids[id]) return;
      ids[id] = 1;
      events.push(e);
    });
    var locs = [];
    var locIdx = {};
    function addLocs(data) {
      ((data && data.weather && data.weather.locations) || []).forEach(function (loc) {
        var k = loc.name;
        if (locIdx[k] == null) {
          locIdx[k] = locs.length;
          locs.push({ name: loc.name, lat: loc.lat, lon: loc.lon, days: [], hourly: {}, query: loc.query });
        }
        var slot = locs[locIdx[k]];
        (loc.days || []).forEach(function (d) { slot.days.push(d); });
        Object.keys(loc.hourly || {}).forEach(function (iso) { slot.hourly[iso] = loc.hourly[iso]; });
      });
    }
    addLocs(a);
    addLocs(b);
    var venues = [];
    var venueIdx = {};
    function addVenues(data) {
      ((data && data.weather && data.weather.venues) || []).forEach(function (loc) {
        var k = loc.name;
        if (venueIdx[k] == null) {
          venueIdx[k] = venues.length;
          venues.push({ name: loc.name, lat: loc.lat, lon: loc.lon, days: [], hourly: {}, error: loc.error, query: loc.query, url: loc.url });
        }
        var slot = venues[venueIdx[k]];
        if (!slot.query && loc.query) slot.query = loc.query;
        if (!slot.url && loc.url) slot.url = loc.url;
        (loc.days || []).forEach(function (d) { slot.days.push(d); });
        Object.keys(loc.hourly || {}).forEach(function (iso) { slot.hourly[iso] = loc.hourly[iso]; });
      });
    }
    addVenues(a);
    addVenues(b);
    return {
      version: (a && a.version) || (b && b.version),
      today: (a && a.today) || (b && b.today),
      events: events,
      weather: { locations: locs, venues: venues },
      holiday_isos: ((a && a.holiday_isos) || []).concat((b && b.holiday_isos) || []),
      briefing: (a && a.briefing) || (b && b.briefing),
      transit: (a && a.transit) || (b && b.transit)
    };
  }
  function finishLoad(err, data, done, kind) {
    fetchLock = false;
    setWeekBusy(false);
    if (data && data.error && !(data.days && data.days.length)) {
      err = err || data.error;
      data = null;
    }
    if (err && data && data.days && data.days.length) {
      appLog({ event: "load_partial", kind: kind || "", err: String(err), days: data.days.length });
      err = null;
    }
    if (err || !data) {
      $("status").textContent = "取得失敗: " + friendlyFetchErr(err || "empty") +
        (lastLoadOkAt ? "（最終取得 " + fmtHm(lastLoadOkAt) + "）" : "");
      toast("予定を取得できません");
      scheduleLoadRetry();
      if (done) done(err || new Error("empty"));
      return;
    }
    if (data.error) {
      $("status").textContent = friendlyFetchErr(data.error);
      toast(friendlyFetchErr(data.error));
      scheduleLoadRetry();
      if (done) done(new Error(data.error));
      return;
    }
    loadFailCount = 0;
    lastLoadOkAt = Date.now();
    if (loadRetryTimer) { clearTimeout(loadRetryTimer); loadRetryTimer = 0; }
    kind = kind || ((data.days && data.days.length >= 7) ? "week" : "focus");
    if (kind !== "weekTl") {
      if (data.briefing && (parseInt(data.week_offset, 10) || 0) === 0) homeBriefing = data.briefing;
      if (data.transit && (parseInt(data.week_offset, 10) || 0) === 0) homeTransit = data.transit;
    }
    if (kind === "week") cacheWeek = data;
    else if (kind === "weekTl") cacheWeekTl = data;
    else cacheFocus = data;
    var applyIt = (kind === "weekTl" && viewMode === "week" && pageKey === "week")
      || (kind === "week" && viewMode === "week" && pageKey === "week")
      || (kind === "focus" && (pageKey === "focus" || pageKey === "wx"));
    if (isBriefPage(pageKey) || isWeekHeadPage(pageKey)) applyIt = false;
    if (applyIt) {
      apply(data);
    }
    if (isBriefPage(pageKey)) renderBriefing();
    if (isWeekHeadPage(pageKey)) renderWeekHeadline();
    if (isStudyPage(pageKey)) renderStudy();
    if (isPhone()) refreshKioskQueue();
    if (done) done(null);
  }

  function load(done) {
    if (!window.SonyBridge || !SonyBridge.fetchDashboard) {
      $("status").textContent = "PC プレビュー（TV の GAS 接続なし）";
      if (done) done(new Error("no bridge"));
      return;
    }
    if (fetchLock) {
      if (Date.now() - fetchLockAt > FETCH_LOCK_MAX_MS) {
        appLog({ event: "fetch_lock_force_release", ageMs: Date.now() - fetchLockAt });
        fetchLock = false;
      } else {
        if (done) done(new Error("busy"));
        return;
      }
    }
    fetchLock = true;
    fetchLockAt = Date.now();
    if (viewMode === "focus") {
      var wanted = focusFetchDays();
      var o0 = weekOffsetOf(wanted[0]);
      var o1 = weekOffsetOf(wanted[wanted.length - 1]);
      requestDashboard(o0, function (err, d0) {
        if (err || !d0 || d0.error) {
          finishLoad(err || (d0 && d0.error), d0, done, "focus");
          return;
        }
        if (o0 === o1) {
          finishLoad(null, clipDashboard(d0, wanted), done, "focus");
          return;
        }
        requestDashboard(o1, function (err2, d1) {
          var clipped = clipDashboard(mergeDash(d0, d1 || {}), wanted);
          if (err2) appLog({ event: "focus_merge_partial", err: String(err2), days: clipped.days.length });
          finishLoad(null, clipped, done, "focus");
        });
      });
      return;
    }
    var wanted = weekTlDays();
    var seenOff = {};
    var offsets = [];
    wanted.forEach(function (iso) {
      var o = weekOffsetOf(iso);
      if (seenOff[o]) return;
      seenOff[o] = 1;
      offsets.push(o);
    });
    offsets.sort(function (a, b) { return a - b; });
    var acc = null;
    var oi = 0;
    function nextWeekTl() {
      if (oi >= offsets.length) {
        if (!acc) {
          finishLoad(new Error("empty"), null, done, "weekTl");
          return;
        }
        finishLoad(null, clipDashboard(acc, wanted), done, "weekTl");
        return;
      }
      var off = offsets[oi];
      oi += 1;
      requestDashboard(off, function (err, d) {
        if (err || !d || d.error) {
          if (!acc) {
            finishLoad(err || (d && d.error), d, done, "weekTl");
            return;
          }
          appLog({ event: "week_tl_merge_partial", err: String(err || (d && d.error)), off: off });
          nextWeekTl();
          return;
        }
        if (off === 0) {
          if (d.briefing) homeBriefing = d.briefing;
          if (d.transit) homeTransit = d.transit;
        }
        acc = acc ? mergeDash(acc, d) : d;
        nextWeekTl();
      });
    }
    nextWeekTl();
  }

  function appLog(obj) {
    try {
      if (window.SonyBridge && SonyBridge.log) SonyBridge.log(JSON.stringify(obj));
    } catch (e) {}
  }
  function syncBodyClass() {
    var cls = viewMode === "focus" ? "mode-focus" : "mode-week";
    if (boardOpen) cls += " page-wx2";
    if (kioskOn) cls += " kiosk";
    if (kioskPaused) cls += " kiosk-paused";
    if (studyDebug()) cls += " study-debug";
    document.body.className = cls;
    updateKioskInd();
    updateKioskHint();
  }
  function updateKioskInd() {
    var el = $("kiosk-ind");
    if (!el) return;
    if (studyDebug()) {
      el.textContent = "DEBUG";
      return;
    }
    var at = kioskQueue.indexOf(kioskKey);
    var pos = (at < 0 ? 1 : at + 1) + "/" + Math.max(1, kioskQueue.length);
    if (isPhone()) {
      el.textContent = pos;
      return;
    }
    // ページ数が増えるとドット列がヘッダー幅を超えてクロック表示が見切れる
    // （2026-09-16、リーグ順位ページ追加で再発）ため、桁数の増減に幅が左右されない
    // コンパクトな数字表記に統一する（ドットは廃止）。
    el.textContent = "AUTO " + pos;
  }
  function updateKioskHint() {
    var el = $("kiosk-hint");
    if (!el) return;
    if (studyDebug()) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    el.textContent = kioskPaused
      ? (isPhone() ? "一時停止中 · タップで再開" : "一時停止中")
      : (isPhone() ? "タップで停止" : "リモコンで停止");
  }
  function resetIdle() {
    clearTimeout(idleTimer);
    if (isRemote()) return;
    if (studyDebug()) return;
    if (kioskOn || kioskPaused) return;
    idleTimer = setTimeout(enterKiosk, IDLE_MS);
  }
  function noteInput(fromClick) {
    if (kioskOn) {
      // リモコン入力で自動巡回を止めたら、再開ボタンを押すまで自動では戻さない（2026-12-23）
      // （従来は30秒無入力で勝手に巡回へ戻っていた）。iPhoneは従来どおりタップで切替。
      if (!isPhone() && !isRemote() && !studyDebug()) {
        kioskPaused = true;
        clearTimeout(idleTimer);
      }
      stopKiosk();
      if (!fromClick) eatKey = true;
      if (kioskPaused) {
        syncBodyClass();
        syncPauseBtn();
        focusResumeBtn();
      }
    }
    if (kioskPaused) armPauseAutoResume();
    resetIdle();
  }
  function focusResumeBtn() {
    var b = $("kiosk-resume");
    if (!b || isPhone()) return;
    try { b.focus(); } catch (e) {}
  }
  window.DashNoteInput = function () {
    noteInput(false);
  };
  function consumeKioskKey() {
    if (eatKey) {
      eatKey = false;
      return true;
    }
    return false;
  }
  function setPanelVisibility() {
    var k = pageKey;
    boardOpen = k === "wx";
    if ($("tl")) $("tl").hidden = !(k === "focus" || k === "week");
    if ($("wx-board")) $("wx-board").hidden = k !== "wx";
    if ($("brief-board")) $("brief-board").hidden = !isBriefPage(k);
    if ($("week-head-board")) $("week-head-board").hidden = !isWeekHeadPage(k);
    if ($("study-board")) $("study-board").hidden = !isStudyPage(k);
    if ($("standings-board")) $("standings-board").hidden = !isStandingsPage(k);
    if ($("takumi-board")) $("takumi-board").hidden = !isTakumiPage(k);
    if ($("todo-board")) $("todo-board").hidden = parentPage(k) !== "todo";
    if ($("study-home-board")) $("study-home-board").hidden = parentPage(k) !== "studyHome";
    if ($("winter-board")) $("winter-board").hidden = !isWinterPage(k);
    if ($("transit-board")) $("transit-board").hidden = true;
  }
  function selectPage(key) {
    rebuildPageLists();
    var parent = parentPage(key);
    var slice = sliceOf(key);
    if (parent === "transit") parent = "brief";
    if (parent === "tomo" && !afterSixPm()) parent = "brief";
    if (parent === "nextWeekHead" && !nextWeekHeadAvailable()) parent = "weekHead";
    if (isStudyPage(parent) && !studyPagesOn()) parent = isPhone() ? "brief" : "focus";
    if (isWinterPage(parent) && !winterPageOn()) parent = isPhone() ? "brief" : "focus";
    if (isPhone() && (parent === "focus" || parent === "week")) parent = "brief";
    if (PAGE_KEYS.indexOf(parent) < 0) parent = isPhone() ? "brief" : "focus";
    if (isPhone()) {
      var slices = phoneSlicesFor(parent);
      var wantKey = slice ? (parent + "|" + slice) : "";
      if (!wantKey || slices.indexOf(wantKey) < 0) {
        wantKey = slices[0] || parent;
        parent = parentPage(wantKey);
        slice = sliceOf(wantKey);
      }
    } else {
      slice = "";
    }
    pageKey = parent;
    phoneSlice = slice;
    kioskKey = phoneQueueKey(parent, slice);
    try { localStorage.setItem("dashPage", kioskKey); } catch (e) {}
    closeWxDetail();
    closeEvDetail();
    if (parent === "week") viewMode = "week";
    else if (parent === "focus" || parent === "wx") viewMode = "focus";
    setPanelVisibility();
    syncBodyClass();
    syncPhoneLayout();
    if (isBriefPage(parent)) renderBriefing();
    else if (isWeekHeadPage(parent)) {
      renderWeekHeadline();
      if (!currentWeekCacheOk(cacheWeek)) prefetchWeek();
    } else if (isStudyPage(parent)) {
      renderStudy();
    } else if (isStandingsPage(parent)) {
      $("range-line").textContent = (KIOSK_META[parent] || {}).title || "順位";
      renderStandings();
      if (!standingsData) loadStandings();
    } else if (isWinterPage(parent)) {
      $("range-line").textContent = "2026 拓実の冬休み　" + winterRangeLabel().replace(/\([^)]*\)/g, "").replace("〜", "〜");
      renderWinter();
      if (!winterData || Date.now() - winterLoadedAt > 10 * 60 * 1000) loadWinter();
    } else if (parent === "todo") {
      $("range-line").textContent = "やること（今日・明日）";
      pageSel = 0;
      renderTodo();
      if (!todoData || !todoTomorrowData || Date.now() - todoLoadedAt > 2 * 60 * 1000) loadTodos();
    } else if (parent === "studyHome") {
      $("range-line").textContent = "学習アプリ　生徒トップ";
      pageSel = 0;
      renderStudyHome();
    } else if (isTakumiPage(parent)) {
      $("range-line").textContent = (KIOSK_META[parent] || {}).title || "Takumi";
      renderTakumi();
      if (!takumiData || Date.now() - takumiLoadedAt > 10 * 60 * 1000) loadTakumi();
      if (!currentWeekCacheOk(cacheWeek)) prefetchWeek();
    } else if (parent === "wx") {
      $("range-line").textContent = phoneRangeTitle() || "天気(3日)　1時間ごと";
      var wxFresh = cacheHasDays(cacheFocus, wxDays()) && wxDays()[0] === todayStr();
      var wxData = wxFresh ? wxViewData(cacheFocus) : (wxViewData(cacheFocus) || wxViewData(lastData) || wxViewData(cacheWeek));
      if (wxData) renderWxBoard(wxData);
      if (!wxFresh) load();
    } else if (parent === "focus") {
      var fresh = cacheHasDays(cacheFocus, focusDays());
      var focusData = fresh ? focusViewData(cacheFocus) : (focusViewData(cacheFocus) || focusViewData(lastData) || focusViewData(cacheWeek));
      if (focusData) paintFromCache(focusData, "focus");
      if (!fresh) load();
    } else if (!paintFromCache(weekTlCacheOk(cacheWeekTl) ? cacheWeekTl : null, "week")) {
      weekOffset = 0;
      load();
    }
    syncFilterUi();
    if (!kioskOn && !hushSpeak && (!isPhone() || phoneWantSpeak)) maybeSpeakPage(kioskKey);
  }
  function showTl() {
    selectPage(viewMode === "week" ? "week" : "focus");
  }
  function showBoard() {
    selectPage("wx");
  }
  function uiSvg(inner) {
    return '<svg viewBox="0 0 64 64">' + inner + "</svg>";
  }
  function uiIco(name) {
    var g = {
      ball: '<circle cx="32" cy="32" r="24" fill="none" stroke="currentColor" stroke-width="2.4"/><path fill="currentColor" d="M32 18l8.6 6.2-3.2 10.2H26.6L23.4 24.2z"/><path fill="none" stroke="currentColor" stroke-width="2" d="M23.4 24.2L12 21.5M40.6 24.2L52 21.5M26.6 34.4L20 52M37.4 34.4L44 52"/>',
      cone: '<path fill="currentColor" d="M32 8l18 46H14z"/><rect x="22" y="30" width="20" height="5" fill="#0c0e13"/>',
      book: '<path fill="none" stroke="currentColor" stroke-width="2.4" d="M14 12h18c6 0 10 3 10 9v31H24c-6 0-10-3-10-9V12z"/><path fill="none" stroke="currentColor" stroke-width="2.4" d="M42 12h8v40H32"/><path fill="none" stroke="currentColor" stroke-width="2" d="M20 22h14M20 30h12"/>',
      person: '<circle cx="32" cy="18" r="10" fill="none" stroke="currentColor" stroke-width="2.4"/><path fill="none" stroke="currentColor" stroke-width="2.4" d="M12 54c2-14 10-20 20-20s18 6 20 20"/>',
      tent: '<path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" d="M8 52h48L32 12z"/><path fill="none" stroke="currentColor" stroke-width="2.4" d="M32 12v40"/>',
      star: '<path fill="currentColor" d="M32 8l6.2 18.2H58L42.8 37.4 48.6 56 32 45.2 15.4 56l5.8-18.6L6 26.2h19.8z"/>',
      cal: '<rect x="10" y="14" width="44" height="40" rx="4" fill="none" stroke="currentColor" stroke-width="2.4"/><path fill="none" stroke="currentColor" stroke-width="2.4" d="M10 26h44M22 10v10M42 10v10"/>',
      hanger: '<path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" d="M32 8a6.5 6.5 0 0 0-1 13"/><path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round" d="M10 38L32 18l22 20H10z"/>',
      car: '<path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" d="M10 36h44v10H10zM16 36l6-12h20l6 12"/><circle cx="20" cy="48" r="4.5" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="44" cy="48" r="4.5" fill="none" stroke="currentColor" stroke-width="2.4"/>',
      train: '<rect x="12" y="12" width="40" height="32" rx="6" fill="none" stroke="currentColor" stroke-width="2.4"/><rect x="18" y="18" width="12" height="10" rx="1" fill="currentColor" opacity="0.35"/><rect x="34" y="18" width="12" height="10" rx="1" fill="currentColor" opacity="0.35"/><circle cx="22" cy="50" r="5" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="42" cy="50" r="5" fill="none" stroke="currentColor" stroke-width="2.4"/>',
      check: '<circle cx="32" cy="32" r="24" fill="none" stroke="currentColor" stroke-width="2.4"/><path fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" d="M18 33l9 9 19-20"/>',
      delay: '<circle cx="32" cy="32" r="24" fill="none" stroke="currentColor" stroke-width="2.4"/><path fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" d="M32 16v18l12 6"/>',
      stop: '<path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" d="M22 8h20l14 14v20L42 56H22L8 42V22z"/><path fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" d="M22 22l20 20M42 22L22 42"/>',
      moon: '<path fill="currentColor" d="M42 10a22 22 0 1 0 8 40 20 20 0 0 1-8-40z"/>',
      hinomaru: '<circle cx="32" cy="32" r="26" fill="#fff" stroke="#cbd5e1" stroke-width="1.5"/><circle cx="32" cy="32" r="17" fill="#bc002d"/>'
    };
    return '<span class="ui-ico">' + uiSvg(g[name] || g.cal) + "</span>";
  }
  function kindIcoName(kind) {
    var k = canonicalKind(kind);
    if (k === "match" || k === "マリノス戦") return "ball";
    if (k === "日本代表戦") return "hinomaru";
    if (k === "TR") return "cone";
    if (k === "塾") return "book";
    if (k === "私用") return "person";
    if (k === "合宿") return "tent";
    if (k === "adhoc") return "star";
    return "cal";
  }
  function kindChipClass(kind, ev) {
    var k = canonicalKind(kind);
    if (k === "match") {
      if (isFutsalLeagueEv(ev)) return "k-match k-futsal";
      if (isTrgEv(ev)) return "k-match k-trg";
      return "k-match";
    }
    if (k === "TR") return "k-tr";
    if (k === "塾") return "k-juku k-sub-" + jukuSubjectKey(ev);
    if (k === "adhoc") return "k-adhoc";
    if (k === "私用") return "k-private";
    if (k === "合宿") return "k-gasshuku";
    if (k === "マリノス戦") return "k-marinos";
    if (k === "日本代表戦") return "k-japan";
    return "";
  }
  function jukuSubjectKey(ev) {
    var t = String((ev && (ev.title || ev.kindLabel)) || "");
    if (/国|現代文|古文|漢文/.test(t)) return "jpn";
    if (/数|算数/.test(t)) return "math";
    if (/英/.test(t)) return "eng";
    if (/理|化学|物理|生物/.test(t)) return "sci";
    if (/社|地理|歴史|公民|世界史|日本史/.test(t)) return "soc";
    return "etc";
  }
  function jukuSubjectLabel(ev) {
    var key = jukuSubjectKey(ev);
    if (key === "jpn") return "国語";
    if (key === "math") return "数学";
    if (key === "eng") return "英語";
    if (key === "sci") return "理科";
    if (key === "soc") return "社会";
    var t = String((ev && ev.title) || "").replace(/塾/g, "").trim();
    return t || "塾";
  }
  function catShort(code) {
    var t = String(code || "");
    if (/ALL/i.test(t) || t === "全") return "ALL";
    if (/15/.test(t) && /13/.test(t)) return "13";
    if (/15/.test(t)) return "15";
    if (/14/.test(t) && /13/.test(t)) return "13";
    if (/14/.test(t)) return "14";
    if (/13/.test(t)) return "13";
    if (/GK/i.test(t)) return "GK";
    return "";
  }
  function briefHm(ev) {
    var src = "";
    if (ev.kind === "match" && ev.depart) src = ev.depart;
    else if (ev.kind === "match" && ev.assemble) src = ev.assemble;
    else src = ev.time || "";
    var m = String(src).match(/([01]?\d|2[0-3])\s*[:：]\s*([0-5]\d)/);
    if (!m) {
      m = String(ev.time || "").match(/([01]?\d|2[0-3])\s*[:：]\s*([0-5]\d)/);
    }
    if (!m) return "";
    return hm(Number(m[1]) * 60 + Number(m[2]));
  }
  function briefKick(ev) {
    var m = String((ev && (ev.time || ev.event_time)) || "").match(/([01]?\d|2[0-3])\s*[:：]\s*([0-5]\d)/);
    if (!m) return "";
    return hm(Number(m[1]) * 60 + Number(m[2]));
  }
  function briefEventSpan(ev) {
    var core = parseCore({ event_time: String((ev && (ev.time || ev.event_time)) || "") });
    if (core && core.end > core.start) return hm(core.start) + "-" + hm(core.end);
    if (core) return hm(core.start);
    return briefKick(ev) || briefHm(ev);
  }
  function hmToMin(s) {
    var m = String(s || "").match(/([01]?\d|2[0-3])\s*[:：]\s*([0-5]\d)/);
    if (!m) return null;
    return Number(m[1]) * 60 + Number(m[2]);
  }
  function eventStartMinutes(ev) {
    var mins = [];
    var t = hmToMin(briefKick(ev));
    if (t != null) mins.push(t);
    t = hmToMin(briefHm(ev));
    if (t != null) mins.push(t);
    var core = parseCore({ event_time: (ev && (ev.time || ev.event_time)) || "" });
    if (core) mins.push(core.start);
    if (!mins.length) return null;
    return Math.min.apply(null, mins);
  }
  function eventIsPast(ev) {
    return eventIsOver(ev);
  }
  function eventEndMinutes(ev) {
    var src = ev || {};
    if (!src.event_time && src.time) {
      src = {
        event_time: src.time,
        pre_event_coach: src.pre_event_coach,
        pre_event_user: src.pre_event_user,
        post_event_coach: src.post_event_coach,
        post_event_user: src.post_event_user
      };
    }
    var range = displayRange(src);
    if (range && range.end != null) return range.end;
    var core = parseCore({ event_time: (src.event_time || src.time || "") });
    if (core) return core.end;
    var start = eventStartMinutes(ev);
    if (start == null) return null;
    return start + 120;
  }
  function eventIsOver(ev) {
    if (ev && ev.groupEvents && ev.groupEvents.length) {
      return ev.groupEvents.every(function (x) { return eventIsOver(x); });
    }
    var iso = eventIso(ev);
    var today = todayStr();
    if (!iso) return false;
    if (iso < today) return true;
    if (iso > today) return false;
    var end = eventEndMinutes(ev);
    if (end == null) return false;
    var n = new Date();
    return end <= n.getHours() * 60 + n.getMinutes();
  }
  function upcomingOnly(rows) {
    return (rows || []).filter(function (ev) { return !eventIsOver(ev); });
  }
  function matchOpponentName(ev) {
    var raw = String((ev && (ev.card || matchCardText(ev))) || "").replace(/^vs\s*/i, "").trim();
    if (raw) return raw;
    var title = String((ev && ev.title) || "").replace(/^vs\s*/i, "").trim();
    var kind = (ev && (ev.kindLabel || kindLabel(ev.kind))) || "";
    if (!title || title === kind || title === "試合" || title === "マリノス戦" || title === "日本代表戦" || title === "練習") return "";
    return title;
  }
  function matchVenueName(ev) {
    return String((ev && (ev.venue || ev.location)) || "").trim();
  }
  function eventTimeSrc(ev) {
    return { event_time: String((ev && (ev.event_time || ev.time)) || "") };
  }
  function eventCoverHours(ev) {
    var core = parseCore(eventTimeSrc(ev));
    if (!core) return [];
    var h0 = Math.floor(core.start / 60);
    var end = core.end != null ? core.end : core.start + 120;
    var h1 = Math.floor((end - 1) / 60);
    if (h1 < h0) h1 = h0;
    var hs = [];
    var h;
    for (h = h0; h <= h1 && h <= 23; h++) hs.push(h);
    return hs;
  }
  function wxDataBag() {
    return cacheWeek || cacheFocus || lastData;
  }
  function allVenueWx() {
    var acc = [];
    function add(data) {
      ((data && data.weather && data.weather.venues) || []).forEach(function (v) {
        if (!v || !v.name) return;
        var i;
        for (i = 0; i < acc.length; i++) if (acc[i].name === v.name) return;
        acc.push(v);
      });
    }
    add(cacheWeek);
    add(cacheFocus);
    add(lastData);
    return acc;
  }
  function eventWxLoc(ev) {
    var bag = wxDataBag();
    var locs = ((bag && bag.weather && bag.weather.locations) || []);
    var k = canonicalKind(ev && (ev.kind || ev.event_kind));
    if (k === "塾") return locForWxRow(locs, 0);
    var name = matchVenueName(ev);
    if (/WindsLife|ウインズ|ウィンズ|新磯/i.test(name)) {
      return locByRe(locs, /新磯/) || locForWxRow(locs, 1);
    }
    if (k === "TR" || /相模原|麻溝/.test(name)) return locForWxRow(locs, 1);
    var venues = allVenueWx();
    var i;
    for (i = 0; i < venues.length; i++) {
      if (venues[i].name === name) return venues[i];
    }
    for (i = 0; i < venues.length; i++) {
      var vn = venues[i].name || "";
      if (name && vn && (name.indexOf(vn) >= 0 || vn.indexOf(name) >= 0)) return venues[i];
    }
    return null;
  }
  function shortWxPlace(s) {
    s = String(s || "").replace(/\s+/g, "");
    s = s.replace(/^(北海道|東京都|大阪府|京都府|.+?県)/, "");
    var ward = s.match(/市([一-龯々]{1,6}区)/);
    if (ward) {
      var w = ward[1].replace(/区$/, "");
      return w.length <= 1 ? ward[1] : (w.length <= 4 ? w : ward[1]);
    }
    var city = s.match(/([一-龯々]{2,6})[市区町村]/);
    if (city) return city[1];
    return s.length <= 4 ? s : "";
  }
  function wxBadgePlace(loc) {
    if (!loc) return "";
    var n = String(loc.name || "");
    if (/藤が丘/.test(n)) return "藤が丘";
    if (/麻溝/.test(n)) return "麻溝台";
    if (/新磯/.test(n)) return "新磯野";
    return shortWxPlace(loc.query || "");
  }
  function eventSlotRain(ev) {
    var loc = eventWxLoc(ev);
    if (!loc) return null;
    var place = wxBadgePlace(loc);
    var hours = eventCoverHours(ev);
    if (!hours.length) return { kind: "none", tag: "", mm: 0, place: place };
    var hourly = locHourly(loc, eventIso(ev));
    var byH = {};
    (hourly || []).forEach(function (s) { byH[slotHour(s)] = s; });
    var peak = 0;
    var used = 0;
    var kind = "none";
    hours.forEach(function (h) {
      var s = byH[h];
      if (!s) return;
      var n = Number(s.rainMm) || 0;
      if (n > peak) peak = n;
      used += 1;
      kind = worseRainKind(kind, rainKind(n, s.rainProb));
    });
    if (!used) return { kind: "none", tag: "", mm: 0, place: place };
    if (kind === "none") {
      if (rainIsTrace(peak)) return { kind: "cloud", tag: "曇り", mm: 0, place: place };
      var maxCode = 0;
      hours.forEach(function (h) {
        var s = byH[h];
        var c = Number(s && s.code) || 0;
        if (c > maxCode) maxCode = c;
      });
      if (maxCode >= 3) return { kind: "cloud", tag: "曇り", mm: 0, place: place };
      return { kind: "sun", tag: "晴れ", mm: 0, place: place };
    }
    var tag = kind === "heavy" ? "大雨" : (kind === "mid" ? "雨" : "弱雨");
    return { kind: kind, tag: tag, mm: peak, place: place };
  }
  function wantsWxBadge(ev) {
    var k = canonicalKind(ev && (ev.kind || ev.event_kind));
    return k === "match" || k === "TR" || k === "合宿" || k === "マリノス戦" || k === "日本代表戦" || k === "塾";
  }
  function rainBadgeHtml(ev, opts) {
    if (ev && ev.groupEvents && ev.groupEvents.length) {
      var rank = { heavy: 3, mid: 2, light: 1, none: 0 };
      var worst = ev.groupEvents[0];
      var worstN = 0;
      ev.groupEvents.forEach(function (x) {
        var rv = eventSlotRain(x);
        var n = rank[(rv && rv.kind) || "none"] || 0;
        if (n > worstN) {
          worstN = n;
          worst = x;
        }
      });
      return rainBadgeHtml(worst, opts);
    }
    if (!wantsWxBadge(ev)) return "";
    var rv = eventSlotRain(ev);
    if (!rv || !rv.tag) return "";
    opts = opts || {};
    var place = rv.place
      ? '<span class="rain-badge-place">' + esc(rv.place) + "</span>"
      : "";
    var extra = opts.cls ? " " + opts.cls : "";
    var st = opts.style ? ' style="' + opts.style + '"' : "";
    return '<div class="rain-badge rain-' + rv.kind + extra + '"' + st + '><span class="rain-badge-wx">' +
      esc(rv.tag) + "</span>" + place + "</div>";
  }
  function matchKickClock(ev) {
    var t = speakClock(briefKick(ev));
    if (t) return t;
    var core = parseCore({ event_time: (ev && (ev.time || ev.event_time)) || "" });
    if (core) return speakClock(hm(core.start));
    return speakClock(briefHm(ev));
  }
  function rainIcoName(r) {
    if (r && r.ico) return r.ico;
    if (!r || r.kind === "none" || !r.raining) return "sun";
    if (r.kind === "heavy") return "heavy";
    if (r.kind === "mid") return "mid";
    return "light";
  }
  function briefChip(ev, withDow, slim) {
    var kind = ev.kindLabel || kindLabel(ev.kind);
    var title = String(ev.title || "").trim();
    if (title && title === kind) title = "";
    var vs = "";
    if (canonicalKind(ev.kind) === "match" || canonicalKind(ev.kind) === "マリノス戦" || canonicalKind(ev.kind) === "日本代表戦") {
      vs = matchOpponentName(ev);
      // フットサルリーグの対戦相手は複数チーム併記時と同じ基準で省略する
      // （単独開催でも長いチーム名がカードのフォントを不必要に小さくするため、2026-09-19）。
      if (vs && !ev.groupEvents && isFutsalLeagueEv(ev)) vs = abbrevTeamName(vs);
      if (title && (title === vs || /^vs\s/i.test(title))) title = "";
    }
    var time = ev.displaySpan || briefEventSpan(ev);
    var leave = "";
    if (canonicalKind(ev.kind) === "match" || canonicalKind(ev.kind) === "マリノス戦" || canonicalKind(ev.kind) === "日本代表戦") {
      leave = briefHm(ev);
      if (leave && time && leave === time) leave = "";
    }
    var dowHtml = "";
    if (withDow && !slim) {
      var d = parseLocalDate(ev.date);
      if (d) {
        var di = d.getDay();
        dowHtml = '<div class="dow' + (di === 6 ? " is-sat" : di === 0 ? " is-sun" : "") + '">' + WD[di] + "</div>";
      }
    }
    var venue = "";
    if ((withDow || slim) && (isSoccerEv(ev) || isMiscEv(ev))) {
      venue = matchVenueName(ev);
    }
    var league = (withDow || slim) ? leagueLabel(ev) : "";
    return '<div class="brief-chip ' + kindChipClass(ev.kind, ev) + (ev.groupEvents ? " is-group" : "") + (slim ? " is-slim" : "") + (eventIsPast(ev) ? " is-past" : "") + (isCancelledEv(ev) ? " is-cancelled" : "") + '">' +
      rainBadgeHtml(ev) +
      dowHtml +
      (slim ? "" : uiIco(kindIcoName(ev.kind))) +
      '<div class="kind">' + esc(kind) + "</div>" +
      (title ? '<div class="ttl">' + esc(title) + "</div>" : "") +
      (league ? '<div class="league">' + esc(league) + "</div>" : "") +
      (vs ? '<div class="vs">vs ' + esc(vs) + "</div>" : "") +
      (venue ? '<div class="venue">' + esc(venue) + "</div>" : "") +
      (time ? '<div class="t">' + esc(time) + "</div>" : "") +
      (leave && !slim ? '<div class="who">出 ' + esc(leave) + "</div>" : "") +
      (ev._tentativeAllBadge ? '<span class="brief-tentative-badge">all仮</span>' : "") +
      "</div>";
  }
  function isSoccerEv(ev) {
    var k = canonicalKind(ev && (ev.kind || ev.event_kind));
    return k === "match" || k === "TR" || k === "合宿" || k === "マリノス戦" || k === "日本代表戦";
  }
  function isMarinosEv(ev) {
    var k = canonicalKind(ev && (ev.kind || ev.event_kind));
    return k === "マリノス戦" || k === "日本代表戦";
  }
  function ownBeforeMarinos(rows) {
    var own = [];
    var marinos = [];
    (rows || []).forEach(function (ev) {
      if (isMarinosEv(ev)) marinos.push(ev);
      else own.push(ev);
    });
    return own.concat(marinos);
  }
  function isMiscEv(ev) {
    var k = canonicalKind(ev && ev.kind);
    return k === "adhoc" || k === "私用";
  }
  function rainLabel(r) {
    if (!r || r.kind === "none" || !r.raining) return "雨なし";
    if (r.kind === "heavy") return "大雨";
    if (r.kind === "mid") return "雨";
    return "弱雨";
  }
  function chipListHtml(rows) {
    if (!rows || !rows.length) {
      return '<div class="brief-empty-ico">' + uiIco("cal") + '<div class="st-cap">なし</div></div>';
    }
    return rows.map(briefChip).join("");
  }
  function wxCardHtml(name, r, pack) {
    var mm = (r && r.raining && r.mm != null) ? String(r.mm) + "mm" : "";
    return '<div class="brief-wx">' +
      wxIcoHtml(rainIcoName(r), 72) +
      '<div class="ttl">' + esc(name) + "</div>" +
      '<div class="t">' + esc(rainLabel(r)) + "</div>" +
      (mm ? '<div class="who">' + esc(mm) + "</div>" : "") +
      tempBlockHtml(pack) +
      "</div>";
  }
  function pickWxDay(days, iso) {
    var i;
    for (i = 0; i < (days || []).length; i++) {
      if (days[i].date === iso) return days[i];
    }
    return null;
  }
  // GASが今日の前日比(dtmax/dtmin)を返さないことがあるため、端末に日ごとの最高/最低を覚えて
  // 前日の記録があれば差を補う（2026-10-11。記録が無い初日は空欄）。
  function wxHistKey(which, iso) { return "ht_wxh_" + which + "_" + iso; }
  function wxHistSave(which, iso, p) {
    try {
      if (p && p.tmax != null && p.tmin != null) {
        localStorage.setItem(wxHistKey(which, iso), JSON.stringify({ tmax: p.tmax, tmin: p.tmin }));
      }
    } catch (e) { /* storage unavailable */ }
  }
  function wxHistGet(which, iso) {
    try {
      var v = localStorage.getItem(wxHistKey(which, iso));
      return v ? JSON.parse(v) : null;
    } catch (e) { return null; }
  }
  function withHistDelta(which, iso, p) {
    if (!p) return p;
    wxHistSave(which, iso, p);
    if (p.dtmax != null && p.dtmin != null) return p;
    var y = wxHistGet(which, addDaysIso(iso, -1));
    if (!y) return p;
    var q = { tmax: p.tmax, tmin: p.tmin, dtmax: p.dtmax, dtmin: p.dtmin };
    if (q.dtmax == null && p.tmax != null) q.dtmax = p.tmax - y.tmax;
    if (q.dtmin == null && p.tmin != null) q.dtmin = p.tmin - y.tmin;
    return q;
  }
  function locTempPack(which, iso) {
    return withHistDelta(which, iso || todayStr(), locTempPack0(which, iso));
  }
  function locTempPack0(which, iso) {
    iso = iso || todayStr();
    var b = homeBriefing || (lastData && lastData.briefing) || {};
    if (iso === todayStr() && b.temp && b.temp[which]) return b.temp[which];
    if (iso !== todayStr() && b.tempTomorrow && b.tempTomorrow[which]) return b.tempTomorrow[which];
    var days = locWxDays(cacheFocus || cacheWeek || lastData, which === "aoba" ? /青葉/ : /相模/);
    var td = pickWxDay(days, iso);
    var yd = pickWxDay(days, addDaysIso(iso, -1));
    if (!td) return null;
    var pack = { tmax: td.tmax, tmin: td.tmin, dtmax: null, dtmin: null };
    if (yd && td.tmax != null && yd.tmax != null) pack.dtmax = td.tmax - yd.tmax;
    if (yd && td.tmin != null && yd.tmin != null) pack.dtmin = td.tmin - yd.tmin;
    return pack;
  }
  function locRainPack(which, iso) {
    iso = iso || todayStr();
    var re = which === "aoba" ? /青葉/ : /相模/;
    var src = cacheFocus || cacheWeek || lastData;
    var locs = (src && src.weather && src.weather.locations) || [];
    var loc = null;
    var i;
    for (i = 0; i < locs.length; i++) {
      if (re.test(locs[i].name || "")) { loc = locs[i]; break; }
    }
    if (!loc && locs.length && which === "aoba") loc = locs[0];
    var hourly = locHourly(loc, iso);
    var w = pickWxDay((loc && loc.days) || [], iso);
    var rv = rainVisual(w || { date: iso }, hourly);
    var kind = rv.kind || "none";
    if (kind !== "none" || (hourly && hourly.length)) {
      return { kind: kind, raining: kind !== "none", mm: rv.mm, ico: rv.ico };
    }
    var b = homeBriefing || (lastData && lastData.briefing) || {};
    function clipBriefingRain(p) {
      if (!p) return p;
      if (rainKind(p.mm) === "none") {
        return { kind: "none", raining: false, mm: 0, ico: rainIsTrace(p.mm) ? "cloud" : "sun" };
      }
      return p;
    }
    if (iso === todayStr() && b.rain && b.rain[which]) return clipBriefingRain(b.rain[which]);
    if (iso !== todayStr() && b.rainTomorrow && b.rainTomorrow[which]) return clipBriefingRain(b.rainTomorrow[which]);
    return { kind: kind, raining: false, mm: rv.mm, ico: rv.ico };
  }
  function briefDayIso() {
    return pageKey === "tomo" ? addDaysIso(todayStr(), 1) : todayStr();
  }
  // GKトレーニングはHL（今日/明日/今週/来週）に出さない（本人がGKではないため。2026-10-13）。
  // カテゴリは ALL のことがあるのでタイトルでも判定する。
  function isGkTrainingEv(ev) {
    if (!ev) return false;
    var t = String(ev.title || "");
    if (/GK|ゴールキーパー|キーパー/i.test(t)) return true;
    var f = categoryFlags(ev.category || ev.category_code || "");
    return f.hasGk && !f.hasU13;
  }
  function briefDayEvents(iso) {
    var b = homeBriefing || (lastData && lastData.briefing) || {};
    iso = iso || briefDayIso();
    var rows;
    if (iso === todayStr() && b.today) rows = b.today || [];
    else if (iso !== todayStr() && b.tomorrow) rows = b.tomorrow || [];
    else {
      var src = cacheFocus || cacheWeek || lastData;
      rows = activeEvents((src && src.events) || []).filter(function (e) {
        return eventIso(e) === iso;
      }).map(asHeadLine);
    }
    return sortHeadRows(rows.filter(function (ev) { return !isU14U15Only(ev) && !isGkTrainingEv(ev) && !isTakumiSkipU13SoccerEv(ev); }));
  }
  function deltaHtml(n) {
    if (n == null || n === "" || isNaN(Number(n))) return "";
    var v = Math.round(Number(n));
    if (v === 0) return '<div class="delta">前日並み</div>';
    if (v > 0) return '<div class="delta up">前日比 +' + v + "°</div>";
    return '<div class="delta dn">前日比 ' + v + "°</div>";
  }
  function tempBlockHtml(pack) {
    if (!pack || (pack.tmax == null && pack.tmin == null)) return "";
    var hi = pack.tmax != null ? '<div class="deg">最高 ' + pack.tmax + "°</div>" + deltaHtml(pack.dtmax) : "";
    var lo = pack.tmin != null ? '<div class="deg">最低 ' + pack.tmin + "°</div>" + deltaHtml(pack.dtmin) : "";
    return '<div class="temps">' + hi + lo + "</div>";
  }
  function renderBriefing() {
    var el = $("brief-board");
    var b = homeBriefing || (lastData && lastData.briefing);
    if (!el) return;
    if (!b || b.error) {
      el.innerHTML = '<div class="brief-empty-ico" style="flex:1;justify-content:center">' + uiIco("cal") + "</div>";
      return;
    }
    var iso = briefDayIso();
    var rows = briefDayEvents(iso);
    var juku = rows.filter(function (ev) { return canonicalKind(ev.kind) === "塾"; });
    var soccer = ownBeforeMarinos(rows.filter(isSoccerEv));
    var misc = rows.filter(isMiscEv);
    var wxHtml = '<div class="brief-sec brief-sec-wx"><div class="brief-sec-h">天気</div><div class="brief-sec-body">' +
      briefWxPanelHtml(iso) +
      "</div></div>";
    if (isPhone()) {
      var sec = "";
      if (phoneSlice === "juku") {
        sec = '<div class="brief-sec phone-day-juku"><div class="brief-sec-body">' + chipListHtml(juku) + "</div></div>";
        el.innerHTML = '<div class="brief-grid"><div class="brief-main">' + sec + "</div></div>";
      } else if (phoneSlice === "soccer") {
        sec = '<div class="brief-sec"><div class="brief-sec-h">サッカー</div><div class="brief-sec-body">' + chipListHtml(soccer) + "</div></div>";
        el.innerHTML = '<div class="brief-grid"><div class="brief-main">' + sec + "</div></div>";
      } else if (phoneSlice === "misc") {
        sec = '<div class="brief-sec"><div class="brief-sec-h">単発・私用</div><div class="brief-sec-body">' + chipListHtml(misc) + "</div></div>";
        el.innerHTML = '<div class="brief-grid"><div class="brief-main">' + sec + "</div></div>";
      } else if (phoneSlice === "wx") {
        el.innerHTML = '<div class="brief-grid"><div class="brief-main">' +
          '<div class="brief-sec brief-sec-wx"><div class="brief-sec-body">' + briefWxPanelHtml(iso) + "</div></div>" +
          "</div></div>";
      } else if (phoneSlice === "transit") {
        el.innerHTML = '<div class="brief-grid phone-transit">' + transitColsHtml(true) + "</div>";
      } else {
        el.innerHTML = '<div class="brief-grid"><div class="brief-main">' + wxHtml + "</div></div>";
      }
    } else {
      el.innerHTML =
        '<div class="brief-grid">' +
          '<div class="brief-main">' +
            '<div class="brief-sec"><div class="brief-sec-h">塾</div><div class="brief-sec-body">' + chipListHtml(juku) + "</div></div>" +
            '<div class="brief-sec"><div class="brief-sec-h">サッカー</div><div class="brief-sec-body">' + chipListHtml(soccer) + "</div></div>" +
            '<div class="brief-sec"><div class="brief-sec-h">単発・私用</div><div class="brief-sec-body">' + chipListHtml(misc) + "</div></div>" +
            wxHtml +
          "</div>" +
          transitColsHtml(true) +
        "</div>";
    }
    $("range-line").textContent = phoneRangeTitle() || briefRangeLine();
    syncTransitAlert();
    briefPastStamp = briefEventsPastStamp();
  }
  function briefEventsPastStamp() {
    return briefDayEvents(briefDayIso()).map(function (ev) {
      return eventIsPast(ev) ? "1" : "0";
    }).join("");
  }
  function locWxDays(data, re) {
    var locs = (data && data.weather && data.weather.locations) || [];
    var i;
    var loc = null;
    for (i = 0; i < locs.length; i++) {
      if (re.test(locs[i].name || "")) { loc = locs[i]; break; }
    }
    if (!loc && locs.length && /青葉/.test(re.source)) loc = locs[0];
    if (!loc && locs.length && /相模/.test(re.source)) loc = locForWxRow(locs, 1);
    return (loc && loc.days) || [];
  }
  function eventIso(ev) {
    return String((ev && (ev.date || ev.event_date)) || "").slice(0, 10);
  }
  function asHeadLine(ev) {
    return {
      date: eventIso(ev),
      category: ev.category || ev.category_code,
      kind: ev.kind || ev.event_kind,
      kindLabel: ev.kindLabel,
      title: ev.title,
      time: ev.time || ev.event_time,
      venue: ev.venue || ev.location,
      card: ev.card || matchCardText(ev) || ev.regalia_match_text,
      league_or_competition: eventLeague(ev),
      assemble: ev.assemble,
      depart: ev.depart,
      // 週末予定カード等の訂正線判定（isCancelledEv）に必須。これが無いとasHeadLine()を
      // 経由するカードだけdisplay_statusが失われ中止扱いされない不具合になっていた
      // （2026-09-20、実機で発覚）。
      display_status: ev.display_status
    };
  }
  function fillMatchSpeakFields(row) {
    var src = cacheWeek || lastData;
    var b = homeBriefing || (lastData && lastData.briefing) || {};
    var evs = activeEvents(src && src.events).concat(activeEvents(b.nextWeekEvents));
    var iso = eventIso(row);
    var want = canonicalKind(row.kind || row.event_kind);
    var i;
    var e;
    for (i = 0; i < evs.length; i++) {
      e = evs[i];
      if (eventIso(e) !== iso) continue;
      if (canonicalKind(e.event_kind || e.kind) !== want) continue;
      if (!String(row.card || "").trim()) row.card = matchCardText(e);
      if (!String(row.opponent || "").trim()) row.opponent = e.opponent || "";
      if (!String(row.regalia_match_text || "").trim()) row.regalia_match_text = e.regalia_match_text || "";
      if (!String(row.league_or_competition || "").trim()) row.league_or_competition = eventLeague(e);
      if (!String(row.venue || "").trim()) row.venue = e.venue || e.location || "";
      if (!String(row.time || "").trim()) row.time = e.event_time || e.time || "";
      break;
    }
    if (!String(row.card || "").trim()) {
      var opp = matchOpponentName(row);
      if (opp) row.card = opp;
    }
    return row;
  }
  function splitWeekMatches(h) {
    var match = [];
    var marinos = (h.marinos || []).slice();
    (h.u13Match || []).forEach(function (e) {
      fillMatchSpeakFields(e);
      if (isMarinosEv(e)) marinos.push(e);
      else match.push(e);
    });
    marinos.forEach(fillMatchSpeakFields);
    h.u13Match = match;
    h.marinos = marinos;
    return h;
  }
  function weekHeadData(parent) {
    var next = isNextWeekHead(parent);
    var b = homeBriefing || (lastData && lastData.briefing) || {};
    var src = weekDashSrc();
    var evs = next
      ? clipRowsToWeek(activeEvents(b.nextWeekEvents).slice(), parent)
      : clipRowsToWeek(activeEvents(src && src.events).slice(), parent);
    evs.sort(function (a, b) { return eventIso(a).localeCompare(eventIso(b)); });
    function isU13e(e) { return includesU13(e.category || e.category_code); }
    function miscRows(list) {
      return (list || []).filter(function (e) {
        var k = canonicalKind(e.kind || e.event_kind);
        return k === "adhoc" || k === "私用";
      }).map(asHeadLine);
    }
    var hl = next ? b.nextWeekHeadline : b.weekHeadline;
    if (hl) {
      hl = clipHeadlineToWeek(hl, parent);
      if (!hl.misc || !hl.misc.length) hl.misc = miscRows(evs);
      return filterWeekdayU13Activity(splitWeekMatches(hl), parent);
    }
    return filterWeekdayU13Activity(splitWeekMatches({
      juku: evs.filter(function (e) { return canonicalKind(e.kind || e.event_kind) === "塾"; }).map(asHeadLine),
      u13Activity: evs.filter(function (e) {
        if (!isU13e(e)) return false;
        var k = canonicalKind(e.kind || e.event_kind);
        return k === "TR" || k === "合宿";
      }).map(asHeadLine),
      u13Match: evs.filter(function (e) {
        if (!isU13e(e)) return false;
        var k = canonicalKind(e.kind || e.event_kind);
        return k === "match" || k === "マリノス戦" || k === "日本代表戦";
      }).map(asHeadLine),
      marinos: [],
      misc: miscRows(evs),
      weather: {
        aoba: locWxDays(src, /青葉/),
        sagamihara: locWxDays(src, /相模/)
      }
    }), parent);
  }
  function sortHeadRows(rows) {
    return (rows || []).slice().sort(function (a, b) {
      var da = eventIso(a);
      var db = eventIso(b);
      if (da !== db) return da < db ? -1 : 1;
      return eventStartKey(a).localeCompare(eventStartKey(b));
    });
  }
  function weekChipList(rows, byDay, slim) {
    if (!rows || !rows.length) {
      return '<div class="brief-empty-ico">' + uiIco("cal") + '<div class="st-cap">なし</div></div>';
    }
    var list = sortHeadRows(rows);
    if (!byDay) {
      return list.map(function (ev) { return briefChip(ev, true, slim); }).join("");
    }
    var html = "";
    var i = 0;
    while (i < list.length) {
      var iso = eventIso(list[i]);
      html += '<div class="chip-day-row">';
      while (i < list.length && eventIso(list[i]) === iso) {
        html += briefChip(list[i], true, slim);
        i += 1;
      }
      html += "</div>";
    }
    return html;
  }
  function weekDashSrc() {
    if (currentWeekCacheOk(cacheWeek)) return cacheWeek;
    if (currentWeekCacheOk(lastData)) return lastData;
    return lastData;
  }
  function mergeLocDays(loc, hlDays, fallbackName) {
    loc = loc || { name: fallbackName, days: [], hourly: {} };
    if ((loc.days || []).length >= 7) return loc;
    if (!hlDays || !hlDays.length) return loc;
    var by = {};
    (loc.days || []).forEach(function (d) { if (d && d.date) by[d.date] = d; });
    hlDays.forEach(function (d) { if (d && d.date && !by[d.date]) by[d.date] = d; });
    var keys = Object.keys(by).sort();
    return {
      name: loc.name || fallbackName,
      days: keys.map(function (k) { return by[k]; }),
      hourly: loc.hourly || {}
    };
  }
  function weekHeadWxSrc(parent) {
    var next = isNextWeekHead(parent);
    var src = weekDashSrc();
    var locs = (src && src.weather && src.weather.locations) || [];
    var aoba = locForWxRow(locs, 0);
    var saga = locForWxRow(locs, 1);
    var b = homeBriefing || (lastData && lastData.briefing) || {};
    var hl = ((next ? b.nextWeekHeadline : b.weekHeadline) || {}).weather || {};
    aoba = mergeLocDays(aoba, hl.aoba, "横浜市青葉区");
    saga = mergeLocDays(saga, hl.sagamihara, "相模原市");
    var days = headWeekDays(parent);
    return { aoba: aoba, saga: saga, days: days };
  }
  function locDayWx(loc, iso) {
    var w = null;
    var key = dayKey(iso);
    ((loc && loc.days) || []).forEach(function (d) {
      if (d && dayKey(d.date) === key) w = d;
    });
    return w;
  }
  function hourBarRowHtml(loc, iso, lab) {
    var hourly = locHourly(loc, iso);
    var daySlots = dayHourSlots(hourly);
    if (daySlots.length < 8) {
      var w = locDayWx(loc, iso);
      var cls = "wh-wx-h daily";
      var labTxt = "日次";
      if (!w) {
        cls += " nodata";
        labTxt = "";
      } else {
        var rv = rainVisual(w);
        if (rv.kind === "light") cls += " rain-light";
        else if (rv.kind === "mid") cls += " rain-mid";
        else if (rv.kind === "heavy") cls += " rain-heavy";
        else cls += " sky";
        if (rv.tag) labTxt = rv.tag;
      }
      return '<div class="wh-wx-bar-row">' +
        (lab ? '<div class="wh-wx-bar-lab">' + esc(lab) + "</div>" : "") +
        '<div class="wh-wx-hcells"><div class="' + cls + '">' + esc(labTxt) + "</div></div></div>";
    }
    var byH = {};
    binHourly(hourly, 1).forEach(function (s) { byH[s.h] = s; });
    var cells = "";
    var h;
    for (h = WX_H0; h <= WX_H1; h++) {
      var s = byH[h];
      var cls = "wh-wx-h sky";
      if (s) {
        var k = rainKind(s.rainMm, s.rainProb);
        if (k === "light") cls = "wh-wx-h rain-light";
        else if (k === "mid") cls = "wh-wx-h rain-mid";
        else if (k === "heavy") cls = "wh-wx-h rain-heavy";
      }
      cells += '<div class="' + cls + '"></div>';
    }
    return '<div class="wh-wx-bar-row">' +
      (lab ? '<div class="wh-wx-bar-lab">' + esc(lab) + "</div>" : "") +
      '<div class="wh-wx-hcells">' + cells + "</div></div>";
  }
  function hourScaleRowHtml(withLab) {
    var cells = "";
    var h;
    for (h = WX_H0; h <= WX_H1; h++) {
      cells += '<div class="wh-wx-hh">' + (h % 2 === 0 ? h : "") + "</div>";
    }
    return '<div class="wh-wx-bar-row wh-wx-bar-hours">' +
      (withLab ? '<div class="wh-wx-bar-lab">時</div>' : "") +
      '<div class="wh-wx-hcells">' + cells + "</div></div>";
  }
  function whWxDayCardHtml(wx, iso, withLabs) {
    var today = todayStr();
    var aoba = wx.aoba;
    var saga = wx.saga;
    var aobaBy = {};
    var sagaBy = {};
    ((aoba && aoba.days) || []).forEach(function (d) { aobaBy[d.date] = d; });
    ((saga && saga.days) || []).forEach(function (d) { sagaBy[d.date] = d; });
    var wA = aobaBy[iso] || { date: iso };
    var wS = sagaBy[iso] || { date: iso };
    var hourlyA = locHourly(aoba, iso);
    var hourlyS = locHourly(saga, iso);
    var kind = worseRainKind(rainKindForDay(wA, hourlyA), rainKindForDay(wS, hourlyS));
    var ico = kind === "heavy" ? "heavy" : (kind === "mid" ? "mid" : (kind === "light" ? "light" : rainVisual(wA.tmax != null ? wA : wS, hourlyA.length ? hourlyA : hourlyS).ico));
    var w = wA.tmax != null ? wA : wS;
    var d = parseLocalDate(iso);
    var dow = d ? WD[d.getDay()] : "";
    var di = d ? d.getDay() : -1;
    var dayCls = di === 6 ? " is-sat" : (di === 0 ? " is-sun" : "");
    var rainCls = kind === "light" ? " rain-light" : (kind === "mid" ? " rain-mid" : (kind === "heavy" ? " rain-heavy" : ""));
    return '<div class="wh-wx-day' + dayCls + (iso === today ? " is-today" : "") + '">' +
      '<div class="wh-wx-head' + rainCls + '">' +
      '<div class="wh-wx-dow">' + esc(dow) + "</div>" +
      wxIcoHtml(ico, 32) +
      '<div class="wh-wx-t">' + (w.tmax != null ? w.tmax + "°" : "") +
        (w.tmin != null ? "<span> / " + w.tmin + "°</span>" : "") + "</div>" +
      "</div>" +
      '<div class="wh-wx-split"></div>' +
      '<div class="wh-wx-bars">' +
        (withLabs && dayHourSlots(hourlyA).length >= 8 && dayHourSlots(hourlyS).length >= 8 ? hourScaleRowHtml(true) : "") +
        hourBarRowHtml(aoba, iso, withLabs ? "藤が丘" : "") +
        hourBarRowHtml(saga, iso, withLabs ? "麻溝台" : "") +
      "</div></div>";
  }
  function whWxDaysHtml(wx) {
    return '<div class="wh-wx-days">' + (wx.days || []).map(function (iso) {
      return whWxDayCardHtml(wx, iso, false);
    }).join("") + "</div>";
  }
  function hourGraphRowHtml(loc, iso) {
    var byH = {};
    binHourly(locHourly(loc, iso), 1).forEach(function (s) { byH[s.h] = s; });
    var yLabs = "";
    var yLines = "";
    var mmY;
    for (mmY = 1; mmY <= BRIEF_RAIN_MAX_MM; mmY++) {
      var bot = Math.round((mmY / BRIEF_RAIN_MAX_MM) * 100);
      yLabs += '<span class="bw-yl" style="bottom:' + bot + '%">' + mmY + "</span>";
      yLines += '<i class="bw-gl" style="bottom:' + bot + '%"></i>';
    }
    var cells = "";
    var ticks = "";
    var h;
    for (h = WX_H0; h <= WX_H1; h++) {
      var s = byH[h];
      var mm = s ? Number(s.rainMm) || 0 : 0;
      var k = rainKind(mm, s && s.rainProb);
      var cls = "bw-h sky";
      if (k === "light") cls = "bw-h rain-light";
      else if (k === "mid") cls = "bw-h rain-mid";
      else if (k === "heavy") cls = "bw-h rain-heavy";
      var pct = k === "none" ? 0 : Math.min(100, Math.round((mm / BRIEF_RAIN_MAX_MM) * 100));
      var nLab = "";
      if ((k === "mid" || k === "heavy") && mm >= 1) {
        nLab = '<div class="bw-mm' + (pct >= 85 ? " in" : "") + '">' + Math.floor(mm) + "</div>";
      }
      var fill = pct > 0
        ? '<div class="bw-fill" style="height:' + pct + '%">' + nLab + "</div>"
        : "";
      cells += '<div class="' + cls + '"><div class="bw-col">' + fill + "</div></div>";
      ticks += '<div class="bw-tick">' + (isPhone() ? ((h % 2 === 0) ? String(h) : "") : String(h)) + "</div>";
    }
    return '<div class="brief-wx-graph">' +
      '<div class="bw-y">' + yLabs + "</div>" +
      '<div class="bw-plot">' +
        '<div class="bw-grid">' + yLines + "</div>" +
        '<div class="bw-hours">' + cells + "</div>" +
      "</div>" +
      '<div class="bw-x">' + ticks + "</div>" +
    "</div>";
  }
  function briefWxDeltaHtml(n) {
    if (n == null || n === "" || isNaN(Number(n))) return "";
    var v = Math.round(Number(n));
    var cls = v > 0 ? " up" : (v < 0 ? " dn" : "");
    var txt = v > 0 ? "(+" + v + ")" : (v < 0 ? "(" + v + ")" : "(±0)");
    return '<span class="brief-wx-d' + cls + '">' + txt + "</span>";
  }
  function briefWxLocHtml(name, which, loc, iso) {
    var pack = locTempPack(which, iso);
    var w = pickWxDay((loc && loc.days) || [], iso) || { date: iso };
    var rv = rainVisual(w, locHourly(loc, iso));
    var hi = (pack && pack.tmax != null)
      ? '<span class="brief-wx-deg">' + pack.tmax + "°" + briefWxDeltaHtml(pack.dtmax) + "</span>"
      : "";
    var lo = (pack && pack.tmin != null)
      ? '<span class="brief-wx-deg is-lo">' + pack.tmin + "°" + briefWxDeltaHtml(pack.dtmin) + "</span>"
      : "";
    var temps = hi + (hi && lo ? '<span class="brief-wx-sep"> / </span>' : "") + lo;
    return '<div class="brief-wx-loc">' +
      '<div class="brief-wx-loc-head">' +
        '<div class="brief-wx-loc-name">' + esc(name) + "</div>" +
        wxIcoHtml(rv.ico, 0) +
        '<div class="brief-wx-loc-t">' + temps + "</div>" +
      "</div>" +
      hourGraphRowHtml(loc, iso) +
    "</div>";
  }
  function briefWxPanelHtml(iso) {
    var wx = weekHeadWxSrc();
    return '<div class="brief-wx-stack">' +
      briefWxLocHtml("藤が丘", "aoba", wx.aoba, iso) +
      briefWxLocHtml("麻溝台", "sagamihara", wx.saga, iso) +
    "</div>";
  }
  function holidaySet(parent) {
    var s = {};
    function add(list) {
      (list || []).forEach(function (x) {
        var k = dayKey(x);
        if (k) s[k] = 1;
      });
    }
    var src = weekDashSrc() || {};
    var b = homeBriefing || (lastData && lastData.briefing) || {};
    add(src.holiday_isos);
    add(b.nextHolidayIsos);
    return s;
  }
  function isRenkyuOffDay(iso, hol) {
    var d = parseLocalDate(iso);
    if (!d) return false;
    var di = d.getDay();
    if (di === 0 || di === 6) return true;
    if (hol[dayKey(iso)]) return true;
    return !!(hol[dayKey(addDaysIso(iso, -1))] && hol[dayKey(addDaysIso(iso, 1))]);
  }
  function weekendMatchDays(parent) {
    var days = headWeekDays(parent);
    var sat = days[5];
    var sun = days[6];
    if (!sat || !sun) return [sat, sun].filter(Boolean);
    var hol = holidaySet(parent);
    var weekMon = days[0];
    var nextSat = addDaysIso(sun, 6);
    var start = sat;
    while (true) {
      var prev = addDaysIso(start, -1);
      if (!prev || prev < weekMon) break;
      var pd = parseLocalDate(prev);
      if (!pd) break;
      if (pd.getDay() === 0 || pd.getDay() === 6) break;
      if (!isRenkyuOffDay(prev, hol)) break;
      start = prev;
    }
    var out = [];
    var cur = start;
    while (cur && cur < nextSat) {
      if (!isRenkyuOffDay(cur, hol)) break;
      out.push(cur);
      cur = addDaysIso(cur, 1);
    }
    if (out.indexOf(sat) < 0) out.push(sat);
    if (out.indexOf(sun) < 0) out.push(sun);
    out.sort();
    return out;
  }
  function isRenkyuWeekend(parent) {
    return weekendMatchDays(parent).length > 2;
  }
  function weekendSliceKey(iso) {
    var d = parseLocalDate(iso);
    if (!d) return "";
    var di = d.getDay();
    if (di === 6) return "sat";
    if (di === 0) return "sun";
    if (di === 5) return "fri";
    if (di === 1) return "mon";
    if (di === 2) return "tue";
    if (di === 3) return "wed";
    if (di === 4) return "thu";
    return "";
  }
  function isWeekendPhoneSlice(s) {
    return s === "sat" || s === "sun" || s === "fri" || s === "mon" || s === "tue" || s === "wed" || s === "thu" || s === "match";
  }
  function weekendIsoForSlice(slice, parent) {
    var want = slice === "match" ? "" : slice;
    var found = "";
    weekendMatchDays(parent).forEach(function (iso) {
      var k = weekendSliceKey(iso);
      if (found) return;
      if (!want || k === want) found = iso;
    });
    return found;
  }
  function weekendEventsForIso(iso, parent) {
    return regaliaWeekendEvents(parent).filter(function (ev) {
      return eventIso(ev) === iso;
    });
  }
  function filterWeekdayU13Activity(h, parent) {
    var end = {};
    weekendMatchDays(parent).forEach(function (iso) { end[iso] = 1; });
    h.u13Activity = (h.u13Activity || []).filter(function (e) {
      return !end[eventIso(e)] && !isGkTrainingEv(e) && !isTakumiSkipU13SoccerEv(e);
    });
    var extra = (h.u13Match || []).filter(function (e) {
      return !end[eventIso(e)] && !isMarinosEv(e) && !isTakumiSkipU13SoccerEv(e);
    });
    if (extra.length) {
      h.u13Activity = h.u13Activity.concat(extra);
      h.u13Match = (h.u13Match || []).filter(function (e) {
        return !!(end[eventIso(e)] || isMarinosEv(e));
      });
    }
    return h;
  }
  function eventStartKey(ev) {
    var t = String((ev && (briefKick(ev) || briefHm(ev) || ev.time || ev.event_time)) || "");
    var m = t.match(/(\d{1,2}):(\d{2})/);
    if (m) return ("0" + m[1]).slice(-2) + ":" + m[2];
    return t;
  }
  function eventSpeakKey(ev) {
    if (ev && ev.groupEvents && ev.groupEvents.length) {
      return ev.groupEvents.map(eventSpeakKey).join("+");
    }
    return [eventIso(ev), canonicalKind(ev.kind), String((ev && ev.title) || ""), eventStartKey(ev)].join("|");
  }
  // 今週・来週のHLではALLカテゴリの予定をU13/U14/U15の3枠すべてに出さず、仮でU15枠
  // のみに入れる（ユーザー指示、2026-09-27・2026-09-28で今週のHLにも対象拡大）。
  // 実際のカテゴリが未確定なことが多く、3枠に複製すると3チーム分の予定であるかの
  // ように見えてしまうため。2日・週タイムライン等の他ページはALLを従来どおり3枠
  // すべてに表示する（対象はHL（今週・来週）の週末予定ボードのみ）。
  function matchCatKeys(ev, tentativeAllToU15) {
    var f = categoryFlags((ev && (ev.category || ev.category_code)) || "");
    if (tentativeAllToU15 && f.isAll) return ["u15"];
    var keys = [];
    if (f.hasU13 || f.isAll || f.hasGk) keys.push("u13");
    if (f.hasU14 || f.isAll) keys.push("u14");
    if (f.hasU15 || f.isAll) keys.push("u15");
    return keys;
  }
  function regaliaMatchEvents() {
    var src = cacheWeek || lastData;
    return activeEvents(src && src.events).filter(function (e) {
      return canonicalKind(e.kind || e.event_kind) === "match";
    }).map(function (e) {
      var row = asHeadLine(e);
      fillMatchSpeakFields(row);
      row.category = e.category || e.category_code;
      row.category_code = e.category_code || e.category;
      return row;
    });
  }
  function catMatchList(rows, iso, cat, tentativeAllToU15) {
    return (rows || []).filter(function (ev) {
      if (eventIso(ev) !== iso) return false;
      if (matchCatKeys(ev, tentativeAllToU15).indexOf(cat) < 0) return false;
      if (tentativeAllToU15 && cat === "u15" && categoryFlags(ev.category || ev.category_code).isAll) {
        ev._tentativeAllBadge = true;
      }
      return true;
    }).slice().sort(function (a, b) {
      return eventStartKey(a).localeCompare(eventStartKey(b));
    });
  }
  function isWeekendBoardKind(e) {
    var k = canonicalKind(e && (e.kind || e.event_kind));
    return k === "match" || k === "TR" || k === "合宿";
  }
  function weekendEventPool(parent) {
    var src = cacheWeek || lastData;
    var b = homeBriefing || (lastData && lastData.briefing) || {};
    var seen = {};
    var out = [];
    function add(list) {
      activeEvents(list).forEach(function (e) {
        var id = String(e.id || e.event_id || "") + "|" + eventIso(e) + "|" + String(e.title || "");
        if (seen[id]) return;
        seen[id] = 1;
        out.push(e);
      });
    }
    add(src && src.events);
    add(b.nextWeekEvents);
    return out;
  }
  function regaliaWeekendEvents(parent) {
    var daySet = {};
    weekendMatchDays(parent).forEach(function (iso) { daySet[iso] = 1; });
    return weekendEventPool(parent).filter(function (e) {
      if (!daySet[eventIso(e)]) return false;
      if (isMarinosEv(e)) return false;
      return isWeekendBoardKind(e);
    }).map(function (e) {
      var row = asHeadLine(e);
      fillMatchSpeakFields(row);
      row.category = e.category || e.category_code;
      row.category_code = e.category_code || e.category;
      return row;
    });
  }
  function matchCatSpeakLabel(ev) {
    var names = { u13: "U13", u14: "U14", u15: "U15" };
    return matchCatKeys(ev).map(function (k) { return names[k]; }).filter(Boolean).join("、");
  }
  function isFutsalLeagueEv(ev) {
    if (canonicalKind(ev && (ev.kind || ev.event_kind)) !== "match") return false;
    var s = [eventLeague(ev), ev.title, matchCardText(ev)].join(" ");
    return /フットサル/.test(s) || /U\d+FL\b/i.test(s);
  }
  function isTrgEv(ev) {
    if (canonicalKind(ev && (ev.kind || ev.event_kind)) !== "match") return false;
    var s = [eventLeague(ev), ev.title, matchCardText(ev), matchOpponentName(ev)].join(" ");
    return /(^|[^A-Za-z0-9])TRG([^A-Za-z0-9]|$)/.test(s);
  }
  function uniqueNonempty(values) {
    var seen = {};
    var out = [];
    (values || []).forEach(function (x) {
      x = String(x || "").trim();
      if (!x || seen[x]) return;
      seen[x] = 1;
      out.push(x);
    });
    return out;
  }
  function sharedLeagueLabel(rows) {
    var labels = uniqueNonempty((rows || []).map(function (ev) {
      return leagueLabel(ev) || eventLeague(ev);
    }));
    if (!labels.length) return "フットサルリーグ";
    if (labels.length === 1) return labels[0];
    var prefix = labels[0];
    labels.forEach(function (x) {
      var n = 0;
      while (n < prefix.length && n < x.length && prefix.charAt(n) === x.charAt(n)) n++;
      prefix = prefix.slice(0, n);
    });
    prefix = prefix.replace(/[\s・/／\-–—0-9０-９部AB]+$/g, "").trim();
    if (/フットサル|FL/i.test(prefix)) return prefix;
    return labels.join(" / ");
  }
  // フットサルリーグ等で2〜3チームを1枚に併記すると行数・文字数が増え見切れるため、
  // 複数チーム併記のときだけ各チーム名を5文字程度に省略する（ユーザー指示、2026-09-19）。
  function abbrevTeamName(name, maxLen) {
    var s = String(name || "").trim();
    var n = maxLen || 5;
    return s.length > n ? s.slice(0, n) + "…" : s;
  }
  function mergeFutsalGroup(rows) {
    var first = rows[0];
    var opponents = uniqueNonempty(rows.map(matchOpponentName));
    var vs = (opponents.length > 1 ? opponents.map(abbrevTeamName) : opponents).join(" / ");
    var venue = uniqueNonempty(rows.map(matchVenueName)).join(" / ");
    var spans = uniqueNonempty(rows.map(function (ev) { return briefEventSpan(ev); }));
    return {
      kind: first.kind || "match",
      kindLabel: first.kindLabel,
      date: first.date || eventIso(first),
      event_date: eventIso(first),
      title: "",
      league_or_competition: sharedLeagueLabel(rows),
      card: vs,
      opponent: vs,
      venue: venue,
      location: venue,
      time: first.time || first.event_time,
      event_time: first.event_time || first.time,
      category: first.category,
      category_code: first.category_code,
      groupEvents: rows,
      displaySpan: spans.join(" / "),
      display_status: first.display_status
    };
  }
  function collapseFutsalMatchCards(rows) {
    var list = (rows || []).slice();
    var futsal = list.filter(isFutsalLeagueEv);
    if (futsal.length < 2) return list;
    var placed = false;
    var out = [];
    list.forEach(function (ev) {
      if (!isFutsalLeagueEv(ev)) {
        out.push(ev);
        return;
      }
      if (!placed) {
        out.push(mergeFutsalGroup(futsal));
        placed = true;
      }
    });
    return out;
  }
  // 予定(2日)/週タイムライン用のフットサル併合（2026-09-21、ユーザー指摘: 親アプリ
  // REGALIA_schedule_managementでは1件のカードなのに、Sony側タイムラインでは
  // 10:00-10:45と11:00-11:45が別々の2ブロックに分かれて表示されていた不具合）。
  // mergeFutsalGroup()（REGALIA週末予定ボード用）はpre/post（出発/集合/解散）の
  // 生データを引き継がないためタイムラインの時間軸計算に使えず、専用の関数にする。
  function mergeFutsalGroupTimeline(rows) {
    var first = rows[0];
    var sorted = rows.slice().sort(function (a, b) {
      var ca = parseCore(a);
      var cb = parseCore(b);
      return (ca ? ca.start : 0) - (cb ? cb.start : 0);
    });
    var cores = sorted.map(parseCore).filter(Boolean);
    var envStart = cores.length ? Math.min.apply(null, cores.map(function (c) { return c.start; })) : null;
    var envEnd = cores.length ? Math.max.apply(null, cores.map(function (c) { return c.end; })) : null;
    var mergedTime = (envStart !== null && envEnd !== null) ? (hm(envStart) + "-" + hm(envEnd)) : first.event_time;
    return {
      id: first.id,
      kind: first.kind,
      event_kind: first.event_kind,
      date: first.date || eventIso(first),
      event_date: eventIso(first),
      title: "",
      league_or_competition: sharedLeagueLabel(rows),
      venue: uniqueNonempty(rows.map(matchVenueName)).join(" / "),
      event_time: mergedTime,
      time: mergedTime,
      category: first.category,
      category_code: first.category_code,
      pre_event_coach: first.pre_event_coach,
      pre_event_user: first.pre_event_user,
      post_event_coach: first.post_event_coach,
      post_event_user: first.post_event_user,
      display_status: first.display_status,
      groupEvents: sorted
    };
  }
  // 同日に複数カテゴリ（U-13/U-14/U-15）のフットサルリーグ試合が別会場・別チームで
  // 同時に開催されることがある（league_or_competitionが全カテゴリ共通で「フットサル」
  // を含むため、isFutsalLeagueEv自体はカテゴリを区別しない）。カテゴリで束ねずに
  // マージすると、無関係な他カテゴリの試合まで1枚のカードに混在し、カード自体の
  // category_codeも先頭に来た試合のものになってしまう（2026-09-27、U-13の試合が
  // U-15表示になっていたとの指摘で判明）。「同日・同カテゴリ」だけをまとめる。
  function collapseFutsalTimelineCards(rows) {
    var list = (rows || []).slice();
    var futsal = list.filter(isFutsalLeagueEv);
    if (futsal.length < 2) return list;
    var groups = {};
    futsal.forEach(function (ev) {
      var key = String(ev.category_code || ev.category || "");
      (groups[key] || (groups[key] = [])).push(ev);
    });
    var placed = {};
    var out = [];
    list.forEach(function (ev) {
      if (!isFutsalLeagueEv(ev)) {
        out.push(ev);
        return;
      }
      var key = String(ev.category_code || ev.category || "");
      if (placed[key]) return;
      placed[key] = true;
      var group = groups[key];
      out.push(group.length > 1 ? mergeFutsalGroupTimeline(group) : ev);
    });
    return out;
  }
  // 併合済みカードは対戦カード情報を試合ごとに改行して列挙する（tl-block-seg-regalia
  // は white-space:pre-line 対応済みのためエスケープ後の\nがそのまま改行になる）。
  // matchCardText()はregalia_match_text/opponentが空だと""を返すが、この2件の
  // フットサル試合のように対戦相手名がtitleにしか入っていないケースがある（親アプリの
  // 表示を確認して判明、2026-09-21）。matchOpponentName()はtitleへのフォールバックを
  // 持つため、matchかつtitleが実際の対戦相手名らしいときだけ"vs "を補って使う
  // （kind制限が無いと私用・TR等のtitleに誤って"vs "が付いてしまうため必須）。
  function matchCardLine(ev) {
    var card = matchCardText(ev);
    if (card) return card;
    if (canonicalKind(ev.kind || ev.event_kind) !== "match") return "";
    var opp = matchOpponentName(ev);
    return opp ? ("vs " + opp) : "";
  }
  // 併合カードは1試合分より横幅が狭い（他イベントとレーン分割される可能性もある）
  // 中に複数行を収める必要があるため、ボード側と同じabbrevTeamName()でチーム名を
  // 省略する（そのままだと2026-09-21確認で文字がボックス外へ欠けた）。
  function matchCardTextGroup(ev) {
    if (!ev.groupEvents || ev.groupEvents.length < 2) return matchCardLine(ev);
    return ev.groupEvents.map(function (sub) {
      var core = parseCore(sub);
      var prefix = core ? (hm(core.start) + "-" + hm(core.end) + " ") : "";
      var line = matchCardLine(sub).replace(/^vs\s*(.+)$/i, function (_, name) {
        return "vs " + abbrevTeamName(name, 3);
      });
      return prefix + line;
    }).join("\n");
  }
  function rmCatHtml(label, rows) {
    var list = collapseFutsalMatchCards(rows);
    var n = list.length;
    // カード枚数で並びを変える（ユーザー指示、2026-09-19）:
    // 1枚=枠いっぱいの大カード / 2枚=縦割りではなく横割り（横長2枚を上下）/
    // 3枚=上段1/4を2枚＋下段は横長1枚 / 4枚=1/4を4枚（2×2）。
    var nCls = n >= 1 && n <= 4 ? " wh-n" + n : "";
    return '<div class="rm-cat' + (label === "U13" ? " is-u13" : "") + '"><div class="rm-cat-h">' + esc(label) + '</div><div class="wh-list' + nCls + '">' +
      weekChipList(list, false, true) + "</div></div>";
  }
  function regaliaMatchBoardHtml(marinosRows) {
    var rows = regaliaWeekendEvents();
    var days = weekendMatchDays();
    var hol = holidaySet();
    // 連休（3日以上）表示ではマリノス戦・日本代表戦の専用枠を出さない代わりに、開催日の
    // U13枠へ差し込む（ユーザー指示、2026-09-16）。カード色はkindChipClass経由で
    // マリノス戦=k-marinos（トリコロール背景）、日本代表戦=k-japan（日の丸背景、2026-09-24）が付く。
    var renkyu = isRenkyuWeekend();
    var tentativeAllToU15 = isWeekHeadPage();
    var cols = days.map(function (iso) {
      var d = parseLocalDate(iso);
      var di = d ? d.getDay() : -1;
      var dow = d ? WD[di] : "";
      var dom = d ? (d.getMonth() + 1) + "/" + d.getDate() : "";
      var cls = di === 6 ? " is-sat" : (di === 0 || hol[iso] ? " is-sun is-hol" : "");
      var u13Rows = catMatchList(rows, iso, "u13", tentativeAllToU15);
      if (renkyu && marinosRows && marinosRows.length) {
        var dayMarinos = marinosRows.filter(function (ev) { return eventIso(ev) === iso; });
        if (dayMarinos.length) {
          u13Rows = u13Rows.concat(dayMarinos).sort(function (a, b) {
            return eventStartKey(a).localeCompare(eventStartKey(b));
          });
        }
      }
      return '<div class="rm-day">' +
        '<div class="rm-dow' + cls + '">' + esc(dow) +
          (dom ? '<span class="rm-dom">' + esc(dom) + "</span>" : "") +
        "</div>" +
        rmCatHtml("U13", u13Rows) +
        rmCatHtml("U14", catMatchList(rows, iso, "u14", tentativeAllToU15)) +
        rmCatHtml("U15", catMatchList(rows, iso, "u15", tentativeAllToU15)) +
        "</div>";
    }).join("");
    var n = days.length;
    var compact = n >= 4 ? " rm-compact" : "";
    return '<div class="rm-days' + compact + '" style="grid-template-columns:repeat(' + n + ',minmax(0,1fr))">' + cols + "</div>";
  }
  function phoneHeadListHtml(rows) {
    if (!rows || !rows.length) {
      return '<div class="brief-empty-ico">' + uiIco("cal") + '<div class="st-cap">なし</div></div>';
    }
    return '<div class="phone-match-list">' + rows.map(function (ev) {
      var iso = eventIso(ev) || ev.date;
      var d = parseLocalDate(iso);
      var di = d ? d.getDay() : -1;
      var dow = d ? WD[di] : "";
      var kind = ev.kindLabel || kindLabel(ev.kind);
      var title = String(ev.title || "").trim();
      if (title && title === kind) title = "";
      var time = briefEventSpan(ev);
      return '<div class="phone-match-card phone-head-row ' + kindChipClass(ev.kind, ev) + (eventIsPast(ev) ? " is-past" : "") + (isCancelledEv(ev) ? " is-cancelled" : "") + '">' +
        rainBadgeHtml(ev) +
        '<div class="phone-match-top">' +
          (dow ? '<span class="dow' + (di === 6 ? " is-sat" : di === 0 ? " is-sun" : "") + '">' + esc(dow) + "</span>" : "") +
          '<span class="kind">' + esc(title || kind) + "</span>" +
          (time ? '<span class="t">' + esc(time) + "</span>" : "") +
        "</div></div>";
    }).join("") + "</div>";
  }
  function phoneWeekendMiniHtml(ev, hideDow) {
    var d = parseLocalDate(eventIso(ev));
    var di = d ? d.getDay() : -1;
    var dow = d ? WD[di] : "";
    var vs = matchOpponentName(ev);
    var venue = matchVenueName(ev);
    var time = ev.displaySpan || briefEventSpan(ev);
    var k = canonicalKind(ev.kind);
    var kind = k === "match" ? "試合" : (k === "合宿" ? "合宿" : "TR");
    var league = leagueLabel(ev);
    return '<div class="phone-wk-mini ' + kindChipClass(ev.kind, ev) + (eventIsPast(ev) ? " is-past" : "") + (isCancelledEv(ev) ? " is-cancelled" : "") + '">' +
      rainBadgeHtml(ev) +
      '<div class="phone-wk-mini-top">' +
        (!hideDow && dow ? '<span class="dow' + (di === 6 ? " is-sat" : di === 0 ? " is-sun" : "") + '">' + esc(dow) + "</span>" : "") +
        '<span class="kind">' + esc(kind) + "</span>" +
        (time ? '<span class="t">' + esc(time) + "</span>" : "") +
      "</div>" +
      (league ? '<div class="league">' + esc(league) + "</div>" : "") +
      (vs ? '<div class="vs">vs ' + esc(vs) + "</div>" : "") +
      (venue ? '<div class="venue">' + esc(venue) + "</div>" : "") +
      (ev._tentativeAllBadge ? '<span class="brief-tentative-badge">all仮</span>' : "") +
      "</div>";
  }
  function phoneWeekendCatBoardHtml(onlyIso, parent) {
    var rows = onlyIso ? weekendEventsForIso(onlyIso, parent) : regaliaWeekendEvents(parent);
    var days = onlyIso ? [onlyIso] : weekendMatchDays(parent);
    var cats = [
      { key: "u13", label: "U13" },
      { key: "u14", label: "U14" },
      { key: "u15", label: "U15" }
    ];
    var single = !!onlyIso;
    var tentativeAllToU15 = isWeekHeadPage(parent);
    return '<div class="phone-wk-cats">' + cats.map(function (cat) {
      var items = [];
      days.forEach(function (iso) {
        collapseFutsalMatchCards(catMatchList(rows, iso, cat.key, tentativeAllToU15)).forEach(function (ev) { items.push(ev); });
      });
      return '<div class="phone-wk-cat' + (cat.key === "u13" ? " is-u13" : "") + '">' +
        '<div class="phone-wk-cat-h">' + esc(cat.label) + "</div>" +
        '<div class="phone-wk-cat-list">' +
          (items.length ? items.map(function (ev) {
            return phoneWeekendMiniHtml(ev, single);
          }).join("") : '<div class="st-cap">なし</div>') +
        "</div></div>";
    }).join("") + "</div>";
  }
  function marinosBarHtml(rows) {
    return '<div class="wh-sec wh-marinos"><div class="wh-h">マリノス・代表戦</div><div class="wh-list">' +
      weekChipList(rows) + "</div></div>";
  }
  var CHIP_FONT_FAMILY = '"Noto Sans JP","Yu Gothic UI",sans-serif';
  var CHIP_FIELD_SPECS = [
    { sel: ".ttl", weight: 700 },
    { sel: ".league", weight: 700 },
    { sel: ".vs", weight: 400 },
    { sel: ".venue", weight: 400 },
    { sel: ".t", weight: 300, ls: 0.04, tabular: true }
  ];
  var chipFitSpan = null;
  function chipFitTextWidth(text, spec, size) {
    if (!chipFitSpan) {
      chipFitSpan = document.createElement("span");
      chipFitSpan.style.cssText = "position:fixed;top:-9999px;left:-9999px;visibility:hidden;white-space:nowrap;font-family:" + CHIP_FONT_FAMILY + ";";
      document.body.appendChild(chipFitSpan);
    }
    chipFitSpan.style.fontWeight = String(spec.weight);
    chipFitSpan.style.letterSpacing = spec.ls ? (spec.ls * size) + "px" : "normal";
    chipFitSpan.style.fontVariantNumeric = spec.tabular ? "tabular-nums" : "normal";
    chipFitSpan.style.fontSize = size + "px";
    chipFitSpan.textContent = text;
    return chipFitSpan.getBoundingClientRect().width;
  }
  // REGALIA週末予定カードのフォントは固定pxではなく、カード実寸（幅・高さ）と
  // 各行の文字数から、折り返さず収まる最大サイズをカードごとに算出する
  // （2026-09-19）。当初は実要素へ--chip-fsを仮適用してscrollWidth/scrollHeight
  // を読む方式にしたが、このネストしたflex+gridの組み合わせだと
  // clientWidth/clientHeight/scrollWidth/scrollHeightが実際の描画サイズと
  // 大きく乖離する（例: 実際は55px四方の枠なのにclientHeightが102pxを返す）
  // ことが判明したため撤回（2026-09-19、2回目の指摘で発覚）。
  // getBoundingClientRect()は乖離せず安定して正しい値を返すことを確認したため、
  // 幅はbody直下の隠しspanでテキストの自然幅を測り、高さはgetBoundingClientRect
  // で取ったカード自身の実寸を使う方式にする。
  function fitBriefChipFonts() {
    var board = $("week-head-board");
    if (!board || isPhone()) return;
    var chips = board.querySelectorAll(".rm-cat .brief-chip");
    if (!chips.length) return;
    var MIN = 9, MAX = 40, LINE_H = 1.25;
    for (var i = 0; i < chips.length; i++) {
      var chip = chips[i];
      var isGroup = chip.classList.contains("is-group");
      var entries = [];
      for (var j = 0; j < CHIP_FIELD_SPECS.length; j++) {
        var spec = CHIP_FIELD_SPECS[j];
        var el = chip.querySelector(spec.sel);
        if (el && el.offsetParent !== null) {
          var txt = el.textContent.trim();
          if (txt) entries.push({ text: txt, spec: spec, lines: (spec.sel === ".t" && isGroup) ? 2 : 1 });
        }
      }
      if (!entries.length) continue;
      var chipRect = chip.getBoundingClientRect();
      var cs = getComputedStyle(chip);
      var availW = chipRect.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      var availH = chipRect.height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      if (availW <= 0 || availH <= 0) continue;
      var totalLines = 0;
      for (var e = 0; e < entries.length; e++) totalLines += entries[e].lines;
      var fits = function (size) {
        for (var k = 0; k < entries.length; k++) {
          if (chipFitTextWidth(entries[k].text, entries[k].spec, size) > availW + 1) return false;
        }
        return totalLines * size * LINE_H <= availH + 1;
      };
      var best = MIN;
      if (fits(MAX)) {
        best = MAX;
      } else if (!fits(MIN)) {
        best = MIN;
      } else {
        var lo = MIN, hi = MAX;
        while (lo <= hi) {
          var mid = (lo + hi) >> 1;
          if (fits(mid)) { best = mid; lo = mid + 1; }
          else { hi = mid - 1; }
        }
      }
      chip.style.setProperty("--chip-fs", best + "px");
    }
  }
  // マリノス・代表戦カード専用のフォント自動調整（2026-11-09）。
  // fitBriefChipFonts()は「1行に収まる文字幅」を実要素を使わず計測用の隠しspanで
  // 予測する方式で、dow（曜日）やアイコンの高さをavailHの計算に入れていなかった。
  // マリノス枠は常にそれらを表示するため、予測が外れて文字が重なる／枠からはみ出す
  // 不具合が起きた。国際親善試合の大会名のように長さが読めないテキストもあるため、
  // ここでは予測をやめ、--chip-fsを実際に当てて chip.scrollHeight/scrollWidth が
  // clientHeight/clientWidth（=カードの実寸、dow・アイコン・paddingぶん込み）に
  // 収まるかを見ながら二分探索する。TV/PC・iPhone（このカードはどちらも同じ
  // .wh-sec.wh-marinos .brief-chip マークアップ）共通で使う。
  function fitMarinosChipFonts(container) {
    if (!container) return;
    var chips = container.querySelectorAll(".wh-sec.wh-marinos .brief-chip");
    if (!chips.length) return;
    var MIN = 11, MAX = 34;
    for (var i = 0; i < chips.length; i++) {
      var chip = chips[i];
      if (chip.clientHeight <= 0 || chip.clientWidth <= 0) continue;
      var fits = function (size) {
        chip.style.setProperty("--chip-fs", size + "px");
        return chip.scrollHeight <= chip.clientHeight + 1 && chip.scrollWidth <= chip.clientWidth + 1;
      };
      var best = MIN;
      if (fits(MAX)) {
        best = MAX;
      } else if (!fits(MIN)) {
        best = MIN;
      } else {
        var lo = MIN, hi = MAX;
        while (lo <= hi) {
          var mid = (lo + hi) >> 1;
          if (fits(mid)) { best = mid; lo = mid + 1; }
          else { hi = mid - 1; }
        }
      }
      chip.style.setProperty("--chip-fs", best + "px");
    }
  }
  function renderWeekHeadline() {
    var el = $("week-head-board");
    if (!el) return;
    var h = weekHeadData(pageKey);
    var wx = weekHeadWxSrc(pageKey);
    var w = weekHeadWord(pageKey);
    if (isPhone()) {
      var body = "";
      if (phoneSlice === "juku") {
        body = '<div class="wh-sec"><div class="wh-list by-day">' + weekChipList(h.juku, true) + "</div></div>";
      } else if (phoneSlice === "u13") {
        var u13h = (pageKey === "nextWeekHead" ? "来週の" : "") + "U13平日の活動";
        body = '<div class="wh-sec is-u13"><div class="wh-h">' + u13h + '</div><div class="wh-list">' + weekChipList(h.u13Activity) + "</div></div>";
      } else if (isWeekendPhoneSlice(phoneSlice)) {
        body = '<div class="wh-sec wh-matches">' + phoneWeekendCatBoardHtml(weekendIsoForSlice(phoneSlice, pageKey), pageKey) + "</div>";
      } else if (phoneSlice === "miscMarinos") {
        body = '<div class="phone-other">' +
          '<div class="wh-sec"><div class="wh-h">単発・私用</div><div class="wh-list">' + weekChipList(h.misc) + "</div></div>" +
          marinosBarHtml(h.marinos) +
          "</div>";
      } else {
        body = '<div class="wh-sec wh-wx"><div class="wh-h">' + w + 'の週間天気予報</div>' + whWxDaysHtml(wx) + "</div>";
      }
      el.innerHTML = '<div class="wh-grid' + (isRenkyuWeekend(pageKey) ? " wh-grid-renkyu" : "") + '">' + body + "</div>";
      fitMarinosChipFonts(el);
    } else {
      var renkyu = isRenkyuWeekend(pageKey);
      el.innerHTML = '<div class="wh-grid' + (renkyu ? " wh-grid-renkyu" : "") + '">' +
        '<div class="wh-stack">' +
          '<div class="wh-sec"><div class="wh-h">' + w + 'の塾予定</div><div class="wh-list by-day">' + weekChipList(h.juku, true) + "</div></div>" +
          '<div class="wh-sec is-u13"><div class="wh-h">U13平日の活動</div><div class="wh-list">' + weekChipList(h.u13Activity) + "</div></div>" +
        "</div>" +
        '<div class="wh-sec wh-matches"><div class="wh-h">REGALIA週末予定</div>' + regaliaMatchBoardHtml(h.marinos) + "</div>" +
        (renkyu ? "" : marinosBarHtml(h.marinos)) +
        '<div class="wh-sec wh-wx"><div class="wh-h">' + w + 'の週間天気予報</div>' +
          whWxDaysHtml(wx) +
        "</div></div>";
      fitBriefChipFonts();
      fitMarinosChipFonts(el);
    }
    $("range-line").textContent = phoneRangeTitle() || (w + "のHL");
    weekPastStamp = weekEventsPastStamp();
  }
  function weekEventsPastStamp() {
    var h = weekHeadData();
    function flags(rows) {
      return (rows || []).map(function (ev) { return eventIsPast(ev) ? "1" : "0"; }).join("");
    }
    return [flags(h.juku), flags(h.u13Activity), flags(h.u13Match), flags(h.misc), flags(h.marinos)].join("|");
  }
  function lineMark(name) {
    var s = String(name || "");
    if (/田園/.test(s)) return { hue: "dt", code: "DT", cap: "田都", speak: "でんえんとしせん" };
    if (/横浜/.test(s)) return { hue: "yh", code: "JH", cap: "横浜", speak: "横浜線" };
    if (/小田急/.test(s)) return { hue: "od", code: "OH", cap: "小田急", speak: "小田急" };
    return { hue: "dt", code: "—", cap: s.slice(0, 4), speak: s.slice(0, 4) };
  }
  function transitWorst() {
    var t = homeTransit || (lastData && lastData.transit);
    var lines = (t && t.lines) || [];
    var worst = "ok";
    var i;
    for (i = 0; i < lines.length; i++) {
      var st = lines[i] && lines[i].status;
      if (st === "stop") worst = "stop";
      else if (st && st !== "normal" && worst !== "stop") worst = "delay";
    }
    return worst;
  }
  function briefRangeLine() {
    var w = transitWorst();
    var title = pageKey === "tomo" ? "明日のHL" : "今日のHL";
    if (pageKey === "tomo") {
      var iso = addDaysIso(todayStr(), 1);
      var d = parseLocalDate(iso);
      var wd = d ? WD[d.getDay()] : "";
      title = "明日のHL　" + fmtMd(iso) + (wd ? "（" + wd + "）" : "");
    }
    if (w === "stop") return title + "　運行停止あり";
    if (w === "delay") return title + "　運行遅れあり";
    return title;
  }
  function cleanTransitSummary(s) {
    var t = String(s || "");
    t = t.replace(/https?:\/\/[^\s　]*/gi, " ");
    t = t.replace(/\bwww\.[^\s　]*/gi, " ");
    t = t.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, " ");
    t = t.replace(/0\d{1,4}[-−ー－(（]?\d{1,4}[-−ー－)）]?\d{3,4}/g, " ");
    t = t.replace(/(お問い合わせ|お問合せ|詳しくは|ホームページ|専用ダイヤル|お客さまセンター|お客様センター)[\s\S]*$/g, " ");
    t = t.replace(/[^。]*アドレス[^。]*。?/g, " ");
    t = t.replace(/\s+/g, " ").trim();
    return t;
  }
  function transitColsHtml(compact) {
    var t = homeTransit || (lastData && lastData.transit);
    var lines = (t && t.lines) || [];
    if (!lines.length) {
      return compact ? '<div class="brief-transit empty">' + uiIco("train") + "</div>" : "";
    }
    return '<div class="tr-cols' + (compact ? " brief-transit" : "") + '">' + lines.map(function (ln) {
      var st = ln.status === "normal" ? "ok" : (ln.status === "stop" ? "stop" : "delay");
      var mark = lineMark(ln.name);
      var ico = st === "ok" ? "check" : (st === "stop" ? "stop" : "delay");
      var flag = st === "ok" ? "" : '<div class="tr-flag">' + (st === "stop" ? "停止" : "遅れ") + "</div>";
      var sum = cleanTransitSummary(ln.summary || ln.label || "");
      var noteMax = isPhone() ? 90 : (compact ? 40 : 72);
      var note = (st !== "ok" && sum && sum.indexOf("ありません") < 0)
        ? '<div class="tr-note">' + esc(sum.slice(0, noteMax)) + "</div>"
        : "";
      return '<div class="tr-col ' + mark.hue + " " + st + '">' +
        '<div class="mark"><span class="mark-code">' + esc(mark.code) + '</span><span class="mark-ja">' + esc(mark.cap) + "</span></div>" +
        '<div class="stat">' + uiIco(ico) + "</div>" +
        flag +
        '<div class="tr-cap">' + esc(mark.cap) + "</div>" +
        note +
        "</div>";
    }).join("") + "</div>";
  }
  function syncTransitAlert() {
    var w = transitWorst();
    var btn = $("btn-brief");
    if (btn) {
      btn.classList.remove("alert", "delay", "stop");
      if (w !== "ok") {
        btn.classList.add("alert");
        if (w === "stop") btn.classList.add("stop");
      }
    }
    var board = $("brief-board");
    if (board) {
      board.classList.remove("warn-delay", "warn-stop");
      if (w === "delay") board.classList.add("warn-delay");
      if (w === "stop") board.classList.add("warn-stop");
    }
  }
  function withKioskVeil(p, paint) {
    if (!kioskOn || isPhone()) {
      paint();
      if (kioskOn) onKioskPageReady(p);
      return;
    }
    var veil = $("kiosk-veil");
    if (!veil) {
      paint();
      onKioskPageReady(p);
      return;
    }
    if (fxBusy) return;
    fxBusy = true;
    var gen = ++fxGen;
    setTimeout(function () {
      if (gen === fxGen && fxBusy) fxBusy = false;
    }, 2500);
    var meta = kioskMeta(p);
    if ($("veil-title")) $("veil-title").textContent = meta.title;
    if ($("veil-sub")) $("veil-sub").textContent = meta.sub;
    veil.hidden = false;
    veil.className = "show";
    setTimeout(function () {
      if (gen !== fxGen || !kioskOn) {
        fxBusy = false;
        return;
      }
      paint();
      veil.className = "hide";
      setTimeout(function () {
        if (gen !== fxGen) return;
        veil.hidden = true;
        veil.className = "";
        fxBusy = false;
        onKioskPageReady(p);
      }, VEIL_OUT_MS);
    }, VEIL_HOLD_MS);
  }
  function weekCacheOk(c) {
    if (!c || !c.days || c.days.length < 7) return false;
    var off = parseInt(c.week_offset, 10) || 0;
    return c.days[0] === addDaysIso(mondayIso(todayStr()), off * 7);
  }
  function currentWeekCacheOk(c) {
    return weekCacheOk(c) && (parseInt(c.week_offset, 10) || 0) === 0;
  }
  function paintFromCache(cache, mode) {
    viewMode = mode;
    if (cache) {
      lastData = cache;
      apply._focused = true;
      apply(cache);
      return true;
    }
    return false;
  }
  function prefetchWeek() {
    if (fetchLock || !window.SonyBridge || !SonyBridge.fetchDashboard) return;
    var now = Date.now();
    var have = currentWeekCacheOk(cacheWeek);
    if (have && now - weekFetchedAt < WEEK_CACHE_TTL_MS) return;
    if (weekTriedAt && now - weekTriedAt < WEEK_RETRY_MS) return;
    weekTriedAt = now;
    requestDashboard(0, function (err, data) {
      if (err || !data || data.error) return;
      if ((parseInt(data.week_offset, 10) || 0) === 0) {
        if (data.briefing) homeBriefing = data.briefing;
        if (data.transit) homeTransit = data.transit;
      }
      if (data.days && data.days.length >= 7) {
        cacheWeek = data;
        weekFetchedAt = Date.now();
      }
      if (isWeekHeadPage(pageKey)) renderWeekHeadline();
      if (isTakumiPage(pageKey)) renderTakumi();
      if (isBriefPage(pageKey)) renderBriefing();
      if (isPhone()) refreshKioskQueue();
    });
  }
  function refreshKioskQueue() {
    rebuildPageLists();
    if (!isPhone()) {
      kioskQueue = PAGE_KEYS.slice();
      return;
    }
    var q = [];
    PAGE_KEYS.forEach(function (p) {
      q = q.concat(phoneSlicesFor(p));
    });
    kioskQueue = q.length ? q : PAGE_KEYS.slice();
  }
  function paintKioskPage(key) {
    selectPage(key);
  }
  function showKioskPage(key) {
    kioskKey = key;
    pageKey = parentPage(key);
    phoneSlice = sliceOf(key);
    kioskPage = Math.max(0, kioskQueue.indexOf(key));
    withKioskVeil(key, function () { paintKioskPage(key); });
  }
  function enterKiosk() {
    if (isRemote()) return;
    if (studyDebug()) return;
    if (kioskOn || kioskPaused) return;
    if (!lastData && !cacheFocus && !cacheWeek && !homeBriefing) {
      resetIdle();
      return;
    }
    kioskOn = true;
    eatKey = false;
    closeWxDetail();
    closeEvDetail();
    if ($("settings")) $("settings").hidden = true;
    focusDayOffset = 0;
    weekOffset = 0;
    if (lastData && lastData.briefing) homeBriefing = lastData.briefing;
    if (lastData && lastData.transit) homeTransit = lastData.transit;
    if (cacheFocus && cacheFocus.briefing) homeBriefing = cacheFocus.briefing;
    if (cacheFocus && cacheFocus.transit) homeTransit = cacheFocus.transit;
    refreshKioskQueue();
    if (kioskQueue.indexOf(kioskKey) < 0) {
      kioskKey = kioskQueue[0] || "focus";
      pageKey = parentPage(kioskKey);
      phoneSlice = sliceOf(kioskKey);
    }
    setPanelVisibility();
    syncFilterUi();
    prefetchWeek();
    clearKioskTimer();
    onKioskPageReady(kioskKey);
    appLog({ event: "kiosk_on", v: "0.3.226" });
  }
  window.DashPhoneStart = function () {
    phoneWantSpeak = true;
    if (kioskPaused) {
      resumeKioskCycle();
      return;
    }
    if (kioskOn) {
      onKioskPageReady(kioskKey);
      return;
    }
    enterKiosk();
  };
  function stopKiosk() {
    if (!kioskOn) return;
    hushSpeak = true;
    stopPageSpeak();
    kioskOn = false;
    fxGen += 1;
    fxBusy = false;
    var veil = $("kiosk-veil");
    if (veil) {
      veil.hidden = true;
      veil.className = "";
    }
    clearKioskTimer();
    selectPage(kioskKey);
    hushSpeak = false;
    try { localStorage.setItem("dashViewMode", viewMode === "week" ? "week" : "focus"); } catch (e) {}
    appLog({ event: "kiosk_off", page: pageKey });
    resetIdle();
  }

  function canSpeak() {
    return !!(window.SonyBridge && typeof SonyBridge.speak === "function");
  }
  function speakEnabled() {
    if (!canSpeak()) return false;
    try {
      var v = localStorage.getItem("dashSpeak");
      if (v === null || v === "") return !!window.PHONE_KIOSK || !window.PC_KIOSK;
      return v !== "0";
    } catch (e) {
      return !!window.PHONE_KIOSK || !window.PC_KIOSK;
    }
  }
  function settingsButtons() {
    var root = $("settings");
    if (!root) return [];
    return Array.prototype.filter.call(root.querySelectorAll("button"), function (b) {
      return !b.hidden;
    });
  }
  function syncSettingsFocus() {
    var btns = settingsButtons();
    if (!btns.length) return;
    if (settingsSel < 0) settingsSel = btns.length - 1;
    if (settingsSel >= btns.length) settingsSel = 0;
    var i;
    for (i = 0; i < btns.length; i++) {
      if (i === settingsSel) btns[i].classList.add("focus");
      else btns[i].classList.remove("focus");
    }
  }
  function showSettings(on) {
    var el = $("settings");
    if (!el) return;
    if (!on) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    syncSpeakBtn();
    syncPauseBtn();
    var btns = settingsButtons();
    var speak = $("btn-speak");
    settingsSel = 0;
    var i;
    if (speak && !speak.hidden) {
      for (i = 0; i < btns.length; i++) {
        if (btns[i] === speak) { settingsSel = i; break; }
      }
    }
    syncSettingsFocus();
  }
  function syncSpeakBtn() {
    var btn = $("btn-speak");
    if (!btn) return;
    if (!canSpeak()) {
      btn.hidden = true;
      return;
    }
    btn.hidden = false;
    var on = speakEnabled();
    btn.textContent = on ? "読み上げ ON" : "読み上げ OFF";
    if (on) btn.classList.add("on");
    else btn.classList.remove("on");
  }
  function clearKioskTimer() {
    clearTimeout(kioskTimer);
    clearInterval(kioskTimer);
    kioskTimer = null;
  }
  function setResumeRemainText(s) {
    var el = $("kiosk-resume-remain");
    if (el) el.textContent = s || "";
  }
  function tickPauseAutoResumeCountdown() {
    if (!pauseAutoResumeDeadline) return;
    var remainMs = pauseAutoResumeDeadline - Date.now();
    var totalSec = Math.max(0, Math.ceil(remainMs / 1000));
    var m = Math.floor(totalSec / 60);
    var s = totalSec % 60;
    setResumeRemainText(m + ":" + (s < 10 ? "0" : "") + s);
  }
  function clearPauseAutoResumeTimer() {
    clearTimeout(pauseAutoResumeTimer);
    pauseAutoResumeTimer = null;
    clearInterval(pauseAutoResumeTickTimer);
    pauseAutoResumeTickTimer = null;
    pauseAutoResumeDeadline = 0;
    setResumeRemainText("");
  }
  function armPauseAutoResume() {
    clearPauseAutoResumeTimer();
    if (isPhone() || isRemote() || studyDebug()) return;
    pauseAutoResumeDeadline = Date.now() + PAUSE_AUTO_RESUME_MS;
    pauseAutoResumeTimer = setTimeout(function () {
      if (kioskPaused) resumeKioskCycle();
    }, PAUSE_AUTO_RESUME_MS);
    tickPauseAutoResumeCountdown();
    pauseAutoResumeTickTimer = setInterval(tickPauseAutoResumeCountdown, 1000);
  }
  function syncPauseBtn() {
    var btn = $("btn-pause");
    if (!btn) return;
    btn.textContent = kioskPaused ? "巡回を再開" : "巡回を一時停止";
    if (kioskPaused) btn.classList.add("on");
    else btn.classList.remove("on");
  }
  function pauseKioskCycle() {
    kioskPaused = true;
    clearKioskTimer();
    stopPageSpeak();
    kioskAwaitSpeak = false;
    clearTimeout(idleTimer);
    syncBodyClass();
    syncPauseBtn();
    focusResumeBtn();
    armPauseAutoResume();
    appLog({ event: "kiosk_pause" });
  }
  function resumeKioskCycle() {
    kioskPaused = false;
    clearPauseAutoResumeTimer();
    syncPauseBtn();
    if (kioskOn) {
      syncBodyClass();
      onKioskPageReady(kioskKey);
    } else {
      syncBodyClass();
      enterKiosk();
    }
    appLog({ event: "kiosk_resume" });
  }
  function toggleKioskPause() {
    if (kioskPaused) resumeKioskCycle();
    else pauseKioskCycle();
  }
  function armKioskAdvance(ms) {
    if (kioskAwaitSpeak) return;
    clearKioskTimer();
    kioskTimer = setTimeout(function tick() {
      if (!kioskOn || kioskPaused || kioskAwaitSpeak) return;
      if (fxBusy) {
        kioskTimer = setTimeout(tick, 400);
        return;
      }
      refreshKioskQueue();
      var i = kioskQueue.indexOf(kioskKey);
      if (i < 0) i = 0;
      var next = kioskQueue[(i + 1) % kioskQueue.length];
      if (phoneSpeakRun && parentPage(kioskKey) !== parentPage(next)) {
        markHeadlineSpoken(phoneSpeakRun);
        phoneSpeakRun = "";
      }
      showKioskPage(next);
    }, ms);
  }
  function stopPageSpeak() {
    lastSpeakText = "";
    speakSeq += 1;
    speakChunks = [];
    speakChunkI = 0;
    kioskAwaitSpeak = false;
    if (window.SonyBridge && SonyBridge.stopSpeak) SonyBridge.stopSpeak();
  }
  function speakIdOf(chunkI) {
    return String(speakSeq) + "." + String(chunkI);
  }
  function splitSpeakChunks(text) {
    var max = SPEAK_CHUNK_MAX;
    var t = String(text || "").replace(/\s+/g, " ").trim();
    if (!t) return [];
    var parts = [];
    var i = 0;
    while (i < t.length) {
      if (t.length - i <= max) {
        parts.push(t.slice(i));
        break;
      }
      var slice = t.slice(i, i + max);
      var cut = -1;
      // 句点優先。読点分割は「グループビーの試合結果です。」だけが孤立する原因なので、
      // 後半 55% 以降に句点が無いときだけ読点を使う。
      var marks = "。！？\n";
      var m;
      for (m = 0; m < marks.length; m++) {
        var p = slice.lastIndexOf(marks.charAt(m));
        if (p > cut) cut = p;
      }
      if (cut < Math.floor(max * 0.55)) {
        var p2 = slice.lastIndexOf("、");
        if (p2 >= Math.floor(max * 0.45) && p2 > cut) cut = p2;
      }
      if (cut < 8) {
        // 強制切断でもチーム名の途中（例: バオム）を避け、直近の区切りへ戻す。
        var soft = Math.max(
          slice.lastIndexOf("対"),
          slice.lastIndexOf("、"),
          slice.lastIndexOf("。"),
          slice.lastIndexOf(" ")
        );
        cut = soft >= 8 ? soft : max - 1;
      }
      var piece = t.slice(i, i + cut + 1).replace(/^\s+|\s+$/g, "");
      if (piece) parts.push(piece);
      i += cut + 1;
      while (i < t.length && t.charAt(i) === " ") i++;
    }
    return parts;
  }
  // WHY: Android TTS / Chrome は英字混在や長め発話で onDone が早過ぎる。
  // 早過ぎる完了を受理して次チャンクへ進むと QUEUE_FLUSH/cancel で途中切れする（v0.3.189）。
  // DashSpeakDone は elapsed < speakMinElapsedMs なら無視する。定数を短く戻さないこと。
  function speakMinElapsedMs(chunk) {
    var n = String(chunk || "").length;
    if (n <= 0) return 0;
    if (n <= 4) return SPEAK_MIN_SHORT_MS;
    return Math.min(20000, SPEAK_MIN_BASE_MS + n * SPEAK_MS_PER_CHAR);
  }
  function finishSpeakPage() {
    speakChunks = [];
    if (!kioskOn || kioskPaused || !kioskAwaitSpeak) {
      kioskAwaitSpeak = false;
      return;
    }
    kioskAwaitSpeak = false;
    armKioskAdvance(SPEAK_HOLD_MS);
  }
  function armSpeakFailsafe(chunk) {
    var id = speakSeq;
    var idx = speakChunkI;
    var wait = speakFailsafeMs(chunk);
    clearKioskTimer();
    kioskTimer = setTimeout(function () {
      if (id !== speakSeq || idx !== speakChunkI) return;
      appLog({ event: "speak_failsafe", chunk: idx, n: String(chunk || "").length });
      speakChunkI += 1;
      if (speakChunkI < speakChunks.length) speakCurrentChunk();
      else finishSpeakPage();
    }, wait);
  }
  function speakCurrentChunk() {
    if (speakChunkI >= speakChunks.length) {
      finishSpeakPage();
      return;
    }
    var chunk = speakChunks[speakChunkI];
    speakChunkAt = Date.now();
    if (kioskOn && !kioskPaused) {
      kioskAwaitSpeak = true;
      armSpeakFailsafe(chunk);
    }
    appLog({ event: "speak_chunk", i: speakChunkI, n: chunk.length, id: speakIdOf(speakChunkI) });
    try {
      SonyBridge.speak(chunk, speakIdOf(speakChunkI));
    } catch (e) {
      appLog({ event: "speak_fail", msg: String(e && e.message || e) });
      speakChunkI += 1;
      if (speakChunkI < speakChunks.length) speakCurrentChunk();
      else finishSpeakPage();
    }
  }
  function speakIsPlaying() {
    try {
      return !!(window.speechSynthesis && window.speechSynthesis.speaking);
    } catch (e) {
      return false;
    }
  }
  function maybeSpeakPage(key) {
    var parent = parentPage(key);
    var next = "";
    if (parent === "study") next = studySpeakText();
    else if (parent === "standings") next = standingsSpeakText();
    if (next && lastSpeakText === next && speakIsPlaying()) return;
    stopPageSpeak();
    trySpeakPage(key, false);
  }
  function speakHour() {
    return new Date().getHours();
  }
  function speakQuietHours() {
    var h = speakHour();
    return h >= 22 || h < 6;
  }
  function inMorningKioskSpeak() {
    var h = speakHour();
    return h >= 6 && h < 9;
  }
  function trySpeakPage(key, forKiosk) {
    if (hushSpeak) return false;
    if (!canSpeak() || !speakEnabled()) return false;
    if (speakQuietHours()) {
      appLog({ event: "speak_skip", page: key, reason: "quiet" });
      return false;
    }
    var parent = parentPage(key);
    var text = "";
    var slice = sliceOf(key);
    if (isPhone() && slice) text = phoneSliceSpeakText(parent, slice);
    else if (parent === "brief") text = briefSpeakText(false);
    else if (parent === "tomo") text = briefSpeakText(true);
    else if (isWeekHeadPage(parent)) text = weekHeadSpeakText(parent);
    else if (parent === "study") text = studySpeakText();
    else if (parent === "standings") text = standingsSpeakText();
    else if (parent === "takumi") text = takumiSpeakText();
    if (forKiosk && headlineParent(parent)) {
      if (phoneSpeakRun !== parent && !shouldSpeakHeadlineKiosk(parent)) {
        appLog({ event: "speak_skip", page: key, reason: "hourly" });
        text = "";
      }
    }
    var body = String(text || "").replace(/\s+/g, " ").trim();
    if (!body) {
      appLog({ event: "speak_skip", page: key, reason: "empty" });
      return false;
    }
    text = body;
    speakSeq += 1;
    speakChunks = splitSpeakChunks(text);
    speakChunkI = 0;
    lastSpeakText = text;
    appLog({ event: "speak", page: key, n: text.length, chunks: speakChunks.length, text: text });
    if (forKiosk && headlineParent(parent) && body) phoneSpeakRun = parent;
    if (forKiosk) kioskAwaitSpeak = true;
    speakCurrentChunk();
    return true;
  }
  function speakFailsafeMs(text) {
    var len = String(text || "").length;
    var est = 4000 + len * 280;
    return Math.max(18000, Math.min(SPEAK_FAILSAFE_MS, est));
  }
  function speakAtStoreKey(page) {
    return "dashSpeakAt_" + page;
  }
  function readHeadlineSpokenAt(page) {
    try {
      var n = Number(localStorage.getItem(speakAtStoreKey(page)) || 0);
      return isFinite(n) ? n : 0;
    } catch (e) {
      return 0;
    }
  }
  function markHeadlineSpoken(page) {
    try { localStorage.setItem(speakAtStoreKey(page), String(Date.now())); } catch (e) {}
  }
  function shouldSpeakHeadlineKiosk(page) {
    page = parentPage(page);
    if (page === "tomo" && !afterSixPm()) return false;
    if (inMorningKioskSpeak() && (page === "brief" || isWeekHeadPage(page) || page === "study" || page === "takumi")) return true;
    var last = readHeadlineSpokenAt(page);
    if (!last) return true;
    return (Date.now() - last) >= BRIEF_SPEAK_MS;
  }
  function onKioskPageReady(key) {
    if (!kioskOn || kioskPaused) return;
    stopPageSpeak();
    if (trySpeakPage(key, true)) return;
    armKioskAdvance(PAGE_MS);
  }
  function speakClock(src) {
    var m = String(src || "").match(/([01]?\d|2[0-3])\s*[:：]\s*([0-5]\d)/);
    if (!m) return "";
    var h = Number(m[1]);
    var min = Number(m[2]);
    if (min === 0) return h + "時";
    return h + "時" + min + "分";
  }
  function speakDeltaClause(n) {
    if (n == null || n === "" || isNaN(Number(n))) return "";
    var v = Math.round(Number(n));
    if (v === 0) return "、前日と同じ";
    if (v > 0) return "、前日より" + v + "度高い";
    return "、前日より" + Math.abs(v) + "度低い";
  }
  function speakTemp(pack, prefix) {
    if (!pack) return prefix;
    var s = prefix;
    if (pack.tmax != null) s += "最高気温は" + pack.tmax + "度" + speakDeltaClause(pack.dtmax) + "。";
    if (pack.tmin != null) s += "最低気温は" + pack.tmin + "度" + speakDeltaClause(pack.dtmin) + "。";
    return s;
  }
  function speakRainTag(tag) {
    if (tag === "弱雨") return "よわあめ";
    return tag || "";
  }
  function speakWxLoc(name, r, pack) {
    return speakTemp(pack, name + "は" + speakRainTag(rainLabel(r)) + "です。");
  }
  function rainKindWord(k) {
    if (k === "heavy") return "大雨";
    if (k === "mid") return "雨";
    if (k === "light") return "よわあめ";
    return "雨なし";
  }
  function hourPartLabel(h) {
    if (h < 10) return "朝";
    if (h < 12) return "午前";
    if (h < 15) return "昼";
    if (h < 18) return "午後";
    return "夕方";
  }
  function speakRainSpan(hours, kind) {
    var label = rainKindWord(kind);
    var hs = (hours || []).slice().sort(function (a, b) { return a - b; });
    if (!hs.length) return "";
    if (hs.length === 1) return hs[0] + "時に" + label + "です。";
    var parts = [];
    var seen = {};
    hs.forEach(function (h) {
      var p = hourPartLabel(h);
      if (!seen[p]) { seen[p] = 1; parts.push(p); }
    });
    if (hs.length >= 3 && parts.length === 1) return parts[0] + "は" + label + "です。";
    if (hs.length === 2 && hs[1] === hs[0] + 1) return hs[0] + "時から" + label + "です。";
    if (parts.length === 1) return parts[0] + "は" + label + "です。";
    if (parts.length === 2) return parts[0] + "から" + parts[1] + "は" + label + "です。";
    return hs[0] + "時ごろ" + label + "です。";
  }
  function speakRainHourly(loc, iso) {
    var byH = {};
    binHourly(locHourly(loc, iso), 1).forEach(function (s) { byH[s.h] = s; });
    var rows = [];
    var h;
    for (h = WX_H0; h <= WX_H1; h++) {
      var s = byH[h];
      var mm = s ? Number(s.rainMm) || 0 : 0;
      var k = rainKind(mm, s && s.rainProb);
      if (k !== "none") rows.push({ h: h, k: k, mm: mm });
    }
    if (!rows.length) return "雨なしです。";
    var rank = { light: 1, mid: 2, heavy: 3 };
    var peak = rows[0];
    rows.forEach(function (x) {
      if (rank[x.k] > rank[peak.k] || (x.k === peak.k && x.mm > peak.mm)) peak = x;
    });
    var peakHs = rows.filter(function (x) { return x.k === peak.k; }).map(function (x) { return x.h; });
    return speakRainSpan(peakHs, peak.k);
  }
  function speakWxBrief(name, which, iso) {
    var wx = weekHeadWxSrc();
    var loc = which === "sagamihara" ? wx.saga : wx.aoba;
    return speakTemp(locTempPack(which, iso), name + "は" + speakRainHourly(loc, iso));
  }
  function speakEventWx(ev) {
    var rv = eventSlotRain(ev);
    if (!rv || !rv.tag) return "";
    var rain = speakRainTag(rv.tag);
    if (rv.place) return rv.place + "は" + rain + "です。";
    return "天気は" + rain + "です。";
  }
  function speakSoccerEv(ev, dayWord) {
    var day = dayWord || "今日";
    var k = canonicalKind(ev.kind);
    if (isCancelledEv(ev)) return day + "は中止です。";
    var t = speakClock(briefKick(ev) || briefHm(ev));
    if (k === "match" || k === "マリノス戦" || k === "日本代表戦") {
      var vs = matchOpponentName(ev);
      var s = day + (k === "マリノス戦" ? "はマリノス戦です。" : k === "日本代表戦" ? "は日本代表戦です。" : "は試合です。");
      if (vs) s += "対戦相手は" + vs + "です。";
      var venue = matchVenueName(ev);
      if (venue) s += "場所は" + venue + "です。";
      t = matchKickClock(ev);
      if (t) s += "キックオフは" + t + "です。";
      var leaveS = speakClock(briefHm(ev));
      if (leaveS && leaveS !== t) s += "出発は" + leaveS + "です。";
      return s + speakEventWx(ev);
    }
    if (k === "合宿") {
      var g = day + "は合宿です。";
      if (t) g += t + "からです。";
      if (String(ev.venue || "").trim()) g += "場所は" + String(ev.venue).trim() + "です。";
      return g + speakEventWx(ev);
    }
    var p = day + "は練習です。";
    if (t) p += t + "からです。";
    if (String(ev.venue || "").trim()) p += "場所は" + String(ev.venue).trim() + "です。";
    return p + speakEventWx(ev);
  }
  function speakMiscEv(ev, weekly, dayWord) {
    var k = canonicalKind(ev.kind);
    var label = k === "私用" ? "私用" : "単発";
    var title = String(ev.title || "").trim();
    if (title === label || title === "単発") title = "";
    var t = speakClock(briefKick(ev) || briefHm(ev));
    var venue = String(ev.venue || "").trim();
    var s = "";
    if (isCancelledEv(ev)) {
      if (weekly) {
        var dc = parseLocalDate(eventIso(ev));
        return (dc ? WD[dc.getDay()] + "曜日、" : "") + label + "は中止です。";
      }
      return (dayWord || "今日") + "の" + label + "は中止です。";
    }
    if (weekly) {
      var d = parseLocalDate(eventIso(ev));
      s = (d ? WD[d.getDay()] + "曜日、" : "") + label;
      if (title) s += "、" + title;
      if (t) s += "、" + t + "から";
      s += "。";
    } else {
      s = (dayWord || "今日") + "の" + label + "は";
      if (title) s += title;
      else s += "あります";
      if (t) s += "、" + t + "から";
      s += "。";
    }
    if (venue) s += "場所は" + venue + "です。";
    return s;
  }
  function speakWeekSlotEv(ev) {
    var d = parseLocalDate(eventIso(ev));
    var dow = d ? WD[d.getDay()] + "曜日" : "";
    var k = canonicalKind(ev.kind);
    var cat = matchCatSpeakLabel(ev);
    var kindWord = k === "match" ? "試合" : (k === "合宿" ? "合宿" : "練習");
    if (isCancelledEv(ev)) return dow + "、" + (cat ? cat : "") + kindWord + "は中止です。";
    var s = dow + "、" + (cat ? cat : "") + kindWord + "です。";
    if (k === "match") {
      var vs = matchOpponentName(ev);
      var venue = matchVenueName(ev);
      s += speakLeagueText(ev);
      if (vs) s += "対戦相手は" + vs.replace(/\s*\/\s*/g, "と") + "です。";
      if (venue) s += "場所は" + venue.replace(/\s*\/\s*/g, "と") + "です。";
      if (ev.groupEvents && ev.groupEvents.length > 1) {
        var kicks = uniqueNonempty(ev.groupEvents.map(function (x) { return matchKickClock(x); }));
        if (kicks.length) s += "キックオフは" + kicks.join("と") + "です。";
        return s;
      }
      var t = matchKickClock(ev);
      if (t) s += "キックオフは" + t + "です。";
      return s;
    }
    var t2 = speakClock(briefKick(ev) || briefHm(ev));
    if (t2) s += t2 + "からです。";
    var venue2 = matchVenueName(ev) || String((ev && ev.venue) || "").trim();
    if (venue2) s += "場所は" + venue2 + "です。";
    return s;
  }
  function weekWeekendSpeakParts(onlyIso, parent) {
    var rows = upcomingOnly(regaliaWeekendEvents(parent));
    var days = weekendMatchDays(parent);
    if (onlyIso) days = days.filter(function (iso) { return iso === onlyIso; });
    var cats = ["u13", "u14", "u15"];
    var parts = [];
    var seen = {};
    days.forEach(function (iso) {
      cats.forEach(function (cat) {
        collapseFutsalMatchCards(catMatchList(rows, iso, cat)).forEach(function (ev) {
          var key = eventSpeakKey(ev);
          if (seen[key]) return;
          seen[key] = 1;
          parts.push(speakWeekSlotEv(ev));
        });
      });
    });
    return parts;
  }
  function weekWxSpeakParts(wx, today) {
    var parts = [];
    var locs = [
      { label: "藤が丘", loc: wx.aoba },
      { label: "麻溝台", loc: wx.saga }
    ];
    (wx.days || []).forEach(function (iso) {
      if (String(iso || "") < today) return;
      var d = parseLocalDate(iso);
      var dow = d ? WD[d.getDay()] + "曜日" : "";
      var locParts = [];
      locs.forEach(function (item) {
        var byDate = {};
        ((item.loc && item.loc.days) || []).forEach(function (x) { byDate[x.date] = x; });
        var w = byDate[iso] || { date: iso };
        var rv = rainVisual(w, locHourly(item.loc, iso));
        if (rv.kind !== "mid" && rv.kind !== "heavy") return;
        locParts.push(item.label + "は" + (rv.kind === "heavy" ? "大雨" : "雨") + "です。");
      });
      if (locParts.length) parts.push(dow + "。" + locParts.join(""));
    });
    return parts;
  }
  function speakWeekMarinos(ev) {
    var d = parseLocalDate(eventIso(ev));
    var dow = d ? WD[d.getDay()] + "曜日" : "";
    var label = canonicalKind(ev.kind) === "日本代表戦" ? "日本代表戦" : "マリノス戦";
    if (isCancelledEv(ev)) return dow + "、" + label + "は中止です。";
    var vs = matchOpponentName(ev);
    var venue = matchVenueName(ev);
    var t = matchKickClock(ev);
    var s = dow + "、" + label + "です。";
    s += speakLeagueText(ev);
    if (vs) s += "対戦相手は" + vs + "です。";
    if (venue) s += "場所は" + venue + "です。";
    if (t) s += "キックオフは" + t + "です。";
    return s;
  }
  function speakTransit() {
    var t = homeTransit || (lastData && lastData.transit);
    var lines = (t && t.lines) || [];
    if (!lines.length) return "";
    var delay = [];
    var stop = [];
    var i;
    for (i = 0; i < lines.length; i++) {
      var ln = lines[i];
      var mark = lineMark(ln.name);
      var spoken = mark.speak || mark.cap;
      if (ln.status === "stop") stop.push(spoken);
      else if (ln.status && ln.status !== "normal") delay.push(spoken);
    }
    if (!delay.length && !stop.length) return "電車は平常運転です。";
    var s = "";
    if (stop.length) s += stop.join("、") + "は運転を見合わせています。";
    if (delay.length) s += delay.join("、") + "は遅れています。";
    return s;
  }
  function briefSpeakText(forTomo) {
    var iso = forTomo ? addDaysIso(todayStr(), 1) : todayStr();
    var dayWord = forTomo ? "明日" : "今日";
    var rows = upcomingOnly(briefDayEvents(iso));
    var juku = rows.filter(function (ev) { return canonicalKind(ev.kind) === "塾"; });
    var soccer = ownBeforeMarinos(rows.filter(isSoccerEv));
    var misc = rows.filter(isMiscEv);
    var parts = [];
    if (!forTomo) parts.push(departSpeakText());
    if (juku.length) {
      parts.push(dayWord + "の塾は、" + juku.map(function (ev) {
        var sub = jukuSubjectLabel(ev);
        var t = speakClock(briefKick(ev) || briefHm(ev));
        return sub + (t ? "、" + t + "から" : "");
      }).join("。") + "。");
    }
    if (soccer.length) parts.push(soccer.map(function (ev) { return speakSoccerEv(ev, dayWord); }).join(""));
    if (misc.length) parts.push(misc.map(function (ev) { return speakMiscEv(ev, false, dayWord); }).join(""));
    parts.push(speakWxBrief("藤が丘", "aoba", iso));
    parts.push(speakWxBrief("麻溝台", "sagamihara", iso));
    if (!forTomo) parts.push(speakTransit());
    return parts.join("");
  }
  function weekHeadSpeakText(parent) {
    var h = weekHeadData(parent);
    var wx = weekHeadWxSrc(parent);
    var today = todayStr();
    var parts = [];
    weekWeekendSpeakParts(null, parent).forEach(function (s) { parts.push(s); });
    if (!isRenkyuWeekend(parent)) {
      upcomingOnly(h.marinos || []).forEach(function (ev) { parts.push(speakWeekMarinos(ev)); });
    }
    upcomingOnly(h.misc || []).forEach(function (ev) { parts.push(speakMiscEv(ev, true)); });
    weekWxSpeakParts(wx, today).forEach(function (s) { parts.push(s); });
    var body = parts.join("");
    if (!body) return "";
    return (isNextWeekHead(parent) ? "来週。" : "") + body;
  }
  function phoneSliceSpeakText(parent, slice) {
    if (parent === "brief" || parent === "tomo") {
      var forTomo = parent === "tomo";
      var iso = forTomo ? addDaysIso(todayStr(), 1) : todayStr();
      var dayWord = forTomo ? "明日" : "今日";
      var rows = upcomingOnly(briefDayEvents(iso));
      if (slice === "juku") {
        var juku = rows.filter(function (ev) { return canonicalKind(ev.kind) === "塾"; });
        if (!juku.length) return "";
        return dayWord + "の塾は、" + juku.map(function (ev) {
          if (isCancelledEv(ev)) return "中止";
          var sub = jukuSubjectLabel(ev);
          var t = speakClock(briefKick(ev) || briefHm(ev));
          return sub + (t ? "、" + t + "から" : "");
        }).join("。") + "。";
      }
      if (slice === "soccer") {
        return ownBeforeMarinos(rows.filter(isSoccerEv)).map(function (ev) { return speakSoccerEv(ev, dayWord); }).join("");
      }
      if (slice === "misc") {
        return rows.filter(isMiscEv).map(function (ev) { return speakMiscEv(ev, false, dayWord); }).join("");
      }
      if (slice === "wx") {
        return speakWxBrief("藤が丘", "aoba", iso) + speakWxBrief("麻溝台", "sagamihara", iso);
      }
      if (slice === "transit") return speakTransit();
      return "";
    }
    if (parent === "weekHead" || parent === "nextWeekHead") {
      var h = weekHeadData(parent);
      var wx = weekHeadWxSrc(parent);
      var today = todayStr();
      var parts = [];
      if (slice === "juku") {
        var jukuW = upcomingOnly(h.juku || []);
        if (jukuW.length) {
          parts.push(weekHeadWord(parent) + "の塾は、");
          jukuW.forEach(function (ev) {
            var d = parseLocalDate(eventIso(ev));
            var dow = d ? WD[d.getDay()] + "曜日" : "";
            if (isCancelledEv(ev)) { parts.push((dow ? dow + "、" : "") + "中止。"); return; }
            var sub = jukuSubjectLabel(ev);
            var t = speakClock(briefKick(ev) || briefHm(ev));
            parts.push((dow ? dow + "、" : "") + sub + (t ? "、" + t + "から" : "") + "。");
          });
        }
      } else if (slice === "u13") {
        upcomingOnly(h.u13Activity || []).forEach(function (ev) {
          parts.push(speakWeekSlotEv(ev));
        });
      } else if (isWeekendPhoneSlice(slice)) {
        weekWeekendSpeakParts(weekendIsoForSlice(slice, parent), parent).forEach(function (s) { parts.push(s); });
      } else if (slice === "miscMarinos") {
        parts.push(weekHeadWord(parent) + "その他の予定です。");
        upcomingOnly(h.marinos || []).forEach(function (ev) { parts.push(speakWeekMarinos(ev)); });
        upcomingOnly(h.misc || []).forEach(function (ev) { parts.push(speakMiscEv(ev, true)); });
      } else if (slice === "wx") {
        weekWxSpeakParts(wx, today).forEach(function (s) { parts.push(s); });
      }
      var bodyW = parts.join("");
      if (!bodyW) return "";
      if (isNextWeekHead(parent) && slice !== "miscMarinos" && slice !== "juku") return "来週。" + bodyW;
      return bodyW;
    }
    if (parent === "study") return studySpeakText();
    return "";
  }
  window.DashSpeakStart = function (id) {
    if (String(id) !== speakIdOf(speakChunkI)) return;
    appLog({ event: "speak_start", id: String(id), chunk: speakChunkI });
  };
  window.DashSpeakDone = function (ok, id) {
    if (String(id) !== speakIdOf(speakChunkI)) return;
    if (!speakChunks.length) return;
    var chunk = speakChunks[speakChunkI] || "";
    var elapsed = Date.now() - speakChunkAt;
    var minMs = speakMinElapsedMs(chunk);
    if (ok && elapsed < minMs) {
      appLog({ event: "speak_done_too_fast", id: String(id), elapsed: elapsed, min: minMs, n: chunk.length });
      return;
    }
    appLog({ event: ok ? "speak_done" : "speak_err", id: String(id), elapsed: elapsed, n: chunk.length });
    speakChunkI += 1;
    if (speakChunkI < speakChunks.length) speakCurrentChunk();
    else finishSpeakPage();
  };

  function setViewMode(mode) {
    if (mode !== "focus" && mode !== "week") return;
    if (fetchLock) {
      toast("読み込み中です");
      return;
    }
    if (mode === "week") weekOffset = weekTlOffsetContaining(focusDays()[0]);
    if (mode === "focus") focusDayOffset = 0;
    try { localStorage.setItem("dashViewMode", mode); } catch (e) {}
    selectPage(mode);
  }

  window.DashTakumiSpeakText = function () { return takumiSpeakText(); };
  window.DashDepartSpeakText = function () { return departSpeakText(); };
  window.DashWeekColor = function (which) {
    if (consumeKioskKey()) return;
    noteInput(true);
    if (pageKey !== "focus" && pageKey !== "week") {
      pageKey = "focus";
      viewMode = "focus";
      setPanelVisibility();
      syncFilterUi();
    }
    if (fetchLock) {
      toast("読み込み中です");
      return;
    }
    if (viewMode === "focus") {
      if (which === "today" && focusDayOffset === 0 && lastData) {
        toast("今日と明日を表示中");
        return;
      }
      closeWxDetail();
      closeEvDetail();
      if (which === "prev") focusDayOffset -= 2;
      else if (which === "next") focusDayOffset += 2;
      else focusDayOffset = 0;
      uiMode = "event";
      apply._focused = false;
      $("range-line").textContent = "予定(2日)　読み込み中…";
      $("status").textContent = "読み込み中…";
      setWeekBusy(true, which);
      load();
      return;
    }
    if (which === "today" && weekOffset === 0 && lastData) {
      toast("今日からの7日間を表示中");
      return;
    }
    closeWxDetail();
    closeEvDetail();
    if (which === "prev") weekOffset -= 1;
    else if (which === "next") weekOffset += 1;
    else weekOffset = 0;
    uiMode = "event";
    apply._focused = false;
    $("range-line").textContent = weekLabel(weekOffset) + "　読み込み中…";
    $("status").textContent = "読み込み中…";
    setWeekBusy(true, which);
    load();
  };
  window.DashWeek = function (delta) {
    window.DashWeekColor(delta < 0 ? "prev" : (delta > 0 ? "next" : "today"));
  };
  window.DashKey = function (dir) {
    if (consumeKioskKey()) return;
    noteInput(true);
    // 巡回を一時停止中は決定キーで再開（ボタンのclickはpreventDefaultで発火しないため）
    if (dir === "ok" && kioskPaused && !isPhone() && $("settings").hidden && !evDetailOpen && uiMode !== "filter" && !pageSelOwnsOk()) {
      resumeKioskCycle();
      return;
    }
    if (!$("settings").hidden) {
      if (dir === "up") { settingsSel -= 1; syncSettingsFocus(); }
      else if (dir === "down") { settingsSel += 1; syncSettingsFocus(); }
      else if (dir === "ok") {
        var btns = settingsButtons();
        if (btns[settingsSel]) btns[settingsSel].click();
      }
      return;
    }
    if (evDetailOpen) {
      if (dir === "ok") closeEvDetail();
      return;
    }
    var days = (lastData && lastData.days) || [];
    if (wxDetailDate) {
      if (dir === "left" || dir === "right") {
        wxCol = Math.max(0, Math.min(days.length - 1, wxCol + (dir === "right" ? 1 : -1)));
        tlCol = wxCol;
        openWxDetail(days[wxCol]);
      }
      return;
    }
    if (uiMode === "wx") {
      if (dir === "left") { wxCol = Math.max(0, wxCol - 1); tlCol = wxCol; }
      else if (dir === "right") { wxCol = Math.min(Math.max(0, days.length - 1), wxCol + 1); tlCol = wxCol; }
      else if (dir === "up") {
        if (wxRow > 0) wxRow = 0;
        else if (colEvents(wxCol).length) {
          uiMode = "event";
          tlCol = wxCol;
          tlIdx = colEvents(wxCol).length - 1;
          syncFilterUi();
        } else {
          uiMode = "filter";
          syncFilterUi();
        }
      } else if (dir === "down") wxRow = 1;
      else if (dir === "ok" && days[wxCol]) openWxDetail(days[wxCol]);
      syncCursor();
      return;
    }
    if (uiMode === "filter") {
      if (dir === "left") filterSel = Math.max(0, filterSel - 1);
      else if (dir === "right") filterSel = Math.min(filterSelMax(), filterSel + 1);
      if (dir === "left" || dir === "right") {
        syncFilterUi();
        syncCursor();
        return;
      }
      if (dir === "ok") {
        if (filterSel === 0) setShowAll(false);
        else if (filterSel === 1) setShowAll(true);
        else selectPage(PAGE_KEYS[filterSel - 2]);
        syncFilterUi();
        syncCursor();
        return;
      }
      if (dir === "down") {
        uiMode = "event";
        if (pageKey === "focus" || pageKey === "week") {
          var t = lastData && lastData.today;
          var idx = t ? days.indexOf(t) : 0;
          if (idx < 0) idx = 0;
          if (colEvents(idx).length) {
            tlCol = idx;
            tlIdx = 0;
          } else {
            tlCol = idx;
          }
        }
        syncFilterUi();
      }
      syncCursor();
      return;
    }
    if (pageSelKey(dir)) return;
    if (pageKey !== "focus" && pageKey !== "week") {
      if (dir === "up") {
        uiMode = "filter";
        filterSel = 2 + Math.max(0, PAGE_KEYS.indexOf(pageKey));
        syncFilterUi();
      }
      return;
    }
    if (dir === "up") {
      if (tlIdx > 0) tlIdx -= 1;
      else {
        uiMode = "filter";
        filterSel = 2 + Math.max(0, PAGE_KEYS.indexOf(pageKey));
        syncFilterUi();
      }
      syncCursor();
      return;
    }
    if (dir === "down") {
      var list = colEvents(tlCol);
      if (tlIdx + 1 < list.length) tlIdx += 1;
      else {
        uiMode = "wx";
        wxCol = tlCol;
        wxRow = 0;
        syncFilterUi();
      }
      syncCursor();
      return;
    }
    if (dir === "left" || dir === "right") {
      var cur = currentEvent();
      moveToCol(tlCol + (dir === "right" ? 1 : -1), cur ? cur._ds : 12 * 60);
      syncFilterUi();
      syncCursor();
      return;
    }
    if (dir === "ok") openEvDetail();
  };
  // ダイニングTV: 左右スワイプでヘッダーのページ順に1ページずつ移動（端で折り返す）
  window.DashRemoteSwipe = function (dir) {
    if (!isRemote()) return;
    rebuildPageLists();
    var n = PAGE_KEYS.length;
    if (!n) return;
    var i = PAGE_KEYS.indexOf(pageKey);
    if (i < 0) i = 0;
    selectPage(PAGE_KEYS[(i + (dir === "left" ? 1 : n - 1)) % n]);
  };
  // ダイニングTV: 端末キャッシュを先に描画したあと、最新データが届いたら取り直す
  window.DashReload = function () {
    load();
  };
  window.DashPhoneSwipe = function (dir) {
    if (!isPhone()) return;
    refreshKioskQueue();
    var i = kioskQueue.indexOf(kioskKey);
    if (i < 0) i = 0;
    var n = kioskQueue.length;
    if (!n) return;
    var next = kioskQueue[(i + (dir === "left" ? 1 : n - 1)) % n];
    if (kioskOn && !kioskPaused) showKioskPage(next);
    else selectPage(next);
  };
  window.DashPhoneTap = function () {
    if (!isPhone()) return;
    if (!$("settings").hidden) return;
    toggleKioskPause();
  };
  window.DashSettings = function () {
    if (consumeKioskKey()) return;
    if (kioskOn) pauseKioskCycle();
    else noteInput(true);
    showSettings($("settings").hidden);
  };
  window.DashBack = function () {
    if (consumeKioskKey()) return;
    if (!$("settings").hidden) {
      showSettings(false);
      return;
    }
    if (kioskOn) {
      pauseKioskCycle();
      showSettings(true);
      return;
    }
    noteInput(true);
    if (pageKey === "wx") {
      selectPage("focus");
      return;
    }
    if (evDetailOpen) {
      closeEvDetail();
      return;
    }
    if (wxDetailDate) {
      closeWxDetail();
      uiMode = "wx";
      syncCursor();
      return;
    }
    if (uiMode === "wx") {
      if (colEvents(wxCol).length) {
        uiMode = "event";
        tlCol = wxCol;
        tlIdx = colEvents(wxCol).length - 1;
      } else {
        uiMode = "filter";
      }
      syncFilterUi();
      syncCursor();
      return;
    }
    showSettings(true);
  };

  function setShowAll(v) {
    if (viewMode === "week") {
      showAllWeek = !!v;
      try { localStorage.setItem("dashShowAllWeek", showAllWeek ? "1" : "0"); } catch (e) {}
    } else {
      showAllFocus = !!v;
      try { localStorage.setItem("dashShowAllFocus", showAllFocus ? "1" : "0"); } catch (e) {}
    }
    if (lastData) apply(lastData);
    else syncFilterUi();
  }

  function goPage(key) {
    noteInput(true);
    rebuildPageLists();
    var i = PAGE_KEYS.indexOf(key);
    filterSel = i >= 0 ? 2 + i : 2;
    selectPage(key);
  }
  function bind() {
    rebuildPageLists();
    try {
      var focusAll = localStorage.getItem("dashShowAllFocus");
      showAllFocus = focusAll == null ? true : focusAll === "1";
      var weekAll = localStorage.getItem("dashShowAllWeek");
      if (weekAll == null) {
        showAllWeek = localStorage.getItem("dashShowAll") === "1";
      } else {
        showAllWeek = weekAll === "1";
      }
      var vm = localStorage.getItem("dashViewMode");
      if (vm === "week" || vm === "focus") viewMode = vm;
      var pg = localStorage.getItem("dashPage");
      if (pg === "transit") pg = "brief";
      var storedParent = parentPage(pg);
      if (storedParent === "tomo" && !afterSixPm()) {
        pg = "brief";
        storedParent = "brief";
      }
      if (storedParent === "nextWeekHead" && !nextWeekHeadAvailable()) {
        pg = "weekHead";
        storedParent = "weekHead";
      }
      if (storedParent === "studyTodo") {
        pg = "study";
        storedParent = "study";
      }
      if (PAGE_KEYS.indexOf(storedParent) >= 0) {
        pageKey = storedParent;
        phoneSlice = isPhone() ? sliceOf(pg) : "";
        kioskKey = isPhone() ? phoneQueueKey(pageKey, phoneSlice) : pageKey;
      }
      if (isPhone() && (pageKey === "focus" || pageKey === "week")) {
        pageKey = "brief";
        phoneSlice = "";
        kioskKey = "brief";
      }
      if (pageKey === "week") viewMode = "week";
      if (studyDebug()) {
        pageKey = "study";
        phoneSlice = "";
        kioskKey = "study";
      }
    } catch (e) { showAllFocus = true; showAllWeek = false; }
    setPanelVisibility();
    syncBodyClass();
    syncPhoneLayout();
    $("btn-close").addEventListener("click", function () { showSettings(false); });
    if ($("kiosk-resume")) {
      $("kiosk-resume").addEventListener("click", function () {
        if (kioskPaused) resumeKioskCycle();
      });
    }
    if ($("btn-pause")) {
      $("btn-pause").addEventListener("click", function () {
        toggleKioskPause();
        showSettings(false);
      });
    }
    $("btn-exit").addEventListener("click", function () {
      if (window.SonyBridge && SonyBridge.exit) SonyBridge.exit();
    });
    if ($("btn-speak")) {
      $("btn-speak").addEventListener("click", function () {
        if (!canSpeak()) return;
        var on = !speakEnabled();
        try { localStorage.setItem("dashSpeak", on ? "1" : "0"); } catch (e) {}
        if (!on) stopPageSpeak();
        else maybeSpeakPage(kioskKey);
        syncSpeakBtn();
      });
    }
    syncSpeakBtn();
    $("btn-u13").addEventListener("click", function () { noteInput(true); filterSel = 0; setShowAll(false); });
    $("btn-all").addEventListener("click", function () { noteInput(true); filterSel = 1; setShowAll(true); });
    $("btn-brief").addEventListener("click", function () { goPage("brief"); });
    if ($("btn-tomo")) $("btn-tomo").addEventListener("click", function () { goPage("tomo"); });
    if ($("btn-study")) $("btn-study").addEventListener("click", function () { goPage("study"); });
    $("btn-focus").addEventListener("click", function () { goPage("focus"); });
    $("btn-wx").addEventListener("click", function () { goPage("wx"); });
    $("btn-week-head").addEventListener("click", function () { goPage("weekHead"); });
    if ($("btn-next-week-head")) {
      $("btn-next-week-head").addEventListener("click", function () { goPage("nextWeekHead"); });
    }
    $("btn-week").addEventListener("click", function () { goPage("week"); });
    if ($("btn-standings")) $("btn-standings").addEventListener("click", function () { goPage("standings"); });
    if ($("btn-takumi")) $("btn-takumi").addEventListener("click", function () { goPage("takumi"); });
    if ($("btn-todo")) $("btn-todo").addEventListener("click", function () { goPage("todo"); });
    if ($("btn-study-home")) $("btn-study-home").addEventListener("click", function () { goPage("studyHome"); });
    if ($("btn-winter")) $("btn-winter").addEventListener("click", function () { goPage("winter"); });
    $("wk-prev").addEventListener("click", function () { noteInput(true); window.DashWeekColor("prev"); });
    $("wk-today").addEventListener("click", function () { noteInput(true); window.DashWeekColor("today"); });
    $("wk-next").addEventListener("click", function () { noteInput(true); window.DashWeekColor("next"); });
  }

  // 昼(6:00-21:59)=案A、夜(22:00-5:59)=案B。TV/PC/iPhone/LIFF共通。
  function applyTheme(h) {
    var night = h >= 22 || h < 6;
    var root = document.documentElement;
    var want = night ? "theme-night" : "theme-day";
    if (root.classList.contains(want)) return;
    root.classList.remove("theme-day", "theme-night");
    root.classList.add(want);
    syncStudyTheme();
  }
  function tickClock() {
    var n = new Date();
    $("clock").textContent = pad(n.getHours()) + ":" + pad(n.getMinutes());
    var day = todayStr();
    var prevDay = clockDay;
    if (prevDay && prevDay !== day) {
      appLog({ event: "day_roll", from: prevDay, to: day });
      cacheWeek = null;
      weekTriedAt = 0;
      cacheWeekTl = null;
      cacheFocus = null;
      homeBriefing = null;
      load();
      loadStudy();
      if (isTakumiPage(pageKey)) renderTakumi();
      loadTodos();
    }
    clockDay = day;
    if (prevDay) prefetchWeek();
    var h = n.getHours();
    $("night").hidden = !(h >= 23 || h < 6);
    applyTheme(h);
    rebuildPageLists();
    renderTodayStrip(false);
    if (pageKey === "nextWeekHead" && !nextWeekHeadAvailable()) selectPage("weekHead");
    else if (pageKey === "tomo" && !afterSixPm()) selectPage("brief");
    else syncFilterUi();
    if (kioskOn || isPhone()) refreshKioskQueue();
    if (isWeekHeadPage(pageKey)) {
      var st = weekEventsPastStamp();
      if (st !== weekPastStamp) renderWeekHeadline();
    }
    if (isBriefPage(pageKey)) {
      var bst = briefEventsPastStamp();
      if (bst !== briefPastStamp) renderBriefing();
    }
    var quiet = speakQuietHours();
    if (quietSpeakLatch === null) quietSpeakLatch = quiet;
    if (quiet) {
      if (!quietSpeakLatch) {
        var wasAwait = kioskAwaitSpeak;
        if (isPhone()) {
          speakSeq += 1;
          kioskAwaitSpeak = false;
        } else {
          stopPageSpeak();
        }
        if (kioskOn && wasAwait) armKioskAdvance(PAGE_MS);
        appLog({ event: "speak_quiet_enter" });
      }
      quietSpeakLatch = true;
    } else if (quietSpeakLatch) {
      quietSpeakLatch = false;
      appLog({ event: "speak_quiet_leave" });
      if (isPhone() && kioskOn && !kioskPaused) {
        if (!trySpeakPage(kioskKey, true)) armKioskAdvance(PAGE_MS);
      }
    }
  }

  function init() {
    bind();
    tickClock();
    setInterval(tickClock, 10000);
    load();
    loadStudy();
    loadStandings();
    loadTakumi();
    loadTodos();
    if (studyDebug()) selectPage("study");
    if (isRemote()) selectPage("brief");
    resetIdle();
    setInterval(function () { load(); }, 5 * 60 * 1000);
    // Wi-Fi 復帰・画面復帰ですぐ取り直す（TV の待機復帰後に古い画面のまま残らないように）
    window.addEventListener("online", function () { load(); loadStudy(); loadStandings(); });
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden && Date.now() - lastLoadOkAt > 2 * 60 * 1000) load();
    });
    setInterval(function () { loadStudy(); }, 5 * 60 * 1000);
    setInterval(function () { loadStandings(); }, 5 * 60 * 1000);
    setInterval(function () { loadTakumi(); }, 15 * 60 * 1000);
    setInterval(function () { loadTodos(); }, 5 * 60 * 1000);
    document.addEventListener("keydown", function (ev) {
      window.DashNoteInput();
      var k = ev.keyCode;
      if (k === 37 || k === 21) { ev.preventDefault(); window.DashKey("left"); }
      else if (k === 39 || k === 22) { ev.preventDefault(); window.DashKey("right"); }
      else if (k === 38 || k === 19) { ev.preventDefault(); window.DashKey("up"); }
      else if (k === 40 || k === 20) { ev.preventDefault(); window.DashKey("down"); }
      else if (k === 13 || k === 23) { ev.preventDefault(); window.DashKey("ok"); }
      else if (k === 404 || k === 184 || k === 112) { ev.preventDefault(); window.DashWeekColor("prev"); }
      else if (k === 406 || k === 186 || k === 114) { ev.preventDefault(); window.DashWeekColor("today"); }
      else if (k === 405 || k === 185 || k === 113) { ev.preventDefault(); window.DashWeekColor("next"); }
      else if (k === 403 || k === 183 || k === 115) { ev.preventDefault(); window.DashSettings(); }
      else if (k === 4 || k === 8 || k === 27 || k === 461) { ev.preventDefault(); window.DashBack(); }
      // 一時停止中: ヘッダー選択中は再開ボタンのフォーカス枠を外し、それ以外は戻す（2026-12-24）
      setTimeout(function () {
        var rb = $("kiosk-resume");
        if (!rb || !kioskPaused) return;
        if (uiMode === "filter") rb.blur(); else focusResumeBtn();
      }, 0);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
