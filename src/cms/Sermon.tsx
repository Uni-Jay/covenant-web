import { useEffect, useMemo, useRef, useState } from 'react';
import { FaCheckCircle } from 'react-icons/fa';
import { cms, errText } from './lib';
import { sermonParse, sermonPdfLines } from './sermonParse';
import { Btn, inp } from './ui';

/**
 * The pastor's sermon page: hocfam.org/sermon?k=…  (no sign-in; the link carries a private code).
 * Church Studio collects what is sent: the title caption, slides for each point, every scripture ready,
 * and the sermon notes for WhatsApp, PDF and the website.
 */
type Sub = { h: string; refs: string; body: string };
type Point = { h: string; refs: string; body: string; illus: string; subTitle: string; subs: Sub[]; showIllus?: boolean };
type Form = {
  title: string; subtitle: string; series: string; service: string; preacher: string; role: string; text: string; version: string; date: string;
  intro: string; apply: string; conclusion: string; prayers: string; declaration: string; altar: string; memory: string; memoryText: string; verses: string; note: string;
  points: Point[];
};
const DRAFT = 'hocfamSermonDraft', ME = 'hocfamSermonMe';
type Mine = { id: number; collected: boolean; at: string; data: any; pdfName?: string };
const VERSIONS = ['KJV', 'NKJV', 'AMP', 'NIV', 'NLT', 'ESV', 'MSG', 'GNT', 'YOR'];
const blankPoint = (): Point => ({ h: '', refs: '', body: '', illus: '', subTitle: '', subs: [] });
function nextSunday() { const d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7)); return d.toISOString().slice(0, 10); }
function empty(): Form {
  return { title: '', subtitle: '', series: '', service: 'Sunday Worship Service', preacher: '', role: '', text: '', version: 'KJV', date: nextSunday(),
    intro: '', apply: '', conclusion: '', prayers: '', declaration: '', altar: '', memory: '', memoryText: '', verses: '', note: '', points: [blankPoint(), blankPoint(), blankPoint()] };
}

const label = 'mb-1.5 block text-sm font-semibold text-gray-800';
const hint = 'ml-1 font-normal text-gray-500';
const area = inp + ' min-h-[96px] leading-relaxed';

function Section({ n, title, note, children }: { n: number; title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-[#e7e1d6] bg-white p-5 shadow-sm md:p-6">
      <div className="mb-4 flex items-baseline gap-3">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-50 text-xs font-bold text-primary-800">{n}</span>
        <div>
          <h2 className="font-heading text-xl font-bold text-gray-900">{title}</h2>
          {note && <p className="mt-0.5 text-sm text-gray-500">{note}</p>}
        </div>
      </div>
      <div className="space-y-4">{children}</div>
    </section>
  );
}
function F({ l, h, children }: { l: string; h?: string; children: React.ReactNode }) {
  return <label className="block"><span className={label}>{l}{h && <span className={hint}>{h}</span>}</span>{children}</label>;
}

export default function Sermon() {
  const k = useMemo(() => new URLSearchParams(window.location.search).get('k') || '', []);
  const [ok, setOk] = useState<null | boolean>(null);
  const [x, setX] = useState<Form>(() => { try { const d = JSON.parse(localStorage.getItem(DRAFT) || 'null'); if (d && d.points) return { ...empty(), ...d }; } catch (e) { /* new */ } return empty(); });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ t: string; bad?: boolean } | null>(null);
  const [sent, setSent] = useState(false);
  const [mode, setMode] = useState<'new' | 'mine'>('new');
  const [me, setMe] = useState<{ phone: string; pin: string }>(() => { try { return JSON.parse(localStorage.getItem(ME) || 'null') || { phone: '', pin: '' }; } catch (e) { return { phone: '', pin: '' }; } });
  const [editId, setEditId] = useState<number>(() => { try { return Number(localStorage.getItem(DRAFT + 'Id')) || 0; } catch (e) { return 0; } });
  const [mine, setMine] = useState<Mine[] | null>(null);
  const [mineErr, setMineErr] = useState('');
  const [mineBusy, setMineBusy] = useState(false);
  const first = useRef(true);
  const [pdf, setPdf] = useState<{ name: string; data: string; size: number } | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfNote, setPdfNote] = useState<{ t: string; bad?: boolean } | null>(null);
  const [pdfRemove, setPdfRemove] = useState(false);
  const [hadPdf, setHadPdf] = useState('');
  const pdfInput = useRef<HTMLInputElement>(null);
  // The preacher's own PDF: the words are read on this phone and fill the form; the PDF itself also goes to the media team
  const readPdf = async (f: File) => {
    setPdfNote(null);
    if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') { setPdfNote({ t: 'Please choose a PDF file.', bad: true }); return; }
    setPdfBusy(true);
    try {
      const buf = new Uint8Array(await f.arrayBuffer());
      const lib: any = await import('pdfjs-dist');
      const worker: any = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
      lib.GlobalWorkerOptions.workerSrc = worker.default;
      let lines: any[] = [];
      try { lines = await sermonPdfLines(lib, buf.slice()); } catch (e) { lines = []; }
      const words = lines.reduce((a, l) => a + String(l.t || '').length, 0);
      const data = f.size <= 6 * 1024 * 1024 ? await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).replace(/^data:[^;]*;/, 'data:application/pdf;')); r.onerror = rej; r.readAsDataURL(f); }) : '';
      if (data) { setPdf({ name: f.name, data, size: f.size }); setPdfRemove(false); }
      if (words < 40) { setPdfNote({ t: data ? 'This PDF is a scan (a picture of the pages), so its words cannot be read here. It will still go to the media team with your sermon. Please type at least the title below.' : 'This PDF is a scan and bigger than 6 MB, so it cannot be sent. Please type the sermon below.', bad: !data }); return; }
      const sp: any = sermonParse(lines);
      const has = x.title.trim() || x.intro.trim() || x.points.some((p) => p.h.trim() || p.body.trim());
      if (has && !window.confirm('Fill the form from “' + f.name + '”? What you have typed here will be replaced.')) { setPdfNote({ t: data ? 'The PDF is attached. The form was left as you typed it.' : 'The form was left as you typed it.' }); return; }
      setX((o) => ({ ...o,
        title: sp.title || o.title || f.name.replace(/\.pdf$/i, ''), subtitle: sp.subtitle || '', series: sp.series || o.series, preacher: sp.preacher || o.preacher, role: sp.role || o.role,
        date: sp.date || o.date, service: sp.service || o.service, text: sp.text || '', version: VERSIONS.indexOf(sp.version) >= 0 ? sp.version : o.version,
        intro: sp.intro || '', apply: sp.apply || '', conclusion: sp.conclusion || '', prayers: sp.prayers || '', declaration: sp.declaration || '', altar: sp.altar || '',
        memory: sp.memory || '', memoryText: sp.memoryText || '', verses: sp.verses || '',
        points: (sp.points || []).length ? sp.points.map((q: any) => ({ ...blankPoint(), h: q.h || '', refs: q.refs || '', body: q.body || '', illus: q.illus || '', subs: (q.subs || []).map((u: any) => ({ h: u.h || '', refs: u.refs || '', body: u.body || '' })) })) : [blankPoint()] }));
      const n = sp.counts?.points || 0, ns = sp.counts?.subs || 0;
      setPdfNote({ t: 'Filled from “' + f.name + '”: ' + (n ? n + ' point' + (n === 1 ? '' : 's') + (ns ? ' and ' + ns + ' sub-point' + (ns === 1 ? '' : 's') : '') : 'the title and text') + '. Please check each part below before you send.' + (data ? ' Your PDF goes to the media team too.' : ' (The PDF is bigger than 6 MB, so only the typed sermon will be sent.)') });
    } catch (e) { setPdfNote({ t: 'That PDF could not be opened. Please try another copy, or type the sermon below.', bad: true }); }
    finally { setPdfBusy(false); if (pdfInput.current) pdfInput.current.value = ''; }
  };
  useEffect(() => { try { localStorage.setItem(ME, JSON.stringify(me)); } catch (e) { /* full */ } }, [me]);
  useEffect(() => { try { localStorage.setItem(DRAFT + 'Id', String(editId || '')); } catch (e) { /* full */ } }, [editId]);
  const meOk = me.phone.replace(/\D/g, '').length >= 10 && /^\d{4}$/.test(me.pin);
  const loadMine = async () => {
    setMineErr(''); setMine(null);
    if (!meOk) { setMineErr('Type your phone number and your 4-digit PIN.'); return; }
    setMineBusy(true);
    try { const r: any = await cms.post('/public/sermon-prep/mine', { k, ...me }); setMine(r.items || []); }
    catch (e) { setMineErr(errText(e)); } finally { setMineBusy(false); }
  };
  const openMine = (m: Mine) => {
    const d = m.data || {};
    setX({ ...empty(), ...d, apply: (d.apply || []).join('\n'), prayers: (d.prayers || []).join('\n'), verses: (d.verses || []).join('\n'),
      points: (d.points || []).map((p: any) => ({ ...blankPoint(), ...p, subs: p.subs || [] })) });
    setEditId(m.id); setMode('new'); setSent(false); setMsg(null); setPdf(null); setPdfRemove(false); setPdfNote(null); setHadPdf(m.pdfName || ''); window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const startNew = () => { if (!window.confirm('Start a new sermon? What is on this page now is cleared (it stays saved with the media team if you sent it).')) return; setX(empty()); setEditId(0); setSent(false); setMsg(null); window.scrollTo({ top: 0 }); };

  useEffect(() => { document.title = 'Sermon for the screen and notes'; }, []);
  useEffect(() => {
    if (!k) { setOk(false); return; }
    cms.get('/public/sermon-prep/check', { k }).then((r: any) => setOk(!!r.ok)).catch(() => setOk(true));   // offline check: let them type; sending will tell
  }, [k]);
  useEffect(() => {   // kept on this phone as they type
    if (first.current) { first.current = false; return; }
    const t = setTimeout(() => { try { localStorage.setItem(DRAFT, JSON.stringify(x)); } catch (e) { /* full */ } }, 400);
    return () => clearTimeout(t);
  }, [x]);

  const set = (key: keyof Form, v: any) => setX((o) => ({ ...o, [key]: v }));
  const setPt = (i: number, p: Partial<Point>) => setX((o) => ({ ...o, points: o.points.map((q, j) => (j === i ? { ...q, ...p } : q)) }));
  const setSub = (i: number, j: number, s: Partial<Sub>) => setPt(i, { subs: x.points[i].subs.map((q, k2) => (k2 === j ? { ...q, ...s } : q)) });
  const movePt = (i: number) => setX((o) => { if (i < 1) return o; const p = o.points.slice(); [p[i - 1], p[i]] = [p[i], p[i - 1]]; return { ...o, points: p }; });
  const delPt = (i: number) => { const p = x.points[i]; if ((p.h || p.body) && !window.confirm('Remove this point?')) return; setX((o) => ({ ...o, points: o.points.filter((_, j) => j !== i) })); };

  const send = async () => {
    setMsg(null);
    if (!x.title.trim() && !x.points.some((p) => p.h.trim()) && !pdf) { setMsg({ t: 'Type the sermon title first.', bad: true }); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    if (!meOk) { setMsg({ t: 'Type your phone number and a 4-digit PIN at the bottom of the page.', bad: true }); document.getElementById('sign')?.scrollIntoView({ behavior: 'smooth' }); return; }
    setBusy(true);
    try {
      const body = { k, ...me, id: editId || undefined, pdf: pdf ? pdf.data : undefined, pdfName: pdf ? pdf.name : undefined, pdfRemove: pdfRemove || undefined, ...x, points: x.points.map(({ showIllus, ...p }) => ({ ...p, subs: p.subs.filter((s) => s.h.trim() || s.body.trim()) })).filter((p) => p.h.trim() || p.body.trim() || p.subs.length) };
      const r: any = await cms.post('/public/sermon-prep', body);
      if (r && r.id) setEditId(r.id);
      if (pdf) { setHadPdf(pdf.name); setPdf(null); } if (pdfRemove) setHadPdf('');
      setSent(true); window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) { setMsg({ t: errText(e, 'Couldn’t send. Check your internet and try again. Your work is kept on this phone.'), bad: true }); }
    finally { setBusy(false); }
  };

  return (
    <div className="min-h-screen bg-[#f6f3ee] pb-28">
      <header className="relative bg-gradient-to-br from-primary-900 via-primary-800 to-primary-900 px-4 pb-14 pt-8 text-center text-white">
        <img src="/image/logo-trimmed.png" alt="Household Of Covenant And Faith Apostolic Ministry" className="mx-auto mb-3 h-24 w-auto drop-shadow-xl" />
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-secondary-200">Household Of Covenant And Faith Apostolic Ministry</p>
        <h1 className="mt-2 font-heading text-3xl font-extrabold">Sermon for the screen and notes</h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-primary-100">Fill in what you have; only the title is needed. The media team prepares the slides, the scriptures and the sermon notes from it.</p>
        <span className="absolute inset-x-0 bottom-0 h-1 bg-secondary-500" />
      </header>

      <main className="relative z-10 mx-auto -mt-8 max-w-2xl space-y-4 px-4">
        {ok !== false && (
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-white p-1 shadow-xl">
            {(['new', 'mine'] as const).map((m) => (
              <button key={m} type="button" onClick={() => { setMode(m); setSent(false); if (m === 'mine' && meOk && !mine) loadMine(); }}
                className={`rounded-lg py-2.5 text-[15px] font-semibold ${mode === m ? 'bg-primary-800 text-white' : 'text-gray-600'}`}>
                {m === 'new' ? (editId ? 'Edit sermon' : 'New sermon') : 'My sermons'}
              </button>
            ))}
          </div>
        )}
        {ok !== false && mode === 'mine' && (
          <section className="rounded-2xl border border-[#e7e1d6] bg-white p-5 shadow-sm md:p-6">
            <h2 className="font-heading text-xl font-bold">My sermons</h2>
            <p className="mt-1 text-sm text-gray-500">Type the phone number and PIN you used when you sent your sermon. You see only your own sermons.</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-[1.6fr_1fr_auto] sm:items-end">
              <F l="Phone number"><input className={inp} type="tel" value={me.phone} onChange={(e) => setMe({ ...me, phone: e.target.value })} maxLength={20} placeholder="e.g. 0803 123 4567" /></F>
              <F l="PIN"><input className={inp} type="password" inputMode="numeric" value={me.pin} onChange={(e) => setMe({ ...me, pin: e.target.value.replace(/\D/g, '').slice(0, 4) })} placeholder="4 digits" /></F>
              <Btn kind="primary" disabled={mineBusy} onClick={loadMine} className="py-3">{mineBusy ? 'Opening…' : 'Show my sermons'}</Btn>
            </div>
            {mineErr && <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{mineErr}</p>}
            {mine && (
              <div className="mt-5 space-y-3">
                {!mine.length && <p className="text-gray-600">No sermons yet under this phone number. Send one from “New sermon”.</p>}
                {mine.map((m) => (
                  <div key={m.id} className="flex flex-col gap-3 rounded-xl border border-[#e7e1d6] p-4 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                      <b className="block break-words font-heading text-lg leading-snug">{m.data?.title || '(no title)'}</b>
                      <span className="block text-sm text-gray-500">{[m.data?.date ? new Date(m.data.date + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '', m.data?.service].filter(Boolean).join(' · ')}</span>
                      <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${m.collected ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{m.collected ? 'With the media team' : 'Waiting for the media team'}</span>{m.pdfName && <span className="ml-2 mt-1 inline-block rounded-full bg-primary-50 px-2 py-0.5 text-xs font-semibold text-primary-800">PDF attached</span>}
                    </div>
                    <Btn kind="ghost" onClick={() => openMine(m)}>Open and edit</Btn>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
        {ok !== false && mode === 'new' && editId > 0 && !sent && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-secondary-200 bg-secondary-50 px-4 py-3 text-sm">
            <span className="flex-1 text-gray-800">You are editing a sermon you sent. Sending again updates it for the media team.</span>
            <button type="button" onClick={startNew} className="font-semibold text-primary-800 underline">Start a new sermon</button>
          </div>
        )}
        {ok === false && (
          <div className="rounded-2xl bg-white p-6 text-center shadow-xl">
            <h2 className="font-heading text-xl font-bold">This link is not complete</h2>
            <p className="mt-2 text-gray-600">Please open the sermon link the media team sent you on WhatsApp. If it still doesn’t work, ask them for the current link.</p>
          </div>
        )}
        {sent && mode === 'new' && (
          <div className="rounded-2xl bg-white p-6 text-center shadow-xl">
            <FaCheckCircle className="mx-auto mb-3 text-5xl text-emerald-500" />
            <h2 className="font-heading text-2xl font-bold">Sent. Thank you.</h2>
            <p className="mt-2 text-gray-600">The media team has “{x.title || 'your sermon'}”. To change it later, even from another phone, open “My sermons” with your phone number and PIN. God bless your ministration.</p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <Btn kind="ghost" onClick={() => setSent(false)}>Edit it now</Btn>
              <Btn kind="soft" onClick={() => { setX(empty()); setEditId(0); setSent(false); window.scrollTo({ top: 0 }); }}>Start a new sermon</Btn>
            </div>
          </div>
        )}
        {ok !== false && !sent && mode === 'new' && (
          <>
            <section className="rounded-2xl border border-[#e7e1d6] bg-white p-5 shadow-sm md:p-6">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                <div className="flex-1">
                  <h2 className="font-heading text-xl font-bold text-gray-900">Have your sermon as a PDF?</h2>
                  <p className="mt-1 text-sm text-gray-500">Upload it and the form below fills itself: title, scriptures, introduction, each point with its sub-points, conclusion and prayers. Check it, then send. The PDF goes to the media team too.</p>
                </div>
                <input ref={pdfInput} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => { const f = e.target.files && e.target.files[0]; if (f) readPdf(f); }} />
                <Btn kind="primary" disabled={pdfBusy} onClick={() => pdfInput.current?.click()} className="shrink-0 py-3">{pdfBusy ? 'Reading the PDF…' : pdf ? 'Choose another PDF' : 'Upload PDF'}</Btn>
              </div>
              {(pdf || (hadPdf && !pdfRemove)) && (
                <div className="mt-4 flex items-center gap-3 rounded-xl border border-[#ece6db] bg-[#faf8f4] px-4 py-3 text-sm">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-800 text-[11px] font-bold text-white">PDF</span>
                  <span className="min-w-0 flex-1"><b className="block truncate text-gray-900">{pdf ? pdf.name : hadPdf}</b><span className="text-gray-500">{pdf ? (pdf.size < 1048576 ? Math.max(1, Math.round(pdf.size / 1024)) + ' KB' : (pdf.size / 1048576).toFixed(1) + ' MB') + ' · goes with your sermon' : 'Already with the media team'}</span></span>
                  <button type="button" className="font-semibold text-gray-600 underline" onClick={() => { if (pdf) setPdf(null); else setPdfRemove(true); }}>Remove</button>
                </div>
              )}
              {pdfNote && <p className={`mt-3 rounded-lg p-3 text-sm ${pdfNote.bad ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-800'}`}>{pdfNote.t}</p>}
            </section>
            <Section n={1} title="The message">
              <F l="Sermon title"><input className={inp} value={x.title} onChange={(e) => set('title', e.target.value)} maxLength={140} placeholder="e.g. The God who restores" /></F>
              <F l="Subtitle or theme line" h="optional"><input className={inp} value={x.subtitle} onChange={(e) => set('subtitle', e.target.value)} maxLength={160} placeholder="e.g. Recovering all that the enemy stole" /></F>
              <div className="grid gap-4 sm:grid-cols-2">
                <F l="Series" h="optional"><input className={inp} value={x.series} onChange={(e) => set('series', e.target.value)} maxLength={100} placeholder="e.g. Season of Restoration" /></F>
                <F l="Service"><input className={inp} value={x.service} onChange={(e) => set('service', e.target.value)} maxLength={80} /></F>
                <F l="Preacher"><input className={inp} value={x.preacher} onChange={(e) => set('preacher', e.target.value)} maxLength={80} placeholder="e.g. Pastor E. Adeyemi" /></F>
                <F l="Title or office" h="optional"><input className={inp} value={x.role} onChange={(e) => set('role', e.target.value)} maxLength={60} placeholder="e.g. Senior Pastor" /></F>
              </div>
              <div className="grid gap-4 sm:grid-cols-[2fr_1fr_1.2fr]">
                <F l="Main scripture"><input className={inp} value={x.text} onChange={(e) => set('text', e.target.value)} maxLength={80} placeholder="e.g. Joel 2:25-26" /></F>
                <F l="Version"><select className={inp} value={x.version} onChange={(e) => set('version', e.target.value)}>{VERSIONS.map((v) => <option key={v} value={v}>{v === 'YOR' ? 'Yoruba' : v}</option>)}</select></F>
                <F l="Date"><input type="date" className={inp} value={x.date} onChange={(e) => set('date', e.target.value)} /></F>
              </div>
            </Section>

            <Section n={2} title="Introduction" note="How you open the message: the background, the story or the question that leads in.">
              <textarea className={area} rows={5} value={x.intro} onChange={(e) => set('intro', e.target.value)} placeholder="e.g. Many of us have lost years to delay, disappointment or wrong decisions…" />
            </Section>

            <Section n={3} title="Main points" note="Each point becomes a slide on the screen and a section in the notes. Add sub-points (e.g. Types of faith) under any point.">
              {x.points.map((p, i) => (
                <div key={i} className="space-y-4 rounded-xl border border-[#e7e1d6] border-l-4 border-l-secondary-500 p-4">
                  <div className="flex items-center gap-2">
                    <b className="flex-1 font-heading text-lg text-primary-800">Point {i + 1}</b>
                    {i > 0 && <button type="button" onClick={() => movePt(i)} className="rounded-lg border border-gray-200 px-2.5 py-1 text-sm text-gray-600">Up</button>}
                    <button type="button" onClick={() => delPt(i)} className="rounded-lg border border-gray-200 px-2.5 py-1 text-sm text-gray-600">Remove</button>
                  </div>
                  <F l="Point"><input className={inp} value={p.h} onChange={(e) => setPt(i, { h: e.target.value })} maxLength={200} placeholder="e.g. God sees what you lost" /></F>
                  <F l="Scripture for this point" h="optional"><input className={inp} value={p.refs} onChange={(e) => setPt(i, { refs: e.target.value })} maxLength={160} placeholder="e.g. Psalm 56:8; Luke 15:4" /></F>
                  <F l="Explanation" h="what you will teach under this point"><textarea className={area} rows={4} value={p.body} onChange={(e) => setPt(i, { body: e.target.value })} /></F>
                  <div className="space-y-3 rounded-xl border border-[#ece6db] bg-[#faf8f4] p-3">
                    <F l="Sub-points heading" h="optional, e.g. Types of faith, How to walk in faith"><input className={inp} value={p.subTitle} onChange={(e) => setPt(i, { subTitle: e.target.value })} maxLength={120} placeholder="e.g. Types of faith" /></F>
                    {p.subs.map((s, j) => (
                      <div key={j} className="space-y-2 rounded-r-lg border-l-[3px] border-primary-300 bg-white p-3">
                        <div className="flex items-center"><b className="flex-1 text-sm text-primary-800">Sub-point {i + 1}.{j + 1}</b>
                          <button type="button" className="rounded-md border border-gray-200 px-2 py-0.5 text-xs text-gray-600" onClick={() => setPt(i, { subs: p.subs.filter((_, k2) => k2 !== j) })}>Remove</button></div>
                        <input className={inp} value={s.h} onChange={(e) => setSub(i, j, { h: e.target.value })} maxLength={200} placeholder="Sub-point, e.g. Saving faith" />
                        <input className={inp} value={s.refs} onChange={(e) => setSub(i, j, { refs: e.target.value })} maxLength={160} placeholder="Scripture (optional), e.g. Ephesians 2:8" />
                        <textarea className={inp + ' min-h-[60px]'} rows={2} value={s.body} onChange={(e) => setSub(i, j, { body: e.target.value })} placeholder="Short explanation (optional)" />
                      </div>
                    ))}
                    <button type="button" onClick={() => setPt(i, { subs: [...p.subs, { h: '', refs: '', body: '' }] })} className="w-full rounded-lg border border-dashed border-primary-300 bg-white py-2.5 text-sm font-semibold text-primary-800">Add a sub-point</button>
                  </div>
                  {p.showIllus || p.illus ? (
                    <F l="Illustration or story" h="optional"><textarea className={area} rows={3} value={p.illus} onChange={(e) => setPt(i, { illus: e.target.value })} /></F>
                  ) : (
                    <button type="button" onClick={() => setPt(i, { showIllus: true })} className="text-sm font-semibold text-primary-700">+ Add an illustration or story</button>
                  )}
                </div>
              ))}
              <button type="button" onClick={() => set('points', [...x.points, blankPoint()])} className="w-full rounded-xl border border-dashed border-primary-300 bg-primary-50/50 py-3 font-semibold text-primary-800">Add a point</button>
            </Section>

            <Section n={4} title="Application" note="What should the listener do this week? One per line.">
              <textarea className={area} rows={4} value={x.apply} onChange={(e) => set('apply', e.target.value)} placeholder={'Write down one thing you have lost and give it to God in prayer\nThank God daily for what He is restoring'} />
            </Section>
            <Section n={5} title="Conclusion">
              <textarea className={area} rows={5} value={x.conclusion} onChange={(e) => set('conclusion', e.target.value)} placeholder="e.g. The God who restores is not slow. What He has promised, He will do…" />
            </Section>
            <Section n={6} title="Prayer and response">
              <F l="Prayer points" h="one per line"><textarea className={area} rows={4} value={x.prayers} onChange={(e) => set('prayers', e.target.value)} /></F>
              <F l="Confession or declaration" h="optional"><textarea className={area} rows={3} value={x.declaration} onChange={(e) => set('declaration', e.target.value)} /></F>
              <F l="Altar call or invitation" h="optional"><textarea className={area} rows={3} value={x.altar} onChange={(e) => set('altar', e.target.value)} /></F>
            </Section>
            <Section n={7} title="Memory verse and other scriptures">
              <F l="Memory verse"><input className={inp} value={x.memory} onChange={(e) => set('memory', e.target.value)} maxLength={80} placeholder="e.g. Joel 2:25" /></F>
              <F l="Memory verse words" h="optional: type or paste the verse"><textarea className={inp + ' min-h-[64px]'} rows={2} value={x.memoryText} onChange={(e) => set('memoryText', e.target.value)} /></F>
              <F l="Other scriptures you will read" h="one per line, in order"><textarea className={area} rows={4} value={x.verses} onChange={(e) => set('verses', e.target.value)} placeholder={'Psalm 23:3\nIsaiah 61:7'} /></F>
            </Section>
            <Section n={8} title="For the media team">
              <F l="Note" h="optional"><textarea className={inp + ' min-h-[64px]'} rows={2} maxLength={600} value={x.note} onChange={(e) => set('note', e.target.value)} placeholder="e.g. Please show the points beside me, not full screen" /></F>
            </Section>
            <div id="sign">
              <Section n={9} title="Sign your sermon" note="So that only you can open and change your sermons later. Use the same phone number and PIN every week.">
                <div className="grid gap-4 sm:grid-cols-2">
                  <F l="Your phone number"><input className={inp} type="tel" value={me.phone} onChange={(e) => setMe({ ...me, phone: e.target.value })} maxLength={20} placeholder="e.g. 0803 123 4567" autoComplete="tel" /></F>
                  <F l="PIN" h="4 digits"><input className={inp} type="password" inputMode="numeric" value={me.pin} onChange={(e) => setMe({ ...me, pin: e.target.value.replace(/\D/g, '').slice(0, 4) })} placeholder="Choose 4 digits the first time" /></F>
                </div>
                <p className="text-xs text-gray-500">The first time, choose any 4 digits and remember them. Forgot it? Ask the media team to reset it.</p>
              </Section>
            </div>
          </>
        )}
      </main>

      {ok !== false && !sent && mode === 'new' && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-200 bg-white/95 px-4 py-3 backdrop-blur">
          <div className="mx-auto flex max-w-2xl items-center gap-3">
            <span className={`flex-1 text-sm ${msg?.bad ? 'text-red-600' : 'text-gray-500'}`}>{msg ? msg.t : 'Your work is kept on this phone as you type.'}</span>
            <Btn kind="primary" disabled={busy} onClick={send} className="px-5 py-3 text-base">{busy ? 'Sending…' : editId ? 'Send the update' : 'Send to the media team'}</Btn>
          </div>
        </div>
      )}
    </div>
  );
}
