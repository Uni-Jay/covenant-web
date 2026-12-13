/* Church Studio – reads a sermon (from a PDF or pasted text) and splits it into the parts of the sermon form:
   title, preacher, date, Bible texts, introduction, points with their scriptures and sub-points, application,
   conclusion, prayer points, declaration, altar call and memory verse.
   The same file is used by Church Studio and by the pastor's sermon page on the church website.
   sermonPdfLines(pdfjsLib, bytes) -> lines with their font size, boldness and the space above them
   sermonParse(linesOrText)        -> the sermon, in the same shape as the sermon form */
(function (root) {
  'use strict';
  var BOOK = '(?:[1-3]\\s*|I{1,3}\\s+|First\\s+|Second\\s+|Third\\s+)?(?:Gen(?:esis)?|Ex(?:od(?:us)?)?|Lev(?:iticus)?|Num(?:bers)?|Deut(?:eronomy)?|Josh(?:ua)?|Judg(?:es)?|Ruth|Sam(?:uel)?|Kings?|Kgs|Chron(?:icles)?|Chr|Ezra|Neh(?:emiah)?|Esth(?:er)?|Job|Ps(?:a|alm|alms|s)?|Prov(?:erbs)?|Pro|Eccl(?:esiastes)?|Ecc|Song(?:\\s+of\\s+(?:Songs|Solomon))?|Isa(?:iah)?|Jer(?:emiah)?|Lam(?:entations)?|Ezek(?:iel)?|Eze|Dan(?:iel)?|Hos(?:ea)?|Joel|Amos|Obad(?:iah)?|Jon(?:ah)?|Mic(?:ah)?|Nah(?:um)?|Hab(?:akkuk)?|Zeph(?:aniah)?|Hag(?:gai)?|Zech(?:ariah)?|Zec|Mal(?:achi)?|Matt(?:hew)?|Mt|Mark|Mk|Luke|Lk|John|Jn|Acts|Rom(?:ans)?|Cor(?:inthians)?|Gal(?:atians)?|Eph(?:esians)?|Phil(?:ippians)?|Col(?:ossians)?|Thess(?:alonians)?|Tim(?:othy)?|Tit(?:us)?|Philem(?:on)?|Heb(?:rews)?|Jas|James|Pet(?:er)?|Jude|Rev(?:elation)?)';
  var REF1 = BOOK + '\\.?\\s*\\d{1,3}(?:\\s*[-–—]\\s*\\d{1,3}(?!\\s*:)|\\s*(?::|\\.|\\s+v(?:s|v)?\\.?|\\s+verses?)\\s*\\d{1,3}(?:\\s*[-–—]\\s*\\d{1,3})?(?:\\s*,\\s*\\d{1,3}(?:\\s*[-–—]\\s*\\d{1,3})?(?!\\s*(?:[A-Za-z]|\\d{0,2}\\s*[A-Za-z])))*)?';
  var REF_ONE = new RegExp('^' + REF1 + '$', 'i');
  var REF_ANY = new RegExp(REF1, 'gi');
  var REFS_ONLY = new RegExp('^(?:' + REF1 + ')(?:\\s*(?:;|,|&|and|·|\\||/)\\s*(?:' + REF1 + '))*\\.?$', 'i');

  function clean(t) {
    return String(t || '').replace(/ /g, ' ').replace(/[‘’]/g, '\'').replace(/[“”]/g, '"').replace(/…/g, '...')
      .replace(/^[\s•●▪◦‣⁃➢➔➜→»]+(?=\S)/, function (m) { return /[•●▪◦‣⁃➢➔➜→»]/.test(m) ? '• ' : ''; })
      .replace(/\s+/g, ' ').trim();
  }
  function refsIn(t) { var m = String(t).match(REF_ANY) || []; return m.map(function (r) { return tidyRef(r); }); }
  function tidyRef(r) {
    if (!/[a-z]/.test(r)) r = String(r).toLowerCase().replace(/(^|\s)([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); });
    return String(r).trim().replace(/\s+/g, ' ').replace(/\s*[-–—]\s*/g, '-').replace(/\s*:\s*/g, ':')
      .replace(/^(\d{1,3})\s*(?=\D)/, '$1 ')                                                                                  // 1John -> 1 John
      .replace(/^(First|Second|Third)\s+/i, function (w) { return { first: '1 ', second: '2 ', third: '3 ' }[w.trim().toLowerCase()]; })
      .replace(/^(I{1,3})\s+/, function (w) { return w.trim().length + ' '; })
      .replace(/(\d)\s+(?:vs?\.?|vv\.?|verses?)\s*(\d)/i, '$1:$2').replace(/(\d)\.(\d)/, '$1:$2');
  }
  function isRefs(t) { return REFS_ONLY.test(String(t).trim().replace(/^\(|\)$/g, '')); }
  function stripRefsTail(t) {   // "Faith that works (James 2:17)" -> { h, refs }
    var s = String(t).trim(), refs = [];
    var m = s.match(/[\(\[]([^()\[\]]+)[\)\]]\s*[.:;,]?\s*$/);
    if (m && isRefs(m[1])) { refs = refsIn(m[1]); s = s.slice(0, m.index).trim(); }
    else { var cut = s.match(/^(.*?)\s+[-–—:|]\s+(.{3,120}?)\s*\.?\s*$/); if (cut && isRefs(cut[2])) { refs = refsIn(cut[2]); s = cut[1].trim(); } }
    return { h: s.replace(/[\s,;:–—-]+$/, ''), refs: refs };
  }

  // ---------------------------------------------------------------- PDF -> lines
  async function sermonPdfLines(pdfjsLib, data) {
    var doc = await pdfjsLib.getDocument({ data: data, isEvalSupported: false }).promise, out = [], sizes = {};
    for (var p = 1; p <= Math.min(doc.numPages, 40); p++) {
      var page = await doc.getPage(p), tc = await page.getTextContent(), vp = page.getViewport({ scale: 1 }), styles = tc.styles || {}, rows = [], fnames = {};
      try { await page.getOperatorList(); Object.keys(styles).forEach(function (fn) { try { var fo = page.commonObjs.get(fn); fnames[fn] = ((fo && (fo.name || fo.loadedName)) || '') + (fo && (fo.bold || fo.black) ? ' Bold' : ''); } catch (e) {} }); } catch (e) {}
      tc.items.forEach(function (it) {
        if (!it.str || !it.transform) return;
        var x = it.transform[4], y = it.transform[5], h = Math.abs(it.transform[3]) || Math.abs(it.transform[0]) || it.height || 10;
        var font = (styles[it.fontName] && styles[it.fontName].fontFamily || '') + ' ' + (fnames[it.fontName] || it.fontName || '');
        var row = null; for (var i = 0; i < rows.length; i++) if (Math.abs(rows[i].y - y) < h * 0.45 && Math.max(rows[i].h, h) / Math.min(rows[i].h, h) < 1.4) { row = rows[i]; break; }
        if (!row) { row = { y: y, h: h, parts: [] }; rows.push(row); }
        row.parts.push({ x: x, w: it.width || 0, t: it.str, h: h, bold: /bold|black|heavy|semibold|demi|-bd|,b\b/i.test(font) });
      });
      rows.sort(function (a, b) { return b.y - a.y; });
      var lastY = null;
      rows.forEach(function (r) {
        r.parts.sort(function (a, b) { return a.x - b.x; });
        var t = '', end = null, hs = 0, chars = 0, boldChars = 0;
        r.parts.forEach(function (q) { if (end !== null && q.x - end > q.h * 0.18 && !/\s$/.test(t) && !/^\s/.test(q.t)) t += ' '; t += q.t; end = q.x + q.w; var n = q.t.trim().length; hs += q.h * n; chars += n; if (q.bold) boldChars += n; });
        t = clean(t); if (!t) return;
        var size = chars ? hs / chars : 10;
        out.push({ t: t, size: Math.round(size * 10) / 10, bold: chars > 0 && boldChars / chars > 0.6, gap: lastY === null ? 99 : (lastY - r.y) / size, x: r.parts[0].x, xe: end || 0, page: p, w: vp.width });
        sizes[Math.round(size)] = (sizes[Math.round(size)] || 0) + t.length; lastY = r.y;
      });
    }
    // repeated page headers / footers and page numbers are dropped
    var seen = {}; out.forEach(function (l) { var k = l.t.toLowerCase().replace(/\d+/g, '#'); seen[k] = (seen[k] || 0) + 1; });
    var pages = out.length ? out[out.length - 1].page : 1;
    var rep = Object.keys(seen).filter(function (k) { return seen[k] >= 2 && k.length < 60 && k.length > 6; });
    out.forEach(function (l) { rep.forEach(function (k) { var low = l.t.toLowerCase().replace(/\d+/g, '#'); if (low.length > k.length + 8 && low.indexOf(k) === 0) l.t = l.t.slice(k.length).trim(); }); });
    out = out.filter(function (l) { var k = l.t.toLowerCase().replace(/\d+/g, '#'); return !(/^(page\s*)?#(\s*(of|\/)\s*#)?$/.test(k)) && !/^[^\w]*\d{1,3}[^\w]*$/.test(l.t) && !(pages >= 3 && seen[k] >= Math.max(3, pages * 0.6) && l.t.length < 90); });
    return out;
  }

  // ---------------------------------------------------------------- the parts of a sermon
  var SECTIONS = [
    ['intro', /^(?:the\s+)?(?:introduction|intro|preamble|background|opening(?:\s+remarks)?)\b/i],
    ['apply', /^(?:practical\s+)?(?:applications?|lessons?(?:\s+for\s+us)?|key\s+lessons?|take\s*-?aways?|action\s+points?|what\s+(?:this\s+means|to\s+do)|how\s+to\s+apply)\b/i],
    ['conclusion', /^(?:in\s+)?(?:conclusion|summary|closing(?:\s+remarks)?|final\s+words?|to\s+conclude)\b/i],
    ['prayers', /^(?:prayer\s*points?|prayers?|let\s+us\s+pray|prayer\s+session)\b/i],
    ['declaration', /^(?:declarations?|confessions?|prophetic\s+declarations?|let\s+us\s+declare|declare)\b/i],
    ['altar', /^(?:altar\s+call|salvation\s+call|call\s+to\s+salvation|invitation|sinner'?s\s+prayer)\b/i],
    ['verses', /^(?:other\s+|additional\s+|supporting\s+|related\s+|further\s+)(?:scriptures?|references|bible\s+(?:texts|references|readings))\b/i],
    ['outline', /^(?:outline(?:\s*(?:&|and)\s*timing)?|sermon\s+outline|(?:sermon\s+)?at\s+a\s+glance|contents|table\s+of\s+contents)$/i],
    ['texts', /^(?:main|key|bible|sermon|anchor)\s+(?:texts?|scriptures?)$|^(?:texts|scriptures)$/i],
    ['benediction', /^(?:benediction|the\s+grace|closing\s+prayer|dismissal)$/i],
    ['body', /^(?:main\s+points?|the\s+points?|sermon\s+(?:body|points)|message|body\s+of\s+(?:the\s+)?(?:sermon|message)|exposition)\b/i]
  ];
  var LABELS = [
    ['title', /^(?:sermon\s+|message\s+)?(?:title|topic|theme|subject)\s*[:\-–—]\s*(.*)$/i],
    ['subtitle', /^(?:sub[\s-]?title|sub[\s-]?topic|sub[\s-]?theme)\s*[:\-–—]\s*(.*)$/i],
    ['series', /^(?:sermon\s+)?series\s*[:\-–—]\s*(.*)$/i],
    ['preacher', /^(?:preacher|minister(?:ing)?|speaker|preached\s+by|ministered\s+by|delivered\s+by|by)\s*[:\-–—]?\s*((?:(?:pastor|pst|rev|reverend|apostle|evangelist|bishop|deacon(?:ess)?|elder|minister|prophet(?:ess)?|dr|mr|mrs|miss|bro(?:ther)?|sis(?:ter)?)\.?\s+)?[A-Z][\w.'-]*(?:\s+[A-Z][\w.'-]*){0,5})\s*$/],
    ['preacher', /^(?:preacher|minister(?:ing)?|speaker|preached\s+by|ministered\s+by)\s*[:\-–—]\s*(.*)$/i],
    ['date', /^(?:date|day)\s*[:\-–—]\s*(.*)$/i],
    ['service', /^(?:service|programme|program|occasion)\s*[:\-–—]\s*(.*)$/i],
    ['memory', /^(?:memory|golden|key)\s+(?:verse|text)\s*[:\-–—]?\s*(.*)$/i],
    ['text', /^(?:main\s+|key\s+|anchor\s+|sermon\s+|bible\s+|opening\s+)?(?:texts?|scriptures?|readings?|references?|bible\s+readings?)\s*[:\-–—]\s*(.*)$/i],
    ['verses', /^(?:supporting|other|additional|related|further)\s+(?:texts?|scriptures?|references?|readings?)\s*[:\-–—]\s*(.*)$/i],
    ['bigidea', /^(?:big\s+idea|key\s+thought|central\s+(?:idea|truth)|summary)\s*[:\-–—]\s*(.*)$/i]
  ];
  var MAIN_NUM = /^(?:(?:main\s+)?point\s*(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|[ivx]{1,4})\b\s*[:.)\-–—]?\s*|(?:(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)(?:ly)?(?:\s+point)?\s*[:.,\-–—]\s*))(.*)$/i;
  var NUM = /^(\d{1,2})\s*[.):]\s+(.+)$/, ROMAN = /^([IVX]{1,5})\s*[.):]\s+(.+)$/, LETTER = /^\(?([a-hj-z])\s*[.)]\s+(.+)$/i, LROMAN = /^\(?(i{1,3}|iv|v|vi{1,3}|ix|x)\s*[.)]\s+(.+)$/, BULLET = /^(?:•|[-–—*>]|o)\s+(.+)$/;
  function heading(l, body) { return !!(l && (l.bold || l.size >= body * 1.12 || (/^[^a-z]*[A-Z][^a-z]*$/.test(l.t) && l.t.length > 3))); }
  function capsFix(t) { return /[a-z]/.test(t) || t.length < 4 ? t : t.toLowerCase().replace(/(^|[\s(“"'-])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); }).replace(/\b(Of|The|And|In|On|To|A|An|For|By|With|At|From|As|Is|Be)\b/g, function (w, x, i) { return i ? w.toLowerCase() : w; }).replace(/\b(God|Lord|Jesus|Christ|Holy|Spirit)\b/gi, function (w) { return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase(); }); }
  var MONTHS = 'january february march april may june july august september october november december'.split(' ');
  function toDate(t) {
    var s = String(t || '').toLowerCase(), m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/), y, mo, d;
    if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    else if ((m = s.match(/(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/))) { d = +m[1]; mo = +m[2]; y = +m[3]; if (y < 100) y += 2000; }
    else if ((m = s.match(/(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?([a-z]{3,9})[,\s]+(\d{4})/))) { d = +m[1]; mo = MONTHS.findIndex(function (n) { return n.indexOf(m[2].slice(0, 3)) === 0; }) + 1; y = +m[3]; }
    else if ((m = s.match(/([a-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/))) { mo = MONTHS.findIndex(function (n) { return n.indexOf(m[1].slice(0, 3)) === 0; }) + 1; d = +m[2]; y = +m[3]; }
    if (!y || !mo || mo < 1 || mo > 12 || !d || d > 31) return '';
    return y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  }

  var PERSON = /^(?:by\s+)?(?:pastor|pst\.?|rev\.?|reverend|apostle|evangelist|bishop|prophet(?:ess)?|dr\.?|deacon(?:ess)?|elder)\s+[A-Z]/i;
  var DROP = /^(?:[·•\-–—\s]*)(?:full\s+sermon|preacher'?s\s+(?:notes|edition)(?:\s*[·|-].*)?|notes|sermon\s+journal|preacher'?s\s+copy)$|^[·•◆\s]+$/i;
  function sermonParse(input) {
    var cover = null;
    var lines = typeof input === 'string'
      ? (function () { var gap = 1, o = []; String(input).split(/\r?\n/).forEach(function (r) { var t = clean(r.replace(/^#{1,6}\s*/, '').replace(/\*\*/g, '')); if (!t) { gap = 2; return; } o.push({ t: t, size: 10, bold: /^#{1,6}\s/.test(r) || /^\*\*.+\*\*$/.test(r.trim()), gap: gap }); gap = 1; }); return o; })()
      : (input || []).map(function (l) { return { t: clean(l.t), size: l.size || 10, bold: !!l.bold, gap: l.gap == null ? 1 : l.gap, x: l.x, xe: l.xe, page: l.page }; }).filter(function (l) { return l.t; });
    if (typeof input !== 'string') {
      var t0 = {}; lines.forEach(function (l) { var k = Math.round(l.size * 2) / 2; t0[k] = (t0[k] || 0) + l.t.length; });
      var body0 = +Object.keys(t0).sort(function (a, b) { return t0[b] - t0[a]; })[0] || 10;
      var maxXe = lines.reduce(function (a, l) { return Math.max(a, l.xe || 0); }, 0), joined = [];
      (input || []).forEach(function (l) { var t = clean(l.t); if (!t) return; var prev = joined[joined.length - 1];
        var open = prev && (prev.t.split('(').length > prev.t.split(')').length);
        var sameSize = prev && Math.abs((l.size || 10) - (prev.size || 10)) < 0.7;
        var inQuote = prev && /^["“]/.test(prev.t) && !/["”][^"”]{0,40}$/.test(prev.t.slice(1));
        var bigHead = prev && sameSize && l.size >= body0 * 1.5 && l.gap < 1.7;   // a heading set on two lines
        if (prev && l.page === prev.page && sameSize && (bigHead || inQuote && l.gap < 1.75 || (l.gap < 1.75 && !!l.bold === !!prev.bold &&
            (open || (maxXe && prev.xe > maxXe * 0.8)) && !/^(?:\(?[a-z0-9]{1,3}[.)]|•|[-–—*]\s|point\b)/i.test(t)))) { prev.t += (/[-–—]$/.test(prev.t) && !bigHead ? '' : ' ') + t; prev.xe = l.xe; }
        else joined.push({ t: t, size: l.size || 10, bold: !!l.bold, gap: l.gap == null ? 1 : l.gap, xe: l.xe, x: l.x, page: l.page }); });
      lines = joined;
      // a cover page (designed sermon booklets): its big words are the title, the name on it is the preacher
      var pages = lines.length ? lines[lines.length - 1].page : 1, p1 = lines.filter(function (l) { return l.page === 1; });
      var p1max = p1.reduce(function (a, l) { return Math.max(a, l.size); }, 0);
      if (pages >= 3 && p1.length && p1.length <= 16 && p1max >= body0 * 2.4) {
        cover = { title: p1.filter(function (l) { return l.size >= p1max * 0.7; }).map(function (l) { return l.t; }).join(' ').replace(/\s+/g, ' ').trim(), preacher: '' };
        p1.forEach(function (l) { if (!cover.preacher && PERSON.test(l.t) && l.t.length < 60) cover.preacher = l.t; });
        lines = lines.filter(function (l) { return l.page !== 1; });
      }
      var xs = {}; lines.forEach(function (l) { if (l.x != null) { var k = Math.round(l.x / 4) * 4; xs[k] = (xs[k] || 0) + l.t.length; } });
      var left = +Object.keys(xs).sort(function (a, b) { return xs[b] - xs[a]; })[0];
      if (!isNaN(left)) lines.forEach(function (l) { if (l.x != null && l.x > left + 9 && l.x < left + 60) l.indent = true; });   // list items whose bullets are drawn, not typed
    }
    var tally = {}; lines.forEach(function (l) { var k = Math.round(l.size * 2) / 2; tally[k] = (tally[k] || 0) + l.t.length; });
    var body = +Object.keys(tally).sort(function (a, b) { return tally[b] - tally[a]; })[0] || 10;
    var S = { title: '', subtitle: '', series: '', preacher: '', role: '', date: '', service: '', text: '', version: '', intro: '', points: [], apply: [], conclusion: '', prayers: [], declaration: '', altar: '', memory: '', memoryText: '', verses: [] };
    var sec = 'top', pt = null, sub = null, mainKind = '', lastList = null, autoTitle = false, ptSize = 0, pendingMain = false, pendingTitle = false, outline = [], bene = '';
    if (cover) { if (cover.title) { S.title = capsFix(cover.title); autoTitle = true; } if (cover.preacher) S.preacher = cover.preacher.replace(/^by\s+/i, ''); }
    function isBul(l) { return !!l && (BULLET.test(l.t) || (l.indent && Math.abs(l.size - body) < 1 && !l.bold && !/^["“]/.test(l.t))); }
    function groupLong(k) {   // a list of stories stays explanation; a list of short lines becomes sub-points
      var a = k; while (a > 0 && isBul(lines[a - 1])) a--; var z = k; while (z < lines.length - 1 && isBul(lines[z + 1])) z++;
      for (var q = a; q <= z; q++) if (lines[q].t.length > 180) return true; return false;
    }
    function addRefs(o, rs) { var have = String(o.refs || '').split(/;\s*/).filter(Boolean); rs.forEach(function (r) { if (have.indexOf(r) < 0) have.push(r); }); o.refs = have.join('; '); }
    var CHURCH = /\b(ministry|ministries|church|chapel|assembly|cathedral|fellowship|tabernacle|parish|sermon\s+notes?|bible\s+study\s+outline)\b/i;
    var big = lines.slice(0, 12).reduce(function (a, l) { return !a || l.size > a.size ? l : a; }, null);

    function addText(target, t, l) {   // join wrapped lines into paragraphs
      var newPara = l && l.gap > 1.7;
      if (target.o[target.k]) target.o[target.k] += (newPara ? '\n\n' : (/[-–]$/.test(target.o[target.k]) ? '' : ' ')) + t; else target.o[target.k] = t;
    }
    function listAdd(arr, t, isItem) { if (!isItem && arr.length) arr[arr.length - 1] += ' ' + t; else arr.push(t); }
    function newPoint(h) { var a = stripRefsTail(h); pt = { h: capsFix(a.h), refs: a.refs.join('; '), body: '', illus: '', subTitle: '', subs: [] }; S.points.push(pt); sub = null; sec = 'body'; }
    function newSub(h) { if (!pt) { newPoint(h); return; } var a = stripRefsTail(h); sub = { h: capsFix(a.h), refs: a.refs.join('; '), body: '' }; pt.subs.push(sub); }
    function marker(t) {
      var m;
      if ((m = t.match(MAIN_NUM))) return { kind: 'word', rest: m[3] || '' };
      if ((m = t.match(ROMAN))) return { kind: 'roman', rest: m[2] };
      if ((m = t.match(NUM))) return { kind: 'num', n: +m[1], rest: m[2] };
      if ((m = t.match(LROMAN))) return { kind: 'lroman', rest: m[2] };
      if ((m = t.match(LETTER))) return { kind: 'letter', rest: m[2] };
      if ((m = t.match(BULLET))) return { kind: 'bullet', rest: m[1] };
      return null;
    }

    for (var i = 0; i < lines.length; i++) {
      var l = lines[i], t = l.t, low = t.toLowerCase(), m, hd = heading(l, body);
      if (DROP.test(t) || /^estimated\s+(?:length|time)\b/i.test(t)) continue;
      if (sec === 'end') continue;
      // small capital labels above headings: "POINT ONE", "INTRODUCTION", "SERMON AT A GLANCE"
      var eyebrow = l.size <= body * 0.85 && /[A-Z]/.test(t) && t === t.toUpperCase() && t.length <= 40 && !isRefs(t);
      if (eyebrow) {
        var em = t.match(MAIN_NUM);
        if (em && !(em[3] || '').trim()) { pendingMain = true; continue; }
        if (/at\s+a\s+glance|^the\s+message$|^sermon$/i.test(t)) { pendingTitle = true; continue; }
        var eb = null; for (var e2 = 0; e2 < SECTIONS.length && !eb; e2++) if (SECTIONS[e2][1].test(t.replace(/[:.]+$/, ''))) eb = SECTIONS[e2][0];
        if (eb) { sec = eb === 'body' ? 'body' : eb; if (eb !== 'body') { pt = null; sub = null; } continue; }
        continue;   // other small labels (the ministry's name, "DECLARATION" boxes are handled below)
      }
      if (pendingMain && l.size >= body * 1.4) { pendingMain = false; newPoint(t); ptSize = l.size; mainKind = mainKind || 'label'; continue; }
      if (pendingTitle && l.size >= body * 1.4) { pendingTitle = false; S.title = capsFix(t); autoTitle = false; continue; }
      // a scripture quoted in full, with its reference on the next line
      if (/^["“]/.test(t) && t.length > 20) {
        var qref = lines[i + 1] && isRefs(lines[i + 1].t) ? refsIn(lines[i + 1].t) : [];
        if (qref.length) i++;
        var qt = t + (qref.length ? ' (' + qref.join('; ') + ')' : '');
        if (sec === 'texts' || (sec === 'top' && qref.length)) { qref.forEach(function (r) { if (!S.text) S.text = r; else if (S.verses.indexOf(r) < 0 && r !== S.text) S.verses.push(r); }); continue; }
        if (sec === 'benediction') { bene = qt; sec = 'end'; continue; }
        if (sec === 'body' && (sub || pt)) { addRefs(sub || pt, qref); addText({ o: sub || pt, k: 'body' }, qt, { gap: 2 }); continue; }
        if (sec === 'intro' || sec === 'conclusion' || sec === 'altar' || sec === 'declaration') { addText({ o: S, k: sec }, qt, { gap: 2 }); continue; }
        if (sec === 'prayers') { S.prayers.push(qt); continue; }
        if (!pt && (sec === 'top' || sec === 'outline')) continue;
      }
      if (sec === 'outline') { var om = marker(t); if (om && (om.kind === 'num' || om.kind === 'roman')) outline.push(om.rest); continue; }
      if (sec === 'benediction') { bene = (bene ? bene + ' ' : '') + t; continue; }
      // labelled lines: "Title: ...", "Text: ...", "Preacher: ..."
      var lab = null; for (var k = 0; k < LABELS.length && !lab; k++) { m = t.match(LABELS[k][1]); if (m) lab = [LABELS[k][0], (m[1] || '').trim()]; }
      if (lab && (lab[0] === 'verses' || lab[0] === 'bigidea') && pt) lab = null;
      if (lab && (sec === 'top' || sec === 'texts' || lab[0] === 'memory' || (lab[0] === 'text' && !pt) || t.length < 140) && !(lab[0] === 'preacher' && pt)) {
        var f = lab[0], v = lab[1];
        if (!v && lines[i + 1] && !marker(lines[i + 1].t)) { v = lines[i + 1].t; i++; }
        if (f === 'title') { if (!S.title || autoTitle) { S.title = capsFix(v.replace(/^["']|["']$/g, '')); autoTitle = false; } else if (!S.subtitle) S.subtitle = capsFix(v); }
        else if (f === 'text') { var rs = refsIn(v); if (rs.length) { var vm = v.match(/\b(KJV|NKJV|NIV|AMP|NLT|ESV|MSG|GNT|NASB|RSV|YOR)\b/); if (vm && !S.version) S.version = vm[1]; if (!S.text) S.text = rs.shift(); rs.forEach(function (r) { if (S.verses.indexOf(r) < 0) S.verses.push(r); }); } }
        else if (f === 'memory') { var mr = refsIn(v); if (mr.length) { S.memory = mr[0]; var rest = v.replace(REF_ANY, '').replace(/^[\s\-–—:,()]+|[\s\-–—:,()]+$/g, ''); if (rest.length > 12) S.memoryText = rest.replace(/^["']|["']$/g, ''); else if (lines[i + 1] && /^["'“]/.test(lines[i + 1].t)) { S.memoryText = lines[i + 1].t.replace(/^["'“]|["'”]$/g, ''); i++; } } }
        else if (f === 'date') S.date = toDate(v) || S.date;
        else if (f === 'verses') refsIn(v).forEach(function (r) { if (S.verses.indexOf(r) < 0 && r !== S.text) S.verses.push(r); });
        else if (f === 'bigidea') S.bigIdea = v;
        else if (f === 'preacher') { var pm = v.match(/^(.*?)(?:\s*[,(–—-]\s*(.+?)\)?)?$/); S.preacher = (pm ? pm[1] : v).trim().slice(0, 80); if (pm && pm[2] && pm[2].length < 60) S.role = pm[2]; }
        else S[f] = v;
        continue;
      }
      // section headings: "Introduction", "Conclusion", "Prayer points", "Application"...
      var colon = t.indexOf(':'), bare = (colon > 2 && colon < 34 ? t.slice(0, colon) : t).replace(/[:.\-–—]+$/, '').replace(/^\d{1,2}\s*[.)]\s*/, '').trim(), sh = null;
      if (bare.length <= 48) for (var s2 = 0; s2 < SECTIONS.length && !sh; s2++) if (SECTIONS[s2][1].test(bare)) sh = SECTIONS[s2][0];
      if (sh && pt && ptSize && l.size < ptSize * 0.9) sh = null;   // e.g. "Practical application:" or "Prayer:" inside a point
      if (sh && (hd || /:/.test(t) || bare.length <= 28)) {
        sec = sh === 'body' ? 'body' : sh; if (sh !== 'body') { pt = null; sub = null; }
        var after = t.replace(/^[^:]*:\s*/, ''); if (after !== t && after.length > 3) { i--; lines[i + 1] = { t: after, size: l.size, bold: false, gap: 1 }; }
        lastList = null; continue;
      }
      // the title: the biggest words at the top when nothing says "Title:"
      if (sec === 'top' && CHURCH.test(t) && t.length < 90 && !refsIn(t).length) continue;   // the church name or a page header, not the title
      if (sec === 'top' && !S.title && (l === big && l.size > body * 1.15 || (hd && t.length < 90 && !marker(t) && !refsIn(t).length))) { S.title = capsFix(t.replace(/^["']|["']$/g, '')); autoTitle = true; continue; }
      if (sec === 'top' && S.title && !S.subtitle && hd && t.length < 110 && !marker(t) && !isRefs(t) && i < 6) { S.subtitle = capsFix(t); continue; }
      if (sec === 'top' && PERSON.test(t) && t.length < 70 && !S.preacher) { S.preacher = t.replace(/^by\s+/i, ''); continue; }
      if (sec === 'top' && !S.date && toDate(t) && t.length < 50) { S.date = toDate(t); continue; }
      if (sec === 'top' && isRefs(t)) { var tr = refsIn(t); if (!S.text) S.text = tr.shift(); tr.forEach(function (r) { S.verses.push(r); }); continue; }

      var mk = marker(t) || (l.indent && !l.bold && Math.abs(l.size - body) < 1 && sec !== 'top' && sec !== 'intro' ? { kind: 'bullet', rest: t } : null);
      if ((sec === 'top' || sec === 'intro') && mk && (mk.kind === 'word' || ((mk.kind === 'num' || mk.kind === 'roman') && (hd || mk.rest.length < 90) && (!mk.n || mk.n === 1 || S.points.length)))) sec = 'body';
      // lists: application, prayer points, other scriptures
      if (sec === 'apply' || sec === 'prayers') { var arr = sec === 'apply' ? S.apply : S.prayers; listAdd(arr, mk ? mk.rest : t, !!mk || (l.gap > 1.7) || !arr.length); continue; }
      if (sec === 'verses') { refsIn(t).forEach(function (r) { S.verses.push(r); }); continue; }
      if (sec === 'intro' || sec === 'conclusion' || sec === 'declaration' || sec === 'altar') { addText({ o: S, k: sec }, mk ? (mk.kind === 'bullet' ? '• ' : '') + (mk.kind === 'bullet' ? mk.rest : t) : t, l); continue; }

      // the points
      var isMain = false, isSub = false;
      if (mk) {
        if (mk.kind === 'word') isMain = true;
        else if (!mainKind && (mk.kind === 'num' || mk.kind === 'roman') && (hd || sec === 'body' || sec === 'top' || mk.rest.length < 110)) { isMain = true; mainKind = mk.kind; }
        else if (mk.kind === mainKind && (hd || !pt || (mainKind === 'roman') || (mk.n === S.points.length + 1 && (hd || mk.rest.length < 90) && !(pt && pt.subKind === 'num' && mk.n <= pt.subs.length + 1 && !hd)))) isMain = true;
        else if (pt && mk.kind !== 'bullet') isSub = true;
        else if (pt && mk.kind === 'bullet' && groupLong(i) && (!sub || pt.subKind === 'bullet')) { if (pt.subKind === 'bullet') sub = null; addText({ o: pt, k: 'body' }, '• ' + mk.rest, { gap: 2 }); continue; }
        else if (pt && mk.kind === 'bullet' && (!sub || pt.subKind === 'bullet')) isSub = true;
        else if (pt && mk.kind === 'bullet') { addText({ o: sub, k: 'body' }, '• ' + mk.rest, { gap: 2 }); continue; }
      } else if (hd && (sec === 'body' || sec === 'top') && t.length < 110 && !isRefs(t) && !/[.;]["”']?$/.test(t) && !(l.size < body * 1.25 && !l.bold && t !== t.toUpperCase())) {
        if (pt && S.points.some(function (q) { return q.h; }) && mainKind) isSub = true;     // an unnumbered heading inside a numbered point
        else if (!mainKind) isMain = true;
        else isSub = true;
      }
      if (sec === 'top' && !isMain && !isSub && !mk && !S.intro && t.length > 60) { sec = 'intro'; addText({ o: S, k: 'intro' }, t, l); continue; }
      if (isMain) { newPoint(mk ? (mk.kind === 'word' ? (mk.rest || t) : mk.rest) : t); continue; }
      if (isSub) { newSub(mk ? mk.rest : t); if (pt && !pt.subKind) pt.subKind = mk ? mk.kind : 'head'; continue; }
      if (sec === 'top') { if (t.length > 60) { sec = 'intro'; addText({ o: S, k: 'intro' }, t, l); } continue; }
      if (sub && pt && pt.subKind === 'bullet' && !l.indent && l.gap > 1.7) sub = null;   // after a bullet list, the explanation belongs to the point again
      var tgt = sub || pt; if (!tgt) { addText({ o: S, k: 'intro' }, t, l); continue; }
      if (isRefs(t) && !tgt.body) { var rr = refsIn(t).join('; '); tgt.refs = tgt.refs ? tgt.refs + '; ' + rr : rr; continue; }
      var il = t.match(/^(?:illustration|story|example)\s*[:\-–—]\s*(.*)$/i);
      if (il && pt) { pt.illus = (pt.illus ? pt.illus + '\n\n' : '') + il[1]; continue; }
      addText({ o: tgt, k: 'body' }, t, l);
    }
    // tidy up
    if (!S.points.length && outline.length) outline.forEach(function (h) { newPoint(h); });
    if (bene) S.conclusion = (S.conclusion ? S.conclusion + '\n\n' : '') + 'Benediction: ' + bene;
    if (S.bigIdea) { if (!S.subtitle && S.bigIdea.length <= 160) S.subtitle = S.bigIdea; else S.intro = 'Big idea: ' + S.bigIdea + (S.intro ? '\n\n' + S.intro : ''); }
    delete S.bigIdea;
    if (!S.text && S.points.length && S.points[0].refs) S.text = S.points[0].refs.split(';')[0].trim();
    S.points = S.points.slice(0, 15).map(function (q) { delete q.subKind; q.subs = q.subs.slice(0, 15); return q; });
    S.apply = S.apply.join('\n'); S.prayers = S.prayers.join('\n'); S.verses = S.verses.filter(function (r, k, a) { return a.indexOf(r) === k && r !== S.text; }).join('\n');
    ['intro', 'conclusion', 'declaration', 'altar'].forEach(function (k) { S[k] = String(S[k] || '').trim(); });
    S.counts = { points: S.points.length, subs: S.points.reduce(function (a, q) { return a + q.subs.length; }, 0) };
    return S;
  }

  root.sermonParse = sermonParse; root.sermonPdfLines = sermonPdfLines; root.sermonRefs = refsIn;
  if (typeof module !== 'undefined' && module.exports) module.exports = { sermonParse: sermonParse, sermonPdfLines: sermonPdfLines, sermonRefs: refsIn };
})(typeof window !== 'undefined' ? window : globalThis);
// for the website (ES module)
export const sermonParse = globalThis.sermonParse;
export const sermonPdfLines = globalThis.sermonPdfLines;
