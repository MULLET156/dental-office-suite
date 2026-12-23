'use strict';
// Pages for claims follow-up and claim help (roadmap #487 items 4-7). DESIGN.md: rows, group
// headings, callouts, amber at most (no red: nothing here is an emergency).
const { esc, money, layout, pagehead, callout, shortDate, toothLabel, patientName, flexBtn } = require('./pages');
const { NOTE_SEND_LIMIT, ATTACH, FIX_WORDS } = require('./claims');

const day = (d) => (d ? shortDate(String(d).slice(0, 10)) : '—');
const name = (r) => [r.FName, r.LName].filter(Boolean).join(' ') || `Patient #${r.PatNum}`;
const STATUS_WORDS = { U: 'Unsent', H: 'On hold', W: 'Waiting to send', P: 'Probably sent', S: 'Sent', R: 'Received', I: 'In process' };

function claimRows(who, rows, kind) {
  const b = esc(who.base);
  return `<div class="tdc-list">${rows.map((r) => {
    const amounts = (kind === 'prepay' ? r.Kind : kind) === 'unpaid'
      ? `${money(r.ClaimFee)} billed · ${Number(r.DaysOut) || 0} days out`
      : `estimated ${money(r.InsPayEst)} · paid ${money(r.InsPayAmt)}${Number(r.Short) > 0 ? ` · short ${money(r.Short)}` : ''}`;
    const nr = Number(r.ProcsWithRemarks) || 0;
    const remark = String(r.ReasonUnderPaid || '').trim().slice(0, 90) || (nr ? `${nr} insurer remark${nr === 1 ? '' : 's'}` : '');
    const href = `${b}/claims/${Number(r.ClaimNum)}?patient=${Number(r.PatNum)}`;
    return `<div class="tdc-row" data-status="${kind === 'prepay' ? 'accent' : 'warn'}" data-tdc-patient="${Number(r.PatNum)}"><a class="ins-grow ins-rowlink" href="${href}"><strong>${esc(name(r))}</strong> <span class="tdc-chip">${esc(r.CarrierName || 'Insurer')}</span><div class="tdc-muted">${esc(day(r.DateService))} · ${esc(amounts)}${remark ? ` · ${esc(remark)}` : ''}</div></a>${flexBtn(who, r.PatNum)}<a class="tdc-btn" href="${href}">Help</a></div>`;
  }).join('')}</div>`;
}

/** Claims to chase (items 4-6): paid $0, paid short, unpaid; short-paid by insurer; pre-authorizations. */
function claimsPage(who, opts, { f, preauths, error }) {
  const group = (title, rows, kind) => `<h3 class="tdc-gh" data-nofold style="--gc:var(--tdc-warn)"><span>${esc(title)}</span><span class="tdc-gcount">${rows.length}</span></h3>${rows.length ? claimRows(who, rows, kind) : '<div class="ins-empty">None.</div>'}`;
  const ins = f.insurers.length
    ? `<div class="ins-table-wrap" tabindex="0" role="region" aria-label="Table (scrolls sideways)"><table class="tdc-table"><thead><tr><th>Insurer</th><th>Claims</th><th>Estimated</th><th>Paid</th><th>Short</th></tr></thead><tbody>${f.insurers.map((t) => `<tr><td>${esc(t.carrier)}</td><td class="ins-mono">${t.claims}</td><td class="ins-mono">${money(t.estimate)}</td><td class="ins-mono">${money(t.paid)}</td><td class="ins-mono">${money(t.short)}</td></tr>`).join('')}</tbody></table></div>`
    : '<div class="ins-empty">No short or $0 payments in the last 60 days.</div>';
  const pa = preauths === null ? '<p class="tdc-muted">Pre-authorizations need gateway 0.53 or newer.</p>'
    : preauths.length ? `<div class="tdc-list">${preauths.map((r) => `<div class="tdc-row" data-status="${r.ClaimStatus === 'R' ? 'ok' : 'accent'}" data-tdc-patient="${Number(r.PatNum)}"><div class="ins-grow"><strong>${esc(name(r))}</strong> <span class="tdc-chip">${esc(r.CarrierName || '')}</span><div class="tdc-muted">${esc(String(r.Codes || '').slice(0, 80))} · ${esc(STATUS_WORDS[r.ClaimStatus] || r.ClaimStatus || '')}${r.DateSent ? ` · sent ${esc(day(r.DateSent))}` : ''}${r.ClaimStatus === 'R' ? ` · insurer's estimate ${money(r.InsPayEst)} of ${money(r.ClaimFee)}` : ''}</div></div></div>`).join('')}</div>`
      : '<div class="ins-empty">No pre-authorizations in the last year.</div>';
  return layout(who, { title: 'Claims', current: '/claims', ...opts }, `${pagehead({ icon: 'dollar', title: 'Claims to chase', count: String(f.zero.length + f.short.length + f.unpaid.length), help: 'Paid $0 or short in the last 60 days, and sent but unpaid after 30 days. Tap Help on a claim for why and what to do.' })}
${error ? callout('warn', error) : ''}
${group('Paid $0', f.zero, 'zero')}
${group('Paid short', f.short, 'short')}
${group('Not paid after 30 days', f.unpaid, 'unpaid')}
${f.prepay && f.prepay.length ? `<details class="ins-prepay"><summary class="tdc-gh"><span>Prepay plans · paid to the patient</span><span class="tdc-gcount">${f.prepay.length}</span></summary><p class="tdc-muted">These plans (Settings → Prepay plans) pay the patient back, so $0 to the office is expected. Open one only if the patient says they weren't reimbursed.</p>${claimRows(who, f.prepay, 'prepay')}</details>` : ''}
<h3 class="tdc-gh" data-nofold><span>Short by insurer · last 60 days</span></h3>
${ins}
<p class="tdc-muted">How much each insurer paid under our estimate. A large or growing number usually means the plan's details in Open Dental are out of date: read a booklet for that plan.</p>
<h3 class="tdc-gh" data-nofold><span>Pre-authorizations · last year</span></h3>
${pa}`);
}

/** One claim: what Open Dental has, and (after "Explain") Claude's why / what to do / note and narrative to Confirm. */
function claimPage(who, opts, { rows, claimNum, patNum, patient, draft, flash, canConfirm, error }) {
  const b = esc(who.base);
  const c = rows[0];
  const received = c.ClaimStatus === 'R';
  const canResend = c.ClaimStatus === 'S' && !rows.some((r) => Number(r.InsPayAmt) > 0);
  const procs = `<div class="ins-table-wrap" tabindex="0" role="region" aria-label="Table (scrolls sideways)"><table class="tdc-table"><thead><tr><th>Procedure</th><th>Billed</th><th>Estimated</th><th>Paid</th><th>Insurer's remarks</th></tr></thead><tbody>${rows.map((r) => `<tr><td><span class="tdc-chip">${esc(r.ProcCode)}</span>${r.ToothNum ? ` <span class="tdc-chip">#${esc(toothLabel(who, r.ToothNum))}${r.Surf ? ` ${esc(r.Surf)}` : ''}</span>` : ''} ${esc(r.Descript || '')}</td><td class="ins-mono">${money(r.FeeBilled)}</td><td class="ins-mono">${money(r.InsPayEst)}</td><td class="ins-mono">${money(r.InsPayAmt)}</td><td>${esc(r.Remarks || '—')}</td></tr>`).join('')}</tbody></table></div>`;
  const facts = `<p class="tdc-muted">${esc(c.CarrierName || '')} · ${esc(STATUS_WORDS[c.ClaimStatus] || c.ClaimStatus || '')} · service ${esc(day(c.DateService))}${c.DateSent ? ` · sent ${esc(day(c.DateSent))}` : ''}${c.DateReceived ? ` · received ${esc(day(c.DateReceived))}` : ''}${c.ReasonUnderPaid ? ` · reason: ${esc(c.ReasonUnderPaid)}` : ''}</p>
<p class="tdc-muted">Claim note now: ${c.ClaimNote ? `“${esc(c.ClaimNote)}”` : 'none'} · attachments sent: ${esc(c.Attachments || c.AttachedFlags || 'none')}</p>`;
  let help = '';
  if (!draft) {
    help = canConfirm
      ? `<form class="ins-tools" method="post" action="${b}/claims/${claimNum}/help" data-busy-text="Reading the claim…"><input type="hidden" name="patient" value="${patNum}"><button class="tdc-btn tdc-btn-primary" type="submit">Explain and draft a narrative</button></form>
<p class="tdc-muted">Claude reads this claim, the insurer's remarks and the visit notes, then suggests what to do and drafts a claim note and narrative from the notes only. Nothing is changed until you Confirm.</p>`
      : '<p class="tdc-muted">The front desk, an admin or the owner can draft a narrative here.</p>';
  } else {
    const h = draft.help;
    help = `<h3 class="tdc-gh" data-nofold><span>Why</span></h3><section class="tdc-card"><p>${esc(h.why || 'Not clear from the remarks.')}</p></section>
<h3 class="tdc-gh" data-nofold><span>What to do</span></h3><section class="tdc-card"><ol>${h.fixes.map((x) => `<li>${esc(FIX_WORDS[x] || x)}</li>`).join('') || '<li>Call the insurer to ask why.</li>'}</ol>
${h.attachments.length ? `<p><strong>Attach:</strong></p><ul>${h.attachments.map((a) => `<li>${esc(ATTACH[a])}</li>`).join('')}</ul>` : ''}</section>
${h.missing.length ? callout('warn', 'The notes don\'t say', `<ul>${h.missing.map((m) => `<li>${esc(m)}</li>`).join('')}</ul><p>Add these to the narrative only if they're true and in the chart.</p>`) : ''}
${flash ? callout('warn', flash) : ''}
${received ? callout('info', 'This claim was received', '<p>Open Dental\'s API can\'t make a corrected claim. Confirm saves the note here; then in Open Dental open the claim, use <strong>Corrected/Replacement</strong>, attach what\'s listed above (with the narrative) and send it.</p>') : ''}
<form class="tdc-form" method="post" action="${b}/draft/${esc(draft.id)}" data-busy-text="Saving…">
<input type="hidden" name="version" value="${Number(draft.version)}">
<label class="tdc-field"><span>Claim note <span class="tdc-muted">(e-claims send the first ${NOTE_SEND_LIMIT} characters)</span></span><input name="note" maxlength="200" value="${esc(draft.note || '')}"></label>
<label class="tdc-field"><span>Narrative <span class="tdc-muted">(print it and send as an attachment)</span></span><textarea name="narrative" rows="8" maxlength="1800">${esc(draft.narrative || '')}</textarea></label>
${canResend ? `<label class="tdc-check"><input type="checkbox" name="resend" value="1"${draft.resend ? ' checked' : ''}> Put it back in Open Dental's <strong>Send Claims</strong> (it was sent and nothing is paid)</label>` : ''}
<p class="tdc-muted">Check every line against the chart before you Confirm. Confirm saves the claim note${canResend ? ' and, if ticked, puts the claim back in Send Claims' : ''}. It never sends a claim and never changes payments.</p>
<div class="ins-tools">
<button class="tdc-btn tdc-btn-primary" type="submit" name="action" value="confirm">Confirm</button>
<button class="tdc-btn" type="submit" name="action" value="save">Save</button>
<a class="tdc-btn" href="${b}/claims/${claimNum}/narrative?draft=${esc(draft.id)}">Print narrative</a>
<button class="tdc-btn" type="submit" name="action" value="discard">Discard</button>
</div></form>`;
  }
  return layout(who, { title: `Claim #${claimNum}`, current: '/claims', ...opts }, `${pagehead({ icon: 'dollar', title: patientName(patient) || `Patient #${patNum}`, count: `Claim #${claimNum}`, end: flexBtn(who, patNum) })}
${error ? callout('warn', error) : ''}
${facts}
${procs}
${help}`);
}

/** The narrative as a page to print and attach (DESIGN §11: black on white, no buttons when printed). */
function narrativePage(who, opts, { rows, claimNum, patient, draft, practice }) {
  const c = rows[0];
  return layout(who, { title: 'Narrative', current: '/claims', bodyClass: 'ins-print', ...opts }, `<header class="tdc-pagehead ins-noprint"><h2><span data-icon="dollar"></span>Narrative for claim #${claimNum}</h2></header>
<div class="ins-noprint ins-tools"><button class="tdc-btn tdc-btn-primary" type="button" data-print>Print</button></div>
<article class="ins-sheet">
<p><img src="/shared/logo-horizontal.png" alt="${esc(practice || 'Toledo Dental Care')}" height="40"></p>
<h3>Narrative</h3>
<p><strong>Patient:</strong> ${esc(patientName(patient) || '')} · <strong>Insurer:</strong> ${esc(c.CarrierName || '')} · <strong>Date of service:</strong> ${esc(day(c.DateService))}</p>
<p><strong>Procedures:</strong> ${rows.map((r) => `${esc(r.ProcCode)}${r.ToothNum ? ` #${esc(toothLabel(who, r.ToothNum))}${r.Surf ? ` ${esc(r.Surf)}` : ''}` : ''}`).join(', ')}</p>
<p class="ins-narrative">${esc(draft.narrative || '').replace(/\n/g, '<br>')}</p>
</article>`);
}

module.exports = { claimsPage, claimPage, narrativePage };
