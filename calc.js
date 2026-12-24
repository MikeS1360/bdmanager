// Company: Keyes Belgium
// Period and goal maths, same rules as core/stats_logic.py and core/challenge_logic.py. Also runs in Node for the tests.
(function (root) {
  "use strict";
  const DAYS_PER_MONTH = 30.44;

  // ---------- dates (day numbers, no time zone) ----------
  const DAY = 86400000;
  const dn = (y, m, d) => Math.round(Date.UTC(y, m - 1, d) / DAY);
  function fromDn(n) {
    const t = new Date(n * DAY);
    return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
  }
  function parseISO(v) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || ""));
    if (!m) return null;
    const y = +m[1], mo = +m[2], d = +m[3];
    const n = dn(y, mo, d);
    const back = fromDn(n);
    return back.y === y && back.m === mo && back.d === d ? n : null;
  }
  function isoOf(n) {
    const { y, m, d } = fromDn(n);
    return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }
  function frDate(n) {
    const { y, m, d } = fromDn(n);
    return `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`;
  }
  function todayDn(now) {
    const t = now || new Date();
    return dn(t.getFullYear(), t.getMonth() + 1, t.getDate());
  }
  function addYears(n, k) {
    const { y, m, d } = fromDn(n);
    const r = dn(y + k, m, d);
    return fromDn(r).d === d ? r : dn(y + k, m, 28);   // 29 February -> 28 February
  }
  function defaultStart(period) {
    const y = parseInt(String(period).split("-")[0], 10);
    return Number.isFinite(y) ? dn(y, 9, 1) : null;
  }

  // ---------- periods ----------
  function periodBounds(stats, i) {
    const start = parseISO(stats[i].start_date) ?? defaultStart(stats[i].period);
    if (start == null) return null;
    const next = i + 1 < stats.length ? (parseISO(stats[i + 1].start_date) ?? defaultStart(stats[i + 1].period)) : null;
    const oneYearEnd = addYears(start, 1) - 1;
    const end = next != null && next > start ? Math.min(next - 1, oneYearEnd) : oneYearEnd;
    return [start, end];
  }

  function deriveCurrentPeriod(stats, totalLu, totalLt) {
    const others = stats.slice(0, -1);
    const rawLu = totalLu - others.reduce((s, x) => s + (x.lu || 0), 0);
    const rawLt = totalLt - others.reduce((s, x) => s + (x.lu_total || 0), 0);
    return { lu: Math.max(0, rawLu), lu_total: Math.max(0, rawLt), rawLu, rawLt };
  }

  function computePeriodRows(stats, today) {
    today = today ?? todayDn();
    const last = stats.length - 1;
    return stats.map((st, i) => {
      const lu = st.lu || 0, lu_total = st.lu_total || 0;
      const pct = lu_total > 0 ? lu / lu_total * 100 : 0;
      const isCurrent = i === last;
      const b = periodBounds(stats, i);
      let moyMois = 0, moyJour = 0, status = "unknown", elapsed = null, length = null, start = null, end = null;
      if (b) {
        [start, end] = b;
        length = end - start + 1;
        status = "ok";
        if (isCurrent) {
          elapsed = today - start + 1;
          if (elapsed < 1) { status = "future"; elapsed = 0; }
          else {
            if (elapsed > length) { status = "overdue"; elapsed = length; }
            moyJour = lu_total / elapsed;
            moyMois = moyJour * DAYS_PER_MONTH;
          }
        } else {
          moyJour = lu_total / length;
          moyMois = lu_total / 12;
        }
      }
      return { period: st.period || "", lu, lu_total, pct, moy_mois: moyMois, moy_jour: moyJour,
               is_current: isCurrent, start, end, length, days_elapsed: elapsed, status };
    });
  }

  function computeSummary(rows) {
    const done = rows.filter(r => !r.is_current);
    const base = done.length ? done : rows;
    const n = base.length || 1;
    const avg = k => base.reduce((s, r) => s + r[k], 0) / n;
    return {
      sum_lu: rows.reduce((s, r) => s + r.lu, 0),
      sum_lu_total: rows.reduce((s, r) => s + r.lu_total, 0),
      avg_lu: avg("lu"), avg_lu_total: avg("lu_total"), avg_pct: avg("pct"),
      avg_moy_mois: avg("moy_mois"), avg_moy_jour: avg("moy_jour"),
      excludes_current: done.length > 0,
    };
  }

  // ---------- goals ----------
  const FIRST_GOALS = [10000, 12500];
  const NEXT_STEP = 2500;

  function goalFor(value) {
    let prev = 0;
    for (const g of FIRST_GOALS) { if (value < g) return [prev, g]; prev = g; }
    let goal = FIRST_GOALS[FIRST_GOALS.length - 1];
    while (value >= goal) { prev = goal; goal += NEXT_STEP; }
    return [prev, goal];
  }
  function reachedGoals(value) {
    const out = FIRST_GOALS.filter(g => value >= g);
    for (let g = FIRST_GOALS[FIRST_GOALS.length - 1] + NEXT_STEP; value >= g; g += NEXT_STEP) out.push(g);
    return out;
  }
  function pacePerDay(rows, key) {
    if (!rows.length) return 0;
    const cur = rows[rows.length - 1];
    const el = cur.days_elapsed || 0;
    if (cur.is_current && el >= 7 && (cur.status === "ok" || cur.status === "overdue")) return cur[key] / el;
    const done = rows.filter(r => !r.is_current && r.length);
    if (!done.length) return 0;
    return done.reduce((s, r) => s + r[key], 0) / done.reduce((s, r) => s + r.length, 0);
  }
  function lane(name, value, perDay, today) {
    today = today ?? todayDn();
    const [start, goal] = goalFor(value);
    const span = goal - start;
    const progress = span > 0 ? (value - start) / span : 1;
    const remaining = goal - value;
    let days = null, eta = null;
    if (remaining <= 0) { days = 0; eta = today; }
    else if (perDay > 0) { days = Math.ceil(remaining / perDay); eta = today + days; }
    return { name, value, start, goal, progress: Math.max(0, Math.min(1, progress)),
             pct_goal: goal ? value / goal * 100 : 0, remaining, per_day: perDay || 0, days, eta,
             reached: reachedGoals(value) };
  }
  function advTotal(e) { return (e[1] || 0) + (e[2] || 0); }
  function yearlySummary(entries) {
    const years = new Map();
    for (const e of entries) {
      const y = +e[0].slice(0, 4);
      if (!years.has(y)) years.set(y, []);
      years.get(y).push(e);
    }
    const out = [];
    let prev = null;
    for (const y of [...years.keys()].sort((a, b) => a - b)) {
      const items = years.get(y), last = items[items.length - 1], tot = advTotal(last);
      out.push({ year: y, done_keep: last[1], to_read: last[2], total: tot,
                 diff: prev == null ? null : tot - prev });
      prev = tot;
    }
    return out;
  }

  const fmtInt = n => Math.round(n).toLocaleString("fr-FR").replace(/\s/g, "\u00a0");
  const fmt1 = n => (Math.round(n * 10) / 10).toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  const api = { parseISO, frDate, todayDn, deriveCurrentPeriod, computePeriodRows, computeSummary, pacePerDay, lane, yearlySummary,
    fmtInt, fmt1 };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Calc = api;
})(typeof window !== "undefined" ? window : globalThis);
