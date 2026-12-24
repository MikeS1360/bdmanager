// Company: Keyes Belgium
// Port of core/bdt/bd_titles.py (matching keys only). Same names, same rules: change both sides together.
(function (root) {
  "use strict";
  const words = s => new Set(s.split("|"));
  const KNOWN_TAGS = words("western|western spaghetti|sf|sci-fi|science-fiction|science fiction|anticipation|fantasy|heroic fantasy|heroic-fantasy|dark fantasy|polar|policier|thriller|suspense|enquete|pirates|pirate|aventure|aventures|historique|histoire|guerre|peplum|antiquite|moyen-age|moyen age|medieval|humour|comedie|satire|parodie|fantastique|horreur|epouvante|gore|zombie|zombies|erotique|adulte|xxx|biographie|biopic|documentaire|reportage|temoignage|chronique|tranche de vie|roman graphique|drame|romance|steampunk|cyberpunk|post-apocalyptique|post-apo|uchronie|espionnage|action|arts martiaux|sport|aviation|maritime|jeunesse|enfants|animalier|mythologie|esoterisme|esoterique|manga|comics|integrale|bateau|bateaux|mer|egypte|rome|grece|viking|vikings|indien|indiens|samourai|ninja|dragon|dragons|magie|vampire|vampires|space opera|espace|futuriste|voiture|moto|train|chevaliers|templiers|nazis|ww1|ww2|14-18|39-45");
  const KEEP_HYPHEN_PREFIXES = words("barbe|saint|sainte|jean|marie|pierre|paul|anne|marc|luc|louis|charles|francois|jacques|michel|andre|spider|bat|super|iron|ant|x|pac|he|she|bio|cyber|neo|post|pre|anti|auto|co|ex|mini|mega|ultra|extra|sous|sur|contre|hors|avant|apres|demi|mi|semi|non|porte|garde|casse|coupe|tire|passe|sans|tout|tous|grand|grande|petit|petite|haut|haute|bas|basse|bon|nouveau|nouvelle|vieux|vieille|franc|franco|anglo|afro|euro|indo|sino|greco|judeo|gallo|italo|hispano|arc|chef|chou|pique|rendez|savoir|va|vis|week|double|triple|multi|mono|poly|uni|bi|tri|quadri");
  const KEEP_HYPHEN_EXACT = words("arc-en-ciel|vis-a-vis|face-a-face|tete-a-tete|peut-etre|c'est-a-dire");
  const FUNCTION_WORDS = words("a|au|aux|le|la|les|un|une|des|de|du|et|ou|en|dans|sur|par|pour|avec|vs|je|tu|il|elle|nous|vous|ils|elles|on|mon|ma|mes");
  const IGNORED_DIRS = words("one-shot|one shot|oneshot|one-shots|one shots");

  const RE_PREFIX = /^\s*(?:\((?:DONE|All|FINI|COMPLET|OK)\)\s*)+/i;
  const RE_SUFFIX_FULL = /\s*__\(\s*(\d+)\s*files?\s*\)__\s*\([^)]+\)\s*$/i;
  const RE_SUFFIX_FILES_ONLY = /\s*__\(\s*(\d+)\s*files?\s*\)(?:__)?\s*$/i;
  const RE_TOMES_SUFFIX = /(?:\s*[-–—]\s*|\s*[([]\s*|\s+)(?:(?:les\s+)?\d+\s*(?:tomes?|volumes?|vols?\.?|albums?|livres?|épisodes?|episodes?)|(?:tomes?|t\.?)\s*\d+\s*(?:[-–—àa]\s*(?:t\.?)?\d+)?|int[ée]grale(?:\s*\d+)?|complet(?:e)?)\s*[)\]]?\s*$/i;
  const INVERT = "les\\s+nouvelles\\s+aventures|nouvelles\\s+aventures|les\\s+aventures|la\\s+jeunesse|le\\s+retour";
  const RE_INVERT_BRACKET = new RegExp(`^(.*?)\\s*[(\\[]\\s*(${INVERT})\\s*[)\\]]\\s*$`, "i");
  const RE_INVERT_DASH = new RegExp(`^(.*?)\\s+[-–—]\\s+(${INVERT})\\s*$`, "i");
  const RE_TRAILING_ARTICLE = /(?:\s*[([]\s*(?:les?|la|l['’]?|un|une|des|the)\s*[)\]]|\s*,\s*(?:les?|la|l['’]?|un|une|des|the))\s*$/i;
  const RE_LEADING_ARTICLE = /^(?:(?:les|le|la|un|une|des|the|l)\s+|l['’]\s*)/i;

  const stripAccents = t => t.normalize("NFD").replace(/\p{Mn}/gu, "");
  const norm = t => String(t ?? "").normalize("NFKD").replace(/\p{Mn}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const plain = t => stripAccents(t).trim().toLowerCase();

  function canonicalKey(title) {
    let t = stripAccents(String(title)).trim();
    t = t.replace(RE_TRAILING_ARTICLE, "").trim();
    t = t.replace(RE_LEADING_ARTICLE, "").trim();
    return t.toLowerCase().replaceAll("&", " et ").replace(/[’'`\-–—_.,:;!?/\\()[\]"«»]+/g, " ").replace(/\s+/g, " ").trim();
  }
  function baseKey(title) {
    const t = String(title).trim().replace(RE_TRAILING_ARTICLE, "").trim();
    const m = /\s+[-–—:]\s+|\s*:\s+/.exec(t);
    return canonicalKey((m ? t.slice(0, m.index) : t).trim().replace(/\s*[([].*?[)\]]\s*$/, "").trim());
  }
  const compactKey = t => canonicalKey(t).replace(/[^a-z0-9]/g, "");

  const isUpper = c => c !== c.toLowerCase() && c === c.toUpperCase(), isLower = c => c !== c.toUpperCase() && c === c.toLowerCase();
  function smartHyphens(title) {
    return title.split(" ").map(tok => {
      if (!tok.includes("-") || tok === "-" || KEEP_HYPHEN_EXACT.has(stripAccents(tok).toLowerCase())) return tok;
      const parts = tok.split("-"), [left, right] = parts;
      if (parts.length >= 3) return parts.filter(Boolean).join(" ");
      if (!left || !right) return tok;
      const l = stripAccents(left).toLowerCase(), r = stripAccents(right).toLowerCase();
      if (KEEP_HYPHEN_PREFIXES.has(l)) return tok;
      if (FUNCTION_WORDS.has(l) || FUNCTION_WORDS.has(r) || (isUpper(left[0]) && isLower(right[0]))) return `${left} ${right}`;
      return tok;
    }).join(" ");
  }

  // Folder or reference name -> clean series title, null when nothing is left.
  function cleanName(raw) {
    let w = raw.trim();
    const suffix = RE_SUFFIX_FULL.exec(w) || RE_SUFFIX_FILES_ONLY.exec(w);
    if (suffix) w = w.slice(0, suffix.index).trim();
    w = w.replace(RE_PREFIX, "").trim();
    if (IGNORED_DIRS.has(stripAccents(w).toLowerCase())) return null;
    for (let i = 0; i < 3; i++) {
      const prev = w;
      w = w.replace(RE_TOMES_SUFFIX, "").trim();
      const br = /\s*[([]\s*([^)\]]+)\s*[)\]]\s*$/.exec(w);
      if (br && KNOWN_TAGS.has(plain(br[1]))) w = w.slice(0, br.index).trim();
      let parts = w.split(/\s+[-–—]\s+/);
      if (parts.length > 1) {
        const cut = parts.findIndex((p, k) => k > 0 && KNOWN_TAGS.has(plain(p)));
        if (cut > 0) parts = parts.slice(0, cut);
        w = parts.join(" - ").trim();
      }
      if (w === prev) break;
    }
    const inv = RE_INVERT_BRACKET.exec(w) || RE_INVERT_DASH.exec(w);
    if (inv && inv[1].trim()) {
      const base = inv[1].trim(), phrase = inv[2].trim();
      w = `${phrase[0].toUpperCase()}${phrase.slice(1)} ${"aeiouyh".includes(stripAccents(base[0]).toLowerCase()) ? "d'" : "de "}${base}`;
    }
    return smartHyphens(w).replace(/\s{2,}/g, " ").trim() || null;
  }

  const api = { KNOWN_TAGS, stripAccents, norm, canonicalKey, baseKey, compactKey, cleanName };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Titles = api;
})(typeof window !== "undefined" ? window : globalThis);
