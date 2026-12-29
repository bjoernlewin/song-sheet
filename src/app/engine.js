/* © 2026 Björn Lewin (SpielbarEasyScores) – https://github.com/bjoernlewin/song-sheet
   Entwickelt mit Claude (KI von Anthropic). Urhebervermerk bitte beibehalten. */
/* Liedblatt – Satz-Engine: Parser, Akkorde, Transponieren, Layout, PDF.
   Läuft im Browser (window.LS) und in Node (module.exports). */
(function (root) {
  const MM = 0.3527778; // mm pro Punkt
  const SERIES = {
    standard:    { name: 'Standard (Volkslieder, Pop)', tf: 'AS', ts: 'normal', col: [44, 61, 79],  sc: 1,   cf: 'AS',  cs: 'bold' },
    weihnachten: { name: 'Weihnachten',                 tf: 'AL', ts: 'normal', col: [125, 38, 38], sc: 1,   cf: 'AS',  cs: 'bold' },
    standard2:   { name: 'Standard 2 (Titel links, Angaben oben rechts)', tf: 'AS', ts: 'normal', col: [44, 61, 79], sc: 1, cf: 'AS', cs: 'bold', left: true, creditsTop: true },
    weihnachten2: { name: 'Weihnachten 2',               tf: 'AL', ts: 'normal', col: [125, 38, 38], sc: 1,   cf: 'AS',  cs: 'bold', left: true },
    kinder:      { name: 'Kinderlieder',                tf: 'BG', ts: 'normal', col: [217, 107, 28], sc: 1.1, cf: 'AS',  cs: 'bold' },
    jazz:        { name: 'Jazz / Real Book',            tf: 'LJT', ts: 'normal', col: [20, 20, 20],  sc: 1,   cf: 'LJC', cs: 'normal' }
  };
  const FONTFILES = [ // [Datei-Schlüssel, Familie, Stil]
    ['as-r', 'AS', 'normal'], ['as-b', 'AS', 'bold'], ['as-i', 'AS', 'italic'],
    ['al-m', 'AL', 'normal'], ['boog', 'BG', 'normal'], ['ljt', 'LJT', 'normal'],
    ['ljc', 'LJC', 'normal'], ['sym', 'SYM', 'normal'], ['brav', 'MUS', 'normal'] // Bravura (SIL OFL), Ausschnitt
  ];
  let LANG = 'de';
  const LB0 = { lyr: 'Text: ', mus: 'Musik: ', both: 'Text und Musik: ', perf: 'Interpretation: ', none: 'Ohne Titel', im: ['[Bild ', ' fehlt]'] };
  let LB = LB0;
  function setLang(l, lab) { LANG = l || 'de'; LB = lab || LB0; }
  const INK = [20, 20, 20], GREY = [95, 95, 95], LIGHT = [150, 150, 150];
  // Zierschriften (Kinder, Jazz) enthalten nur westeuropäische Zeichen: bei anderen Zeichen (z. B. Polnisch, Türkisch, Ukrainisch) steht die Standardschrift
  const NARROW = { BG: 1, LJT: 1, LJC: 1 }, wideCh = s => /[^\u0000-\u00ff\u2000-\u206f]/.test(s);
  const famOf = (f, s) => (NARROW[f] && wideCh(String(s))) ? 'AS' : f;

  function registerFonts(doc, F) {
    for (const [k, fam, st] of FONTFILES) {
      doc.addFileToVFS(k + '.ttf', F[k]);
      doc.addFont(k + '.ttf', fam, st);
    }
  }

  // ---------- Akkorde ----------
  // „;“ im Text = halber Schritt (Achtel): „; Text“ beginnt auf dem Und, „Ma-;ry“ setzt „ry“ auf das Und
  const HALF_RX = /;/, HALF_SPLIT = /;/, stripHalf = t => (t || '').replace(/;/g, ' ').replace(/\s+/g, ' ').trim();
  const SECTION_RX = /^(intro|outro|vers|verse|strophe|refrain|chorus|pre-?chorus|bridge|interlude|zwischenspiel|vorspiel|nachspiel|solo|instrumental|coda|ending|tag|hook|teil|part|[a-d]\b)/i;
  function parseNote(s, de) {
    const m = /^([A-Ha-h])(is|es|s(?!us)|#|♯|b|♭)?/.exec(s);
    if (!m) return null;
    const L = m[1].toUpperCase();
    let pc = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, H: 11, B: de ? 10 : 11 }[L];
    const a = m[2] || '';
    let flat = false, sharp = false;
    if (a === '#' || a === '♯' || a === 'is') { pc += 1; sharp = true; }
    else if (a) { flat = true; if (!(de && L === 'B')) pc -= 1; }
    return { pc: (pc + 12) % 12, len: m[0].length, lower: m[1] !== L, flat, sharp };
  }
  function parseChord(tok, de) {
    if (!tok) return null;
    let s = tok.trim(); if (!s) return null;
    // optionaler Akkord in runden Klammern: (Em) wird wie Em behandelt (transponiert, Griffbild), aber in Klammern gezeigt
    let opt = false; { const mo = /^\(([^()]+)\)$/.exec(s); if (mo) { opt = true; s = mo[1].trim(); } }
    let bass = null;
    const sl = s.lastIndexOf('/');
    if (sl > 0) {
      const b = parseNote(s.slice(sl + 1), de);
      if (b && b.len === s.length - sl - 1) { bass = b; s = s.slice(0, sl); }
    }
    const r = parseNote(s, de);
    if (!r) return null;
    let suf = s.slice(r.len), minor = r.lower;
    if (/^(m(?!aj)|min)/.test(suf)) { minor = true; suf = suf.replace(/^(min|m)/, ''); }
    else if (/^-(\d|$|\()/.test(suf)) { minor = true; suf = suf.slice(1); }
    if (!/^[0-9A-Za-z#♯b♭+\-°ø△Δ()\/,.*']*$/.test(suf)) return null;
    if (/[a-z]{5,}/i.test(suf.replace(/maj|sus|add|dim|aug|min|alt|omit/gi, ''))) return null;
    return { pc: r.pc, minor, suf, bass, opt, flat: r.flat || (bass && bass.flat), sharp: r.sharp };
  }
  const SH = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  const FL = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
  const DEF = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  function useFlats(song) {
    const k = parseChord(song.key || '', song.notation !== 'en');
    if (!k) return null;
    const pc = (k.pc + (song.transpose || 0) + 120) % 12;
    return k.minor ? [2, 7, 0, 5, 10, 3, 8].includes(pc) : [5, 10, 3, 8, 1, 6].includes(pc);
  }
  function spell(pc, flats, de, orig) {
    let n;
    if (orig === 'flat') n = FL[pc]; else if (orig === 'sharp') n = SH[pc];
    else n = flats === true ? FL[pc] : flats === false ? SH[pc] : DEF[pc];
    if (de) { if (n === 'B') n = 'H'; else if (n === 'B♭') n = 'B'; }
    return { L: n[0], acc: n.slice(1) };
  }
  function chordParts(tok, song) {
    const de = song.notation !== 'en';
    const c = parseChord(tok, de);
    if (!c) return { literal: tok };
    const tr = song.transpose || 0, flats = useFlats(song);
    const keep = tr === 0 ? (c.flat ? 'flat' : c.sharp ? 'sharp' : null) : null;
    const r = spell((c.pc + tr + 120) % 12, flats, de, keep);
    let L = r.L, mn = '';
    if (c.minor) { if (song.minor === 'm') mn = 'm'; else L = L.toLowerCase(); }
    let bass = null;
    if (c.bass) {
      const bk = tr === 0 ? (c.bass.flat ? 'flat' : c.bass.sharp ? 'sharp' : null) : null;
      bass = spell((c.bass.pc + tr + 120) % 12, flats, de, bk);
    }
    return { L, acc: r.acc, mn, suf: c.suf, bass, opt: c.opt };
  }
  function keyLabel(song) {
    const de = song.notation !== 'en';
    const c = parseChord(song.key || '', de);
    if (!c) return song.key || '';
    const p = chordParts(song.key, song);
    const name = p.L + (p.acc || '');
    const nm = (c.minor ? (song.minor === 'm' ? name + 'm' : name.toLowerCase()) : name);
    return de ? nm.replace('♯', '♯').replace('♭', '♭') : nm;
  }

  // ---------- Griffbilder: Akkordtöne ----------
  function quality(minor, suf) {
    let s = (suf || '').replace(/♭/g, 'b').replace(/♯/g, '#').replace(/[()\s,.]/g, '');
    let third = minor ? 3 : 4, fifth = 7, m;
    const ext = new Set();
    if ((m = /^(dim|°)/i.exec(s))) { third = 3; fifth = 6; s = s.slice(m[0].length); if (s[0] === '7') { ext.add(9); s = s.slice(1); } }
    else if ((m = /^[øØ]/.exec(s))) { third = 3; fifth = 6; ext.add(10); s = s.slice(1); if (s[0] === '7') s = s.slice(1); }
    else if ((m = /^(aug|\+)/i.exec(s))) { fifth = 8; s = s.slice(m[0].length); }
    if ((m = /^(maj|ma|j|Δ|△)(\d*)/.exec(s))) {
      ext.add(11); const n = +m[2] || 7;
      if (n >= 9) ext.add(14); if (n >= 11) ext.add(17); if (n >= 13) ext.add(21);
      s = s.slice(m[0].length);
    } else if ((m = /^(\d+)/.exec(s))) {
      const n = m[1]; s = s.slice(n.length);
      if (n === '5') third = null;
      else if (n === '6') { ext.add(9); if ((m = /^\/?9/.exec(s))) { ext.add(14); s = s.slice(m[0].length); } }
      else if (n === '69') { ext.add(9); ext.add(14); }
      else if (n === '7') { if (s[0] === '+') { ext.add(11); s = s.slice(1); } else if (!ext.has(9) && !ext.has(10)) ext.add(10); }
      else if (n === '9') { ext.add(10); ext.add(14); }
      else if (n === '11') { ext.add(10); ext.add(14); ext.add(17); }
      else if (n === '13') { ext.add(10); ext.add(14); ext.add(21); }
      else if (n === '2') ext.add(14);
      else if (n === '4') third = 5;
      else return null;
    }
    while (s) {
      if ((m = /^sus(4|2)?/i.exec(s))) third = m[1] === '2' ? 2 : 5;
      else if ((m = /^(add|\/)?(b|#|-|\+)?(\d+)/i.exec(s))) {
        const a = (m[2] === 'b' || m[2] === '-') ? -1 : (m[2] === '#' || m[2] === '+') ? 1 : 0, n = +m[3];
        if (n === 9 || n === 2) { if (a) ext.delete(14); ext.add(14 + a); }
        else if (n === 11 || n === 4) { if (a) ext.delete(17); ext.add(17 + a); }
        else if (n === 13 || n === 6) { if (a) ext.delete(21); ext.add(21 + a); }
        else if (n === 5) { if (a) fifth = 7 + a; }
        else if (n === 7) { ext.delete(10); ext.add(a > 0 ? 11 : 10); }
        else return null;
      }
      else if ((m = /^alt/i.exec(s))) { ext.add(13); ext.add(15); fifth = 8; }
      else if ((m = /^(omit|no)(3|5)/i.exec(s))) { if (m[2] === '3') third = null; else fifth = null; }
      else if ((m = /^maj7?/i.exec(s))) { ext.delete(10); ext.add(11); }
      else return null;
      s = s.slice(m[0].length);
    }
    const iv = [0];
    if (third != null) iv.push(third);
    if (fifth != null) iv.push(fifth);
    for (const e of ext) iv.push(e);
    return { iv: [...new Set(iv)].sort((a, b) => a - b), third, fifth };
  }
  function chordTones(tok, song) {
    const c = parseChord(tok, song.notation !== 'en'); if (!c) return null;
    const q = quality(c.minor, c.suf); if (!q) return null;
    const tr = song.transpose || 0, root = (c.pc + tr + 120) % 12;
    const bass = c.bass ? (c.bass.pc + tr + 120) % 12 : null;
    return { root, bass: bass === root ? null : bass, ...q };
  }

  // ---------- Gitarre ----------
  const GOPEN = [40, 45, 50, 55, 59, 64]; // tiefe E … hohe e
  const QN = { '0,4,7': 'maj', '0,3,7': 'm', '0,4,7,10': '7', '0,3,7,10': 'm7', '0,4,7,11': 'maj7', '0,5,7': 'sus4', '0,2,7': 'sus2', '0,5,7,10': '7sus4', '0,4,7,9': '6', '0,3,7,9': 'm6', '0,4,7,10,14': '9', '0,4,7,14': 'add9', '0,3,6': 'dim', '0,3,6,9': 'dim7', '0,3,6,10': 'm7b5', '0,4,8': 'aug', '0,7': '5', '0,3,7,10,14': 'm9', '0,4,7,10,13': '7b9', '0,4,7,10,15': '7#9', '0,3,7,11': 'mmaj7' };
  // offene Standardgriffe, Bünde von der tiefen E- zur hohen e-Saite
  const GD_SRC = 'C maj x32010,C 7 x32310,C maj7 x32000,C add9 x32033,C sus4 x33011,C sus2 x30033,C 6 x32210,C maj/E 032010,C maj/G 332010,' +
    'D maj xx0232,D m xx0231,D 7 xx0212,D maj7 xx0222,D m7 xx0211,D sus4 xx0233,D sus2 xx0230,D 6 xx0202,D 7sus4 xx0213,D m6 xx0201,D dim xx0131,D m7b5 xx0111,D maj/F# 200232,D maj/A x00232,D maj/C x30232,' +
    'E sus2 024400,E maj 022100,E m 022000,E 7 020100,E m7 022030,E maj7 021100,E sus4 022200,E 7sus4 020200,E 6 022120,E m6 022020,E 9 020102,E 5 022xxx,' +
    'F maj 133211,F maj7 xx3210,F maj/A x03211,F maj/C x33211,' +
    'G maj 320003,G 7 320001,G maj7 320002,G 6 320000,G sus4 330013,G add9 320203,G maj/B x20003,G maj/F 1x0003,' +
    'A maj x02220,A m x02210,A 7 x02020,A m7 x02010,A maj7 x02120,A sus4 x02230,A sus2 x02200,A 7sus4 x02030,A 6 x02222,A m6 x02212,A add9 x02420,A 5 x022xx,A dim x0121x,A dim7 x01212,A m7b5 x0101x,' +
    'A maj/E 002220,A m/E 002210,A m/G 3x2210,A m/C x32210,A maj/C# x42220,A maj/G 3x2220,H 7 x21202,H m7 x20202';
  const PCN = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, B: 10, H: 11 };
  const GDICT = {};
  for (const e of GD_SRC.split(',')) {
    const [r, qb, f] = e.split(' '), [q, b] = qb.split('/');
    GDICT[PCN[r] + '|' + q + (b ? '/' + PCN[b] : '')] = [...f].map(ch => ch === 'x' ? -1 : +ch);
  }
  const X = null; // gedämpft in Schablonen
  const TPL = {
    E: { maj: [0, 2, 2, 1, 0, 0], m: [0, 2, 2, 0, 0, 0], '7': [0, 2, 0, 1, 0, 0], m7: [0, 2, 0, 0, 0, 0], maj7: [0, X, 1, 1, 0, X], sus4: [0, 2, 2, 2, 0, 0], '7sus4': [0, 2, 0, 2, 0, 0], '6': [0, 2, 2, 1, 2, 0], m6: [0, 2, 2, 0, 2, 0], '9': [0, 2, 0, 1, 0, 2], m7b5: [0, X, 0, 0, -1, X], aug: [0, 3, 2, 1, 1, 0], '5': [0, 2, 2, X, X, X], mmaj7: [0, 2, 1, 0, 0, 0] },
    A: { maj: [X, 0, 2, 2, 2, 0], m: [X, 0, 2, 2, 1, 0], '7': [X, 0, 2, 0, 2, 0], m7: [X, 0, 2, 0, 1, 0], maj7: [X, 0, 2, 1, 2, 0], sus4: [X, 0, 2, 2, 3, 0], sus2: [X, 0, 2, 2, 0, 0], '7sus4': [X, 0, 2, 0, 3, 0], '6': [X, 0, 2, 2, 2, 2], m6: [X, 0, 2, 2, 1, 2], '9': [X, 0, -1, 0, 0, 0], m9: [X, 0, -2, 0, 0, 0], dim: [X, 0, 1, 2, 1, X], dim7: [X, 0, 1, 2, 1, 2], m7b5: [X, 0, 1, 0, 1, X], aug: [X, 0, 3, 2, 2, 1], '5': [X, 0, 2, 2, X, X], '7b9': [X, 0, 2, 3, 2, 3], '7#9': [X, 0, -1, 0, 1, X], mmaj7: [X, 0, 2, 1, 1, 0] }
  };
  function fromTpl(root, q) {
    let best = null;
    for (const [form, off] of [['E', 4], ['A', 9]]) {
      const t = TPL[form][q]; if (!t) continue;
      const vals = t.filter(v => v !== X);
      let r = (root - off + 12) % 12;
      if (r + Math.min(...vals) < 0) r += 12;
      if (r + Math.max(...vals) > 15) continue;
      if (!best || r < best.r) best = { r, f: t.map(v => v === X ? -1 : v + r) };
    }
    return best ? best.f : null;
  }
  function gScore(f, pcs, req, bass) {
    let first = -1, last = -1, n = 0;
    for (let s = 0; s < 6; s++) if (f[s] >= 0) { if (first < 0) first = s; last = s; n++; }
    if (n < Math.min(4, pcs.size + 1)) return 1e9;
    if ((GOPEN[first] + f[first]) % 12 !== bass) return 1e9;
    const got = new Set(); let gaps = 0;
    for (let s = first; s <= last; s++) { if (f[s] < 0) gaps++; else got.add((GOPEN[s] + f[s]) % 12); }
    if (gaps > 1) return 1e9;
    for (const r of req) if (!got.has(r)) return 1e9;
    const fr = f.filter(x => x > 0);
    let fingers = fr.length, barre = false, pos = 0;
    if (fr.length) {
      const fm = Math.min(...fr); pos = fm;
      if (Math.max(...fr) - fm > 3) return 1e9;
      const idx = []; for (let s = 0; s < 6; s++) if (f[s] === fm) idx.push(s);
      if (idx.length >= 2) {
        let ok = true; for (let s = idx[0]; s <= idx[idx.length - 1]; s++) if (f[s] < fm) { ok = false; break; }
        if (ok) { barre = true; fingers = fr.length - idx.length + 1; }
      }
    }
    if (fingers > 4) return 1e9;
    const hiF = fr.length ? Math.max(...fr) : 0, span = fr.length ? hiF - pos : 0;
    const openHigh = hiF >= 5 && f.some(x => x === 0) ? 2 : 0;
    return pos - n * 1.2 + fingers * 0.35 + span * 0.4 + openHigh + gaps * 2.5 + (barre ? 0.8 : 0) + (last < 5 ? 0.4 : 0);
  }
  function gSearch(pcs, req, bass) {
    let best = null, bs = 1e8; const f = new Array(6);
    for (const p of [0, 2, 3, 4, 5, 6, 7, 8, 9]) {
      const lo = Math.max(1, p), hi = p === 0 ? 4 : p + 3;
      const opts = GOPEN.map(o => { const a = [-1]; if (p <= 4 && pcs.has(o % 12)) a.push(0); for (let x = lo; x <= hi; x++) if (pcs.has((o + x) % 12)) a.push(x); return a; });
      const rec = s => {
        if (s === 6) { const sc = gScore(f, pcs, req, bass); if (sc < bs) { bs = sc; best = f.slice(); } return; }
        for (const v of opts[s]) { f[s] = v; rec(s + 1); }
      };
      rec(0);
    }
    return best;
  }
  const gCache = new Map();
  function guitarShape(t) {
    const ivs = t.iv.join(','), key = t.root + '|' + ivs + '|' + t.bass;
    if (gCache.has(key)) return gCache.get(key);
    const q = QN[ivs]; let r = null;
    if (q) r = GDICT[t.root + '|' + q + (t.bass != null ? '/' + t.bass : '')] || null;
    if (!r && q && t.bass == null) r = fromTpl(t.root, q);
    if (!r) {
      const pcs = new Set(t.iv.map(i => (t.root + i) % 12)), bass = t.bass != null ? t.bass : t.root;
      pcs.add(bass);
      const tries = [t.iv.filter(i => i !== 7)];
      if (t.iv.some(i => i >= 17)) tries.push(tries[0].filter(i => i !== 14));
      tries.push(t.iv.filter(i => i === 0 || i === t.third || i === 10 || i === 11 || i === 9 || (i === t.fifth && i !== 7)));
      tries.push([0]);
      for (const tr of tries) {
        const req = new Set(tr.map(i => (t.root + i) % 12)); req.add(bass);
        r = gSearch(pcs, req, bass); if (r) break;
      }
    }
    gCache.set(key, r); return r;
  }

  // ---------- Keyboard ----------
  function kbPcs(t, mode) {
    const pri = [0];
    if (t.third != null) pri.push(t.third);
    if (t.fifth != null && t.fifth !== 7) pri.push(t.fifth);
    const sev = t.iv.find(i => i === 10 || i === 11);
    if (sev != null) pri.push(sev); else if (t.iv.includes(9)) pri.push(9);
    for (const e of [14, 13, 15, 17, 18, 21, 20]) if (t.iv.includes(e)) pri.push(e - 12);
    if (t.fifth === 7) pri.push(7);
    const out = [];
    for (const i of pri) { const pc = (t.root + i) % 12; if (!out.some(o => o.pc === pc)) out.push({ pc, i }); }
    return mode === 'kg' ? out.slice(0, 4) : out.slice(0, 3);
  }
  function kbCands(tones, lo, hi) {
    // enge Lagen (alle Umkehrungen) im Bereich lo..hi
    const res = [], pcs = tones.map(t => t.pc);
    for (const b of pcs) {
      for (let base = lo; base <= hi; base++) {
        if (base % 12 !== b) continue;
        const notes = [base]; let ok = true;
        for (const pc of pcs) { if (pc === b) continue; let n = base + ((pc - b + 12) % 12); notes.push(n); }
        notes.sort((x, y) => x - y);
        if (notes[notes.length - 1] > hi) ok = false;
        if (ok) res.push(notes);
      }
    }
    return res;
  }
  function vDist(a, b) {
    if (a.length === b.length) { let d = 0; for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]); return d; }
    let d = 0;
    for (const x of a) d += Math.min(...b.map(y => Math.abs(x - y)));
    for (const y of b) d += Math.min(...a.map(x => Math.abs(x - y)));
    return d / 2;
  }
  // 2-Finger-Fassung: zwei Akkordtöne mit der Terz (bzw. dem Sus-Ton), als Terz, Quarte oder Sexte
  function kbCands2(t, lo, hi) {
    const set = new Set(kbPcs(t, 'kg').map(x => x.pc)), out = [];
    const ch = t.third != null ? (t.root + t.third) % 12 : null;
    for (let a = lo; a <= hi; a++) {
      if (!set.has(a % 12)) continue;
      for (const d of [3, 4, 5, 8, 9]) {
        const b = a + d; if (b > hi || !set.has(b % 12) || b % 12 === a % 12) continue;
        // Terzen als Grundlage, sonst Quarte oder Sexte; keine Quinten. Bewegung zählt mehr als das Intervall
        const v = [a, b]; v.pen = (d <= 4 ? 0 : d === 5 ? 0.5 : 1.1) + (ch != null && a % 12 !== ch && b % 12 !== ch ? 0.3 : 0); v.third = d <= 4; out.push(v);
      }
    }
    return out;
  }
  // ganze Lage um Umkehrungen verschieben: +1 = unterster Ton eine Oktave höher, −1 = oberster tiefer
  function shiftV(v, k) { let a = v.slice(); for (let i = 0; i < Math.abs(k); i++) { if (k > 0) a = [...a.slice(1), a[0] + 12]; else a = [a[a.length - 1] - 12, ...a.slice(0, -1)]; } return a; }
  function kbVoicings(names, tonesOf, seq, mode, starts, opt) {
    const sh = opt && +opt.shift || 0, two = opt && opt.two && mode !== 'kg';
    // 2 Töne: andere Lage = neu suchen in einem höheren/tieferen Bereich, damit es Terzen bleiben
    if (two) {
      // normale Lage mit Stimmführung; andere Lagen als eigene ruhige Linie, je Akkord etwa eine Lage höher/tiefer und nicht gleich
      let r = kbVoicings0(names, tonesOf, seq, mode, [55], { ...opt, center: 64, span: 26, cw: 0.16 });
      if (!r || !sh) { if (!r) return r; }
      else r = kbVoicings0(names, tonesOf, seq, mode, [sh < 0 ? 52 : 57], { ...opt, span: sh < 0 ? 26 : 31, ref: r.v, dm: 5 * sh });
      if (!r) return r;
      let lo = 999, hi = 0; for (const n in r.v) { lo = Math.min(lo, r.v[n][0]); hi = Math.max(hi, r.v[n][r.v[n].length - 1]); }
      const start = Math.floor(lo / 12) * 12; return { ...r, start, oct: hi - start >= 24 ? 3 : 2 };
    }
    const r = kbVoicings0(names, tonesOf, seq, mode, starts, opt);
    if (!r || mode === 'kg' || !sh) return r;
    const v = {}; let lo = 999, hi = 0;
    for (const n in r.v) { v[n] = shiftV(r.v[n], sh); lo = Math.min(lo, v[n][0]); hi = Math.max(hi, v[n][v[n].length - 1]); }
    const start = Math.floor(lo / 12) * 12;
    return { ...r, v, start, oct: hi - start >= 24 ? 3 : 2 };
  }
  function kbVoicings0(names, tonesOf, seq, mode, starts, opt) {
    // names: Akkorde in Reihenfolge, tonesOf[name]: Töne, seq: Akkordfolge im Lied
    const two = opt && opt.two && mode !== 'kg';
    const tones = {}; for (const n of names) tones[n] = kbPcs(tonesOf[n], mode);
    if (mode === 'kg') {
      // Grundstellung: Grundton zwischen F3 und E4
      const out = {}; let lo = 999, hi = 0;
      for (const n of names) {
        const t = tonesOf[n]; let r = 53 + ((t.root - 5 + 12) % 12);
        const notes = tones[n].map(x => r + ((x.pc - t.root + 12) % 12)).sort((a, b) => a - b);
        out[n] = notes; lo = Math.min(lo, notes[0]); hi = Math.max(hi, notes[notes.length - 1]);
      }
      const start = [48, 60].find(s => s <= lo && s + 23 >= hi) || 48;
      return { v: out, start, oct: start + 23 >= hi ? 2 : 3 };
    }
    const W = {};
    for (let i = 1; i < seq.length; i++) {
      const a = seq[i - 1], b = seq[i]; if (a === b || !tones[a] || !tones[b]) continue;
      const k = a < b ? a + '\u0000' + b : b + '\u0000' + a; W[k] = (W[k] || 0) + 1;
    }
    const pairs = Object.entries(W).map(([k, w]) => { const [a, b] = k.split('\u0000'); return { a, b, w }; });
    const first = seq.find(n => tones[n]);
    let best = null;
    for (const start of starts || [48, 60]) {
      const lo = start, hi = start + (opt && opt.span || 23), cand = {};
      let ok = true;
      for (const n of names) {
        cand[n] = two ? kbCands2(tonesOf[n], lo, hi) : kbCands(tones[n], lo, hi);
        if (opt && opt.ref && opt.ref[n]) {
          // andere Lage: wirklich höher bzw. tiefer und nicht dieselben Töne
          const rv = opt.ref[n], rm = (rv[0] + rv[rv.length - 1]) / 2, rp = rv.map(x => x % 12);
          const f = cand[n].filter(v => { const m = (v[0] + v[v.length - 1]) / 2; return (opt.dm > 0 ? m > rm : m < rm) && !v.every(x => rp.includes(x % 12)); });
          if (f.length) cand[n] = f;
        }
        if (!cand[n].length) ok = false;
      }
      if (!ok) continue;
      const own = (n, v) => {
        const mid = (v[0] + v[v.length - 1]) / 2;
        let c;
        // 2 Töne: das Lied beginnt mit einer Terz
        const firstPen = two && n === first && v.third === false ? 6 : 0;
        if (opt && opt.ref && opt.ref[n]) {
          const rv = opt.ref[n], rm = (rv[0] + rv[rv.length - 1]) / 2, rp = rv.map(x => x % 12), samePc = v.filter(x => rp.includes(x % 12)).length;
          c = Math.abs(mid - (rm + opt.dm)) * 0.3 + (samePc === v.length ? 8 : 0) + (v.pen || 0) + (Math.sign(mid - rm) !== Math.sign(opt.dm) ? 4 : 0);
        } else c = Math.abs(mid - (opt && opt.center || 64)) * (opt && opt.cw || 0.06) + (v.pen || 0);
        c += firstPen;
        if (n === first && v[0] % 12 !== tonesOf[n].root) c += 1.5;
        return c;
      };
      const pick = {};
      const costOf = (n, v) => { let c = own(n, v); for (const p of pairs) { const o = p.a === n ? p.b : p.b === n ? p.a : null; if (o != null && pick[o]) c += p.w * vDist(v, pick[o]); } return c; };
      for (const n of [first, ...names.filter(x => x !== first)]) {
        if (!n) continue;
        let bv = null, bc = 1e9; for (const v of cand[n]) { const c = costOf(n, v); if (c < bc) { bc = c; bv = v; } } pick[n] = bv;
      }
      for (let it = 0; it < 12; it++) {
        let changed = false;
        for (const n of names) {
          let bv = pick[n], bc = costOf(n, pick[n]);
          for (const v of cand[n]) { const c = costOf(n, v); if (c < bc - 1e-9) { bc = c; bv = v; } }
          if (bv !== pick[n]) { pick[n] = bv; changed = true; }
        }
        if (!changed) break;
      }
      let tot = 0; for (const n of names) tot += own(n, pick[n]); for (const p of pairs) tot += p.w * vDist(pick[p.a], pick[p.b]);
      if (!best || tot < best.tot - 1e-9) best = { tot, v: pick, start, oct: 2 };
    }
    return best;
  }

  const TS_RX = /^(\d{1,2})\/(\d{1,2})$/;
  // ---------- Parser ----------
  function splitBars(t) {
    const parts = t.split(/(\|\.|\|!|\|\||\|:|:\||\|)/);
    const bars = []; let pend = null;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (i % 2 === 1) { if (bars.length && bars[bars.length - 1].r == null) bars[bars.length - 1].r = p; pend = p; continue; }
      const first = i === 0, last = i === parts.length - 1;
      if (p.trim() === '' && (first || last)) continue;
      bars.push({ l: pend, r: null, c: p }); pend = null;
    }
    return bars;
  }
  function parseSegs(s) {
    const out = []; const rx = /\[([^\]]*)\]/g; let m, last = 0, chord = null;
    while ((m = rx.exec(s))) { if (m.index > last || chord !== null) out.push({ chord, text: s.slice(last, m.index) }); chord = m[1]; last = rx.lastIndex; }
    out.push({ chord, text: s.slice(last) });
    return out.filter(x => x.chord !== null || x.text !== '');
  }
  function parse(body) {
    const rows = [];
    for (const raw of (body || '').split(/\r?\n/)) {
      const L = raw.replace(/\s+$/, ''), t = L.trim();
      let m;
      if (!t) { rows.push({ type: 'blank' }); continue; }
      if ((m = /^\{\s*(?:bild|image|img)\s*(?::\s*(\d+))?\s*\}$/i.exec(t))) { rows.push({ type: 'img', n: m[1] || '1' }); continue; }
      if ((m = /^\{\s*(c|comment|ci|comment_italic|soc|start_of_chorus|sov|start_of_verse|sob|start_of_bridge|eoc|end_of_chorus|eov|end_of_verse|eob|end_of_bridge|title|t|subtitle|st|artist|key|tempo|capo)\s*(?::\s*(.*?))?\s*\}$/i.exec(t))) {
        const d = m[1].toLowerCase(), v = m[2] || '';
        if (/^(c|comment|ci|comment_italic)$/.test(d)) rows.push({ type: 'head', text: v });
        else if (/^(soc|start_of_chorus)$/.test(d)) rows.push({ type: 'head', text: v || 'Chorus' });
        else if (/^(sob|start_of_bridge)$/.test(d)) rows.push({ type: 'head', text: v || 'Bridge' });
        else if (/^(sov|start_of_verse)$/.test(d) && v) rows.push({ type: 'head', text: v });
        continue;
      }
      if (t.startsWith('>')) { rows.push({ type: 'glyr', raw: t.slice(1).trim(), bars: splitBars(t.slice(1)).map(b => b.c.trim()) }); continue; }
      let pick = null, bt = t;
      { const pi = t.indexOf('|'); if (pi > 0 && pi <= 40 && t.slice(pi + 1).includes('|') && !/:\s*$/.test(t.slice(0, pi))) { pick = t.slice(0, pi).trim(); bt = t.slice(pi); } }
      if (/^(\|\.|\|!|\|\||\|:|\|)/.test(bt)) {
        const bars = splitBars(bt);
        const tsSplit = c => { const m = /^(\d{1,2})\/(\d{1,2})(?=\s|$|\[)\s*/.exec(c); return m ? { ts: { n: +m[1], d: +m[2] }, c: c.slice(m[0].length) } : { ts: null, c }; };
        if (bt.includes('[') || (pick && pick.includes('['))) rows.push({ type: 'bars', pick, bars: bars.map(b => { const q = tsSplit(b.c.trim()); return { l: b.l, r: b.r, ts: q.ts, segs: parseSegs(q.c) }; }) });
        else rows.push({ type: 'grid', pick, bars: bars.map(b => { const q = tsSplit(b.c.trim()); return { l: b.l, r: b.r, ts: q.ts, toks: q.c ? q.c.split(/\s+/) : [] }; }) });
        continue;
      }
      if ((m = /^\[([^\]]+)\](:?)$/.exec(t)) && (m[2] || !parseChord(m[1], true))) { rows.push({ type: 'head', text: m[1] }); continue; }
      if (!t.includes('[') && /:$/.test(t) && t.length <= 40) { rows.push({ type: 'head', text: t.slice(0, -1) }); continue; }
      if (/^\(.*\)$/.test(t)) { rows.push({ type: 'note', text: t }); continue; }
      if (t.includes('[')) { rows.push({ type: 'chords', segs: parseSegs(L.replace(/^\s+/, m => m)) }); continue; }
      rows.push({ type: 'text', text: L });
    }
    return rows;
  }

  // ---------- Layout ----------
  function makeEngine(measureDoc) {
    const tw = (f, st, pt, s) => { measureDoc.setFont(famOf(f, s), st); measureDoc.setFontSize(pt); return measureDoc.getTextWidth(s); };

    function chordRun(tok, x, y, pt, S, song) {
      // gibt Items und Breite zurück; y = Grundlinie
      const p = chordParts(tok, song), it = [];
      const f = S.cf, st = S.cs;
      let cx = x;
      const put = (s, ff, sst, ppt, dy) => { if (!s) return; it.push({ t: 'text', x: cx, y: y - dy, s, f: ff, st: sst, pt: ppt, col: INK }); cx += tw(ff, sst, ppt, s); };
      if (p.literal != null) { put(p.literal, f, st, pt, 0); return { it, w: cx - x }; }
      if (p.opt) put('(', f, st, pt, 0);
      put(p.L, f, st, pt, 0);
      if (p.acc) put(p.acc, 'SYM', 'normal', pt * 0.78, pt * MM * 0.32);
      if (p.mn) put(p.mn, f, st, pt, 0);
      if (p.suf) put(p.suf, f, st, pt * 0.72, pt * MM * 0.36);
      if (p.bass) { put('/', f, st, pt * 0.86, 0); put(p.bass.L, f, st, pt * 0.86, 0); if (p.bass.acc) put(p.bass.acc, 'SYM', 'normal', pt * 0.68, pt * MM * 0.26); }
      if (p.opt) put(')', f, st, pt, 0);
      return { it, w: cx - x };
    }
    function chordW(tok, pt, S, song) { return chordRun(tok, 0, 0, pt, S, song).w; }

    // ---------- Griffbilder zeichnen ----------
    const SKIP = ['-', '–', '—', '*', '%', '/', '…', '...'];
    function chordName(tk, song) {
      const p = chordParts(tk, song); if (p.literal != null) return null;
      return p.L + (p.acc || '') + p.mn + p.suf + (p.bass ? '/' + p.bass.L + (p.bass.acc || '') : '');
    }
    function usedChords(song) {
      const seq = [], first = {};
      const add = tk => {
        if (!tk || SKIP.includes(tk) || TS_RX.test(tk)) return;
        const n = chordName(tk, song); if (!n) return;
        seq.push(n); if (!(n in first)) first[n] = tk;
      };
      for (const r of parse(song.body)) {
        if (r.type === 'chords') r.segs.forEach(s => add(s.chord));
        else if (r.type === 'bars') { if (r.pick) parseSegs(r.pick).forEach(s => add(s.chord)); r.bars.forEach(b => b.segs.forEach(s => add(s.chord))); }
        else if (r.type === 'grid') { if (r.pick) r.pick.split(/\s+/).forEach(add); r.bars.forEach(b => b.toks.forEach(add)); }
      }
      return { seq, first };
    }
    function label(tk, cx, y, S, song) {
      const run = chordRun(tk, 0, y, 11.5, S, song);
      const dx = cx - run.w / 2;
      return run.it.map(o => ({ ...o, x: o.x + dx }));
    }
    function guitarCell(tk, f, x0, y0, S, song, lab = true) {
      const it = [], sg = 1.9, fw = 3.8, gx = x0 + 2.4, top = lab ? 5.5 : 0.8, gy = y0 + top;
      const fr = f.filter(v => v > 0), mx = fr.length ? Math.max(...fr) : 0, mn = fr.length ? Math.min(...fr) : 0;
      const base = mx <= 4 ? 1 : mn, nF = Math.max(4, mx - base + 1);
      const ys = s => gy + (5 - s) * sg; // hohe e oben, tiefe E unten
      const W = nF * fw;
      if (lab) it.push(...label(tk, gx + W / 2, y0 + 3.4, S, song));
      for (let s = 0; s < 6; s++) it.push({ t: 'line', x1: gx, y1: ys(s), x2: gx + W, y2: ys(s), w: 0.16, col: [70, 70, 70] });
      for (let k = 0; k <= nF; k++) it.push({ t: 'line', x1: gx + k * fw, y1: gy, x2: gx + k * fw, y2: gy + 5 * sg, w: k === 0 && base === 1 ? 0.75 : 0.18, col: k === 0 && base === 1 ? INK : [70, 70, 70] });
      if (base > 1) it.push({ t: 'text', x: gx + fw / 2, y: gy + 5 * sg + 2.9, s: String(base), f: 'AS', st: 'normal', pt: 8, col: GREY, al: 'center' });
      // Barré
      if (fr.length) {
        const idx = []; for (let s = 0; s < 6; s++) if (f[s] === mn) idx.push(s);
        if (idx.length >= 2 && fr.length > 4) {
          let ok = true; for (let s = idx[0]; s <= idx[idx.length - 1]; s++) if (f[s] < mn) ok = false;
          if (ok) { const x = gx + (mn - base + 0.5) * fw; it.push({ t: 'line', x1: x, y1: ys(idx[0]), x2: x, y2: ys(idx[idx.length - 1]), w: 1.3, col: INK, cap: 'round' }); }
        }
      }
      for (let s = 0; s < 6; s++) {
        const y = ys(s), v = f[s];
        if (v < 0) { const x = gx - 1.35, d = 0.48; it.push({ t: 'line', x1: x - d, y1: y - d, x2: x + d, y2: y + d, w: 0.2, col: INK }); it.push({ t: 'line', x1: x - d, y1: y + d, x2: x + d, y2: y - d, w: 0.2, col: INK }); }
        else if (v === 0) it.push({ t: 'circ', x: gx - 1.35, y, r: 0.5, stroke: INK, lw: 0.2 });
        else it.push({ t: 'circ', x: gx + (v - base + 0.5) * fw, y, r: 0.72, fill: INK });
      }
      return { it, w: 2.4 + W, h: top + 5 * sg + (base > 1 ? 3.6 : 1.2) };
    }
    const WHITE = [0, 2, 4, 5, 7, 9, 11];
    function keyboardCell(tk, notes, start, nW, x0, y0, S, song, lab = true) {
      const it = [], kw = 1.75, kh = 9, bw = 1.05, bh = 5.6, top = lab ? 5.4 : 0.8, ky = y0 + top;
      const whites = []; for (let n = start; whites.length < nW; n++) if (WHITE.includes(n % 12)) whites.push(n);
      const end = whites[whites.length - 1];
      const W = whites.length * kw;
      if (lab) it.push(...label(tk, x0 + W / 2, y0 + 3.4, S, song));
      it.push({ t: 'rect', x: x0, y: ky, w: W, h: kh, stroke: [60, 60, 60], lw: 0.2 });
      for (let j = 1; j < whites.length; j++) it.push({ t: 'line', x1: x0 + j * kw, y1: ky, x2: x0 + j * kw, y2: ky + kh, w: 0.16, col: [60, 60, 60] });
      const blackX = n => { const j = whites.indexOf(n - 1); return j < 0 ? null : x0 + (j + 1) * kw; };
      for (let n = start; n < end; n++) if (!WHITE.includes(n % 12)) { const x = blackX(n); if (x != null) it.push({ t: 'rect', x: x - bw / 2, y: ky, w: bw, h: bh, fill: [30, 30, 30] }); }
      for (const n of notes) {
        if (WHITE.includes(n % 12)) { const j = whites.indexOf(n); if (j >= 0) it.push({ t: 'circ', x: x0 + (j + 0.5) * kw, y: ky + kh - 1.5, r: 0.62, fill: INK }); }
        else { const x = blackX(n); if (x != null) it.push({ t: 'circ', x, y: ky + bh - 1.1, r: 0.42, fill: [255, 255, 255] }); }
      }
      return { it, w: W, h: top + kh + 1.2 };
    }
    // ---------- Akkorde in Noten (Klaviersystem) ----------
    const NAT = [0, 2, 4, 5, 7, 9, 11], LET = 'CDEFGAB';
    const SP = 1.7, MUSPT = 4 * SP / MM, NW = 1.18 * SP; // Zwischenraum, Schriftgröße (1 Geviert = 4 Zwischenräume), Notenkopfbreite
    const AW = { '#': 0.996, b: 0.904, n: 0.672, x: 0.988, B: 1.644 };
    const TSW = [1.8, 1.256, 1.704, 1.604, 1.8, 1.532, 1.656, 1.684, 1.664, 1.656];
    const accCh = a => a == null ? null : ({ 0: 'n', 1: '#', '-1': 'b', 2: 'x', '-2': 'B' })[a] || null;
    function letterOf(tk, song, bassPart) {
      const c = parseChord(tk, song.notation !== 'en'); if (!c) return null;
      const src = bassPart ? c.bass : c; if (!src) return null;
      const tr = song.transpose || 0, keep = tr === 0 ? (src.flat ? 'flat' : src.sharp ? 'sharp' : null) : null;
      return LET.indexOf(spell((src.pc + tr + 120) % 12, useFlats(song), false, keep).L);
    }
    function place(n, L) {
      let acc = (((n % 12) - NAT[L]) % 12 + 12) % 12; if (acc > 6) acc -= 12;
      const nat = n - acc; return { step: (Math.floor(nat / 12) - 1) * 7 + L, acc };
    }
    function spellNote(n, li, rootPc, t) {
      const pc = ((n % 12) + 12) % 12, i = (pc - rootPc + 12) % 12;
      const dim7 = t.iv.includes(9) && t.fifth === 6 && !t.iv.includes(10);
      const D = { 0: 0, 1: 1, 2: 1, 3: t.third === 4 ? 1 : 2, 4: 2, 5: 3, 6: t.fifth === 6 ? 4 : 3, 7: 4, 8: t.fifth === 8 ? 4 : 5, 9: dim7 ? 6 : 5, 10: 6, 11: 6 }[i];
      return place(n, (li + D) % 7);
    }
    function noteCol(tk, notes, t, song) {
      const li = letterOf(tk, song, false); if (li == null || li < 0) return null;
      const tre = notes.map(n => spellNote(n, li, t.root, t)).sort((a, b) => a.step - b.step);
      return { tre, bpc: t.bass != null ? t.bass : t.root, bL: t.bass != null ? letterOf(tk, song, true) : li };
    }
    // Vorzeichnung aus der eingetragenen Tonart: + Kreuze, − Bs
    function keySig(song) {
      const de = song.notation !== 'en', c = parseChord(song.key || '', de); if (!c) return null;
      const tr = song.transpose || 0, keep = tr === 0 ? (c.flat ? 'flat' : c.sharp ? 'sharp' : null) : null;
      const pc = (c.pc + tr + 120) % 12, r = spell(pc, useFlats(song), false, keep);
      let li = LET.indexOf(r.L), acc = /♯|#/.test(r.acc) ? 1 : /♭|b/.test(r.acc) ? -1 : 0;
      if (c.minor) { const L2 = (li + 2) % 7; let a2 = (((pc + 3) % 12 - NAT[L2]) % 12 + 12) % 12; if (a2 > 6) a2 -= 12; li = L2; acc = a2; }
      const k = { C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, F: -1 }[LET[li]] + 7 * acc;
      return Math.abs(k) <= 7 ? k : null;
    }
    function keyMap(k) { const m = [0, 0, 0, 0, 0, 0, 0]; if (!k) return m; const ord = k > 0 ? 'FCGDAEB' : 'BEADGCF'; for (let i = 0; i < Math.abs(k); i++) m[LET.indexOf(ord[i])] = k > 0 ? 1 : -1; return m; }
    const KS_T = { s: [38, 35, 39, 36, 33, 37, 34], f: [34, 37, 33, 36, 32, 35, 31] };
    function mus(it, ch, x, y, pt) { it.push({ t: 'text', x, y, s: ch, f: 'MUS', st: 'normal', pt: pt || MUSPT, col: INK }); }
    const KIND = { h: { g: 'h' }, q: { g: 'q' }, qd: { g: 'q', dot: true }, e: { g: 'q', flag: true }, hd: { g: 'h', dot: true } };
    // Akkord einer Stimme setzen; heads: {step, show} (show = Vorzeichen oder null); gibt die Breite zurück
    function engraveChord(it, heads, x0, yOf, mid, lo, hi, kind) {
      const K = KIND[kind] || KIND.h;
      const sorted = heads.slice().sort((a, b) => a.step - b.step), top = sorted[sorted.length - 1].step, bot = sorted[0].step;
      const down = (top - mid) >= (mid - bot);
      const pos = new Map();
      if (!down) { let prev = null; for (const h of sorted) { const flip = !!(prev && h.step - prev.h.step === 1 && !prev.flip); pos.set(h, flip); prev = { h, flip }; } }
      else { let prev = null; for (const h of sorted.slice().reverse()) { const flip = !!(prev && prev.h.step - h.step === 1 && !prev.flip); pos.set(h, flip); prev = { h, flip }; } }
      const anyFlip = [...pos.values()].some(Boolean);
      const accs = [], cols = [];
      for (const h of sorted.slice().reverse()) {
        const ch = accCh(h.show); if (!ch) continue;
        let c = 0; while (accs.some(a => a.c === c && Math.abs(a.step - h.step) < 6)) c++;
        accs.push({ step: h.step, ch, c }); cols[c] = Math.max(cols[c] || 0, AW[ch] * SP);
      }
      const accW = cols.reduce((a, w) => a + w + 0.25 * SP, 0);
      const flipL = down && anyFlip ? NW - 0.12 * SP : 0;
      const hx = x0 + accW + (accW ? 0.3 * SP : 0) + flipL;
      let ax = hx - flipL - 0.3 * SP;
      for (let c = 0; c < cols.length; c++) { for (const a of accs.filter(a => a.c === c)) mus(it, a.ch, ax - cols[c], yOf(a.step)); ax -= cols[c] + 0.25 * SP; }
      const ledW = 0.4 * SP;
      const ledger = (s, beyond) => {
        const fl = sorted.filter(beyond).some(h => pos.get(h));
        it.push({ t: 'line', x1: hx - (down && fl ? NW - 0.12 * SP : 0) - ledW, y1: yOf(s), x2: hx + NW + (!down && fl ? NW - 0.12 * SP : 0) + ledW, y2: yOf(s), w: 0.12 * SP, col: INK });
      };
      for (let s = hi + 2; s <= top; s += 2) ledger(s, h => h.step >= s - 1);
      for (let s = lo - 2; s >= bot; s -= 2) ledger(s, h => h.step <= s + 1);
      for (const h of sorted) { const f = pos.get(h); mus(it, K.g, !f ? hx : (down ? hx - NW + 0.12 * SP : hx + NW - 0.12 * SP), yOf(h.step)); }
      const right = hx + NW + (!down && anyFlip ? NW - 0.12 * SP : 0);
      if (K.dot) { const used = new Set(); for (const h of sorted) { let s = h.step % 2 ? h.step : h.step + 1; if (used.has(s)) s -= 2; used.add(s); mus(it, '.', right + 0.35 * SP, yOf(s)); } }
      const sw = 0.1 * SP;
      if (!down) {
        const x = hx + NW - sw / 2, yt = Math.min(yOf(top) - 3.5 * SP, yOf(mid));
        it.push({ t: 'line', x1: x, y1: yOf(bot) - 0.168 * SP, x2: x, y2: yt, w: sw, col: INK });
        if (K.flag) mus(it, 'u', x - sw / 2, yt);
      } else {
        const x = hx + sw / 2, yb = Math.max(yOf(bot) + 3.5 * SP, yOf(mid));
        it.push({ t: 'line', x1: x, y1: yOf(top) + 0.168 * SP, x2: x, y2: yb, w: sw, col: INK });
        if (K.flag) mus(it, 'd', x - sw / 2, yb);
      }
      return right - x0 + (K.dot ? 0.9 * SP : 0) + (K.flag && !down ? 1.0 * SP : 0);
    }
    function restGlyph(it, kind, x, yOf, mid) { if (kind === 'h' || kind === 'hd') mus(it, 'R', x, yOf(mid)); else mus(it, 'r', x, yOf(mid)); return 1.2 * SP; }
    // Notenwerte für eine Akkordspanne s..e (Einheiten der Taktart), halbe Noten bevorzugt
    function durs(s, e, d) {
      const out = []; let b = s;
      if (d === 2) { while (b < e) { out.push('h'); b++; } return out; }
      if (d === 8) { while (b < e) { if (b % 3 === 0 && b + 2 < e) { out.push('qd'); b += 3; } else if (b % 3 !== 2 && b + 1 < e) { out.push('q'); b += 2; } else { out.push('e'); b++; } } return out; }
      while (b < e) { if (b % 2 === 0 && b + 1 < e) { out.push('h'); b += 2; } else { out.push('q'); b++; } }
      return out;
    }
    // Aus den geparsten Zeilen: Abschnitte mit Takten {ev:[{tk,kind,sym}], l, r, ts, free}
    function scoreSections(rows0, song) {
      const tsOf = t => { const m = TS_RX.exec(String(t || '').trim()); return m ? { n: +m[1], d: +m[2] } : null; };
      let cur = tsOf(song.time), firstTs = null;
      const secs = [{ head: null, bars: [] }]; let prev = null, lastName = null;
      const chordTok = tk => tk && !SKIP.includes(tk) && !TS_RX.test(tk) && chordName(tk, song) ? tk : null;
      const mkBar = (spans, n, d, b, pick) => {
        const ev = [];
        spans.forEach((sp, i) => {
          const e = i + 1 < spans.length ? spans[i + 1].s : n;
          const nm = sp.tk ? chordName(sp.tk, song) : null;
          durs(sp.s, e, d).forEach((k, j) => ev.push({ tk: sp.tk, kind: k, sym: j === 0 && !!sp.tk && nm !== lastName }));
          if (nm) lastName = nm;
        });
        return { ev, l: b ? b.l : null, r: b ? (b.r || '|') : '|', ts: b && b.ts ? b.ts : null, pick, row: curRow };
      };
      let curRow = -1;
      const sec = () => secs[secs.length - 1];
      const segTxt = segs => segs.map(sg => sg.text || '').join('').replace(/\s+/g, ' ').trim();
      for (let ri = 0; ri < rows0.length; ri++) {
        const r = rows0[ri]; curRow = ri;
        if (r.type === 'head') { secs.push({ head: r.text, bars: [] }); lastName = null; continue; }
        if (r.type === 'grid') {
          // Textzeile unter dem Raster: Text je Takt, Auftakt-Text davor
          let gl = null, glPre = '';
          const g = rows0[ri + 1];
          if (g && g.type === 'glyr') { gl = g.bars.slice(); const pi = g.raw.indexOf('|'); if (pi > 0 && (r.pick || g.bars.length > r.bars.length)) { glPre = g.raw.slice(0, pi).replace(/\//g, ' ').trim(); gl = splitBars(g.raw.slice(pi)).map(b => b.c.trim()); } }
          const n0 = sec().bars.length;
          const toks = arr => arr.filter(t => !TS_RX.test(t));
          if (r.pick) { const pt = r.pick.split(/\s+/).filter(Boolean); const sp = []; pt.forEach((t, i) => { const c = chordTok(t); if (c) { sp.push({ s: i, tk: c }); prev = c; } }); if (sp.length) sec().bars.push(mkBar(sp.map(x => ({ ...x, s: x.s - sp[0].s })), pt.length - sp[0].s, (cur || { d: 4 }).d, null, true)); }
          for (const b of r.bars) {
            if (b.ts) cur = b.ts;
            const tk = toks(b.toks); if (!cur) cur = { n: tk.length || 4, d: 4 };
            if (!firstTs) firstTs = cur;
            if (tk.length === 1 && (tk[0] === '%' || tk[0] === '*') && sec().bars.length) { const pb = sec().bars[sec().bars.length - 1]; sec().bars.push({ ...pb, ev: pb.ev.map(e => ({ ...e, sym: false })), l: b.l, r: b.r || '|', ts: b.ts, row: ri, txt: undefined, pre: undefined }); continue; }
            const n = tk.length || cur.n, sp = [], before = prev;
            tk.forEach((t, i) => { const c = chordTok(t); if (c) { sp.push({ s: i, tk: c }); prev = c; } });
            if (!sp.length || sp[0].s > 0) sp.unshift({ s: 0, tk: before });
            sec().bars.push(mkBar(sp, n, cur.d, b));
          }
          if (gl) { const nb = sec().bars.slice(n0).filter(b => !b.pick); nb.forEach((b, k) => { if (gl[k]) b.txt = gl[k]; }); if (glPre && nb[0]) nb[0].pre = glPre; }
        } else if (r.type === 'bars') {
          const n0 = sec().bars.length;
          for (const b of r.bars) {
            if (b.ts) cur = b.ts;
            if (!cur) cur = { n: 4, d: 4 };
            if (!firstTs) firstTs = cur;
            const ch = b.segs.map(sg => chordTok(sg.chord)).filter(Boolean);
            const n = cur.n, sp = [];
            const before = prev;
            if (!ch.length) sp.push({ s: 0, tk: before });
            else { const lead = b.segs.length && b.segs[0].chord == null && b.segs[0].text.trim(); if (lead) sp.push({ s: 0, tk: before }); ch.forEach((c, i) => { const k = lead ? i + 1 : i, tot = lead ? ch.length + 1 : ch.length; sp.push({ s: Math.floor(k * n / tot), tk: c }); }); prev = ch[ch.length - 1]; }
            const uniq = sp.filter((x, i) => i === 0 || x.s > sp[i - 1].s);
            const nb = mkBar(uniq, n, cur.d, b); nb.txt = segTxt(b.segs); sec().bars.push(nb);
          }
          if (r.pick && sec().bars[n0]) { const t = segTxt(parseSegs(r.pick)); if (t) sec().bars[n0].pre = t; }
        } else if (r.type === 'chords') {
          let pre = '';
          for (const sg of r.segs) {
            const c = chordTok(sg.chord);
            if (!c) { const lb = sec().bars[sec().bars.length - 1]; if (lb && lb.free && lb.row === ri) lb.txt = ((lb.txt || '') + ' ' + (sg.text || '')).trim(); else pre += sg.text || ''; continue; }
            const nm = chordName(c, song); sec().bars.push({ ev: [{ tk: c, kind: 'h', sym: true }], r: null, free: true, txt: (sg.text || '').trim(), row: ri, pre: pre.trim() || undefined }); pre = ''; lastName = nm; prev = c;
          }
        }
      }
      return { secs: secs.filter(s => s.bars.length || s.head), ts: tsOf(song.time) || firstTs };
    }
    // Klaviersysteme setzen. bars: Takte eines Abschnitts; o: { key, ts (Taktart vorn zeigen), vo: Lagen, tones, first }
    // Tonnamen: deutsch klein (c, fis, b, h), englisch groß (C, F#, Bb)
    function toneName(step, acc, de) {
      const L = LET[((step % 7) + 7) % 7];
      if (!de) return L + (acc > 0 ? '#'.repeat(acc) : acc < 0 ? 'b'.repeat(-acc) : '');
      const l = L === 'B' ? 'h' : L.toLowerCase();
      if (acc > 0) return l + 'is'.repeat(acc);
      if (acc < 0) { if (l === 'h') return acc === -1 ? 'b' : 'heses'; return (l === 'e' || l === 'a' ? l + 's' : l + 'es') + 'es'.repeat(-acc - 1); }
      return l;
    }
    // Töne je Ereignis für alle Takte des Liedes, Vorzeichen nach Takt-Regel.
    // Bass zwischen c (2. Zwischenraum) und c' (1. Hilfslinie), möglichst nah am vorigen Basston
    function prepEvents(bars, song, o) {
      const kmap = keyMap(o.key), de = song.notation !== 'en'; let prevB = null;
      for (const b of bars) {
        const stT = {}, stB = {};
        for (const e of b.ev) {
          if (!e.tk) continue;
          const nm = chordName(e.tk, song), vv = e.voice || (nm && o.vo[nm]), col = nm && vv && o.tones[nm] ? noteCol(o.first[nm], vv, o.tones[nm], song) : null;
          if (!col) { e.tk = null; continue; }
          const cands = []; for (let q = 40; q <= 60; q++) if (q % 12 === col.bpc) cands.push(q); // Basston: großes E bis c1
          const ref = prevB == null ? 50 : prevB;
          const bn = cands.reduce((a, c) => Math.abs(c - ref) < Math.abs(a - ref) ? c : a); prevB = bn;
          const bh = place(bn, col.bL);
          const res = (h, st) => { const curA = st[h.step] != null ? st[h.step] : kmap[((h.step % 7) + 7) % 7]; const show = h.acc !== curA ? h.acc : null; st[h.step] = h.acc; return { step: h.step, show, acc: h.acc, nm: toneName(h.step, h.acc, de) }; };
          e.tre = col.tre.map(h => res(h, stT)); e.bas = [res(bh, stB)];
          if (b.free) { for (const k in stT) delete stT[k]; for (const k in stB) delete stB[k]; }
        }
      }
    }
    function scoreSystems(bars, ML, CW, S, song, cp, o) {
      const out = [], xs = ML + 2.6, xe = ML + CW;
      o = { ...o, lyr: o.lyr && bars.some(b => b.txt || b.pre) };
      const ySym = o.nochord ? 0 : cp * MM * 0.95;
      if (!o.prepped) prepEvents(bars, song, o);
      const ST = o.staves || '', TR = ST !== 'b', BA = ST !== 't';
      let maxTop = 38, maxTopB = 26;
      if (TR) for (const b of bars) for (const e of b.ev) if (e.tre) { const st = e.tre.map(h => h.step), top = Math.max(...st), bot = Math.min(...st); const up = !((top - 34) >= (34 - bot)); maxTop = Math.max(maxTop, top + (up ? 7 : 1)); }
      if (BA) for (const b of bars) for (const e of b.ev) if (e.bas) { const s0 = e.bas[0].step; maxTopB = Math.max(maxTopB, s0 + (s0 < 22 ? 7 : 1)); }
      const headT = Math.max(0, (maxTop - 38) * SP / 2 + (maxTop > 38 ? 0.6 : 0)), headB = Math.max(0, (maxTopB - 26) * SP / 2 + (maxTopB > 26 ? 0.6 : 0));
      // Tonnamen über den Noten: kleine Buchstaben übereinander, der tiefste Ton unten
      const NM = !!o.names, NPT = 8.2, LH = 3.0;
      const nT = NM && TR ? Math.max(0, ...bars.flatMap(b => b.ev.filter(e => e.tre).map(e => e.tre.length))) : 0, nBn = NM && BA ? 1 : 0;
      const topN = TR ? nT : nBn, topHead = TR ? headT : headB;
      const yT = ySym + 3.2 + topHead + (topN ? topN * LH + 0.9 : 0);
      const yB = TR ? yT + 4 * SP + 7.6 + (nBn ? nBn * LH + 0.6 + headB : 0) : yT, yBot = (BA ? yB : yT) + 4 * SP, yL = yBot + 7.2, H = o.lyr ? yL + 3.4 : yBot + 3.2;
      const nameY = (top, k) => (top ? yT - topHead : yB - headB) - 1.5 - k * LH;
      const yTr = s => yT + (38 - s) * SP / 2, yBa = s => yB + (26 - s) * SP / 2;
      const LP = o.lp || 12;
      const lyrSegs = t => { t = stripHalf(t); return t.includes('/') ? t.split('/').map(x => x.trim()) : t.trim().split(/\s+/).filter(Boolean); };
      const ksN = o.key ? Math.abs(o.key) : 0, ksW = ksN ? ksN * (o.key > 0 ? 1.0 : 0.9) * SP + 1.2 : 0;
      const tsW = ts => ts ? Math.max(...String(ts.n).split('').map(c => TSW[+c] * String(ts.n).length), ...String(ts.d).split('').map(c => TSW[+c] * String(ts.d).length)) * SP + 1.6 : 0;
      const tsDrawM = (it, ts, x) => {
        const n = String(ts.n), d = String(ts.d), w = tsW(ts) - 1.6;
        const put = (str, s, yOf) => { let ww = 0; for (const c of str) ww += TSW[+c] * SP; let xx = x + (w - ww) / 2; for (const c of str) { mus(it, c, xx, yOf(s)); xx += TSW[+c] * SP; } };
        if (TR) { put(n, 36, yTr); put(d, 32, yTr); } if (BA) { put(n, 24, yBa); put(d, 20, yBa); }
      };
      const GAP = { h: 8.5, hd: 9.5, q: 5.2, qd: 6.6, e: 3.6 };
      // Breiten
      for (const b of bars) {
        b.w = 2.4 + (b.ts && !b.first ? tsW(b.ts) : 0);
        for (const e of b.ev) {
          let w;
          if (!e.tk) w = 1.2 * SP; else w = Math.max(TR ? engraveChord([], e.tre, 0, yTr, 34, 30, 38, e.kind) : 0, BA ? engraveChord([], e.bas, 0, yBa, 22, 18, 26, e.kind) : 0);
          e.nat = w; e.gap = GAP[e.kind] || 4;
          if (NM && e.tk) w = Math.max(w, ...(TR ? e.tre : []).concat(BA ? e.bas : []).map(h => tw('AS', 'normal', NPT, h.nm) + 1.0));
          if (e.sym && e.tk) { const sw = chordRun(e.tk, 0, 0, cp, S, song).w; e.symW = sw; }
          e.w = Math.max(w + e.gap, (e.symW || 0) + 1.8);
          b.w += e.w;
        }
        b.w += b.free ? 0 : 0.6;
        b.extra = 0;
      }
      bars.forEach((b, i) => {
        // Platz für den Text, auch für den Auftakt des nächsten Takts
        const nx = bars[i + 1], preW = o.lyr && nx && nx.pre ? tw('AS', 'normal', LP, nx.pre) + 1.4 : 0;
        b.preNext = preW;
        if (o.lyr && (b.txt || preW)) { const sg = lyrSegs(b.txt).filter(Boolean); const need = sg.reduce((a, x) => a + tw('AS', 'normal', LP, x), 0) + 1.6 * Math.max(0, sg.length - 1) + 4.2 + preW; if (need > b.w) { b.extra = need - b.w; b.w = need; } }
      });
      const prefix = withTs => 1.0 + 2.74 * SP + 1.4 + ksW + (withTs ? tsW(o.ts) : 0) + 0.6;
      // Systeme füllen: höchstens 4 Takte, gleichmäßig verteilt (5 → 3 + 2, 6 → 3 + 3)
      const cnt = b => (b.free || b.pick) ? 0 : 1, nB = bars.reduce((a, b) => a + cnt(b), 0);
      const fillOf = (list, target) => {
        const sys = []; let curS = [], used = 0, n = 0, firstSys = true;
        for (const b of list) {
          const avail = xe - xs - prefix(firstSys && o.ts);
          if (curS.length && (used + b.w > avail || (cnt(b) && n + 1 > target))) { sys.push({ bars: curS, ts: firstSys && o.ts }); firstSys = false; curS = []; used = 0; n = 0; }
          curS.push(b); used += b.w; n += cnt(b);
        }
        if (curS.length) sys.push({ bars: curS, ts: firstSys && o.ts });
        return sys;
      };
      // Zeilen des Rasters als Phrasen: kurze Zeilen bis 4 Takte zusammenlegen, lange ausgewogen teilen
      const balanced = grp => { let res = null; const n = grp.reduce((a, b) => a + cnt(b), 0); for (let m = Math.max(1, Math.ceil(n / 4)); m <= Math.max(1, n); m++) { const t = fillOf(grp, Math.ceil(n / m)); if (t.length <= m) { res = t; break; } } return res || fillOf(grp, 4); };
      const groups = []; for (const b of bars) { const g = groups[groups.length - 1]; if (g && g.row === b.row) g.bars.push(b); else groups.push({ row: b.row, bars: [b] }); }
      const availAll = xe - xs - prefix(o.ts);
      const parts = []; let curP = [], curN = 0, curW = 0;
      const flushP = () => { if (curP.length) parts.push(curP); curP = []; curN = 0; curW = 0; };
      for (const g of groups) {
        const n = g.bars.reduce((a, b) => a + cnt(b), 0), w = g.bars.reduce((a, b) => a + b.w, 0);
        if (n > 4 || w > availAll || g.bars.every(b => b.free)) { flushP(); for (const t of (g.bars.every(b => b.free) ? fillOf(g.bars, 99) : balanced(g.bars))) parts.push(t.bars); continue; }
        if (curP.length && (curN + n > 4 || curW + w > availAll)) flushP();
        curP.push(...g.bars); curN += n; curW += w;
      }
      flushP();
      let systems = parts.map((p, i) => ({ bars: p, ts: i === 0 && o.ts }));
      const thin = 0.12 * SP, thick = 0.5 * SP;
      const barline = (it, kind, x) => {
        const y1 = yT, y2 = yBot, L = (xx, w) => it.push({ t: 'line', x1: xx, y1, x2: xx, y2, w, col: INK });
        const dots = xx => { for (const [s, yo] of [...(TR ? [[35, yTr], [33, yTr]] : []), ...(BA ? [[23, yBa], [21, yBa]] : [])]) it.push({ t: 'dot', x: xx, y: yo(s), r: 0.2 * SP }); };
        if (kind === '||') { L(x - 0.6, thin); L(x, thin); }
        else if (kind === '|.') { L(x - 0.9, thin); L(x - thick / 2, thick); }
        else if (kind === '|!') { L(x - thick / 2, thick); }
        else if (kind === ':|') { dots(x - 1.6); L(x - 0.9, thin); L(x - thick / 2, thick); }
        else if (kind === '|:') { L(x + thick / 2, thick); L(x + 0.9, thin); dots(x + 1.6); }
        else L(x, thin);
      };
      systems.forEach((sy, si) => {
        const it = [], last = si === systems.length - 1;
        let prevNT = null, prevNB = null;
        const nat = sy.bars.reduce((a, b) => a + b.w, 0), x0 = xs + prefix(sy.ts), avail = xe - x0;
        const just = !last || !sy.bars.every(b => b.free) || nat >= avail * 0.5;
        const totalGap = sy.bars.reduce((a, b) => a + b.ev.reduce((x, e) => x + e.gap, 0), 0);
        const k = just && totalGap ? Math.max(1, (avail - nat + totalGap) / totalGap) : 1;
        const endX = just ? xe : Math.min(xe, x0 + nat + 1.5);
        for (let i = 0; i < 5; i++) { if (TR) it.push({ t: 'line', x1: xs, y1: yT + i * SP, x2: endX, y2: yT + i * SP, w: 0.09 * SP, col: INK }); if (BA) it.push({ t: 'line', x1: xs, y1: yB + i * SP, x2: endX, y2: yB + i * SP, w: 0.09 * SP, col: INK }); }
        it.push({ t: 'line', x1: xs, y1: yT, x2: xs, y2: yBot, w: thin, col: INK });
        if (TR && BA) { const bpt = MUSPT * (yBot - yT) / (4 * SP); mus(it, '{', xs - 0.336 * SP * (bpt / MUSPT) - 0.5, yBot, bpt); }
        if (TR) mus(it, 'G', xs + 1.0, yTr(32)); if (BA) mus(it, 'F', xs + 1.0, yBa(24));
        let x = xs + 1.0 + 2.74 * SP + 1.4;
        if (ksN) { const sg = o.key > 0 ? '#' : 'b', ps = KS_T[o.key > 0 ? 's' : 'f']; for (let i = 0; i < ksN; i++) { const xx = x + i * (o.key > 0 ? 1.0 : 0.9) * SP; if (TR) mus(it, sg, xx, yTr(ps[i])); if (BA) mus(it, sg, xx, yBa(ps[i] - 14)); } x += ksW; }
        if (sy.ts) { tsDrawM(it, o.ts, x); x += tsW(o.ts); }
        x += 0.6;
        { const fe = sy.bars.flatMap(b => b.ev).find(e => e.tk); if (fe && !fe.sym) fe.sym = true; }
        sy.bars.forEach((b, bi) => {
          if (b.l === '|:' && bi === 0) { barline(it, '|:', x - 0.4); x += 1.6; }
          if (o.lyr && b.pre) it.push({ t: 'text', x: x - 1.2, y: yL, s: b.pre, f: 'AS', st: 'normal', pt: LP, col: INK, al: 'right' });
          x += 2.4;
          if (b.ts && !b.first) { tsDrawM(it, b.ts, x - 0.6); x += tsW(b.ts); }
          const tx0 = x;
          for (const e of b.ev) {
            const ew = e.nat + e.gap * k, step = Math.max(ew, e.w - e.gap + e.gap * k) + (b.extra || 0) / b.ev.length;
            if (!e.tk) { if (TR) restGlyph(it, e.kind, x, yTr, 34); if (BA) restGlyph(it, e.kind, x, yBa, 22); prevNT = prevNB = null; }
            else {
              const w1 = TR ? engraveChord([], e.tre, 0, yTr, 34, 30, 38, e.kind) : 0, w2 = BA ? engraveChord([], e.bas, 0, yBa, 22, 18, 26, e.kind) : 0;
              const hx1 = x + Math.max(0, Math.max(w1, w2) - w1), hx2 = x + Math.max(0, Math.max(w1, w2) - w2);
              if (TR) engraveChord(it, e.tre, hx1, yTr, 34, 30, 38, e.kind); if (BA) engraveChord(it, e.bas, hx2, yBa, 22, 18, 26, e.kind);
              const hl = x + Math.max(w1, w2) - (KIND[e.kind] && KIND[e.kind].dot ? 0.9 * SP : 0) - NW - (KIND[e.kind] && KIND[e.kind].flag ? 1.0 * SP : 0);
              if (e.sym && !o.nochord) it.push(...chordRun(e.tk, hl, ySym, cp, S, song).it);
              if (NM) {
                // nur wenn sich die Töne ändern (und am Zeilenanfang)
                const nt = e.tre.map(h => h.nm).join(' '), nb = e.bas[0].nm;
                if (TR && nt !== prevNT) e.tre.forEach((h, k) => it.push({ t: 'text', x: hl + NW / 2, y: nameY(true, k), s: h.nm, f: 'AS', st: 'normal', pt: NPT, col: INK, al: 'center' }));
                if (BA && nb !== prevNB) it.push({ t: 'text', x: hl + NW / 2, y: nameY(!TR, 0), s: nb, f: 'AS', st: 'normal', pt: NPT, col: INK, al: 'center' });
                prevNT = nt; prevNB = nb;
              }
            }
            x += step;
          }
          if (o.lyr && b.txt) {
            // Text unter dem Takt: Zählzeiten (/) oder Wörter gleichmäßig verteilt, notfalls kleiner
            const sg = lyrSegs(b.txt), x1 = tx0, x2 = (b.free ? x : (bi === sy.bars.length - 1 && just ? xe : x + 0.6)) - 1.0 - (bi < sy.bars.length - 1 ? b.preNext || 0 : 0), st = (x2 - x1) / Math.max(sg.length, 1);
            const place = q => { const outp = []; let end = -1; sg.forEach((w, j) => { if (!w) return; const xx = Math.max(x1 + j * st, end + 1.4); outp.push([xx, w]); end = xx + tw('AS', 'normal', q, w); }); return { outp, end }; };
            let q = LP, pl = place(q);
            for (let f = 0.95; f >= 0.7 && pl.end > x2 + 0.6; f -= 0.05) { q = LP * f; pl = place(q); }
            pl.outp.forEach(([xx, w]) => it.push({ t: 'text', x: xx, y: yL, s: w, f: 'AS', st: 'normal', pt: q, col: INK }));
          }
          if (!b.free) {
            x += 0.6;
            let kind = b.r || '|';
            if (kind === '|:' && bi === sy.bars.length - 1) kind = '|';
            if (bi === sy.bars.length - 1 && just && (kind === '|' || kind === '||' || kind === '|.' || kind === '|!' || kind === ':|')) x = xe;
            if (kind === '|:') { barline(it, '|:', x); x += 1.6; } else barline(it, kind, x);
          }
        });
        if (sy.bars.every(b => b.free)) it.push({ t: 'line', x1: endX, y1: yT, x2: endX, y2: yBot, w: thin, col: INK });
        out.push({ h: H, it });
      });
      return out;
    }

    // ---------- Stimmführung Wechsel für Wechsel (Viterbi über die ganze Akkordfolge) ----------
    // Tonumfang im Violinschlüssel: höchstens zwei Hilfslinien (a bis c''')
    const NLO = 57, NHI = 84;
    function voicePath(evs, tonesOf, o) {
      const two = !!o.two, lo = o.lo, hi = o.hi;
      const cache = {};
      const candsFor = (n, i) => {
        if (o.forced && o.forced[i]) return [o.forced[i]];
        return cache[n] || (cache[n] = two ? kbCands2(tonesOf[n], lo, hi) : kbCands(kbPcs(tonesOf[n], 'k'), lo, hi));
      };
      if (o.ref) o.refMid = o.ref.reduce((x, v) => x + (v[0] + v[v.length - 1]) / 2, 0) / o.ref.length;
      const own = (v, i) => {
        const mid = (v[0] + v[v.length - 1]) / 2;
        let c = (v.pen || 0);
        if (o.ref && o.ref[i]) {
          // andere Lage: eigene Linie um die gewünschte Höhe; anders als die normale Lage ist nur ein Wunsch
          const rv = o.ref[i], rm = (rv[0] + rv[rv.length - 1]) / 2, rp = rv.map(x => x % 12);
          c += Math.abs(mid - (o.refMid + o.dm)) * 0.12;
          if (o.dm > 0 ? mid <= rm : mid >= rm) c += 2.5;
          if (v.every(x => rp.includes(x % 12))) c += 1.5;
        } else c += Math.abs(mid - o.center) * o.cw;
        if (i === 0 && two && v.third === false) c += o.ref ? 3 : 40;
        if (i === 0 && !two && !o.ref && v[0] % 12 !== tonesOf[evs[0]].root) c += 1.5;
        return c;
      };
      // Bewegung: kleine Schritte billig, Sprünge über einen Ganzton hinaus teurer
      const move = (a, b) => { let d = 0; for (let k = 0; k < a.length; k++) { const x = Math.abs(a[k] - b[k]); d += x + Math.max(0, x - 2) * 0.6; } return d; };
      // Dreistimmig: Quint- und Oktavparallelen gegen den Bass (Grundton oder Basston) und zwischen den Oberstimmen vermeiden
      const bassOf = n => { const t = tonesOf[n]; return t.bass != null ? t.bass : t.root; };
      const PP = i => i === 7 || i === 0, md = x => ((x % 12) + 12) % 12;
      const par = (u, v, n1, n2) => {
        const b1 = bassOf(n1), b2 = bassOf(n2); let p = 0;
        if (b1 !== b2) {
          const dB = md(b2 - b1) <= 6 ? 1 : -1;
          for (let k = 0; k < v.length; k++) {
            if (u[k] === v[k] || Math.sign(v[k] - u[k]) !== dB) continue;
            const i1 = md(u[k] - b1), i2 = md(v[k] - b2);
            if (PP(i1) && i1 === i2) p += k === v.length - 1 ? 12 : 4;
          }
        }
        for (let k = 0; k < v.length; k++) for (let l = k + 1; l < v.length; l++) {
          if (u[k] === v[k] || u[l] === v[l] || Math.sign(v[k] - u[k]) !== Math.sign(v[l] - u[l])) continue;
          const i1 = md(u[l] - u[k]), i2 = md(v[l] - v[k]);
          if (PP(i1) && i1 === i2) p += 3;
        }
        return p;
      };
      const C = evs.map((n, i) => candsFor(n, i));
      if (C.some(c => !c.length)) return null;
      let cost = C[0].map(v => own(v, 0)), back = [];
      for (let i = 1; i < evs.length; i++) {
        const nc = [], bk = [];
        for (const v of C[i]) {
          let best = 1e9, bj = 0;
          C[i - 1].forEach((u, j) => { const x = cost[j] + (o.free && o.free[i] ? 0 : move(u, v)) + (evs[i] === evs[i - 1] && u.join() !== v.join() && !(o.free && o.free[i]) ? 50 : 0) + (!two && evs[i] !== evs[i - 1] ? par(u, v, evs[i - 1], evs[i]) : 0); if (x < best) { best = x; bj = j; } });
          nc.push(best + own(v, i)); bk.push(bj);
        }
        cost = nc; back.push(bk);
      }
      let j = cost.indexOf(Math.min(...cost)); const path = new Array(evs.length);
      for (let i = evs.length - 1; i >= 0; i--) { path[i] = C[i][j]; if (i) j = back[i - 1][j]; }
      return path;
    }
    // Akkordfolge des Liedes und Lagen dazu; wiederholte Zeilen bekommen die Lagen ihres ersten Auftretens
    function songVoices(sc, song, tonesOf, ko) {
      const evs = [];
      for (const sx of sc.secs) for (const b of sx.bars) for (const e of b.ev) if (e.tk) { const nm = chordName(e.tk, song); if (nm && tonesOf[nm]) evs.push({ e, nm, row: b.row }); }
      if (!evs.length) return null;
      const names = evs.map(x => x.nm), two = ko.two, sh = +ko.shift || 0;
      // Wiederholungen: gleiche Akkordfolge in einer Zeile → gleiche Lagen; der Sprung zurück an den Zeilenanfang kostet nichts
      const rows = []; evs.forEach((x, i) => { const r = rows[rows.length - 1]; if (r && r.row === x.row) r.idx.push(i); else rows.push({ row: x.row, idx: [i] }); });
      const firstKey = {}, same = new Array(evs.length).fill(-1), free = new Array(evs.length).fill(false);
      for (const r of rows) {
        const key = r.idx.map(i => names[i]).join('|');
        if (firstKey[key] == null) firstKey[key] = r; else { const f = firstKey[key]; r.idx.forEach((i, k) => { same[i] = f.idx[k]; }); free[r.idx[0]] = true; }
      }
      const solve = base => {
        let path = null;
        for (let pass = 0; pass < 3; pass++) {
          const forced = path ? same.map((s, i) => s >= 0 ? path[s] : null) : null;
          const p = voicePath(names, tonesOf, { ...base, forced, free });
          if (!p) return path; path = p;
        }
        return path.map((v, i) => same[i] >= 0 ? path[same[i]] : v);
      };
      let path = solve(two ? { two, lo: NLO, hi: 81, center: 64, cw: 0.16 } : { two, lo: 60, hi: 83, center: 64, cw: 0.06 });
      if (!path) return null;
      if (sh) { const p2 = solve({ two, lo: NLO, hi: NHI, ref: path, dm: (two ? 5 : 4) * sh }); if (p2) path = p2; }
      // häufigste Lage je Akkord (für Griffbilder)
      const count = {};
      evs.forEach((x, i) => { const k = path[i].join(','); const m = count[x.nm] || (count[x.nm] = {}); m[k] = (m[k] || 0) + 1; });
      const fixed = {}; for (const n in count) { const k = Object.entries(count[n]).sort((a, b) => b[1] - a[1])[0][0]; fixed[n] = k.split(',').map(Number); }
      return { evs, path, fixed };
    }
    function diagData(song) {
      const mode = song.view === 'cdiag' ? (song.diag || 'g') : song.diag;
      if (!mode || song.view === 'text') return null;
      const { seq, first } = usedChords(song);
      const names = Object.keys(first).filter(n => chordTones(first[n], song));
      if (!names.length) return null;
      const tones = {}; for (const n of names) tones[n] = chordTones(first[n], song);
      const D = { mode, names, first, tones, inline: mode !== 'n' && song.view !== 'notes' && song.view !== 'notesT' && (song.dpos === 'i' || song.dpos === 'a' || song.dpos === 'e' || song.view === 'cdiag'), has: {} };
      if (mode === 'g') { D.shape = {}; for (const n of names) { const f = guitarShape(tones[n]); if (f) { D.shape[n] = f; D.has[n] = true; } } }
      else { const ko = { two: song.kvoices === '2', shift: +song.klage || 0 };
        const r = mode === 'n' ? kbVoicings(names, tones, seq.filter(n => tones[n]), 'k', [60], ko) : kbVoicings(names, tones, seq.filter(n => tones[n]), mode, null, ko); if (!r) return null; D.kb = r; for (const n of names) D.has[n] = true;
        if (mode !== 'kg') {
          // gleiche Lagen wie in den Noten: je Akkord die häufigste aus der Stimmführung Wechsel für Wechsel
          const sv = songVoices(scoreSections(parse(song.body), song), song, tones, ko);
          if (sv) { const v = { ...r.v, ...sv.fixed }; let lo = 999, hi = 0; for (const n in v) { lo = Math.min(lo, v[n][0]); hi = Math.max(hi, v[n][v[n].length - 1]); } const start = Math.floor(lo / 12) * 12; D.kb = { ...r, v, start, oct: hi - start >= 24 ? 3 : 2 }; }
        } }
      return D;
    }
    function scaleItems(it, ox, oy, k) {
      const sx = v => ox + (v - ox) * k, sy = v => oy + (v - oy) * k;
      return it.map(o => {
        const q = { ...o, dg: true };
        if ('x' in q) q.x = sx(q.x); if ('y' in q) q.y = sy(q.y);
        if ('x1' in q) { q.x1 = sx(q.x1); q.x2 = sx(q.x2); q.y1 = sy(q.y1); q.y2 = sy(q.y2); }
        if (q.t === 'line') q.w = Math.max(0.12, q.w * k);
        if (q.t === 'rect') { q.w *= k; q.h *= k; }
        if (q.lw) q.lw = Math.max(0.12, q.lw * k);
        if (q.r) q.r *= k;
        if (q.pt) q.pt *= k;
        return q;
      });
    }
    // kleines Griffbild ohne Namen für die Stelle im Lied
    function inlineDiag(D, n, x, y, S, song, k) {
      let c;
      if (D.mode === 'g') c = guitarCell(D.first[n], D.shape[n], x, y, S, song, false);
      else {
        const v = D.kb.v[n]; let st = v[0] - 1; while (!WHITE.includes(((st % 12) + 12) % 12)) st--;
        c = keyboardCell(D.first[n], v, st, 10, x, y, S, song, false);
      }
      return { it: scaleItems(c.it, x, y, k), w: c.w * k, h: c.h * k };
    }
    function diagBlock(D, S, CW, ML, song, cp) {
      if (!D || D.inline) return null;
      if (D.mode === 'n') {
        const bars = D.names.map(n => ({ ev: [{ tk: D.first[n], kind: 'h', sym: true }], free: true }));
        const it = []; let y = 0;
        for (const b of scoreSystems(bars, ML, CW, S, song, cp, { key: keySig(song), ts: null, vo: D.kb.v, tones: D.tones, first: D.first, staves: song.staves || '' })) { for (const o of b.it) { const q = { ...o }; if ('y' in q) q.y += y; if ('y1' in q) { q.y1 += y; q.y2 += y; } it.push(q); } y += b.h + 1.5; }
        return y ? { it, h: y + 1.5 } : null;
      }
      const { mode, names, first } = D, cells = [];
      if (mode === 'g') { for (const n of names) if (D.shape[n]) cells.push(x => guitarCell(first[n], D.shape[n], x.x, x.y, S, song)); }
      else { const r = D.kb; for (const n of names) cells.push(x => keyboardCell(first[n], r.v[n], r.start, r.oct === 3 ? 21 : 14, x.x, x.y, S, song)); }
      if (!cells.length) return null;
      const probe = cells[0]({ x: 0, y: 0 }), gap = mode === 'g' ? 4.2 : 4.6;
      // Größe: eingestellt (Faktor) oder automatisch: alle Griffbilder in eine Zeile über die Seitenbreite, mindestens 75 %, höchstens 129 %; reicht das nicht, Zeilenumbruch
      let k = +song.dsize || 0;
      if (!k) { const nn = cells.length; k = Math.min(1.29, Math.max(0.75, (CW - (nn - 1) * gap) / (nn * probe.w))); }
      const cw = probe.w * k + gap, per = Math.max(1, Math.floor((CW + gap) / cw));
      const it = []; let y = 0, rowH = 0;
      cells.forEach((c, i) => {
        if (i && i % per === 0) { y += rowH + 1.5; rowH = 0; }
        const x0 = ML + (i % per) * cw, r = c({ x: x0, y });
        it.push(...(k === 1 ? r.it : scaleItems(r.it, x0, y, k))); rowH = Math.max(rowH, r.h * k);
      });
      return { it, h: y + rowH + 2.5 };
    }

    // Akkorde über Silben, mit Umbruch (maxW) oder gestaucht (fit)
    function layoutSegs(segs, x0, maxW, pts, S, song, wrap, dres) {
      const { lp, cp } = pts;
      const pieces = [];
      for (const sg of segs) {
        const parts = sg.text ? sg.text.split(/(?<=\s)/) : [''];
        parts.forEach((p, i) => pieces.push({ chord: i === 0 ? sg.chord : null, text: p }));
      }
      const lines = [[]]; let x = 0; const seen = new Set();
      for (const p of pieces) {
        const tW = tw('AS', 'normal', lp, p.text);
        let cW = p.chord != null ? chordW(p.chord, cp, S, song) + 1.3 : 0;
        if (dres && p.chord != null) { const nm = chordName(p.chord, song); if (nm && dres.names.has(nm) && (dres.every || !seen.has(nm))) { seen.add(nm); p.diag = nm; cW = Math.max(cW, dres.w); } }
        const adv = Math.max(tW, cW);
        if (wrap && x + adv > maxW && lines[lines.length - 1].length) { lines.push([]); x = 0; if (/^\s+$/.test(p.text) && p.chord == null) continue; }
        lines[lines.length - 1].push({ ...p, x, adv, tW });
        x += adv;
      }
      return lines.map(l => ({ pieces: l, w: l.length ? l[l.length - 1].x + l[l.length - 1].adv : 0 }));
    }

    function layout(song, F) {
      const S = SERIES[song.series] || SERIES.standard;
      const land = song.orient === 'l';
      const W = land ? 297 : 210, H = land ? 210 : 297;
      const ML = 22, MR = 15, MT = 13, MB = 12, CW0 = W - ML - MR; let CW = CW0;
      const lp = +song.size || 13, cp = lp * 0.96;
      const l = lp * MM, c = cp * MM;
      const LSF = Math.min(3, Math.max(0.6, (+song.ls || 1.15) / 1.15)), LD = l * 1.42 * (LSF - 1);
      const D = diagData(song), DI = D && D.inline ? D : null;
      let N = DI && DI.mode !== 'g' ? 2 : Math.max(1, +song.bars || 4); const V = song.view === 'cdiag' ? 'chords' : (song.view || '');
      const pts0 = { lp, cp };
      let rows0 = parse(song.body); const rows = [];
      if (song.bfix === '1' && +song.bars > 1) {
        // Bei fester Taktzahl: aufeinanderfolgende Zeilen mit je einem Takt (Raster + Text) zu Zeilen mit mehreren Takten zusammenfassen
        const NB = +song.bars, out = [];
        const single = (a, b) => a && b && a.type === 'grid' && b.type === 'glyr' && a.bars.length === 1 && !a.pick && b.bars.length === 1 && !b.raw.includes('|');
        for (let i = 0; i < rows0.length; i++) {
          const a = rows0[i], b = rows0[i + 1];
          if (single(a, b)) {
            const ga = { ...a, bars: [a.bars[0]] }, gb = { ...b, bars: [b.bars[0]], raw: b.raw };
            let n = 1, j = i + 2;
            while (n < NB && single(rows0[j], rows0[j + 1])) { ga.bars.push(rows0[j].bars[0]); gb.bars.push(rows0[j + 1].bars[0]); gb.raw += ' | ' + rows0[j + 1].raw; n++; j += 2; }
            out.push(ga, gb); i = j - 1;
          } else out.push(a);
        }
        rows0 = out;
      }
      // Taktarten: Breite eines Takts im Verhältnis zur Grundtaktart
      const tsOf = t => { const m = TS_RX.exec(String(t || '').trim()); return m ? { n: +m[1], d: +m[2] } : null; };
      let ref = tsOf(song.time);
      if (!ref) { const fr = rows0.find(r => r.type === 'grid' || r.type === 'bars'); if (fr && fr.bars[0] && fr.bars[0].ts) ref = fr.bars[0].ts; }
      ref = ref || { n: 4, d: 4 };
      { let cur = ref; for (const r of rows0) if (r.type === 'grid' || r.type === 'bars') for (const b of r.bars) { if (b.ts) cur = b.ts; b.f = (cur.n / cur.d) / (ref.n / ref.d); } }
      // Text eines Takts unter dem Raster: Positionen in mm ab Taktanfang. Mit Schrägstrich oder Semikolon sind die Zählzeiten feste Zellgrenzen (Schrift unverändert, Wörter nur nach links verschoben); ohne gleichmäßig verteilt
      const bandLayout = (txt, nTok, wB, pad, q, spreadL) => {
        const n = Math.max(nTok, 1), R = wB - 0.6, L = pad - 0.8, G = 1.2;
        let segs = txt.split('/'), st = (wB - pad - 1) / n;
        const plus = HALF_RX.test(txt), strict = segs.length > 1 || plus;
        if (!strict && !spreadL) { segs = txt.trim().split(/\s+/); st = (wB - pad - 1) / Math.max(segs.length, 1); }
        const slashed = segs.length > 1 || plus, pcs = [];
        segs.forEach((sg, j) => sg.split(HALF_SPLIT).forEach((t, h) => { t = t.trim(); if (t) pcs.push({ s: t, a: pad + (slashed ? j + h * 0.5 : 0) * st, w: tw('AS', 'normal', q, t) }); }));
        if (!pcs.length) return { pcs, end: -1, ok: true, right: 0, strict };
        if (strict) { let nxt = R; for (let i = pcs.length - 1; i >= 0; i--) { pcs[i].x = Math.min(pcs[i].a, nxt - pcs[i].w); nxt = pcs[i].x - G; } let prev = L - G; pcs.forEach(e => { e.x = Math.max(e.x, prev + G); prev = e.x + e.w; }); }
        else { let prev = -Infinity; pcs.forEach(e => { e.x = Math.max(e.a, prev + G); prev = e.x + e.w; }); }
        const last = pcs[pcs.length - 1], end = last.x + last.w, right = Math.max(...pcs.map(e => e.x - e.a));
        return { pcs, end, ok: end <= R + 0.01, right, strict };
      };
      // Takte pro Zeile automatisch verringern, wenn Text im Takt sonst stark gestaucht würde
      if (V !== 'chords') {
        const glyrOf = (r, g) => { let gb = g.bars; const pi = g.raw.indexOf('|'); if (pi > 0 && (r.pick || g.bars.length > r.bars.length)) gb = splitBars(g.raw.slice(pi)).map(b => b.c.trim()); return gb; };
        let pw0 = 0;
        rows0.forEach((r, i) => {
          if ((r.type === 'grid' || r.type === 'bars') && r.pick) pw0 = Math.max(pw0, (r.type === 'bars' ? (layoutSegs(parseSegs(r.pick), 0, 9999, pts0, S, song, false)[0] || { w: 0 }).w : tw('AS', 'bold', cp, r.pick)) + 2.5);
          if (r.type === 'glyr' && i && rows0[i - 1].type === 'grid') { const pi = r.raw.indexOf('|'); if (pi > 0 && (rows0[i - 1].pick || r.bars.length > rows0[i - 1].bars.length)) pw0 = Math.max(pw0, tw('AS', 'normal', lp, r.raw.slice(0, pi).trim()) + 2.5); }
        });
        pw0 = pw0 ? Math.min(Math.max(pw0, 7), Math.min(52, CW * 0.3)) : 0;
        const needs = [];
        rows0.forEach((r, i) => {
          if (r.type === 'bars') for (const b of r.bars) { const ln = layoutSegs(b.segs, 0, 9999, pts0, S, song, false)[0]; if (ln && ln.w) needs.push({ w: ln.w, f: b.f, pad: (b.l === '|:' ? 3.2 : 2.4) + (b.ts ? 4 : 0) }); }
          if (r.type === 'grid' && rows0[i + 1] && rows0[i + 1].type === 'glyr') {
            glyrOf(r, rows0[i + 1]).forEach((txt, k) => {
              const b = r.bars[k]; if (!b || !txt) return;
              if (stripHalf(txt)) needs.push({ txt, nb: b.toks.length, f: b.f, pad: (b.l === '|:' ? 3.2 : 2.4) + (b.ts ? 4 : 0) });
            });
          }
        });
        if (needs.length) {
          const fitsT = (n, tol) => { const bw = (CW - pw0) / n; return needs.every(x => { if (!x.txt) return (bw * x.f - x.pad - 1) / x.w >= 0.78; const t = bandLayout(x.txt, x.nb, bw * x.f, x.pad, lp, song.spread === 'l'); return t.strict ? t.ok && t.right <= tol : bandLayout(x.txt, x.nb, bw * x.f, x.pad, lp * 0.78, song.spread === 'l').ok; }); };
          const cand = [N]; for (let d = N - 1; d >= 1; d--) if (N % d === 0) cand.push(d); for (let d = N - 1; d >= 1; d--) if (!cand.includes(d)) cand.push(d);
          // zuerst so, dass jedes Stück auf seiner Zählzeit bleibt; sonst mit kleiner Abweichung (3 mm); sonst ein Takt pro Zeile
          if (song.bfix !== '1') N = cand.find(n => fitsT(n, 0.5)) || cand.find(n => fitsT(n, 3)) || 1;
        }
      }
      const chunks = bars => { const out = []; let a = 0, u = 0; bars.forEach((b, i) => { if (i > a && u + b.f > N + 1e-6) { out.push([a, i]); a = i; u = 0; } u += b.f; }); out.push([a, bars.length]); return out; };
      for (let i = 0; i < rows0.length; i++) {
        const r = rows0[i];
        if (r.type === 'grid' && rows0[i + 1] && rows0[i + 1].type === 'glyr') {
          const g = rows0[i + 1]; let gb = g.bars, gp = null;
          { const pi = g.raw.indexOf('|'); if (pi > 0 && (r.pick || g.bars.length > r.bars.length)) { gp = g.raw.slice(0, pi).trim(); gb = splitBars(g.raw.slice(pi)).map(b => b.c.trim()); } }
          for (const [k, e] of chunks(r.bars)) { rows.push({ type: 'grid', withLyr: V !== 'chords', pick: k ? null : r.pick, bars: r.bars.slice(k, e) }); rows.push({ type: 'glyr', pick: k ? null : gp, bars: gb.slice(k, e) }); }
          i++; continue;
        }
        if (r.type === 'grid' || r.type === 'bars') { const ch = chunks(r.bars); if (ch.length > 1) { for (const [k, e] of ch) rows.push({ ...r, pick: k ? null : r.pick, bars: r.bars.slice(k, e) }); continue; } }
        rows.push(r);
      }
      const imgs = song.images || {};

      // Abschnitte (für gleiche Taktbreiten)
      const secOf = []; let sec = 0; rows.forEach(r => { if (r.type === 'head') sec++; secOf.push(sec); });
      // Zweispaltig (Plus): song.cols === '2' für alle reinen Textabschnitte; Überschrift mit Zusatz „ |2“ erzwingt, „ |1“ verhindert es
      const COLGAP = 8, COLW = (CW0 - COLGAP) / 2, twoCol = {};
      {
        const flag = {}, ok = {};
        rows.forEach((r, i) => {
          const si = secOf[i];
          if (r.type === 'head') { const m = /\s*\|([12])\s*$/.exec(r.text); if (m) { flag[si] = m[1]; r.text = r.text.replace(/\s*\|[12]\s*$/, ''); } return; }
          if (r.type === 'blank' || r.type === 'note') return;
          ok[si] = (ok[si] !== false) && (r.type === 'text' || r.type === 'chords') && !DI;
        });
        Object.keys(ok).forEach(k => { twoCol[k] = !!ok[k] && (flag[k] ? flag[k] === '2' : song.cols === '2'); });
        // ein einzelner Abschnitt allein bliebe halbleer: nur Läufe aus mindestens zwei aufeinanderfolgenden Abschnitten
        const ids = Object.keys(twoCol).map(Number).sort((a, b) => a - b);
        for (let i = 0; i < ids.length;) { let j = i; while (j + 1 < ids.length && twoCol[ids[j + 1]] && twoCol[ids[i]] && ids[j + 1] === ids[j] + 1) j++; if (twoCol[ids[i]] && j === i) twoCol[ids[i]] = false; i = j + 1; }
      }
      const srcFull = {}; rows.forEach((r, i) => { if (r.type !== 'head' && r.type !== 'blank') srcFull[secOf[i]] = true; });
      const maxBars = {}; rows.forEach((r, i) => { if (r.type === 'grid' || r.type === 'bars') maxBars[secOf[i]] = Math.max(maxBars[secOf[i]] || 0, r.bars.length); });
      const hasLyrBars = {}; rows.forEach((r, i) => { if (r.type === 'bars' || r.type === 'glyr') hasLyrBars[secOf[i]] = true; });

      const blocks = []; // {h, it:[] relativ, keep, sec, head}
      const pts = { lp, cp };
      const text = (x, y, s, f, st, pt, col, al) => ({ t: 'text', x, y, s, f: famOf(f, s), st, pt, col: col || INK, al });
      const vline = (x, y1, y2, w) => ({ t: 'line', x1: x, y1, x2: x, y2, w: w || 0.22, col: [60, 60, 60] });

      function barSep(it, kind, x, y1, y2, dspan) {
        if (!kind) return;
        const sp = dspan || (y2 - y1), ya = y1 + sp * 0.38, yb = y1 + sp * 0.62;
        if (kind === '|') it.push(vline(x, y1, y2));
        else if (kind === '|.') { it.push(vline(x - 1.0, y1, y2)); it.push(vline(x - 0.25, y1, y2, 0.75)); }
        else if (kind === '|!') it.push(vline(x, y1, y2, 0.75));
        else if (kind === '||') { it.push(vline(x - 0.5, y1, y2)); it.push(vline(x, y1, y2)); }
        else if (kind === '|:') { it.push(vline(x, y1, y2, 0.6)); it.push(vline(x + 0.8, y1, y2)); it.push({ t: 'dot', x: x + 1.7, y: ya, r: 0.32 }); it.push({ t: 'dot', x: x + 1.7, y: yb, r: 0.32 }); }
        else if (kind === ':|') { it.push(vline(x, y1, y2, 0.6)); it.push(vline(x - 0.8, y1, y2)); it.push({ t: 'dot', x: x - 1.7, y: ya, r: 0.32 }); it.push({ t: 'dot', x: x - 1.7, y: yb, r: 0.32 }); }
      }
      const showC = V !== 'text', showT = V !== 'chords', CR = showC ? c * 1.22 : 0, TR = showT ? l * 1.5 : 0;
      // Griffbilder im Lied: beim ersten Auftreten eines Akkords in jedem Teil
      const DK0 = DI && DI.mode !== 'g' ? 1 : 0.85, shown = {}, ALL = !!DI && song.dpos === 'a';
      let DK = DK0 * (+song.dsize || 1), DH = 0, DW = 0;
      const n0 = DI && DI.names.find(n => DI.has[n]);
      const setDK = k => { DK = k; if (n0) { const pr = inlineDiag(DI, n0, 0, 0, S, song, DK); DW = pr.w + 1.6; DH = (DI.mode === 'g' ? 13.9 : 11) * DK + 1.0; } };
      setDK(DK);
      const EVERY = song.view === 'cdiag' || song.dpos === 'e' || ALL;
      let curNm = null; // Akkord, der gerade gilt (für Takte ohne eigenen Akkord)
      const needD = (si, nm) => { if (!DI || !nm || !DI.has[nm]) return false; if (EVERY) return true; const st = shown[si] || (shown[si] = new Set()); if (st.has(nm)) return false; st.add(nm); return true; };
      function placeDiags(it, list, top, left, right) {
        if (!list.length) return;
        const gap = 0.9;
        for (let k = DK; ; k *= 0.9) {
          const ws = list.map(d => inlineDiag(DI, d.name, 0, 0, S, song, k).w);
          const xs = []; let end = -1e9;
          list.forEach((d, i) => { const x = Math.max(d.x - 0.6, end + gap); xs.push(x); end = x + ws[i]; });
          let lim = right; for (let i = list.length - 1; i >= 0; i--) { xs[i] = Math.min(xs[i], lim - ws[i]); lim = xs[i] - gap; }
          if (xs[0] >= left - 1e-6 || k < 0.42) { list.forEach((d, i) => it.push(...inlineDiag(DI, d.name, xs[i], top, S, song, k).it)); return; }
        }
      }
      let PW = 0;
      for (const r of rows) {
        if (!r.pick) continue;
        if ((r.type === 'grid' && !showC) || (r.type === 'glyr' && !showT)) continue;
        let w;
        if (r.type === 'grid') w = r.pick.split(/\s+/).reduce((a, tk) => a + chordW(tk, cp, S, song) + 1.5, 0);
        else if (r.type === 'bars') w = (layoutSegs(parseSegs(r.pick), 0, 9999, pts0, S, song, false)[0] || { w: 0 }).w;
        else w = tw('AS', 'normal', lp, r.pick);
        PW = Math.max(PW, w + 2.5);
      }
      PW = PW ? Math.min(Math.max(PW, 7), Math.min(52, CW * 0.3)) : 0;
      const BX = ML + PW;
      function barGeom() { return (CW - PW) / N; }
      if (ALL && !+song.dsize && n0) {
        // automatisch: Griffbild so breit wie der schmalste Takt
        let mf = 1; for (const r of rows) if (r.type === 'grid' || r.type === 'bars') for (const b of r.bars) mf = Math.min(mf, b.f || 1);
        const w1 = inlineDiag(DI, n0, 0, 0, S, song, 1).w;
        setDK(Math.min(1.7, Math.max(0.5, (barGeom() * mf - 3.4) / w1)));
      }
      // am Zeilenanfang nur Wiederholungsbeginn zeigen, Schlusszeichen gehören zur Zeile davor
      const lsep = (b, k) => (k === 0 && b.l && b.l !== '|:') ? '|' : (b.l || '|');
      function barPos(bars) { const bw = barGeom(); let x = BX; return bars.map(b => { const w = bw * (b.f || 1); const o = { x0: x, w }; x += w; return o; }); }
      const TSPT = cp * 0.7, TSH = TSPT * MM * 0.69;
      function tsW(ts) { return ts ? Math.max(tw('AS', 'bold', TSPT, String(ts.n)), tw('AS', 'bold', TSPT, String(ts.d))) + 1.5 : 0; }
      function tsDraw(it, ts, x, yb, yt) {
        // yb = Grundlinie der Akkordzeile; Bruch mittig auf Höhe der Akkordbuchstaben
        const mid = yb - cp * MM * 0.34, w = tsW(ts) - 1.5;
        if (yt != null) {
          // mit Text darunter: Bruch wie im Notenbild eng gestapelt, größer, mittig zwischen Akkord- und Textzeile
          const m2 = yt - lp * MM * 0.34, M = (mid + m2) / 2, gap = 0.5;
          const Hd = Math.min((m2 - mid) * 0.85 / 2, TSPT * 2.2 * MM * 0.69 / 1);
          const P2 = Math.max(TSPT, Math.min(TSPT * 2.2, Hd / (MM * 0.69)));
          const H2 = P2 * MM * 0.69;
          it.push(text(x + w / 2, M - gap / 2, String(ts.n), 'AS', 'bold', P2, INK, 'center'));
          it.push(text(x + w / 2, M + gap / 2 + H2, String(ts.d), 'AS', 'bold', P2, INK, 'center'));
          return;
        }
        it.push(text(x + w / 2, mid - 0.18, String(ts.n), 'AS', 'bold', TSPT, INK, 'center'));
        it.push(text(x + w / 2, mid + TSH + 0.18, String(ts.d), 'AS', 'bold', TSPT, INK, 'center'));
      }
      function pickAt(it, r, kind) {
        if (!r.pick) return;
        const xe = BX - 1.4;
        if ((kind === 'grid' && !showC) || (kind === 'glyr' && !showT)) return;
        if (kind === 'grid') {
          const toks = r.pick.split(/\s+/); const ws = toks.map(tk => chordW(tk, cp, S, song));
          let x = xe - ws.reduce((a, b) => a + b, 0) - 1.5 * (toks.length - 1);
          toks.forEach((tk, j) => { it.push(...chordRun(tk, x, r.withLyr ? c * 0.95 : c * 1.3, cp, S, song).it); x += ws[j] + 1.5; });
        } else if (kind === 'bars') {
          const ln = layoutSegs(parseSegs(r.pick), 0, 9999, pts0, S, song, false)[0]; if (!ln) return;
          const x0 = xe - ln.w;
          for (const p of ln.pieces) {
            if (showC && p.chord != null) it.push(...chordRun(p.chord, x0 + p.x, c * 0.95, cp, S, song).it);
            if (showT && p.text.trim()) it.push(text(x0 + p.x, CR + l * 0.95, p.text, 'AS', 'normal', lp));
          }
        } else {
          const w0 = tw('AS', 'normal', lp, r.pick), pt = w0 > PW - 2.5 ? Math.max(lp * 0.7, lp * (PW - 2.5) / w0) : lp; it.push(text(xe - tw('AS', 'normal', pt, r.pick), l * 0.95, r.pick, 'AS', 'normal', pt));
        }
      }
      let lastGrid = null;
      const NOTESV = song.view === 'notes' || song.view === 'notesT';
      rows.forEach((r, i) => {
        if (NOTESV) return;
        const si = secOf[i];
        CW = twoCol[si] && (r.type === 'text' || r.type === 'chords') ? COLW : CW0;
        if (r.type === 'blank') { blocks.push({ h: l * 0.55, it: [], sec: si, blank: true }); lastGrid = null; return; }
        if (r.type === 'head') {
          let ht = r.text + (false ? ':' : '');
          const hs = song.hstyle || 'bold';
          if (hs === 'caps') ht = ht.toUpperCase();
          blocks.push({ h: l * 1.65 + 2 * MM, it: [text(ML, l * 1.3, ht, 'AS', hs === 'bold' ? 'bold' : 'normal', hs === 'caps' ? lp * 0.92 : lp, S.col)], keep: true, sec: si, head: true });
          return;
        }
        if (r.type === 'img') {
          const im = imgs[r.n];
          if (!im || !im.src) { blocks.push({ h: l * 1.3, it: [text(ML, l, LB.im[0] + r.n + LB.im[1], 'AS', 'italic', lp * 0.9, LIGHT)], sec: si }); return; }
          let w = Math.min(CW, (im.w || 1000) / 6.5), h = w * (im.h || 300) / (im.w || 1000);
          if (h > 70) { w = w * 70 / h; h = 70; }
          blocks.push({ h: h + 2.5, it: [{ t: 'img', x: ML + (CW - w) / 2, y: 0.8, w, h, src: im.src }], sec: si });
          return;
        }
        if (r.type === 'note') { blocks.push({ h: l * 1.3, it: [text(ML, l, r.text, 'AS', 'italic', lp, GREY)], sec: si }); return; }
        if (r.type === 'text') {
          if (!showT) return;
          const lines = layoutSegs([{ chord: null, text: r.text }], 0, CW, pts, S, song, true);
          for (const ln of lines) blocks.push({ h: l * 1.42 + LD, it: ln.pieces.map(p => text(ML + p.x, l * 0.95, p.text, 'AS', 'normal', lp)), sec: si });
          return;
        }
        if (r.type === 'chords') {
          if (!showC) { const t = r.segs.map(x => x.text).join(''); if (!t.trim()) return; const lines = layoutSegs([{ chord: null, text: t }], 0, CW, pts, S, song, true); for (const ln of lines) blocks.push({ h: l * 1.42 + LD, it: ln.pieces.map(p => text(ML + p.x, l * 0.95, p.text, 'AS', 'normal', lp)), sec: si }); return; }
          let dres = null;
          if (DI) { const ns = new Set(); for (const sg of r.segs) if (sg.chord != null) { const nm = chordName(sg.chord, song); if (needD(si, nm)) ns.add(nm); } if (ns.size) dres = { names: ns, w: DW, every: EVERY }; }
          const lines = layoutSegs(r.segs, 0, CW, pts, S, song, true, dres);
          for (const ln of lines) {
            const it = [], dl = [];
            for (const p of ln.pieces) if (p.diag) dl.push({ name: p.diag, x: ML + p.x });
            const dh = dl.length ? DH : 0;
            for (const p of ln.pieces) {
              if (p.chord != null) it.push(...chordRun(p.chord, ML + p.x, c * 0.95, cp, S, song).it);
              if (showT && p.text.trim()) it.push(text(ML + p.x, CR + dh + l * 0.95, p.text, 'AS', 'normal', lp));
            }
            placeDiags(it, dl, CR + 0.1, ML - 1, ML + CW);
            blocks.push({ h: CR + dh + (showT ? l * 1.5 + LD : c * 0.45), it, sec: si });
          }
          return;
        }
        if (r.type === 'grid') {
          if (!showC) { lastGrid = { bars: r.bars, bw: barGeom(), G: barPos(r.bars) }; return; }
          const dn = new Set(), dseen = new Set(), cont = [];
          if (DI) for (const b of r.bars) {
            const t0 = b.toks[0], st = t0 != null && !SKIP.includes(t0) && chordName(t0, song);
            cont.push(ALL && !st && curNm && DI.has[curNm] ? curNm : null);
            if (cont[cont.length - 1] && needD(si, curNm)) dn.add(curNm);
            for (const tk of b.toks) { if (SKIP.includes(tk)) continue; const nm = chordName(tk, song); if (nm) curNm = nm; if (needD(si, nm)) dn.add(nm); }
          }
          const dh = dn.size ? DH : 0;
          const wl = !!r.withLyr, bw = barGeom(r.bars.length, si), h = (wl ? c * 1.22 : c * 1.95) + dh, it = [], G = barPos(r.bars);
          r.bars.forEach((b, k) => {
            const dl = [];
            const x0 = G[k].x0, wB = G[k].w, n = Math.max(b.toks.length, 1);
            const pad0 = b.l === '|:' ? 3.2 : 2.4, pad = pad0 + tsW(b.ts), step = (wB - pad - 1) / n;
            if (b.ts) tsDraw(it, b.ts, x0 + pad0 - 0.6, wl ? c * 0.95 : c * 1.3, wl ? c * 1.22 + dh + l * 0.95 : null);
            const gy1 = wl ? c * 0.35 : c * 0.3, gy2 = wl ? h : h - c * 0.15, gsp = dh ? gy2 - gy1 - dh : 0;
            if (k === 0 || b.l) barSep(it, lsep(b, k), x0, gy1, gy2, gsp);
            if (cont[k]) dl.push({ name: cont[k], x: x0 + pad });
            b.toks.forEach((tk, j) => {
              const x = x0 + pad + j * step, y = wl ? c * 0.95 : c * 1.3;
              if (tk === '-' || tk === '–' || tk === '—') it.push(text(x, y, '–', 'AS', 'normal', cp, LIGHT));
              else if (tk === '*' || tk === '%' || tk === '/' || tk === '…' || tk === '...') it.push(text(x, y, tk, 'AS', 'bold', cp, INK));
              else {
                it.push(...chordRun(tk, x, y, cp, S, song).it);
                if (dn.size) { const nm = chordName(tk, song); if (dn.has(nm) && (EVERY || !dseen.has(nm))) { dseen.add(nm); dl.push({ name: nm, x }); } }
              }
            });
            placeDiags(it, dl, wl ? c * 1.22 + 0.1 : c * 1.55, x0 + 0.8, x0 + wB - 0.8);
            barSep(it, b.r || '|', x0 + wB, gy1, gy2, gsp);
          });
          pickAt(it, r, 'grid');
          lastGrid = { bars: r.bars, bw, G };
          blocks.push({ h: wl ? h : h + 0.3, it, sec: si, grid: true });
          return;
        }
        if (r.type === 'glyr') {
          if (!showT) return;
          const g = lastGrid, bw = g ? g.bw : barGeom(r.bars.length, si), it = [], pt = lp;
          // feste Taktzahl: Text mit Schrägstrichen, der nicht passt, wird in der ganzen Zeile gleich stark verkleinert (nicht Takt für Takt verschieden)
          let lineK = 1;
          if (song.bfix === '1') r.bars.forEach((txt, k) => {
            const gb = g && g.bars[k], gp = g && g.G && g.G[k]; if (!gb || !gp) return;
            const n = Math.max(gb.toks.length, 1), pad = (gb.l === '|:' ? 3.2 : 2.4) + (showC ? tsW(gb.ts) : 0);
            let l0 = bandLayout(txt, n, gp.w, pad, pt, song.spread === 'l');
            if (!l0.strict) return;
            for (let kk = 0.95; kk >= 0.75 && !l0.ok; kk -= 0.05) { l0 = bandLayout(txt, n, gp.w, pad, pt * kk, song.spread === 'l'); lineK = Math.min(lineK, kk); }
          });
          r.bars.forEach((txt, k) => {
            const gb = g && g.bars[k], gp = g && g.G && g.G[k];
            const x0 = gp ? gp.x0 : BX + k * bw, wB = gp ? gp.w : bw, toks = gb ? gb.toks : [];
            const n = Math.max(toks.length, 1), pad = (gb && gb.l === '|:' ? 3.2 : 2.4) + (gb && showC ? tsW(gb.ts) : 0), step = (wB - pad - 1) / n;
            // Schrägstrich und Semikolon setzen feste Zellgrenzen: Schrift bleibt gleich, Wörter wandern höchstens nach links
            const lay = bandLayout(txt, n, wB, pad, pt * lineK, song.spread === 'l');
            let ptB = pt * lineK, pl = { out: lay.pcs.map(e => [x0 + e.x, e.s]), end: x0 + lay.end };
            if (!lay.strict) {
              // Text ohne Schrägstriche: gleichmäßig verteilt, bei Platzmangel leicht verkleinert (bei fester Taktzahl auch Text mit Schrägstrichen, nur wenn es sonst nicht passt)
              for (let kk = 0.95; kk >= 0.6 && lay.end > wB - 0.6; kk -= 0.05) { ptB = pt * kk; const l2 = bandLayout(txt, n, wB, pad, ptB, song.spread === 'l'); lay.end = l2.end; pl = { out: l2.pcs.map(e => [x0 + e.x, e.s]), end: x0 + l2.end }; }
            }
            pl.out.forEach(([x, s]) => it.push(text(x, l * 0.95, s, 'AS', 'normal', ptB)));
            if (!showC && gb) { if (k === 0 || gb.l) barSep(it, lsep(gb, k), x0, l * 0.1, l * 1.05); barSep(it, gb.r || '|', x0 + wB, l * 0.1, l * 1.05); }
          });
          pickAt(it, r, 'glyr');
          blocks.push({ h: l * 1.5, it, sec: si, glyr: true });
          return;
        }
        if (r.type === 'bars') {
          const dn = new Set(), dseen = new Set(), cont = [];
          if (DI && showC) for (const b of r.bars) {
            const s0 = b.segs[0], st = s0 && s0.chord != null;
            cont.push(ALL && !st && curNm && DI.has[curNm] ? curNm : null);
            if (cont[cont.length - 1] && needD(si, curNm)) dn.add(curNm);
            for (const sg of b.segs) if (sg.chord != null) { const nm = chordName(sg.chord, song); if (nm) curNm = nm; if (needD(si, nm)) dn.add(nm); }
          }
          const dh = dn.size ? DH : 0;
          const bw = barGeom(r.bars.length, si), it = [], hh = CR + dh + (showT ? TR : c * 0.45), G = barPos(r.bars);
          r.bars.forEach((b, k) => {
            const dl = [];
            const x0 = G[k].x0, wB = G[k].w, pad0 = b.l === '|:' ? 3.2 : 2.4, pad = pad0 + (showC ? tsW(b.ts) : 0);
            if (b.ts && showC) tsDraw(it, b.ts, x0 + pad0 - 0.6, c * 0.95, showT ? CR + dh + l * 0.95 : null);
            const ln = layoutSegs(b.segs, 0, 9999, pts, S, song, false)[0] || { pieces: [], w: 0 };
            const avail = wB - pad - 1, f = ln.w > avail ? avail / ln.w : 1;
            const sp = { lp: lp * f, cp: cp * Math.max(f, 0.85) };
            const ln2 = f < 1 ? (layoutSegs(b.segs, 0, 9999, sp, S, song, false)[0] || ln) : ln;
            if (f >= 1 && song.spread !== 'l' && ln2.pieces.length > 1) {
              // Wörter wie Zählzeiten gleichmäßig über den Takt verteilen (ohne Überlappung)
              const groups = [[]];
              ln2.pieces.forEach((p, j) => { if (j && /\s$/.test(ln2.pieces[j - 1].text) && (p.text.trim() || p.chord != null)) groups.push([]); groups[groups.length - 1].push(p); });
              const G = groups.length;
              if (G > 1) {
                const slot = (avail - 1) / G; let end = -1;
                groups.forEach((g, gi) => {
                  const g0 = g[0].x, gw = g[g.length - 1].x + g[g.length - 1].adv - g0;
                  const nx = Math.max(gi * slot, end + (gi ? 1.2 : 0));
                  g.forEach(p => { p.x = nx + (p.x - g0); });
                  end = nx + gw - tw('AS', 'normal', lp, (g[g.length - 1].text.match(/\s+$/) || [''])[0]);
                });
              }
            }
            if (cont[k]) dl.push({ name: cont[k], x: x0 + pad });
            for (const p of ln2.pieces) {
              if (showC && p.chord != null) {
                it.push(...chordRun(p.chord, x0 + pad + p.x, c * 0.95, sp.cp, S, song).it);
                if (dn.size) { const nm = chordName(p.chord, song); if (dn.has(nm) && (EVERY || !dseen.has(nm))) { dseen.add(nm); dl.push({ name: nm, x: x0 + pad + p.x }); } }
              }
              if (showT && p.text.trim()) it.push(text(x0 + pad + p.x, CR + dh + l * 0.95, p.text, 'AS', 'normal', sp.lp));
            }
            placeDiags(it, dl, CR + 0.1, x0 + 0.8, x0 + wB - 0.8);
            const y1 = showC ? c * 0.35 : l * 0.1, y2 = showT ? hh - l * 0.5 : hh - c * 0.1;
            const bsp = dh ? y2 - y1 - dh : 0;
            if (k === 0 || b.l) barSep(it, lsep(b, k), x0, y1, y2, bsp);
            barSep(it, b.r || '|', x0 + wB, y1, y2, bsp);
          });
          pickAt(it, r, 'bars');
          blocks.push({ h: hh, it, sec: si });
          return;
        }
      });
      CW = CW0;
      if (NOTESV) {
        const { seq, first } = usedChords(song), tones = {};
        const names = Object.keys(first).filter(n => (tones[n] = chordTones(first[n], song)));
        const kv = names.length ? kbVoicings(names, tones, seq.filter(n => tones[n]), 'k', [60], { two: song.kvoices === '2', shift: +song.klage || 0 }) : null;
        if (kv) {
          const sc = scoreSections(rows0, song), key = keySig(song);
          const sv = songVoices(sc, song, tones, { two: song.kvoices === '2', shift: +song.klage || 0 });
          if (sv) sv.evs.forEach((x, i) => { x.e.voice = sv.path[i]; });
          prepEvents(sc.secs.flatMap(s => s.bars), song, { key, vo: kv.v, tones, first });
          let sec = 0, firstBar = true;
          for (const sx of sc.secs) {
            if (sx.head != null) {
              sec++;
              let ht = sx.head + (false ? ':' : '');
              const hs = song.hstyle || 'bold';
              if (hs === 'caps') ht = ht.toUpperCase();
              blocks.push({ h: l * 1.65 + 2 * MM, it: [text(ML, l * 1.3, ht, 'AS', hs === 'bold' ? 'bold' : 'normal', hs === 'caps' ? lp * 0.92 : lp, S.col)], keep: true, sec, head: true });
            }
            if (!sx.bars.length) continue;
            // Taktart vorn nur im ersten System des Liedes; Wechsel im Takt
            let curT = sc.ts;
            for (const b of sx.bars) { if (b.ts) { b.first = firstBar && !b.free; } firstBar = firstBar && b.free; }
            const showTs = sx === sc.secs.find(s => s.bars.some(b => !b.free)) ? sc.ts : null;
            scoreSystems(sx.bars, ML, CW, S, song, cp, { key, ts: showTs, vo: kv.v, tones, first, lyr: song.view === 'notesT', nochord: song.nchord === '0', lp: lp * 0.92, staves: song.staves || '', names: song.tnames === '1', prepped: true }).forEach(bk => blocks.push({ h: bk.h + 1.5, it: bk.it, sec }));
          }
        }
      }
      // Raster + Textzeile: Taktstriche des Rasters über die Textzeile verlängern
      for (let i = 1; i < blocks.length; i++) {
        if (blocks[i].glyr && blocks[i - 1].grid) {
          const ext = blocks[i].h - l * 0.5;
          blocks[i - 1].it.forEach(o => { if (o.t === 'line' && !o.dg) o.y2 += ext; });
          blocks[i - 1].keep = true;
        }
      }
      CW = CW0;
      // zweispaltige Abschnitte: ganze Abschnitte (Strophe, Refrain …) bleiben zusammen, erst links, dann rechts
      for (let i = 0; i < blocks.length; i++) {
        if (!twoCol[blocks[i].sec]) continue;
        let j = i; while (j < blocks.length && twoCol[blocks[j].sec]) j++;
        const secs = []; for (let k = i; k < j; k++) { const b = blocks[k]; if (!secs.length || secs[secs.length - 1].id !== b.sec) secs.push({ id: b.sec, bl: [] }); secs[secs.length - 1].bl.push(b); }
        secs.forEach(x => { while (x.bl.length && x.bl[x.bl.length - 1].blank) x.bl.pop(); x.h = x.bl.reduce((a, b) => a + b.h, 0) + l * 0.55; });
        if (secs.length < 2) { i = j - 1; continue; }
        let best = 1, bs = 1e9; for (let k = 1; k < secs.length; k++) { const hl = secs.slice(0, k).reduce((a, x) => a + x.h, 0), hr = secs.slice(k).reduce((a, x) => a + x.h, 0), sc = Math.max(hl, hr); if (sc < bs) { bs = sc; best = k; } }
        const stack = (arr, dx) => { let y = 0; const it = []; for (const x of arr) { for (const b of x.bl) { for (const o of b.it) { const q = { ...o }; if ('y' in q) q.y += y; if ('y1' in q) { q.y1 += y; q.y2 += y; } if ('x' in q) q.x += dx; if ('x1' in q) { q.x1 += dx; q.x2 += dx; } it.push(q); } y += b.h; } y += l * 0.55; } return { it, h: y }; };
        const ca = stack(secs.slice(0, best), 0), cb = stack(secs.slice(best), COLW + COLGAP);
        blocks.splice(i, j - i, { h: Math.max(ca.h, cb.h), it: [...ca.it, ...cb.it], sec: secs[0].id });
      }
      // Überschriften ohne Inhalt (z. B. Intro in „nur Text“) weglassen
      const kept = blocks.filter((b, i) => { if (!b.head) return true; if (!srcFull[b.sec]) return true; for (let j = i + 1; j < blocks.length; j++) { if (blocks[j].head) return false; if (!blocks[j].blank) return true; } return false; });
      // führende/doppelte Leerzeilen weg
      const B = kept.filter((b, i) => !(b.blank && i === 0)).map((b, i, a) => b.blank && i > 0 && a[i - 1].blank ? Object.assign({}, b, { h: l * 1.42 + LD }) : b);

      const DG = diagBlock(D, S, CW, ML, song, cp);
      // Angaben (Text, Musik, InterpretIn) stehen unten auf dem Blatt, immer in gleicher Größe (10 pt)
      // Reihe „Standard 2“: Text und Melodie klein und grau oben rechts neben dem Titel (nur wenn sie neben den Titel passen, sonst unten wie sonst)
      const topCred = (() => {
        if (!S.creditsTop) return null;
        const lw = String(song.lyr || '').trim(), mu = String(song.mus || '').trim();
        const ls = lw && mu && lw === mu ? [LB.both + lw] : [lw && LB.lyr + lw, mu && LB.mus + mu].filter(Boolean);
        if (!ls.length) return null;
        const tt = tw(S.tf, S.ts, 28 * S.sc - 2, song.title || LB.none), cw = Math.max(...ls.map(t => tw('AS', 'normal', 9, t)));
        return tt + cw + 8 <= CW ? ls : null;
      })();
      const FOOT_PT = 10;
      const footLines = (() => {
        const lw = String(song.lyr || '').trim(), mu = String(song.mus || '').trim(), ar = String(song.artist || '').trim();
        const cr = lw && mu && lw === mu ? LB.both + lw : [lw && LB.lyr + lw, mu && LB.mus + mu].filter(Boolean).join(' · ');
        const parts = [topCred ? null : cr, ar && LB.perf + ar].filter(Boolean);
        if (!parts.length) return [];
        const one = parts.join(' · ');
        return tw('AS', 'normal', FOOT_PT, one) <= CW ? [one] : parts;
      })();
      const FOOT_H = footLines.length ? footLines.length * 4.6 + 12 : 0;
      function paginate(limitExtra) {
        const pages = [];
        let page = null, y = 0;
        const newPage = first => {
          page = { items: [], W, H }; pages.push(page);
          if (first) {
            const tpt = 28 * S.sc - (S.left ? 2 : 0), ty = MT + 28 * S.sc * MM * 0.8, tx = S.left ? ML : ML + CW / 2, tal = S.left ? undefined : 'center';
            page.items.push(text(tx, ty, song.title || LB.none, S.tf, S.ts, tpt, S.col, tal));
            let ry = ty + 2.6;
            if (topCred) topCred.forEach((t, i) => page.items.push(text(ML + CW, ty - (topCred.length - 1 - i) * 3.9, t, 'AS', 'normal', 9, GREY, 'right')));
            const lw = String(song.lyr || '').trim(), mu = String(song.mus || '').trim();
            const creditTxt = [lw && mu && lw === mu ? LB.both + lw : [lw && LB.lyr + lw, mu && LB.mus + mu].filter(Boolean).join(' · ')].filter(Boolean).join(' · ');
            if (song.sub && String(song.sub).trim()) { const spt = 15; page.items.push(text(tx, ty + spt * MM * 1.25, String(song.sub).trim(), 'AS', 'bold', spt, S.col, tal)); ry += spt * MM * 1.2; }
            if (!S.left) page.items.push({ t: 'line', x1: ML, y1: ry, x2: ML + CW, y2: ry, w: 0.35, col: S.col });
            const info = [], mpt = +song.mpt || 14, moff = (mpt - 14) * 0.35;
            const kl = keyLabel(song);
            // Tonart: fett, in Überschriftfarbe, eine Größe größer, rechts am Rand (keine Originaltonart in Klammern)
            const kpt = mpt + 2;
            const klw = kl ? tw('AS', 'bold', kpt, kl) : 0;
            const left = [];
            if (song.time && String(song.time).trim()) left.push(String(song.time).trim());
            if (song.tempo) left.push(song.tempo + (/^\d+$/.test(String(song.tempo).trim()) ? ' bpm' : ''));
            if (song.capo) info.push('Capo ' + song.capo);
            if (left.length) page.items.push(text(ML, ry + 6.3 + moff, left.join('  ·  '), 'AS', 'normal', mpt, GREY));
            if (kl) page.items.push(text(ML + CW, ry + 6.3 + moff + 0.3, kl, 'AS', 'bold', kpt, S.col, 'right'));
            if (info.length) page.items.push(text(ML + CW - (kl ? klw + 5 : 0), ry + 6.3 + moff, info.join('  ·  '), 'AS', 'normal', mpt, GREY, 'right'));
            y = ry + ((info.length || left.length || kl) ? 11 + moff : 5);
            if (DG) { for (const o of DG.it) { const q = { ...o }; if ('y' in q) q.y += y; if ('y1' in q) { q.y1 += y; q.y2 += y; } page.items.push(q); } y += DG.h; }
          } else y = MT;
        };
        newPage(true);
        const limit = H - MB - limitExtra;
        // Abschnittshöhen
        const secH = {}; B.forEach(b => { secH[b.sec] = (secH[b.sec] || 0) + b.h; });
        for (let i = 0; i < B.length; i++) {
          const b = B[i];
          if (b.blank && y === MT) continue;
          let need = b.h;
          if (b.head) {
            const full = secH[b.sec];
            if (y + full > limit && full <= limit - MT && y > MT + 1) { newPage(false); }
            for (let j = i + 1; j < B.length && B[j].sec === b.sec && j <= i + 2; j++) { need += B[j].h; if (!B[j].keep) break; }
          } else if (b.keep) { for (let j = i + 1; j < B.length && j <= i + 1; j++) need += B[j].h; }
          if (y + need > limit && y > MT + 1) newPage(false);
          if (b.blank && y === MT) continue;
          for (const o of b.it) {
            const q = { ...o };
            if ('y' in q) q.y += y;
            if ('y1' in q) { q.y1 += y; q.y2 += y; }
            page.items.push(q);
          }
          y += b.h;
        }
        return pages;
      }
      let pages = paginate(FOOT_H);
      if (pages.length > 1) {
        pages = paginate(8 + FOOT_H);
        const short = song.short || song.title || '';
        pages.forEach((p, i) => {
          const fy = H - MB - 0.5;
          p.items.push(text(ML + CW / 2, fy, short, 'AS', 'normal', 9.5, GREY, 'center'));
          p.items.push(text(ML + CW, fy, (i + 1) + ' / ' + pages.length, 'AS', 'bold', 12, INK, 'right'));
        });
      }
      if (footLines.length) {
        const lp2 = pages[pages.length - 1];
        footLines.forEach((t, i) => lp2.items.push(text(ML, H - MB - 15 - (footLines.length - 1 - i) * 4.6, t, 'AS', 'normal', FOOT_PT, INK)));
      }
      return pages;
    }
    // ---------- MusicXML: dieselben Noten wie im Notenbild, zum Weiterbearbeiten im Notensatzprogramm ----------
    function musicXML(song) {
      const { seq, first } = usedChords(song), tones = {};
      const names = Object.keys(first).filter(n => (tones[n] = chordTones(first[n], song)));
      if (!names.length) return null;
      const ko = { two: song.kvoices === '2', shift: +song.klage || 0 };
      const kv = kbVoicings(names, tones, seq.filter(n => tones[n]), 'k', [60], ko); if (!kv) return null;
      const sc = scoreSections(parse(song.body), song), key = keySig(song);
      const sv = songVoices(sc, song, tones, ko);
      if (sv) sv.evs.forEach((x, i) => { x.e.voice = sv.path[i]; });
      const all = sc.secs.flatMap(sx => sx.bars.map((b, i) => (i === 0 && sx.head != null ? { ...b, head: sx.head } : b)));
      prepEvents(all, song, { key, vo: kv.v, tones, first });
      // Ereignisse wurden in prepEvents an den Originalen gesetzt; Kopien mit Überschrift teilen dasselbe ev-Feld
      const ST = song.staves || '', TR = ST !== 'b', BA = ST !== 't', two = TR && BA;
      const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      const DIV = { e: 1, q: 2, qd: 3, h: 4, hd: 6 }, TYP = { e: 'eighth', q: 'quarter', qd: 'quarter', h: 'half', hd: 'half' };
      const de = song.notation !== 'en', tr = song.transpose || 0, fl = useFlats(song);
      const altOf = a => /♯|#/.test(a) ? 1 : /♭|b/.test(a) ? -1 : 0;
      const sp = x => spell((x.pc + tr + 120) % 12, fl, false, tr === 0 ? (x.flat ? 'flat' : x.sharp ? 'sharp' : null) : null);
      const kindOf = t => {
        const I = new Set(t.iv), has = n => I.has(n), x = [...I].filter(n => ![0, t.third, t.fifth].includes(n));
        const maj = t.third === 4, min = t.third === 3, p5 = t.fifth === 7;
        if (t.third == null && p5 && !x.length) return 'power';
        if (t.third === 5 && p5) return x.length ? (has(10) && x.length === 1 ? 'suspended-fourth' : 'other') : 'suspended-fourth';
        if (t.third === 2 && p5 && !x.length) return 'suspended-second';
        if (min && t.fifth === 6) return !x.length ? 'diminished' : has(9) && x.length === 1 ? 'diminished-seventh' : has(10) && x.length === 1 ? 'half-diminished' : 'other';
        if (maj && t.fifth === 8) return !x.length ? 'augmented' : has(10) && x.length === 1 ? 'augmented-seventh' : 'other';
        if (!p5 || !(maj || min)) return 'other';
        const k = x.sort((a, b) => a - b).join(',');
        const M = maj ? { '': 'major', '10': 'dominant', '11': 'major-seventh', '9': 'major-sixth', '10,14': 'dominant-ninth', '11,14': 'major-ninth', '10,14,17': 'dominant-11th', '10,14,21': 'dominant-13th' }
          : { '': 'minor', '10': 'minor-seventh', '11': 'major-minor', '9': 'minor-sixth', '10,14': 'minor-ninth', '10,14,17': 'minor-11th' };
        return M[k] || 'other';
      };
      const harmony = tk => {
        const c = parseChord(tk, de), t = chordTones(tk, song); if (!c || !t) return '';
        const r = sp(c), txt = (c.minor ? 'm' : '') + (c.suf || '');
        let h = `<harmony print-frame="no"><root><root-step>${r.L}</root-step>${altOf(r.acc) ? `<root-alter>${altOf(r.acc)}</root-alter>` : ''}</root><kind text="${esc(txt)}">${kindOf(t)}</kind>`;
        if (c.bass) { const b = sp(c.bass); h += `<bass><bass-step>${b.L}</bass-step>${altOf(b.acc) ? `<bass-alter>${altOf(b.acc)}</bass-alter>` : ''}</bass>`; }
        return h + '</harmony>';
      };
      const ACC = { 1: 'sharp', '-1': 'flat', 0: 'natural', 2: 'double-sharp', '-2': 'flat-flat' };
      const note = (h, k, staff, voice, chord) => {
        const L = LET[((h.step % 7) + 7) % 7], oct = Math.floor(h.step / 7);
        return `<note>${chord ? '<chord/>' : ''}<pitch><step>${L}</step>${h.acc ? `<alter>${h.acc}</alter>` : ''}<octave>${oct}</octave></pitch><duration>${DIV[k]}</duration><voice>${voice}</voice><type>${TYP[k]}</type>${k === 'qd' || k === 'hd' ? '<dot/>' : ''}${h.show != null ? `<accidental>${ACC[h.show]}</accidental>` : ''}${two ? `<staff>${staff}</staff>` : ''}</note>`;
      };
      const rest = (k, staff, voice) => `<note><rest/><duration>${DIV[k]}</duration><voice>${voice}</voice><type>${TYP[k]}</type>${k === 'qd' || k === 'hd' ? '<dot/>' : ''}${two ? `<staff>${staff}</staff>` : ''}</note>`;
      const BL = { '||': 'light-light', '|.': 'light-heavy', '|!': 'heavy', ':|': 'light-heavy' };
      let out = '', num = 0, cur = sc.ts || { n: 4, d: 4 };
      all.forEach((b, i) => {
        const pick = b.pick && i === 0;
        num += pick ? 0 : 1;
        let m = `<measure number="${pick ? 0 : num}"${pick || b.free ? ' implicit="yes"' : ''}>`;
        if (b.l === '|:') m += '<barline location="left"><bar-style>heavy-light</bar-style><repeat direction="forward"/></barline>';
        if (i === 0 || b.ts) {
          if (b.ts) cur = b.ts;
          m += '<attributes>';
          if (i === 0) m += `<divisions>2</divisions><key><fifths>${key || 0}</fifths>${(parseChord(song.key || '', de) || {}).minor ? '<mode>minor</mode>' : ''}</key>`;
          m += `<time><beats>${cur.n}</beats><beat-type>${cur.d}</beat-type></time>`;
          if (i === 0) m += two ? '<staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef>' : TR ? '<clef><sign>G</sign><line>2</line></clef>' : '<clef><sign>F</sign><line>4</line></clef>';
          m += '</attributes>';
        }
        if (i === 0 && song.tempo) m += `<direction placement="above"><direction-type><words font-weight="bold">${esc(song.tempo)}</words></direction-type>${two ? '<staff>1</staff>' : ''}</direction>`;
        if (b.head != null) m += `<direction placement="above"><direction-type><rehearsal>${esc(b.head)}</rehearsal></direction-type>${two ? '<staff>1</staff>' : ''}</direction>`;
        const words = [b.pre, b.txt].filter(Boolean).join(' ').replace(/\s*\/\s*/g, ' ').trim();
        if (words) m += `<direction placement="below"><direction-type><words>${esc(words)}</words></direction-type>${two ? `<staff>${TR ? 2 : 1}</staff>` : ''}</direction>`;
        let dur = 0;
        const part = (staff, voice, which, withHarm) => {
          let x = '';
          for (const e of b.ev) {
            if (withHarm && e.tk && e.sym) x += harmony(e.tk);
            if (!e.tk) x += rest(e.kind, staff, voice);
            else e[which].forEach((h, j) => { x += note(h, e.kind, staff, voice, j > 0); });
          }
          return x;
        };
        dur = b.ev.reduce((a, e) => a + DIV[e.kind], 0);
        if (TR) m += part(1, 1, 'tre', true);
        if (two) m += `<backup><duration>${dur}</duration></backup>`;
        if (BA) m += part(two ? 2 : 1, two ? 5 : 1, 'bas', !TR);
        const r = b.free ? null : b.r;
        if (r && BL[r]) m += `<barline location="right"><bar-style>${BL[r]}</bar-style>${r === ':|' ? '<repeat direction="backward"/>' : ''}</barline>`;
        out += m + '</measure>';
      });
      const pn = de ? (two ? 'Klavier' : TR ? 'Oberstimme' : 'Bass') : (two ? 'Piano' : TR ? 'Upper part' : 'Bass');
      return '<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">\n'
        + `<score-partwise version="4.0"><work><work-title>${esc(song.title || '')}</work-title></work><identification>${(song.mus || song.artist) ? `<creator type="composer">${esc(song.mus || song.artist)}</creator>` : ''}${song.lyr ? `<creator type="lyricist">${esc(song.lyr)}</creator>` : ''}<encoding><software>Liedblatt</software></encoding></identification>`
        + `<part-list><score-part id="P1"><part-name>${pn}</part-name></score-part></part-list><part id="P1">${out}</part></score-partwise>\n`;
    }
    // für Tests: Lagen Wechsel für Wechsel
    function debugVoices(song) {
      const { first } = usedChords(song), tones = {};
      for (const n of Object.keys(first)) { const t = chordTones(first[n], song); if (t) tones[n] = t; }
      const sv = songVoices(scoreSections(parse(song.body), song), song, tones, { two: song.kvoices === '2', shift: +song.klage || 0 });
      return sv ? sv.evs.map((x, i) => [x.nm, sv.path[i]]) : null;
    }
    return { layout, chordRun, tw, debugVoices, musicXML };
  }

  function toPDF(jsPDF, F, song, pages) {
    const land = song.orient === 'l';
    const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: land ? 'landscape' : 'portrait' });
    registerFonts(doc, F);
    doc.setProperties({ title: song.title || 'Liedblatt' });
    pages.forEach((p, i) => {
      if (i) doc.addPage('a4', land ? 'landscape' : 'portrait');
      for (const o of p.items) {
        if (o.t === 'text') {
          doc.setFont(o.f, o.st); doc.setFontSize(o.pt); doc.setTextColor(...o.col);
          doc.text(o.s, o.x, o.y, o.al ? { align: o.al } : undefined);
        } else if (o.t === 'line') {
          doc.setDrawColor(...o.col); doc.setLineWidth(o.w);
          if (o.cap) doc.setLineCap('round');
          doc.line(o.x1, o.y1, o.x2, o.y2);
          if (o.cap) doc.setLineCap('butt');
        } else if (o.t === 'circ' || o.t === 'rect') {
          if (o.fill) doc.setFillColor(...o.fill);
          if (o.stroke) { doc.setDrawColor(...o.stroke); doc.setLineWidth(o.lw || 0.2); }
          const st = o.fill && o.stroke ? 'FD' : o.fill ? 'F' : 'S';
          if (o.t === 'circ') doc.circle(o.x, o.y, o.r, st); else doc.rect(o.x, o.y, o.w, o.h, st);
        } else if (o.t === 'dot') {
          doc.setFillColor(40, 40, 40); doc.circle(o.x, o.y, o.r, 'F');
        } else if (o.t === 'img') {
          const fmt = /^data:image\/jpe?g/.test(o.src) ? 'JPEG' : 'PNG';
          try { doc.addImage(o.src, fmt, o.x, o.y, o.w, o.h); } catch (e) { }
        }
      }
    });
    return doc;
  }


  // Zwei-Zeilen-Akkordblatt (Akkorde über dem Text, z. B. aus Word) in Kurzschrift umwandeln
  function fromTwoLine(txt, tab, de) {
    tab = tab || 6;
    const SYM = /^(\||\|\||\|:|:\||-|–|—|\*|%|…|\.\.\.|->|→|~|x\d+|\(|\))$/;
    const exp = l => { let o = ''; for (const ch of l) { if (ch === '\t') o += ' '.repeat(tab - (o.length % tab)); else o += ch; } return o.replace(/\s+$/, ''); };
    const clean = tk => tk.replace(/(…|\.\.\.|->|→|~)+$/, '').replace(/^(->|→|~)+/, '');
    const isChordTok = tk => { const c = clean(tk); return SYM.test(tk) || (c && !!parseChord(c, de)); };
    const isChordLine = l => { const t = l.trim(); if (!t || /:$/.test(t)) return false; const toks = t.split(/\s+|(?=\|)|(?<=\|)/).filter(Boolean); return toks.length > 0 && toks.every(isChordTok) && toks.some(tk => parseChord(clean(tk), de)); };
    const lines = txt.split(/\r?\n/).map(exp), out = [];
    for (let i = 0; i < lines.length; i++) {
      const L = lines[i];
      if (isChordLine(L) && L.includes('|')) {
        let t = L.trim().replace(/^(->|→|~)+/, '');
        t = t.replace(/\s*\|\s*/g, ' | ').replace(/\s+/g, ' ').trim();
        if (!t.startsWith('|')) t = '| ' + t; if (!/\|$/.test(t)) t += ' |';
        out.push(t); continue;
      }
      if (isChordLine(L)) {
        const nx = lines[i + 1];
        const pos = []; const rx = /\S+/g; let m;
        while ((m = rx.exec(L))) pos.push([m.index, m[0]]);
        if (nx != null && nx.trim() && !isChordLine(nx) && !/:$/.test(nx.trim())) {
          let ly = nx;
          for (let k = pos.length - 1; k >= 0; k--) {
            const [c, tk] = pos[k];
            if (ly.length < c) ly = ly + ' '.repeat(c - ly.length);
            ly = ly.slice(0, c) + '[' + clean(tk) + ']' + ly.slice(c);
          }
          out.push(ly.replace(/\s+$/, '')); i++;
        } else out.push(pos.map(p => '[' + clean(p[1]) + ']').join(' '));
        continue;
      }
      out.push(L);
    }
    return out.join('\n').replace(/\n{3,}/g, '\n\n');
  }

  // ChordPro-Export
  function toChordPro(song) {
    const out = [];
    if (song.title) out.push('{title: ' + song.title + '}');
    if (song.artist) out.push('{artist: ' + song.artist + '}');
    if (song.lyr) out.push('{lyricist: ' + song.lyr + '}');
    if (song.mus) out.push('{composer: ' + song.mus + '}');
    if (song.key) out.push('{key: ' + keyLabel(song).replace('♯', '#').replace('♭', 'b') + '}');
    if (song.tempo) out.push('{tempo: ' + song.tempo + '}');
    out.push('');
    const de = song.notation !== 'en';
    const name = tok => {
      const p = chordParts(tok, song); if (p.literal != null) return tok;
      const a = s => (s || '').replace('♯', '#').replace('♭', 'b');
      return p.L + a(p.acc) + p.mn + p.suf + (p.bass ? '/' + p.bass.L + a(p.bass.acc) : '');
    };
    for (const raw of (song.body || '').split(/\r?\n/)) {
      const t = raw.trim();
      if (!t.includes('[') && /:$/.test(t) && t.length <= 40 && !t.startsWith('|')) { out.push('{comment: ' + t.slice(0, -1) + '}'); continue; }
      if (/^\|/.test(t) && !t.includes('[')) { out.push(t.replace(/([^\s|:]+)/g, m => (m === '-' || m === '*' || m === '%') ? m : name(m))); continue; }
      out.push(raw.replace(/\[([^\]]*)\]/g, (m, x) => '[' + name(x) + ']'));
    }
    return out.join('\n');
  }


  // Taktstriche entfernen: Text mit [Akkord] bleibt Text; Raster mit Text darunter wird Text mit Akkorden in eckigen Klammern
  function stripBars(body) {
    const BAR = /^(\|\.|\|!|\|\||\|:|\|)/, SK = ['-', '*', '%', ''];
    const lines = (body || '').split(/\r?\n/), out = [];
    const split = t => splitBars(t);
    const chordsOf = b => { const toks = b.c.trim().replace(/^\d{1,2}\/\d{1,2}(?=\s|$)\s*/, '').split(/\s+/).filter(x => x !== ''); return toks; };
    const join = parts => { let r = ''; for (const p of parts) { if (!p) continue; r += (r && !/[-\]]$/.test(r) ? ' ' : '') + p; } return r; };
    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i], t = raw.trim();
      if (!t || t.startsWith('{')) { out.push(raw); continue; }
      if (t.startsWith('>')) { out.push(join(t.slice(1).split(/[|\/;]/).map(x => x.trim()))); continue; }
      let pick = null, bt = t;
      { const pi = t.indexOf('|'); if (pi > 0 && pi <= 40 && t.slice(pi + 1).includes('|') && !/:\s*$/.test(t.slice(0, pi))) { pick = t.slice(0, pi).trim(); bt = t.slice(pi); } }
      if (!BAR.test(bt)) { out.push(raw); continue; }
      const bars = split(bt);
      if (bt.includes('[') || (pick && pick.includes('['))) { out.push(((pick ? pick + ' ' : '') + bars.map(b => b.c.trim()).join(' ')).replace(/\s+/g, ' ').trim()); continue; }
      // Raster
      const nxt = lines[i + 1] != null ? lines[i + 1].trim() : '';
      if (nxt.startsWith('>')) {
        i++;
        const gp = split(nxt.slice(1)).map(b => b.c.trim());
        let pre = '', txt = gp;
        if (gp.length > bars.length || pick) { if (gp.length > bars.length) { pre = gp[0]; txt = gp.slice(1); } }
        const parts = [];
        if (pick || pre) parts.push((pick ? '[' + pick + ']' : '') + pre.replace(/[\/;]/g, ' ').replace(/\s+/g, ' ').trim());
        bars.forEach((b, k) => {
          const toks = chordsOf(b), tx = txt[k] || '';
          let segs;
          if (tx.includes('/') || tx.includes(';')) segs = tx.split('/').flatMap(sg => sg.split(';'));
          else { const w = tx.trim().split(/\s+/).filter(Boolean), n = Math.max(toks.length, 1), per = Math.ceil(w.length / n) || 1; segs = []; for (let j = 0; j < n; j++) segs.push(w.slice(j * per, (j + 1) * per).join(' ')); }
          const n = Math.max(toks.length, segs.length);
          for (let j = 0; j < n; j++) { const c = toks[j] != null && !SK.includes(toks[j]) ? '[' + toks[j] + ']' : '', sg = (segs[j] || '').trim(); parts.push(c + sg); }
        });
        out.push(join(parts));
      } else out.push(bars.map(b => chordsOf(b).filter(x => !SK.includes(x)).map(x => '[' + x + ']').join(' ')).filter(Boolean).join(' '));
    }
    return out.join('\n');
  }

  const LS = { stripBars, setLang, chordTones, guitarShape, kbVoicings, quality, fromTwoLine, SERIES, FONTFILES, MM, parse, parseChord, chordParts, keyLabel, makeEngine, toPDF, toChordPro, registerFonts };
  if (typeof module !== 'undefined' && module.exports) module.exports = LS; else root.LS = LS;
})(typeof window !== 'undefined' ? window : this);
