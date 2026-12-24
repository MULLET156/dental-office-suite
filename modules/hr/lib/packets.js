'use strict';
// Packets (Ryan, 2026-12-24): a named group of forms sent together. The person goes from one form straight to the
// next and sees how far they are. The office changes the packets under HR Admin → Packets.
const { getForm, ownerOnly, OFFICIAL } = require('./forms'); const R = require('./required');
const POLICIES = 'policies'; // stands for the manual, policies and job description that cover this person
// Government forms: opened or printed from the agency, filled in, signed and handed to the office. No copy comes back here.
const GOV = new Map(OFFICIAL.filter((o) => o.id).map((o) => [o.id, o]));
const TELL = { i9: 'Fill in section 1 by the end of your first day, and bring your ID papers', w4: 'Fill it in, sign it and hand it to the office', orw4: 'Fill it in, sign it and hand it to the office' };
const START = [
  { id: 'new', name: 'New employee packet', items: ['employee-info', 'employment-agreement', 'confidentiality', 'harassment-policy-ack', 'safe-workplace', 'official-notices', POLICIES, 'direct-deposit', 'paystub', 'i9', 'w4', 'orw4'] },
  { id: 'temp', name: 'Temp packet', items: ['employee-info', 'temp-confidentiality', 'safe-workplace', 'i9', 'w4', 'orw4'] },
  { id: 'leaving', name: 'Leaving packet', items: ['exit-interview', 'reference-permission'] },
];
/** Forms that can go in a packet: signed by the person, with nothing for the office to fill in first. */
const canPack = (x) => Boolean(x) && R.readyToSend(x);
const canHave = (i) => i === POLICIES || GOV.has(i) || canPack(getForm(i));
const inState = (settings, i) => { const o = GOV.get(i); const st = (settings.law || {}).state; return !o || !o.state || !st || o.state === st; };
const payOnly = (i) => i !== POLICIES && !GOV.has(i) && ownerOnly(getForm(i));
const list = (settings) => (settings.packets || START).map((k) => ({ ...k, items: k.items.filter((i) => canHave(i) && inState(settings, i)) }));
const get = (settings, id) => list(settings).find((k) => k.id === id) || null;
/** Checks and tidies what was typed. Returns { packet } or { error }. seesPay: the owner; others keep what they can't see. */
function read({ id, name, items, old, seesPay }) {
  const n = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 60); if (n.length < 2) return { error: 'Give the packet a name.' };
  const hidden = old && !seesPay ? old.items.filter(payOnly) : [];
  const l = [...new Set([...items.filter((i) => canHave(i) && (seesPay || !payOnly(i))), ...hidden])]; if (!l.length) return { error: 'Choose at least one form.' };
  return { packet: { id, name: n, items: l } };
}
/** The packets someone still has forms from: how many in all, how many finished, and the next one to do. */
function progress(docs, personId) {
  const out = new Map(); for (const d of docs) { if (d.personId !== personId || !d.packet || d.status === 'void') continue; const k = out.get(d.packet.run) || { run: d.packet.run, name: d.packet.name, all: [], at: d.created }; k.all.push(d); out.set(d.packet.run, k); }
  return [...out.values()].map((k) => { const l = k.all.sort((a, b) => a.packet.n - b.packet.n); const left = l.filter((d) => d.status === 'open' && d.turn === 'person'); return { ...k, all: l, total: l.length, left, done: l.length - left.length, next: left[0] || null }; }).sort((a, b) => b.at.localeCompare(a.at));
}
/** Government forms this person was sent and the office hasn't ticked off yet. */
const govLeft = (x) => Object.keys(x.gov || {}).filter((i) => GOV.has(i) && !(x.records || {})[i] && !(i === 'i9' && (x.i9 || []).length)).map((i) => ({ ...GOV.get(i), tell: TELL[i] }));
module.exports = { GOV, payOnly, inState, govLeft, POLICIES, START, canPack, list, get, read, progress };
