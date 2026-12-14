'use strict';
// Who is which Open Dental provider. The Dashboard sends only a login name (CONTRACT §3),
// so the owner links each provider to the logins of the person who is that provider, in
// Settings → Smart Notes. Only that link decides whose unsigned notes someone sees, and
// later who may tap Sign. A person can't link themselves: Settings is owner and admin only.
// Kept in the module's own settings as { "<ProvNum>": ["login", ...] }; no patient data.

const LOGIN_RE = /^[a-z0-9][a-z0-9._@-]{0,63}$/;

const cleanLogin = (s) => String(s || '').trim().toLowerCase();

/** "jsmith, j.smith" → ['jsmith', 'j.smith'] (lower case), or problems. */
function splitLogins(text) {
  const logins = []; const bad = [];
  for (const raw of String(text || '').split(/[,\s]+/)) {
    const l = cleanLogin(raw);
    if (!l) continue;
    if (LOGIN_RE.test(l)) { if (!logins.includes(l)) logins.push(l); } else bad.push(raw.slice(0, 40));
  }
  return { logins, bad };
}

/**
 * The Settings form (fields `prov.<ProvNum>`) → { links, problems }. Only ProvNums of
 * providers Open Dental listed are kept, and a login may belong to one provider only.
 */
function linksFromForm(form, providers) {
  const known = new Set(providers.map((p) => Number(p.provNum)));
  const links = {}; const problems = []; const owner = new Map();
  for (const [key, value] of form) {
    const m = /^prov\.(\d{1,9})$/.exec(key);
    if (!m || !known.has(Number(m[1]))) continue;
    const { logins, bad } = splitLogins(value);
    if (bad.length) problems.push(`Not a login name: ${bad.join(', ')} (letters, numbers, dots, dashes).`);
    for (const l of logins) {
      if (owner.has(l) && owner.get(l) !== m[1]) problems.push(`“${l}” is linked to two providers. A login can be one provider only.`);
      owner.set(l, m[1]);
    }
    if (logins.length) links[m[1]] = logins.slice(0, 5);
  }
  return { links, problems };
}

/** The ProvNums linked to this login (usually one, or none). */
function provsFor(links, user) {
  const u = cleanLogin(user);
  if (!u || !links || typeof links !== 'object') return [];
  return Object.entries(links).filter(([, ls]) => Array.isArray(ls) && ls.includes(u)).map(([p]) => Number(p));
}

/** od_list_providers results → [{ provNum, abbr, name, hidden }], visible ones first. */
function providerList(results) {
  return (Array.isArray(results) ? results : [])
    .map((r) => ({
      provNum: Number(r.ProvNum),
      abbr: String(r.Abbr || ''),
      name: [r.FName, r.LName].filter(Boolean).join(' ') + (r.Suffix ? `, ${r.Suffix}` : ''),
      hidden: r.IsHidden === true || r.IsHidden === 'true' || Number(r.IsHidden) === 1,
    }))
    // Providers hidden in Open Dental aren't listed (Ryan, 2026-12-13).
    .filter((p) => Number.isInteger(p.provNum) && p.provNum > 0 && !p.hidden)
    .sort((a, b) => a.abbr.localeCompare(b.abbr));
}

module.exports = { linksFromForm, provsFor, providerList, splitLogins, cleanLogin };
