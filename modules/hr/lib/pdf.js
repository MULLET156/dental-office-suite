'use strict';
// A small PDF writer (Node.js built-ins only) for the permanent copy of a signed form.
// Letter pages, the standard Helvetica fonts, wrapped text, tables, drawn signatures, JPEG scans.
const zlib = require('node:zlib');

const W = 612; const H = 792; const M = 54; const FOOT = 40;
const CP = { '€': 128, '‚': 130, 'ƒ': 131, '„': 132, '…': 133, '†': 134, '‡': 135, 'ˆ': 136, '‰': 137, 'Š': 138, '‹': 139, 'Œ': 140, 'Ž': 142, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '˜': 152, '™': 153, 'š': 154, '›': 155, 'œ': 156, 'ž': 158, 'Ÿ': 159 };
const NARROW = '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584'.split(' ').map(Number);
const EXTRA = { 133: 1000, 145: 222, 146: 222, 147: 333, 148: 333, 149: 350, 151: 1000 };

/** Text → the fonts' own character codes. Letters they lack lose their accent, or become "?". */
function encode(s) {
  const out = [];
  for (const ch of String(s).replace(/☐/g, '[ ]').replace(/☑/g, '[x]').replace(/✓/g, '')) {
    const c = ch.codePointAt(0);
    if (CP[ch]) out.push(CP[ch]); else if ((c >= 32 && c < 127) || (c >= 160 && c < 256)) out.push(c); else if (c === 9) out.push(32);
    else { const base = ch.normalize('NFKD')[0]; const b = base ? base.charCodeAt(0) : 63; out.push(b >= 32 && b < 127 ? b : 63); }
  }
  return out;
}
const width = (codes, size, bold) => codes.reduce((n, c) => n + (NARROW[c - 32] || EXTRA[c] || 600), 0) / 1000 * size * (bold ? 1.07 : 1);
const lit = (codes) => `(${codes.map((c) => (c === 40 || c === 41 || c === 92 ? `\\${String.fromCharCode(c)}` : c < 127 ? String.fromCharCode(c) : `\\${c.toString(8).padStart(3, '0')}`)).join('')})`;
function wrap(text, size, max, bold) {
  const lines = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (let word of para.split(/ +/)) {
      const next = line ? `${line} ${word}` : word;
      if (width(encode(next), size, bold) <= max) { line = next; continue; }
      if (line) lines.push(line);
      while (width(encode(word), size, bold) > max) { let n = [...word].length; while (n > 1 && width(encode([...word].slice(0, n).join('')), size, bold) > max) n--; lines.push([...word].slice(0, n).join('')); word = [...word].slice(n).join(''); }
      line = word;
    }
    lines.push(line);
  }
  return lines;
}
/** Width, height and colours of a JPEG, or null. */
function jpegInfo(b) {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7), n: b[i + 9] };
    if (m === 0xff) { i++; continue; }
    if (m === 0xd8 || (m >= 0xd0 && m <= 0xd7) || m === 1) { i += 2; continue; }
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}

/**
 * items: { h } heading · { p } text · { li } bullet · { label, value } answer · { table: { label, cols, rows } }
 *        { sign: { name, strokes, notes: [] } } · { jpeg: Buffer, caption }
 */
function makePdf({ title, practice, sub, items, footer, created = new Date() }) {
  const pages = []; let ops; let y; const images = [];
  const page = () => { ops = []; pages.push({ ops, images: [] }); y = H - M; };
  const room = (n) => { if (y - n < M + FOOT) page(); };
  const text = (s, x, size, bold, grey) => { ops.push(`${grey ? '0.33 g' : '0 g'} BT /${bold ? 'B' : 'F'} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td ${lit(encode(s))} Tj ET`); };
  const block = (s, { x = M, size = 10.5, bold = false, grey = false, gap = 6, max = W - M - x } = {}) => { for (const l of wrap(s, size, max, bold)) { room(size * 1.4); y -= size * 1.4; text(l, x, size, bold, grey); } y -= gap; };
  const rule = (x1, x2, yy, w = 0.7) => ops.push(`${w} w 0.4 G ${x1} ${yy.toFixed(2)} m ${x2} ${yy.toFixed(2)} l S`);
  page();
  block(practice, { size: 10, bold: true, gap: 2 }); block(title, { size: 18, bold: true, gap: 2 }); block(sub, { size: 9.5, grey: true, gap: 6 }); rule(M, W - M, y, 1.2); y -= 8;
  for (const it of items) {
    if (it.h) { room(48); y -= 6; block(it.h, { size: 12.5, bold: true, gap: 3 }); } else if (it.p) block(it.p);
    else if (it.li) { room(15); const y0 = y; y -= 14.7; text('•', M + 4, 10.5); y = y0; block(it.li, { x: M + 16, gap: 3 }); } else if (it.label !== undefined) { room(34); block(it.label, { size: 9, grey: true, gap: 0 }); block(it.value, { gap: 7 }); } else if (it.table) {
      const { cols, rows } = it.table; const cw = (W - 2 * M) / cols.length; room(50); if (it.table.label) block(it.table.label, { size: 9, grey: true, gap: 2 });
      const row = (cells, bold) => { const ls = cells.map((c) => wrap(c, 9, cw - 8, bold)); const n = Math.max(...ls.map((l) => l.length)); if (n * 12 < 600) room(n * 12 + 8);
        for (let k = 0; k < n; k++) { room(12); y -= 12; ls.forEach((l, c) => { if (l[k]) text(l[k], M + 4 + c * cw, 9, bold); }); } y -= 5; rule(M, W - M, y, 0.4); };
      row(cols, true); rows.forEach((r) => row(r, false)); y -= 9;
    } else if (it.sign) {
      const s = it.sign; room(100); const top = y - 4; y -= 58;
      if (s.strokes && s.strokes.length) { const k = 200 / 600; ops.push('0 G 1.1 w 1 J 1 j'); for (const l of s.strokes) ops.push(`${l.map((q, i) => `${(M + q[0] * k).toFixed(2)} ${(top - q[1] * k).toFixed(2)} ${i ? 'l' : 'm'}`).join(' ')}${l.length === 1 ? ` ${(M + l[0][0] * k + 0.5).toFixed(2)} ${(top - l[0][1] * k).toFixed(2)} l` : ''} S`); } else if (s.typed) { y += 8; ops.push(`0 g BT /I 17 Tf ${M} ${y.toFixed(2)} Td ${lit(encode(s.typed))} Tj ET`); y -= 8; }
      rule(M, M + 230, y); y -= 1; block(s.name, { size: 10.5, bold: true, gap: 0 }); s.notes.forEach((n) => block(n, { size: 9, grey: true, gap: 0 })); y -= 10;
    } else if (it.jpeg) {
      const inf = jpegInfo(it.jpeg); if (!inf || ![1, 3].includes(inf.n) || !inf.w || !inf.h) { block(`${it.caption}: kept as a separate file.`); continue; }
      page(); block(it.caption, { size: 9, grey: true }); const k = Math.min((W - 2 * M) / inf.w, (y - M - FOOT) / inf.h); const iw = inf.w * k; const ih = inf.h * k; const n = images.length; images.push({ ...inf, data: it.jpeg }); pages[pages.length - 1].images.push(n); ops.push(`q ${iw.toFixed(2)} 0 0 ${ih.toFixed(2)} ${M} ${(y - ih).toFixed(2)} cm /X${n} Do Q`); y = M;
    }
  }
  const objs = []; const add = (b) => { objs.push(Buffer.isBuffer(b) ? b : Buffer.from(b, 'latin1')); return objs.length; };
  const stream = (dict, data) => Buffer.concat([Buffer.from(`<< ${dict} /Length ${data.length} >>\nstream\n`, 'latin1'), data, Buffer.from('\nendstream', 'latin1')]);
  add('<< /Type /Catalog /Pages 2 0 R >>'); add(''); // 1, 2
  for (const f of ['Helvetica', 'Helvetica-Bold', 'Times-Italic']) add(`<< /Type /Font /Subtype /Type1 /BaseFont /${f} /Encoding /WinAnsiEncoding >>`); // 3, 4, 5
  const imgIds = images.map((im) => add(stream(`/Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /${im.n === 1 ? 'DeviceGray' : 'DeviceRGB'} /BitsPerComponent 8 /Filter /DCTDecode`, im.data)));
  const kids = pages.map((pg, i) => {
    const foot = (s, yy) => `0.33 g BT /F 8 Tf ${M} ${yy} Td ${lit(encode(s))} Tj ET`;
    const c = add(stream('/Filter /FlateDecode', zlib.deflateSync(Buffer.from([...pg.ops, foot(footer, 44), foot(`Page ${i + 1} of ${pages.length}`, 33)].join('\n'), 'latin1'))));
    const xo = pg.images.length ? ` /XObject << ${pg.images.map((n) => `/X${n} ${imgIds[n]} 0 R`).join(' ')} >>` : '';
    return add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F 3 0 R /B 4 0 R /I 5 0 R >>${xo} >> /Contents ${c} 0 R >>`);
  });
  objs[1] = Buffer.from(`<< /Type /Pages /Count ${kids.length} /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] >>`, 'latin1');
  const info = add(`<< /Title ${lit(encode(title))} /Author ${lit(encode(practice))} /CreationDate (D:${created.toISOString().replace(/[-:T]/g, '').slice(0, 14)}Z) >>`);
  const out = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1')]; let off = out[0].length; const at = [];
  objs.forEach((o, i) => { at.push(off); const b = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`, 'latin1'), o, Buffer.from('\nendobj\n', 'latin1')]); out.push(b); off += b.length; });
  out.push(Buffer.from(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((a) => `${String(a).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${off}\n%%EOF\n`, 'latin1'));
  return Buffer.concat(out);
}
module.exports = { makePdf, jpegInfo, wrap };
