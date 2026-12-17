'use strict';
// The lab slip as a real PDF (US Letter), written directly with built-ins: the same slip as
// the Hostinger app's "Lab slip (PDF)". Sections of [label, value] rows; empty values are left out.

function slipPDF({ title, printed, rows, sections, steps, rush = false }) {
  const W = 612; const H = 792; const M = 54; const pages = []; let ops = []; let y = H - M;
  const pe = (v) => String(v ?? '').replace(/[–—]/g, '-').replace(/[·•]/g, '-').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/→/g, '->').replace(/[^\x20-\x7e]/g, '?').replace(/([()\\])/g, '\\$1');
  // Calm slip (Ryan, 2026-12-17): no boxes; small gray labels, values in black, thin gray lines between sections.
  const txt = (x, yy, v, sz, b, gray) => ops.push(`BT ${gray ? '0.42 g' : '0 g'} /${b ? 'F2' : 'F1'} ${sz} Tf ${x} ${yy.toFixed(1)} Td (${pe(v)}) Tj ET`);
  const ln = (x1, y1, x2, y2) => ops.push(`${x1} ${y1.toFixed(1)} m ${x2} ${y2.toFixed(1)} l S`);
  const box = (x, yy, w, h) => ops.push(`${x} ${yy.toFixed(1)} ${w} ${h} re S`);
  const hair = (yy) => ops.push(`q 0.8 G 0.5 w ${M} ${yy.toFixed(1)} m ${W - M} ${yy.toFixed(1)} l S Q`);
  const wrap = (v, sz, w) => {
    const cap = Math.max(8, Math.floor(w / (sz * 0.52))); const out = [];
    for (const para of String(v ?? '').split(/\n/)) {
      let cur = '';
      for (const word of para.split(/\s+/)) {
        if (!word) continue;
        if (cur && (cur + ' ' + word).length > cap) { out.push(cur); cur = word; } else cur = cur ? cur + ' ' + word : word;
        while (cur.length > cap) { out.push(cur.slice(0, cap)); cur = cur.slice(cap); }
      }
      out.push(cur);
    }
    return out.length ? out : [''];
  };
  const room = (h) => { if (y - h < M) { pages.push(ops); ops = []; y = H - M; } };
  // Header: the office, "Lab slip", when it was printed; RUSH only when it is one.
  const [office, kind] = String(title).includes(' - ') ? String(title).split(' - ') : ['', String(title)];
  txt(M, y - 13, office || kind, 15, true);
  if (rush) txt(W - M - 44, y - 13, 'RUSH', 13, true);
  y -= 20;
  txt(M, y - 9, (office ? kind + '  -  ' : '') + 'Printed ' + printed, 9, false, true); y -= 20;
  hair(y); y -= 14;
  const LW = 130; const VW = W - 2 * M - LW;
  const groups = (sections || [{ title: '', rows: rows || [] }]).map((g) => ({ ...g, rows: g.rows.filter((r) => r[1]) })).filter((g) => g.rows.length);
  groups.forEach((g, gi) => {
    if (gi) { y -= 4; room(20); hair(y); y -= 14; }
    if (g.title) { room(30); txt(M, y - 8, g.title.toUpperCase(), 8, true, true); y -= 16; }
    for (const [k, v] of g.rows) {
      const lines = wrap(v, 11, VW); const h = lines.length * 14 + 4;
      room(h);
      txt(M, y - 10, k, 9.5, false, true);
      lines.forEach((l, i) => txt(M + LW, y - 10 - i * 14, l, 11, false));
      y -= h;
    }
  });
  if (steps && steps.length) {
    y -= 4; room(36); hair(y); y -= 14;
    txt(M, y - 8, 'STEPS', 8, true, true); y -= 18;
    ops.push('q 0.55 G 0.6 w');
    for (const s of steps) {
      room(18); box(M, y - 10, 9, 9);
      if (s.done) { ops.push('0 G'); ln(M + 2, y - 5.5, M + 4, y - 8); ln(M + 4, y - 8, M + 8, y - 2); ops.push('0.55 G'); }
      txt(M + 18, y - 9, s.l, 10.5, false, false);
      if (s.done && s.by) txt(M + LW + 120, y - 9, s.by + (s.when ? '  ' + s.when : ''), 9, false, true);
      y -= 16;
    }
    ops.push('Q');
  }
  pages.push(ops);
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', null, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
  const kids = [];
  for (const pg of pages) {
    const body = pg.join('\n');
    objs.push(`<< /Length ${Buffer.byteLength(body, 'latin1')} >>\nstream\n${body}\nendstream`);
    const cn = objs.length;
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${cn} 0 R >>`);
    kids.push(objs.length + ' 0 R');
  }
  objs[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;
  let out = '%PDF-1.4\n'; const off = [];
  objs.forEach((o, i) => { off.push(Buffer.byteLength(out, 'latin1')); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xr = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + off.map((n) => String(n).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xr}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}

module.exports = { slipPDF };
