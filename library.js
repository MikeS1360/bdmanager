// Company: Keyes Belgium
// books.db -> what the screens show. Port of load_library(), Matcher, rank_to_read() (core/bdt/bd_core.py), CrossCheck
// (core/crosscheck.py) and pile_projection() (core/stats_adv_insights.py): change both sides together.
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const T = node ? require("./titles.js") : root.Titles, C = node ? require("./calc.js") : root.Calc;
  const { norm, canonicalKey, compactKey } = T;
  const UNREAD = "", READ = "lues", ONLY_T1 = "t01", SCOPES = [UNREAD, READ];
  const FINISHED = "Terminée", LISTS = ["ONE-SHOT", "DYPTIQUE", "SÉRIE", "ABANDONNÉ"];
  const SLEEPING_YEARS = 6, RATING_CONFIDENCE = 50, RATING_MIN_VOTES = 10, TASTE_PRIOR = 20, TASTE_WEIGHT = 0.2, DAYS_PER_YEAR = 365.25;
  const GENRES = {
    "thriller": "Thriller", "western": "Western", "sf": "SF", "science-fiction": "SF", "aviation": "Guerre/Aviation",
    "guerre": "Guerre", "polar": "Polar/Policier", "policier": "Polar/Policier", "aventure": "Aventure/Action",
    "action": "Aventure/Action", "fantastique": "Fantastique", "histoire": "Histoire-Drame/Fiction",
    "fantasy": "Fantasy", "heroic fantasy": "Fantasy", "humour": "Humour", "anticipation": "Anticipation",
    "espionnage": "Espionnage", "super-héros": "Comics/Action/SuperHero", "roman graphique": "Roman Graphique",
  };
  const RE_TAG = new RegExp(`(\\s+-\\s*(?:${Object.keys(GENRES).sort((a, b) => b.length - a.length).join("|")}))+\\s*$`, "i");

  const toInt = v => { const m = /^\s*(\d+)(?:[.,]0+)?\s*$/.exec(String(v ?? "")); return m ? +m[1] : null; };
  const json = (v, def = null) => (v ? JSON.parse(v) : def);
  const low = b => (b.nom || "").toLowerCase();
  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const cleanTitle = t => t.replace(RE_TAG, "").replace(/\s+/g, " ").trim();
  const round = (x, n) => +x.toFixed(n);

  function tomeList(tomes, limit = 4) {              // [2, 3, 4, 7] -> "T2 à T4, T7"
    const runs = [];
    for (const t of [...tomes].sort((a, b) => a - b)) runs.length && t === runs.at(-1)[1] + 1 ? runs.at(-1)[1] = t : runs.push([t, t]);
    const parts = runs.flatMap(([a, b]) => a === b ? [`T${a}`] : b === a + 1 ? [`T${a}`, `T${b}`] : [`T${a} à T${b}`]);
    return parts.slice(0, limit).join(", ") + (parts.length > limit ? "…" : "");
  }
  const range = (a, b) => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i);

  // ---------------------------------------------------------------- one series
  function publicationState(bdt, year, closed, thisYear) {
    if (!bdt?.parution) return closed === "OUI" ? FINISHED : closed === "NON" ? "En cours" : "Inconnue";
    const p = norm(bdt.parution);
    if (p.includes("abandon")) return "Abandonnée";
    if (p.includes("suspend")) return "Suspendue";
    if (p.includes("finie") || p.includes("one shot")) return FINISHED;
    if (p.includes("cours")) return year && thisYear - year > SLEEPING_YEARS ? "En sommeil" : "En cours";
    return "Inconnue";
  }
  function expectedTomes(official, bdt, corrected) {
    if (corrected || !bdt) return new Set(range(1, official));
    if (bdt.tomes?.length === official) return new Set(bdt.tomes);
    return bdt.max_tome === official ? new Set(range(1, official)) : null;
  }
  const isGone = row => { const s = json(row.dossier); return s !== null && !s.folders.length; };

  function assess(row, scope, bdt, twin, accepted, thisYear) {
    const corr = json(row.corrections, {}), scan = json(row.dossier), year = bdt?.year || toInt(row.dernier_tome);
    const s = { scope, id: row.id, title: row.titre, key: row.cle, bdt_id: row.bdt_id, year, bdt };
    s.state = "etat" in corr ? corr.etat.value : publicationState(bdt, year, row.cloturee, thisYear);
    const official = s.official = "officiels" in corr ? corr.officiels.value : bdt?.official || row.officiels;
    const present = !!scan?.folders.length, places = new Set(present ? (scan.places?.length ? scan.places : [scope]) : []);
    let owned = present ? Math.max(scan.files - scan.extras, 0) || scan.files : row.possedes;
    s.folder_missing = scan !== null && !present;
    s.present = present;
    s.only_t1 = places.size === 1 && places.has(ONLY_T1) && scope === UNREAD;
    s.gone = scope === READ && s.folder_missing;
    let tomes = new Set(present ? scan.tomes : []), reliable = present && !!scan.reliable;
    const flagged = present ? scan.flagged : [];
    if (places.size > 1 && reliable) owned = tomes.size;
    s.owned = owned;
    let total = owned;
    if (twin) {
      const ts = json(twin.dossier);
      if (ts === null || ts.folders.length) {
        total = (owned || 0) + (ts ? ts.files - ts.extras : twin.possedes || 0);
        if (ts) tomes = new Set([...tomes, ...ts.tomes]);
        reliable = reliable && !!ts?.reliable;
      }
    }
    Object.assign(s, { missing: [], missing_count: null, complete: null });
    if (s.gone) { s.owned = null; return s; }
    if (official && total !== null) {
      const byCount = s.missing_count = Math.max(0, official - total), expected = expectedTomes(official, bdt, "officiels" in corr);
      if (reliable && expected?.size && !("numbering" in accepted)) {
        const missing = [...expected].filter(t => !tomes.has(t)).sort((a, b) => a - b), strange = [...tomes].some(t => t !== 0 && !expected.has(t));
        if (!(strange && missing.length) && missing.length <= Math.max(byCount, Math.floor(official / 2))) { s.missing = missing; s.missing_count = missing.length; }
      } else if (flagged.length && byCount) s.missing = flagged.slice(0, byCount);
      s.complete = s.missing_count === 0;
    }
    return s;
  }

  function summarizeRatings(data) {
    const albums = (data.albums || []).filter(a => a.votes), tomes = albums.filter(a => a.tome != null), used = tomes.length ? tomes : albums;
    const votes = used.reduce((n, a) => n + a.votes, 0);
    return { avg: votes ? used.reduce((n, a) => n + a.note * a.votes, 0) / votes : null, votes };
  }
  function genreOf(title, bdt, rating) {
    let g = bdt?.genre || rating?.genre || "";
    if (!g && title.includes(" - ")) {
      const tag = title.slice(title.lastIndexOf(" - ") + 3).trim();
      g = T.KNOWN_TAGS.has(T.stripAccents(tag).toLowerCase()) ? tag : "";
    }
    return g.slice(0, 1).toUpperCase() + g.slice(1);
  }

  // ---------------------------------------------------------------- both collections. q(sql) -> [row]
  function loadLibrary(q, has, thisYear) {
    const suffix = (n, s) => s ? `${n}_${s}` : n, table = (n, order = "") => has(n) ? q(`SELECT * FROM ${n} ${order}`) : [];
    const byId = n => new Map(table(n).map(r => [r.bdt_id, JSON.parse(r.data)]));
    const cache = byId("bdt_cache"), ratings = byId("bdt_ratings"), accepted = {}, rows = {}, out = [];
    for (const r of table("issues_ok")) (accepted[`${r.scope}/${r.ref_id}`] ??= {})[r.code] = r.sig;
    for (const s of SCOPES) {
      const hidden = new Set(table(suffix("exclusions", s)).map(e => e.norm_key));
      rows[s] = table(suffix("reference", s), "ORDER BY titre COLLATE NOCASE, id").filter(r => !hidden.has(r.cle));
    }
    for (const s of SCOPES) {
      const byBdt = new Map(), byKey = new Map();
      for (const r of rows[s === READ ? UNREAD : READ]) {
        if (r.bdt_id && !byBdt.has(r.bdt_id)) byBdt.set(r.bdt_id, r);
        if (!byKey.has(r.cle)) byKey.set(r.cle, r);
      }
      for (const r of rows[s]) {
        const x = assess(r, s, cache.get(r.bdt_id), r.bdt_id ? byBdt.get(r.bdt_id) : byKey.get(r.cle), accepted[`${s}/${r.id}`] || {}, thisYear);
        const data = ratings.get(r.bdt_id);
        x.rating = data ? summarizeRatings(data) : null;
        x.genre = genreOf(r.titre, x.bdt, data);
        out.push(x);
      }
    }
    return out;
  }
  function rankToRead(series) {
    const pool = series.filter(s => s.scope === UNREAD && !s.folder_missing && (s.complete || s.only_t1) && s.rating && s.rating.avg !== null);
    const mean = pool.reduce((n, s) => n + s.rating.avg, 0) / pool.length, m = RATING_CONFIDENCE;
    for (const s of pool) s.score = (s.rating.votes * s.rating.avg + m * mean) / (s.rating.votes + m);
    return pool.filter(s => s.rating.votes >= RATING_MIN_VOTES).sort((a, b) => b.score - a.score || b.rating.votes - a.rating.votes);
  }

  // ---------------------------------------------------------------- books <-> series
  function matcher(series, forced) {
    const titles = new Map(), exact = new Map(), compact = new Map(), first = (m, k, v) => { if (!m.has(k)) m.set(k, v); };
    for (const s of series) {
      first(titles, norm(s.title), s);
      first(exact, s.key, s);
      const ck = compactKey(s.title);
      if (ck.length >= 4) first(compact, ck, s);
    }
    for (const s of series) { const n = T.cleanName(s.title); if (n) first(exact, canonicalKey(n), s); }
    return title => {
      const key = canonicalKey(title);
      return titles.get(norm(title)) || exact.get(forced.get(key)) || exact.get(key) || compact.get(compactKey(title));
    };
  }
  function link(books, series, links, forced) {
    const find = Object.fromEntries(SCOPES.map(s => [s, matcher(series.filter(x => x.scope === s), forced[s])])), byBdt = new Map();
    for (const s of series) if (s.bdt_id && (!byBdt.has(s.bdt_id) || s.scope === READ)) byBdt.set(s.bdt_id, s);
    const ofBook = new Map(), used = new Set();
    for (const b of books) {
      const s = links.has(b.id) ? byBdt.get(links.get(b.id)) : b.nom ? find[READ](b.nom) || find[UNREAD](b.nom) : null;
      if (s) { ofBook.set(b.id, s); used.add(s); }
    }
    return { ofBook, used };
  }
  const hasSequel = (b, s) => b.keep === "OUI" && b.status === "DONE" && s.official && b.lu < s.official && (s.owned || 0) <= b.lu;

  function categoryOf(s) {
    for (const p of s.genre.replaceAll("/", ",").split(",")) { const k = p.trim().toLowerCase(); if (Object.hasOwn(GENRES, k)) return GENRES[k]; }
    const tag = RE_TAG.exec(s.title);
    return tag ? GENRES[tag[1].replace(/^[ -]+|[ -]+$/g, "").trim().replace(/^-\s*/, "").toLowerCase()] ?? null : null;
  }
  function candidates(books, ranked, used) {
    const cats = new Map();
    for (const b of books) { const c = cats.get(b.cat) || [0, 0]; cats.set(b.cat, [c[0] + (b.keep === "OUI"), c[1] + 1]); }
    let kept = 0, total = 0;
    for (const [k, n] of cats.values()) { kept += k; total += n; }
    const average = total ? kept / total : 0, read = new Set(books.map(b => norm(cleanTitle(b.nom)))), out = [];
    for (const s of ranked) {
      if (!s.complete || used.has(s) || read.has(norm(cleanTitle(s.title)))) continue;
      const cat = categoryOf(s), [k, n] = (cat && cats.get(cat)) || [0, 0], taste = average ? (k + TASTE_PRIOR * average) / (n + TASTE_PRIOR) : 0;
      out.push({ s, cat, score: s.score + (average && taste ? TASTE_WEIGHT * Math.log(taste / average) : 0), kept: n >= TASTE_PRIOR ? k / n : null });
    }
    return out.sort((a, b) => b.score - a.score);
  }

  // ---------------------------------------------------------------- how long before the pile is empty
  const entryDay = e => C.parseISO(e.measured_on) ?? C.parseISO(`${e.ym}-01`);
  function pileProjection(entries, rows, today) {
    if (!entries.length) return null;
    const last = entries.at(-1), pile = last.to_read, scenarios = [], spans = [];
    for (const r of rows) {
      if (r.start == null || r.end == null) continue;
      const stop = r.is_current ? Math.min(today, r.end) : r.end;
      if (stop >= r.start) spans.push([r.start, stop + 1, r.lu / (stop - r.start + 1)]);
    }
    let read = 0, covered = 0;
    for (const [a, b, perDay] of spans) { const d = Math.min(today + 1, b) - Math.max(today - 364, a); if (d > 0) { read += d * perDay; covered += d; } }
    const perYear = covered >= 365 ? read * DAYS_PER_YEAR / 365 : null;
    const add = (label, rate) => scenarios.push({ label, rate, years: rate > 0 ? pile / rate : null });
    const net = months => {
      const [y, m] = last.ym.split("-").map(Number), t = y * 12 + m - 1 - months;
      const target = `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, "0")}`;
      const ref = entries.findLast(e => e.ym <= target) || (entries[0] !== last ? entries[0] : null);
      const days = ref ? entryDay(last) - entryDay(ref) : 0;
      return days < 60 ? null : { rate: (pile - ref.to_read) * DAYS_PER_YEAR / days, ref };
    };
    const n12 = net(12), n36 = net(36);
    let inflow = null;
    if (n12) { add("Au rythme net des 12 derniers mois", -n12.rate); if (perYear !== null) inflow = Math.max(0, perYear + n12.rate); }
    if (n36 && (!n12 || n36.ref !== n12.ref)) add("Au rythme net des 3 dernières années", -n36.rate);
    if (perYear) { add("Sans nouvel achat", perYear); if (inflow) add("En achetant moitié moins", perYear - inflow / 2); }
    return { pile, ym: last.ym, read: perYear, in: inflow, scenarios };
  }

  // ---------------------------------------------------------------- everything, in the shape the screens use
  const compact = o => { for (const k of Object.keys(o)) if (o[k] == null || o[k] === "" || o[k] === false) delete o[k]; return o; };
  function build(q, now = new Date()) {
    const tables = new Set(q("SELECT name FROM sqlite_master WHERE type='table'").map(r => r.name)), has = n => tables.has(n);
    for (const t of ["books", "stats", "settings"]) if (!has(t)) throw new Error("Ce fichier n'est pas la base de BDMan. Choisis books.db, dans le dossier BDData.");
    const setting = (k, def) => { const r = q(`SELECT value FROM settings WHERE key='${k}'`)[0]; try { return r ? JSON.parse(r.value) : def; } catch { return def; } };
    const rank = new Map(LISTS.map((l, i) => [l, i]));
    const books = q("SELECT * FROM books ORDER BY id").filter(b => rank.has(b.list_type)).map(b => ({ ...b, nom: b.nom || "", lu: b.lu || 0, lu_total: b.lu_total || 0, cat: b.cat || "" }))
      .sort((a, b) => rank.get(a.list_type) - rank.get(b.list_type) || cmp(low(a), low(b)));
    const series = loadLibrary(q, has, now.getFullYear());
    const forced = Object.fromEntries(SCOPES.map(s => { const t = s ? `manual_matches_${s}` : "manual_matches"; return [s, new Map(has(t) ? q(`SELECT * FROM ${t}`).map(r => [r.source_key, r.target_key]) : [])]; }));
    const { ofBook, used } = link(books, series, new Map(has("book_links") ? q("SELECT * FROM book_links").map(r => [r.book_id, r.bdt_id]) : []), forced);
    // like the PC: only the series of the three reference folders, plus those tied to a book
    const kept = series.some(s => s.present) ? series.filter(s => s.present) : series, inside = new Set(kept);
    const shown = series.filter(s => inside.has(s) || used.has(s)), at = new Map(shown.map((s, i) => [s, i])), bookAt = new Map(books.map((b, i) => [b.id, i]));
    const found = setting("suites_found", {}) || {};
    const pending = books.filter(b => ofBook.has(b.id) && hasSequel(b, ofBook.get(b.id))).map(b => [b, ofBook.get(b.id)])
      .sort(([a, s], [b, t]) => (t.year || 0) - (s.year || 0) || cmp(low(a), low(b))).filter(([b, s]) => (found[b.id] || 0) < s.official);
    const stats = q("SELECT period, lu, lu_total, start_date FROM stats ORDER BY period"), adv = has("stats_adv") ? q("SELECT * FROM stats_adv ORDER BY ym") : [];
    const live = stats.map(s => ({ ...s })), today = C.todayDn(now);
    if (live.length) { const c = C.deriveCurrentPeriod(live, books.reduce((n, b) => n + b.lu, 0), books.reduce((n, b) => n + b.lu_total, 0)); Object.assign(live.at(-1), { lu: c.lu, lu_total: c.lu_total }); }
    const pile = pileProjection(adv, C.computePeriodRows(live, today), today);
    return {
      app: "BDMan", format: 1, updated: setting("last_update", ""), bdt: has("bdt_settings") ? q("SELECT value FROM bdt_settings WHERE key='last_update'")[0]?.value || "" : "",
      theme: setting("theme", "steampunk"),
      books: books.map(b => ({ ...compact({ t: b.nom, f: b.list_type, s: b.status, c: b.cat, k: b.keep === "OUI", x2: b.lu2x === "OUI", note: b.note, x: at.get(ofBook.get(b.id)) }), lu: b.lu, lt: b.lu_total })),
      series: shown.map(s => compact({
        t: cleanTitle(s.title), read: s.scope === READ, own: s.owned, off: s.official, st: s.state, y: s.year, b: s.bdt_id, p: s.bdt?.path, g: s.genre, t1: s.only_t1,
        n: s.rating?.avg == null ? null : round(s.rating.avg, 2), v: s.rating?.avg == null ? null : s.rating.votes, ok: s.complete === true,
        miss: s.complete !== false ? null : s.missing.length && s.missing.length === s.missing_count ? tomeList(s.missing) : `${s.missing_count} tome${s.missing_count > 1 ? "s" : ""}`,
      })),
      sequels: pending.map(([b, s]) => ({ b: bookAt.get(b.id), x: at.get(s), t: tomeList(range(b.lu + 1, s.official)), n: s.official - b.lu, y: s.year })),
      picks: candidates(books, rankToRead(kept), used).map(c => ({ x: at.get(c.s), ...(c.cat && { c: c.cat }), fin: c.s.state === FINISHED, ...(c.kept !== null && { k: round(c.kept, 3) }) })),
      stats, adv: adv.map(e => [e.ym, e.done_keep, e.to_read]), pile,
    };
  }

  if (node) module.exports = { build };
  else root.Library = { build };
})(typeof window !== "undefined" ? window : globalThis);
