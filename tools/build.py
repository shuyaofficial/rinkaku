#!/usr/bin/env python3
"""輪郭シリーズ 静的サイトジェネレータ。

course.json を検証し、同フォルダに course-data.js / index.html / booklet.html /
slides.html の4点を生成する。catalog.json を原子的に更新し、カタログトップ
（研修自作/index.html）を再生成する。Python標準ライブラリのみ使用。

CLI:
  build.py <course.json>       検証→4点生成→catalog更新→カタログトップ再生成
  build.py --latest            未処理/古い研修を全て処理（日次ジョブ用）
  build.py --rebuild-catalog   catalog.jsonからカタログトップだけ再生成
  --no-catalog                 catalog更新とトップ再生成を抑止（テスト用）
"""

import html
import json
import os
import re
import sys
import tempfile
from datetime import date

# ===== パス定数 =====
TOOLS_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.dirname(TOOLS_DIR)
TEMPLATE_DIR = os.path.join(TOOLS_DIR, "templates")
KENSHU_DIR = os.path.join(ROOT_DIR, "研修")
CATALOG_PATH = os.path.join(KENSHU_DIR, "catalog.json")
CATALOG_TOP_PATH = os.path.join(ROOT_DIR, "index.html")

ID_RE = re.compile(r"^[a-z0-9-]+-[0-9]{3}$")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}(-\d+)?$")
BODY_TYPES = {"p", "list", "science", "example", "key"}
P_LIMIT = 170 + 20  # 字数上限（170字 + 20字許容）

CHAPTER_KANJI = "一二三四五六七八九十"


class ValidationError(Exception):
    """検証失敗をまとめて運ぶ例外。"""

    def __init__(self, errors):
        self.errors = errors
        super().__init__("\n".join(errors))


# ============================================================
# 検証
# ============================================================

def validate(course, catalog, check_catalog):
    """course.json 全体を検証。理由の全件リストを返す（空なら合格）。"""
    errs = []
    if not isinstance(course, dict):
        return ["ルートがオブジェクトではありません"]
    _check_top_keys(course, errs)
    _check_id(course, errs)
    _check_chapters(course, errs)
    _check_sources(course, errs)
    if check_catalog and catalog is not None:
        _check_against_catalog(course, catalog, errs)
    return errs


def _check_top_keys(course, errs):
    """必須トップキーの存在とクロージングを確認する。"""
    required = ["id", "num", "name", "title", "tagline",
                "estimatedMinutes", "sources", "chapters", "closing"]
    for k in required:
        if k not in course:
            errs.append(f"必須キー '{k}' がありません")
    closing = course.get("closing")
    if closing is not None:
        if not isinstance(closing, dict) or "message" not in closing or "sub" not in closing:
            errs.append("closing に message / sub が必要です")


def _check_id(course, errs):
    """id 形式と num が整数であることを確認する。"""
    cid = course.get("id")
    if isinstance(cid, str) and not ID_RE.match(cid):
        errs.append(f"id '{cid}' が形式 ^[a-z0-9-]+-[0-9]{{3}}$ に一致しません")
    if "num" in course and not isinstance(course.get("num"), int):
        errs.append("num は整数である必要があります")


def _check_sources(course, errs):
    """sources.analyses の日付形式を確認する。"""
    sources = course.get("sources")
    if not isinstance(sources, dict):
        errs.append("sources はオブジェクトである必要があります")
        return
    analyses = sources.get("analyses")
    if not isinstance(analyses, list):
        errs.append("sources.analyses は配列である必要があります")
        return
    for d in analyses:
        if not isinstance(d, str) or not DATE_RE.match(d):
            errs.append(f"sources.analyses の日付形式が不正です: {d!r}")


def _check_chapters(course, errs):
    """章数3、各章のレッスン3・クイズ3、批判・演習の存在を確認する。"""
    chapters = course.get("chapters")
    if not isinstance(chapters, list):
        errs.append("chapters は配列である必要があります")
        return
    if len(chapters) != 3:
        errs.append(f"chapters はちょうど3章必要です（現在 {len(chapters)}）")
    for i, ch in enumerate(chapters, 1):
        if not isinstance(ch, dict):
            errs.append(f"第{i}章がオブジェクトではありません")
            continue
        for k in ("title", "subtitle", "intro", "critique", "exercise"):
            if k not in ch:
                errs.append(f"第{i}章に '{k}' がありません")
        _check_critique_exercise(i, ch, errs)
        _check_lessons(i, ch.get("lessons"), errs)
        _check_quiz(i, ch.get("quiz"), errs)


def _check_critique_exercise(i, ch, errs):
    """章の批判(claim/counter)と演習(steps 2〜4)を確認する。"""
    crit = ch.get("critique")
    if isinstance(crit, dict):
        if "claim" not in crit or "counter" not in crit:
            errs.append(f"第{i}章 critique に claim / counter が必要です")
    ex = ch.get("exercise")
    if isinstance(ex, dict):
        steps = ex.get("steps")
        if not isinstance(steps, list) or not (2 <= len(steps) <= 4):
            errs.append(f"第{i}章 exercise.steps は2〜4項目である必要があります")


def _check_lessons(i, lessons, errs):
    """レッスン数3と各レッスンの body を確認する。"""
    if not isinstance(lessons, list):
        errs.append(f"第{i}章 lessons が配列ではありません")
        return
    if len(lessons) != 3:
        errs.append(f"第{i}章はレッスン3つ必要です（現在 {len(lessons)}）")
    for j, ls in enumerate(lessons, 1):
        if not isinstance(ls, dict):
            errs.append(f"第{i}章 レッスン{j} がオブジェクトではありません")
            continue
        _check_body(i, j, ls.get("body"), errs)


def _check_body(i, j, body, errs):
    """body ブロック数4〜7、型5種、key末尾1個、p字数を確認する。"""
    where = f"第{i}章 レッスン{j}"
    if not isinstance(body, list):
        errs.append(f"{where} body が配列ではありません")
        return
    if not (4 <= len(body) <= 7):
        errs.append(f"{where} body は4〜7ブロック（現在 {len(body)}）")
    key_count = 0
    for k, blk in enumerate(body):
        if not isinstance(blk, dict) or blk.get("t") not in BODY_TYPES:
            errs.append(f"{where} ブロック{k + 1} の型が不正です（許可: p/list/science/example/key）")
            continue
        t = blk["t"]
        if t == "key":
            key_count += 1
            if k != len(body) - 1:
                errs.append(f"{where} key は body の末尾に置く必要があります")
        if t == "p" and isinstance(blk.get("text"), str) and len(blk["text"]) > P_LIMIT:
            errs.append(f"{where} ブロック{k + 1} の p が長すぎます（{len(blk['text'])}字 > {P_LIMIT}）")
    if key_count != 1:
        errs.append(f"{where} body の key はちょうど1個必要です（現在 {key_count}）")


def _check_quiz(i, quiz, errs):
    """クイズ数3、各設問の options4・answer範囲を確認する。"""
    if not isinstance(quiz, list):
        errs.append(f"第{i}章 quiz が配列ではありません")
        return
    if len(quiz) != 3:
        errs.append(f"第{i}章はクイズ3問必要です（現在 {len(quiz)}）")
    for j, q in enumerate(quiz, 1):
        if not isinstance(q, dict):
            errs.append(f"第{i}章 設問{j} がオブジェクトではありません")
            continue
        opts = q.get("options")
        if not isinstance(opts, list) or len(opts) != 4:
            errs.append(f"第{i}章 設問{j} は選択肢4つ必要です")
        ans = q.get("answer")
        if not isinstance(ans, int) or not (0 <= ans <= 3):
            errs.append(f"第{i}章 設問{j} の answer は0〜3の範囲である必要があります")


def _check_against_catalog(course, catalog, errs):
    """num == count+1、title/name が catalog と重複しないことを確認する。"""
    count = catalog.get("count", 0)
    num = course.get("num")
    if isinstance(num, int) and num != count + 1:
        errs.append(f"num は catalog.count+1（={count + 1}）である必要があります（現在 {num}）")
    my_num = course.get("num")
    for e in catalog.get("entries", []):
        if e.get("num") == my_num:
            continue  # 同一エントリの再ビルドは重複扱いしない
        if e.get("title") == course.get("title"):
            errs.append(f"title '{course.get('title')}' が既存研修と重複しています")
        if e.get("name") == course.get("name"):
            errs.append(f"name '{course.get('name')}' が既存研修と重複しています")


# ============================================================
# テンプレート / エスケープ補助
# ============================================================

def load_template(name):
    """templates/<name> を読み込んで文字列で返す。"""
    with open(os.path.join(TEMPLATE_DIR, name), encoding="utf-8") as f:
        return f.read()


def esc(value):
    """course.json 由来の文字列を html.escape する（None は空文字）。"""
    return html.escape("" if value is None else str(value))


def fill(template, mapping):
    """%%KEY%% 形式のプレースホルダを順に置換する。"""
    out = template
    for key, val in mapping.items():
        out = out.replace(f"%%{key}%%", val)
    return out


def chapter_letter(index):
    """0-3 を A-D の選択肢ラベルに変換する。"""
    return chr(ord("A") + index)


# ============================================================
# 生成: course-data.js
# ============================================================

def render_course_data(course):
    """course.json をそのまま const COURSE = {...}; に埋める。"""
    payload = json.dumps(course, ensure_ascii=False, indent=2)
    return f"const COURSE = {payload};\n"


# ============================================================
# 生成: app シェル (index.html)
# ============================================================

def render_app(course):
    """アプリシェル HTML を生成する。"""
    tmpl = load_template("app-shell.html")
    return fill(tmpl, {
        "TITLE": esc(course["title"]),
        "NAME": esc(course["name"]),
    })


# ============================================================
# 生成: 冊子 (booklet.html)
# ============================================================

def render_booklet(course):
    """冊子 HTML を生成する。"""
    tmpl = load_template("booklet.html")
    chapters = course["chapters"]
    quiz_total = sum(len(ch["quiz"]) for ch in chapters)
    lesson_total = sum(len(ch["lessons"]) for ch in chapters)
    composition = f"{len(chapters)}章{lesson_total}レッスン・演習{len(chapters)}本・確認クイズ{quiz_total}問"
    minutes = course["estimatedMinutes"]
    return fill(tmpl, {
        "TITLE": esc(course["title"]),
        "KICKER": esc(course["title"].split("「")[0]) or esc(course["name"]),
        "NAME": esc(course["name"]),
        "NAME_EN": esc(course["id"].rsplit("-", 1)[0]).upper(),
        "TAGLINE": esc(course["tagline"]),
        "AUDIENCE": "社会人2〜7年目の若手〜中堅",
        "DURATION": f"アプリ自習 約{esc(minutes)}分",
        "COMPOSITION": composition,
        "TOC_ITEMS": _booklet_toc(chapters),
        "CHAPTERS": "\n".join(_booklet_chapter(ci, ch) for ci, ch in enumerate(chapters, 1)),
        "CHAPTER_COUNT": esc(len(chapters)),
        "QUIZ_TOTAL": esc(quiz_total),
        "APPENDIX": "\n".join(_booklet_appendix_chapter(ci, ch) for ci, ch in enumerate(chapters, 1)),
        "CLOSING_MESSAGE": esc(course["closing"]["message"]),
        "CLOSING_SUB": esc(course["closing"]["sub"]),
    })


def _booklet_toc(chapters):
    """目次の各行を生成する。"""
    lines = []
    for ci, ch in enumerate(chapters, 1):
        label = f"{esc(ch['title'])} — {esc(ch['subtitle'])}"
        lines.append(f'      <li><a href="#c{ci}">{label}</a></li>')
    return "\n".join(lines)


def _booklet_chapter(ci, ch):
    """1章分の HTML（章見出し→レッスン→批判→演習→クイズ）を生成する。"""
    lessons = "\n".join(_booklet_lesson(ci, li, ls)
                        for li, ls in enumerate(ch["lessons"], 1))
    return f"""  <!-- ===================== 第{ci}章 {esc(ch['title'])} ===================== -->
  <section class="chapter" id="c{ci}">
    <div class="chapter-head">
      <div class="num">第{ci}章</div>
      <h1>{esc(ch['title'])}</h1>
      <p class="subtitle">{esc(ch['subtitle'])}</p>
    </div>
    <p class="chapter-intro">{esc(ch['intro'])}</p>

{lessons}

{_booklet_critique(ch['critique'])}

{_booklet_exercise(ci, ch['exercise'])}

{_booklet_quiz(ci, ch['quiz'])}
  </section>
"""


def _booklet_lesson(ci, li, ls):
    """1レッスン分の HTML（見出し＋body ブロック群）を生成する。"""
    blocks = "\n".join(_booklet_block(b) for b in ls["body"])
    minutes = ls.get("minutes", "")
    return f"""    <article class="lesson" id="c{ci}l{li}">
      <div class="lesson-head"><span class="lid">L{ci}-{li}</span><h2>{esc(ls['title'])}</h2><span class="minutes">{esc(minutes)}分</span></div>
{blocks}
    </article>"""


def _booklet_block(blk):
    """body ブロック1個を既存ビジュアル文法の HTML に変換する。"""
    t = blk["t"]
    if t == "p":
        return f'      <p>{esc(blk["text"])}</p>'
    if t == "list":
        items = "\n".join(f"        <li>{esc(x)}</li>" for x in blk.get("items", []))
        return f'      <ul>\n{items}\n      </ul>'
    if t == "science":
        return (f'      <div class="science">\n'
                f'        <div class="label">科学的根拠</div>\n'
                f'        <div class="title">{esc(blk.get("title"))}</div>\n'
                f'        <p class="text">{esc(blk.get("text"))}</p>\n'
                f'      </div>')
    if t == "example":
        return (f'      <div class="example">\n'
                f'        <div class="label">現場の例</div>\n'
                f'        <p>{esc(blk.get("text"))}</p>\n'
                f'      </div>')
    # key
    return (f'      <div class="key-line"><div class="label">この1行</div>'
            f'<p>{esc(blk.get("text"))}</p></div>')


def _booklet_critique(crit):
    """批判と反論ブロックを生成する。"""
    return f"""    <div class="critique">
      <h3>批判と反論</h3>
      <div class="claim"><div class="tag">批判</div><p>{esc(crit['claim'])}</p></div>
      <div class="counter"><div class="tag">反論</div><p>{esc(crit['counter'])}</p></div>
    </div>"""


def _booklet_exercise(ci, ex):
    """演習ブロックを生成する。"""
    steps = "\n".join(f"        <li>{esc(s)}</li>" for s in ex["steps"])
    note = f'      <p class="note">{esc(ex["note"])}</p>' if ex.get("note") else ""
    return f"""    <div class="exercise">
      <div class="tag">演習{ci}</div>
      <h3>{esc(ex['title'])}</h3>
      <ol>
{steps}
      </ol>
{note}
    </div>"""


def _booklet_quiz(ci, quiz):
    """本文中クイズ（設問＋選択肢＋解答リンク）を生成する。"""
    items = []
    for qi, q in enumerate(quiz, 1):
        opts = "\n".join(
            f'          <li data-letter="{chapter_letter(oi)}">{esc(o)}</li>'
            for oi, o in enumerate(q["options"]))
        items.append(f"""      <div class="quiz-item" id="q{ci}-{qi}">
        <div class="qnum">設問{qi}</div>
        <p class="qtext">{esc(q['q'])}</p>
        <ul class="options">
{opts}
        </ul>
        <p class="answer-link"><a href="#a{ci}-{qi}">解答と解説を見る →</a></p>
      </div>""")
    body = "\n".join(items)
    return f'    <div class="quiz-section">\n      <h3>確認クイズ</h3>\n{body}\n    </div>'


def _booklet_appendix_chapter(ci, ch):
    """巻末付録の1章分（解答と解説）を生成する。"""
    items = []
    for qi, q in enumerate(ch["quiz"], 1):
        letter = chapter_letter(q["answer"])
        correct = esc(q["options"][q["answer"]])
        items.append(f"""      <div class="answer-item" id="a{ci}-{qi}">
        <div class="qnum">設問{qi}</div>
        <p class="qtext">{esc(q['q'])}</p>
        <span class="correct">正解 {letter} — {correct}</span>
        <p class="explain">{esc(q.get('explain'))}</p>
        <a class="back-to-top" href="#q{ci}-{qi}">本文の設問に戻る ↑</a>
      </div>""")
    body = "\n".join(items)
    return (f'    <div class="appendix-chapter">\n'
            f'      <h2>第{ci}章 {esc(ch["title"])}</h2>\n{body}\n    </div>')


# ============================================================
# 生成: スライド (slides.html)
# ============================================================

def render_slides(course):
    """スライド HTML を生成する。枚数はデータから動的に決まる。"""
    tmpl = load_template("slides.html")
    slides = _build_slides(course)
    total = len(slides)
    rendered = "\n\n".join(_wrap_slide(idx, total, body)
                           for idx, body in enumerate(slides, 1))
    return fill(tmpl, {
        "TITLE": esc(course["title"]),
        "SLIDES": rendered,
    })


def _build_slides(course):
    """スライド本体（page-indicator を除く）のリストを組み立てる。"""
    chapters = course["chapters"]
    lesson_total = sum(len(ch["lessons"]) for ch in chapters)
    slides = [_slide_cover(course), _slide_overview(course, lesson_total)]
    for ci, ch in enumerate(chapters, 1):
        slides.append(_slide_chapter_open(ci, ch))
        slides.append(_slide_chapter_points(ci, ch))
        slides.append(_slide_chapter_exercise(ci, ch))
    slides.append(_slide_closing(course))
    return slides


def _wrap_slide(idx, total, body):
    """スライド本体を section で包み、右下にページ番号を付与する。"""
    page = f'<div class="page-indicator num">{idx:02d} / {total:02d}</div>'
    return f'  <section class="slide">\n{body}\n    {page}\n  </section>'


def _slide_cover(course):
    """①表紙スライド。"""
    return (f'    <div class="kicker">{esc(course["title"].split("「")[0])}</div>\n'
            f'    <h1 class="display">{esc(course["name"])}</h1>\n'
            f'    <p class="sub">{esc(course["tagline"])}</p>')


def _slide_overview(course, lesson_total):
    """②概要スライド（対象・所要・章レッスン数）。"""
    chapters = course["chapters"]
    comp = f"{len(chapters)}章{lesson_total}レッスン"
    return (f'    <div class="kicker">この研修について</div>\n'
            f'    <h2 class="h1">{esc(course["tagline"])}</h2>\n'
            f'    <div class="meta-row">\n'
            f'      <div class="meta-item"><div class="k num">対象</div><div class="v">社会人2〜7年目</div></div>\n'
            f'      <div class="meta-item"><div class="k num">所要</div><div class="v">約{esc(course["estimatedMinutes"])}分</div></div>\n'
            f'      <div class="meta-item"><div class="k num">構成</div><div class="v">{comp}</div></div>\n'
            f'    </div>')


def _slide_chapter_open(ci, ch):
    """章とびらスライド（番号＋章題＋subtitle）。"""
    return (f'    <div class="chapter-num num">CHAPTER {ci:02d}</div>\n'
            f'    <h1 class="display">{esc(ch["title"])}</h1>\n'
            f'    <p class="sub">{esc(ch["subtitle"])}</p>')


def _slide_chapter_points(ci, ch):
    """要点スライド（各レッスンの key 行を3点）。"""
    keys = []
    for ls in ch["lessons"]:
        key_blocks = [b for b in ls["body"] if b.get("t") == "key"]
        if key_blocks:
            keys.append(f'      <li>{esc(key_blocks[-1].get("text"))}</li>')
    items = "\n".join(keys)
    return (f'    <div class="chapter-num num">CHAPTER {ci:02d} — 要点</div>\n'
            f'    <h2 class="h1">{esc(ch["title"])}</h2>\n'
            f'    <ul class="key-list">\n{items}\n    </ul>')


def _slide_chapter_exercise(ci, ch):
    """演習スライド（steps）。"""
    ex = ch["exercise"]
    steps = "\n".join(f'      <li>{esc(s)}</li>' for s in ex["steps"])
    note = f'    <p class="exercise-note">{esc(ex["note"])}</p>' if ex.get("note") else ""
    return (f'    <div class="chapter-num num">CHAPTER {ci:02d} — 演習{ci}</div>\n'
            f'    <h2 class="h1">{esc(ex["title"])}</h2>\n'
            f'    <ol class="step-list">\n{steps}\n    </ol>\n{note}')


def _slide_closing(course):
    """⑫締めスライド（closing.message / sub）。"""
    return (f'    <div class="closing-wrap">\n'
            f'      <h1 class="display">{esc(course["closing"]["message"])}</h1>\n'
            f'      <p class="sub">{esc(course["closing"]["sub"])}</p>\n'
            f'    </div>')


# ============================================================
# catalog.json 更新 / カタログトップ再生成
# ============================================================

def load_json(path):
    """JSON ファイルを読み込む。存在しなければ None。"""
    if not os.path.exists(path):
        return None
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def atomic_write(path, text):
    """一時ファイルに書いてから rename する（原子的置換）。"""
    directory = os.path.dirname(path)
    fd, tmp = tempfile.mkstemp(dir=directory, suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(text)
        os.replace(tmp, path)
    except Exception:
        if os.path.exists(tmp):
            os.remove(tmp)
        raise


def update_catalog(course, catalog):
    """catalog の entries を追加/更新し count を最大 num にそろえる。"""
    catalog = catalog or {"count": 0, "updated": "", "entries": []}
    entries = [e for e in catalog.get("entries", []) if e.get("num") != course["num"]]
    entries.append({
        "num": course["num"],
        "id": course["id"],
        "name": course["name"],
        "title": course["title"],
        "tagline": course["tagline"],
        "date": _today(),
        "sources": course.get("sources", {}),
    })
    entries.sort(key=lambda e: e.get("num", 0))
    catalog["entries"] = entries
    catalog["count"] = max((e.get("num", 0) for e in entries), default=0)
    catalog["updated"] = _today()
    atomic_write(CATALOG_PATH, json.dumps(catalog, ensure_ascii=False, indent=2) + "\n")
    return catalog


def _today():
    """ISO 日付文字列を返す。"""
    return date.today().isoformat()


def rebuild_catalog_top(catalog):
    """catalog.json からカタログトップ（研修自作/index.html）を生成する。"""
    catalog = catalog or {"count": 0, "updated": _today(), "entries": []}
    entries = sorted(catalog.get("entries", []), key=lambda e: e.get("num", 0))
    rows = "\n".join(_catalog_row(e) for e in entries)
    tmpl = load_template("catalog.html")
    top = fill(tmpl, {
        "PROGRESS": f'{catalog.get("count", 0)} / 100',
        "COURSE_ROWS": rows,
        "UPDATED": esc(catalog.get("updated", _today())),
        "COUNT": esc(catalog.get("count", 0)),
    })
    atomic_write(CATALOG_TOP_PATH, top)


def _catalog_row(entry):
    """研修一覧の1行（番号・研修名・title・tagline・3リンク）を生成する。"""
    num = entry.get("num", 0)
    app, book, slide = _catalog_links(entry)
    return f"""    <div class="course-row">
      <div class="course-head">
        <span class="cnum">No.{num:03d}</span>
        <span class="cname">{esc(entry.get('name'))}</span>
      </div>
      <p class="course-title">{esc(entry.get('title'))}</p>
      <p class="course-tagline">{esc(entry.get('tagline'))}</p>
      <div class="course-links">
        <a href="{app}">アプリ</a>
        <a href="{book}">冊子</a>
        <a href="{slide}">スライド</a>
      </div>
    </div>"""


def _catalog_links(entry):
    """entry の legacy 有無でリンク先3種（アプリ/冊子/スライド）を決める。"""
    if entry.get("legacy"):
        return ("02_アプリ/index.html",
                "03_スライド冊子/booklet.html",
                "03_スライド冊子/slides.html")
    base = f"研修/{entry.get('num', 0):03d}_{entry.get('name')}"
    return (f"{base}/index.html", f"{base}/booklet.html", f"{base}/slides.html")


# ============================================================
# 1コース処理 / CLI
# ============================================================

def process_course(course_path, use_catalog):
    """1つの course.json を検証→4点生成→（任意で）catalog連携する。"""
    course_path = os.path.abspath(course_path)
    course = load_json(course_path)
    if course is None:
        raise ValidationError([f"course.json が見つかりません: {course_path}"])
    catalog = load_json(CATALOG_PATH) if use_catalog else None
    errs = validate(course, catalog, check_catalog=use_catalog)
    if errs:
        raise ValidationError(errs)

    out_dir = os.path.dirname(course_path)
    outputs = {
        "course-data.js": render_course_data(course),
        "index.html": render_app(course),
        "booklet.html": render_booklet(course),
        "slides.html": render_slides(course),
    }
    written = []
    for fname, content in outputs.items():
        dest = os.path.join(out_dir, fname)
        atomic_write(dest, content)
        written.append(dest)

    if use_catalog:
        catalog = update_catalog(course, catalog)
        rebuild_catalog_top(catalog)
        written.append(CATALOG_PATH)
        written.append(CATALOG_TOP_PATH)
    return written


def find_stale_courses():
    """研修/*/course.json のうち未生成/古いものを返す。"""
    stale = []
    if not os.path.isdir(KENSHU_DIR):
        return stale
    for name in sorted(os.listdir(KENSHU_DIR)):
        cdir = os.path.join(KENSHU_DIR, name)
        cpath = os.path.join(cdir, "course.json")
        if not os.path.isfile(cpath):
            continue
        if _needs_rebuild(cdir, cpath):
            stale.append(cpath)
    return stale


def _needs_rebuild(cdir, cpath):
    """レンダ済み4点が無い、または course.json の方が新しいか判定する。"""
    targets = ["course-data.js", "index.html", "booklet.html", "slides.html"]
    src_mtime = os.path.getmtime(cpath)
    for t in targets:
        tp = os.path.join(cdir, t)
        if not os.path.exists(tp) or os.path.getmtime(tp) < src_mtime:
            return True
    return False


def _run_latest():
    """--latest: 未処理/古い研修を全処理する。"""
    stale = find_stale_courses()
    if not stale:
        print("処理対象なし")
        return 0
    for cpath in stale:
        try:
            written = process_course(cpath, use_catalog=True)
        except ValidationError as e:
            print(f"検証NG: {cpath}", file=sys.stderr)
            for line in e.errors:
                print(f"  - {line}", file=sys.stderr)
            return 1
        print(f"生成: {cpath}")
        for w in written:
            print(f"  {w}")
    return 0


def _run_single(course_path, use_catalog):
    """単一 course.json を処理し結果を表示する。"""
    try:
        written = process_course(course_path, use_catalog=use_catalog)
    except ValidationError as e:
        print("検証NG:", file=sys.stderr)
        for line in e.errors:
            print(f"  - {line}", file=sys.stderr)
        return 1
    print("生成ファイル:")
    for w in written:
        print(f"  {w}")
    return 0


def main(argv):
    """CLI エントリポイント。"""
    args = argv[1:]
    use_catalog = "--no-catalog" not in args
    args = [a for a in args if a != "--no-catalog"]

    if "--rebuild-catalog" in args:
        rebuild_catalog_top(load_json(CATALOG_PATH))
        print(f"カタログトップ再生成: {CATALOG_TOP_PATH}")
        return 0
    if "--latest" in args:
        return _run_latest()
    positional = [a for a in args if not a.startswith("--")]
    if len(positional) != 1:
        print("使い方: build.py <course.json> | --latest | --rebuild-catalog [--no-catalog]",
              file=sys.stderr)
        return 1
    return _run_single(positional[0], use_catalog)


if __name__ == "__main__":
    sys.exit(main(sys.argv))
