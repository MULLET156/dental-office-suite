'use strict';
// The suite's people, as the Dashboard writes them to people.json next to module.env (#578, #580; Ryan 2026-12-23):
//   { "people": [ { "login", "name", "roles": [], "on", "hr", "works", "ref" } ], "invite": "/settings/staff/invite" }
//   and "add": "/settings/staff/add-person". "asking" is a login someone made from an invite, waiting for approval.
// Used to offer records and link logins. Never used to decide who may see what: that is the signed headers' job.
// No file (an older Dashboard, a laptop): HR falls back to the logins that have opened it.
const fs = require('node:fs');
const TITLES = { doctor: 'Dentist', hygienist: 'Dental hygienist', assistant: 'Dental assistant', front: 'Front desk' };

function readPeople(text) {
  let j; try { j = JSON.parse(text); } catch { return null; } if (!j || !Array.isArray(j.people)) return null; const seen = new Set(); const people = [];
  for (const x of j.people.slice(0, 500)) {
    const login = String((x && x.login) || '').trim().slice(0, 80); if (!login || seen.has(login)) continue; seen.add(login); const roles = Array.isArray(x.roles) ? x.roles.map(String) : [];
    people.push({ login, name: String(x.name || login).replace(/\s+/g, ' ').trim().slice(0, 80), title: TITLES[Object.keys(TITLES).find((r) => roles.includes(r))] || '', on: x.on === true, hr: x.hr === true, asking: x.asking === true && x.on !== true, temp: x.works === 'temp', ref: /^[a-f0-9]{20}$/.test(x.ref || '') ? x.ref : null });
  }
  const page = (u) => (/^\/settings\/[a-z/-]{1,60}$/.test(u || '') ? u : null); return { people, invite: page(j.invite), add: page(j.add) };
}
/** () => { people, invite, at } or null. Read again only when the file changes. */
function createPeople(file) {
  let mark = null; let cur = null;
  return () => { let st; try { st = file ? fs.statSync(file) : null; } catch { st = null; } if (!st) { mark = null; cur = null; return null; } const m = `${st.mtimeMs} ${st.size}`; if (m !== mark) { let t; try { t = fs.readFileSync(file, 'utf8'); } catch { return cur; } const next = readPeople(t); if (!next) return cur; mark = m; cur = { ...next, at: m }; } return cur; };
}
module.exports = { createPeople, readPeople };
