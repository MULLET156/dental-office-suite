'use strict';
// The office's own papers: manual, policies, job descriptions, blank forms and notices. Every version is
// kept. A version is either text (typed here) or a PDF. Signing one uses the same engine as any form
// (flow.js): a version becomes a form called "doc-<id>-<n>" whose wording, or PDF fingerprint, is sealed
// with the signature. When a new version comes out, everyone is asked again.
const crypto = require('node:crypto');
const KINDS = { manual: 'Policy manual', policy: 'Policy', job: 'Job description', paper: 'Blank form or notice' };
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

/** Plain text to form blocks: "# Heading", "- point", anything else a paragraph. Braces stay as typed. */
function blocks(text) {
  const out = []; let ul = null; let p = []; const flush = () => { if (p.length) out.push({ t: 'p', text: p.join(' ') }); p = []; };
  for (const raw of String(text).split('\n')) {
    const l = raw.trim(); const li = l.match(/^[-*•]\s+(.*)/); const h = l.match(/^#{1,3}\s+(.*)/);
    if (li) { flush(); if (!ul) { ul = { t: 'ul', items: [] }; out.push(ul); } ul.items.push(li[1]); continue; } ul = null;
    if (h) { flush(); out.push({ t: 'h', text: h[1] }); } else if (!l) flush(); else p.push(l);
  }
  flush(); return out;
}
function createPolicies({ store, clock = () => new Date() }) {
  const all = () => store.papers().list || []; const save = (list) => store.savePapers({ ...store.papers(), list });
  const get = (id) => all().find((x) => x.id === id) || null; const live = (d) => d.versions[d.versions.length - 1];
  const formId = (d, v = live(d)) => `doc-${d.id}-${v.n}`;
  function formOf(id) {
    const m = String(id).match(/^doc-([a-f0-9]{20})-(\d+)$/); const d = m && get(m[1]); const v = d && d.versions.find((x) => x.n === Number(m[2])); if (!v) return null;
    const when = v.effective ? ` It applies from ${v.effective}.` : '';
    return { id, group: 'Policies', title: d.title, about: KINDS[d.kind], start: 'manager', signers: ['person'], decline: true, file: 'regular', policy: { id: d.id, n: v.n, kind: d.kind },
      body: [{ t: 'p', text: `Version ${v.n}.${when}` }, ...(v.file ? [{ t: 'doc', policy: d.id, n: v.n, name: `${d.title}.pdf`, sha256: v.sha256, size: v.size }] : blocks(v.text)),
        { t: 'h', text: 'By signing' }, { t: 'ul', items: d.kind === 'job' ? ['I have read this job description and had the chance to ask questions.', 'Duties can change as the office’s needs change. This isn’t a contract.'] : ['I have read this, or will within my first week, and I’ll ask about anything I don’t understand.', 'I know where to find it again: HR Portal, under Policies.', 'It describes how the office works now. It isn’t a contract, and I’ll be told when it changes.'] }] };
  }
  const covers = (d, x) => !x.left && x.kind !== 'applicant' && !d.retired && (d.kind === 'job' ? same(d.job, x.title) : d.who === 'all' || (d.titles || []).some((t) => same(t, x.title)));
  const papersOf = (d, personId) => store.docs().filter((q) => q.personId === personId && q.def.policy && q.def.policy.id === d.id && q.status !== 'void');
  /** Where one person stands: 'signed' | 'waiting' | 'refused' | 'none'. */
  function stand(d, x) { const n = live(d).n; const q = papersOf(d, x.id).filter((p) => p.def.policy.n === n).sort((a, b) => (a.created < b.created ? 1 : -1))[0]; return { x, doc: q || null, state: !q ? 'none' : q.status !== 'done' ? 'waiting' : q.sigs.some((s) => s.declined) ? 'refused' : 'signed' }; }
  const status = (d) => (d.sign ? store.people().filter((x) => covers(d, x)).map((x) => stand(d, x)) : []);
  const clean = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  function version(v, n, who) { const base = { n, at: clock().toISOString(), by: who.user, name: who.name, effective: v.effective || '', note: clean(v.note, 200) }; return v.file ? { ...base, file: v.file, sha256: v.sha256, size: v.size } : { ...base, text: String(v.text).replace(/\r\n/g, '\n').trim().slice(0, 200000), sha256: sha(String(v.text)) }; }
  function add(d, v, who) { const x = { id: store.newId(), kind: KINDS[d.kind] ? d.kind : 'policy', title: clean(d.title, 120), job: clean(d.job, 80), who: d.titles && d.titles.length ? 'titles' : 'all', titles: (d.titles || []).map((t) => clean(t, 80)).filter(Boolean), sign: d.kind === 'paper' ? false : d.sign !== false, retired: false, versions: [version(v, 1, who)] }; save([...all(), x]); return x; }
  function addVersion(id, v, who) { const l = all(); const d = l.find((x) => x.id === id); if (!d) return null; d.versions.push(version(v, live(d).n + 1, who)); d.retired = false; save(l); return d; }
  function edit(id, o) { const l = all(); const d = l.find((x) => x.id === id); if (!d) return null; Object.assign(d, o); save(l); return d; }
  /** Unsigned requests for older versions, which the new one replaces. */
  const stale = (d) => store.docs().filter((q) => q.def.policy && q.def.policy.id === d.id && q.def.policy.n !== live(d).n && q.status === 'open' && !q.sigs.length && !q.files.length);
  const mine = (x) => all().filter((d) => covers(d, x)); const mayRead = (d, x, n) => Boolean(x) && (covers(d, x) ? !n || n === live(d).n || papersOf(d, x.id).some((q) => q.def.policy.n === n) : papersOf(d, x.id).some((q) => q.def.policy.n === (n || live(d).n)));
  return { all, get, live, formId, formOf, covers, status, stand, add, addVersion, edit, stale, mine, mayRead, blocks };
}
module.exports = { createPolicies, KINDS, blocks, sha };
