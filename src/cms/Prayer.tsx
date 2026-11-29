import { useEffect, useMemo, useRef, useState } from 'react';
import { FaCheckCircle } from 'react-icons/fa';
import { cms, errText } from './lib';
import { Btn, inp } from './ui';

/**
 * The prayer points page: hocfam.org/prayer?k=…  (the same private link code as the sermon page; no sign-in).
 * Ministers sign with the same phone number and PIN as their sermons. Church Studio collects what is sent:
 * each point on screen with its Bible text, and the prayer points for members on WhatsApp after service.
 */
type Point = { h: string; refs: string };
type Form = { title: string; service: string; preacher: string; role: string; date: string; note: string; points: Point[] };
const DRAFT = 'hocfamPrayerDraft', ME = 'hocfamSermonMe';   // the same phone and PIN as the sermon page
type Mine = { id: number; collected: boolean; at: string; data: any };
const blank = (): Point => ({ h: '', refs: '' });
function nextSunday() { const d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7)); return d.toISOString().slice(0, 10); }
function empty(): Form { return { title: 'Prayer points', service: 'Sunday Worship Service', preacher: '', role: '', date: nextSunday(), note: '', points: [blank(), blank(), blank()] }; }
const niceDate = (d: string) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '');

// "1. Father, open new doors for me (Rev 3:8)" -> { h, refs }. A line that is only a Bible reference goes with the point above it.
const REF = /^(?:[1-3]\s*)?[A-Za-zÀ-ỹ][A-Za-zÀ-ỹ.]*(?:\s+of\s+[A-Za-z]+)?\s*\d+(?:\s*[:.]\s*\d+(?:\s*[-–]\s*\d+)?)?(?:\s*[;,]\s*(?:(?:[1-3]\s*)?[A-Za-zÀ-ỹ][A-Za-zÀ-ỹ.]*\s*)?\d+(?:\s*[:.]\s*\d+(?:\s*[-–]\s*\d+)?)?)*$/;
function parsePaste(raw: string): Point[] {
  const out: Point[] = [];
  raw.split(/\r?\n/).forEach((line) => {
    let l = line.replace(/[*_~]/g, '').replace(/^\s*(?:(?:prayer\s*point|point)\s*)?(?:\d{1,2}\s*[.):-]|[•●▪◦\-–—])\s*/i, '').trim();
    if (!l || (/^(?:today'?s\s+)?prayer\s*points?\b.{0,50}$|:\s*$/i.test(l) && l.length < 60)) return;
    if (l.length < 50 && REF.test(l)) { if (out.length) out[out.length - 1].refs = [out[out.length - 1].refs, l].filter(Boolean).join('; '); return; }
    let refs = '';
    const m = l.match(/[([]([^()[\]]+)[)\]]\s*[.!]?\s*$/);
    if (m && REF.test(m[1].trim())) { refs = m[1].trim(); l = l.slice(0, m.index).trim(); }
    out.push({ h: l.replace(/[\s,;:–—-]+$/, ''), refs });
  });
  return out;
}

const label = 'mb-1.5 block text-sm font-semibold text-gray-800';
const hint = 'ml-1 font-normal text-gray-500';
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

export default function Prayer() {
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
  const [paste, setPaste] = useState('');
  const [showPaste, setShowPaste] = useState(false);
  const first = useRef(true);
  useEffect(() => { try { localStorage.setItem(ME, JSON.stringify(me)); } catch (e) { /* full */ } }, [me]);
  useEffect(() => { try { localStorage.setItem(DRAFT + 'Id', String(editId || '')); } catch (e) { /* full */ } }, [editId]);
  const meOk = me.phone.replace(/\D/g, '').length >= 10 && /^\d{4}$/.test(me.pin);
  const loadMine = async () => {
    setMineErr(''); setMine(null);
    if (!meOk) { setMineErr('Type your phone number and your 4-digit PIN.'); return; }
    setMineBusy(true);
    try { const r: any = await cms.post('/public/sermon-prep/mine', { k, kind: 'prayer', ...me }); setMine(r.items || []); }
    catch (e) { setMineErr(errText(e)); } finally { setMineBusy(false); }
  };
  const openMine = (m: Mine) => {
    const d = m.data || {};
    setX({ ...empty(), ...d, points: (d.points || []).map((p: any) => ({ h: p.h || '', refs: p.refs || '' })) });
    setEditId(m.id); setMode('new'); setSent(false); setMsg(null); window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const startNew = () => { if (!window.confirm('Start new prayer points? What is on this page now is cleared (it stays with the media team if you sent it).')) return; setX(empty()); setEditId(0); setSent(false); setMsg(null); window.scrollTo({ top: 0 }); };

  useEffect(() => { document.title = 'Prayer points for the screen and members'; }, []);
  useEffect(() => {
    if (!k) { setOk(false); return; }
    cms.get('/public/sermon-prep/check', { k }).then((r: any) => setOk(!!r.ok)).catch(() => setOk(true));
  }, [k]);
  useEffect(() => {   // kept on this phone as they type
    if (first.current) { first.current = false; return; }
    const t = setTimeout(() => { try { localStorage.setItem(DRAFT, JSON.stringify(x)); } catch (e) { /* full */ } }, 400);
    return () => clearTimeout(t);
  }, [x]);

  const set = (key: keyof Form, v: any) => setX((o) => ({ ...o, [key]: v }));
  const setPt = (i: number, p: Partial<Point>) => setX((o) => ({ ...o, points: o.points.map((q, j) => (j === i ? { ...q, ...p } : q)) }));
  const movePt = (i: number) => setX((o) => { if (i < 1) return o; const p = o.points.slice(); [p[i - 1], p[i]] = [p[i], p[i - 1]]; return { ...o, points: p }; });
  const delPt = (i: number) => { const p = x.points[i]; if (p.h && !window.confirm('Remove this prayer point?')) return; setX((o) => ({ ...o, points: o.points.filter((_, j) => j !== i) })); };
  const addPasted = () => {
    const add = parsePaste(paste); if (!add.length) return;
    setX((o) => ({ ...o, points: [...o.points.filter((p) => p.h.trim() || p.refs.trim()), ...add] }));
    setPaste(''); setShowPaste(false);
  };

  const send = async () => {
    setMsg(null);
    const pts = x.points.map((p) => ({ h: p.h.trim(), refs: p.refs.trim() })).filter((p) => p.h || p.refs);
    if (!pts.length) { setMsg({ t: 'Type at least one prayer point.', bad: true }); return; }
    if (!meOk) { setMsg({ t: 'Type your phone number and 4-digit PIN at the bottom of the page.', bad: true }); document.getElementById('sign')?.scrollIntoView({ behavior: 'smooth' }); return; }
    setBusy(true);
    try {
      const r: any = await cms.post('/public/sermon-prep', { k, kind: 'prayer', ...me, id: editId || undefined, ...x, points: pts });
      if (r && r.id) setEditId(r.id);
      setSent(true); window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) { setMsg({ t: errText(e, 'Couldn’t send. Check your internet and try again. Your work is kept on this phone.'), bad: true }); }
    finally { setBusy(false); }
  };
  const filled = x.points.filter((p) => p.h.trim()).length;

  return (
    <div className="min-h-screen bg-[#f6f3ee] pb-28">
      <header className="relative bg-gradient-to-br from-primary-900 via-primary-800 to-primary-900 px-4 pb-14 pt-8 text-center text-white">
        <img src="/image/logo-trimmed.png" alt="Household Of Covenant And Faith Apostolic Ministry" className="mx-auto mb-3 h-24 w-auto drop-shadow-xl" />
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-secondary-200">Household Of Covenant And Faith Apostolic Ministry</p>
        <h1 className="mt-2 font-heading text-3xl font-extrabold">Prayer points</h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-primary-100">Type the prayer points and their Bible texts. The media team shows each point on the screen during prayer and sends them to members after service.</p>
        <span className="absolute inset-x-0 bottom-0 h-1 bg-secondary-500" />
      </header>

      <main className="relative z-10 mx-auto -mt-8 max-w-2xl space-y-4 px-4">
        {ok !== false && (
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-white p-1 shadow-xl">
            {(['new', 'mine'] as const).map((m) => (
              <button key={m} type="button" onClick={() => { setMode(m); setSent(false); if (m === 'mine' && meOk && !mine) loadMine(); }}
                className={`rounded-lg py-2.5 text-[15px] font-semibold ${mode === m ? 'bg-primary-800 text-white' : 'text-gray-600'}`}>
                {m === 'new' ? (editId ? 'Edit prayer points' : 'New prayer points') : 'My prayer points'}
              </button>
            ))}
          </div>
        )}
        {ok !== false && mode === 'mine' && (
          <section className="rounded-2xl border border-[#e7e1d6] bg-white p-5 shadow-sm md:p-6">
            <h2 className="font-heading text-xl font-bold">My prayer points</h2>
            <p className="mt-1 text-sm text-gray-500">Type the phone number and PIN you use for your sermons. You see only your own prayer points.</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-[1.6fr_1fr_auto] sm:items-end">
              <F l="Phone number"><input className={inp} type="tel" value={me.phone} onChange={(e) => setMe({ ...me, phone: e.target.value })} maxLength={20} placeholder="e.g. 0803 123 4567" /></F>
              <F l="PIN"><input className={inp} type="password" inputMode="numeric" value={me.pin} onChange={(e) => setMe({ ...me, pin: e.target.value.replace(/\D/g, '').slice(0, 4) })} placeholder="4 digits" /></F>
              <Btn kind="primary" disabled={mineBusy} onClick={loadMine} className="py-3">{mineBusy ? 'Opening…' : 'Show my prayer points'}</Btn>
            </div>
            {mineErr && <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{mineErr}</p>}
            {mine && (
              <div className="mt-5 space-y-3">
                {!mine.length && <p className="text-gray-600">No prayer points yet under this phone number. Send some from “New prayer points”.</p>}
                {mine.map((m) => (
                  <div key={m.id} className="flex flex-col gap-3 rounded-xl border border-[#e7e1d6] p-4 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                      <b className="block break-words font-heading text-lg leading-snug">{m.data?.title || 'Prayer points'}</b>
                      <span className="block text-sm text-gray-500">{[niceDate(m.data?.date), (m.data?.points || []).length + ' points'].filter(Boolean).join(' · ')}</span>
                      <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${m.collected ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{m.collected ? 'With the media team' : 'Waiting for the media team'}</span>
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
            <span className="flex-1 text-gray-800">You are editing prayer points you sent. Sending again updates them for the media team.</span>
            <button type="button" onClick={startNew} className="font-semibold text-primary-800 underline">Start new prayer points</button>
          </div>
        )}
        {ok === false && (
          <div className="rounded-2xl bg-white p-6 text-center shadow-xl">
            <h2 className="font-heading text-xl font-bold">This link is not complete</h2>
            <p className="mt-2 text-gray-600">Please open the prayer link the media team sent you on WhatsApp. If it still doesn’t work, ask them for the current link.</p>
          </div>
        )}
        {sent && mode === 'new' && (
          <div className="rounded-2xl bg-white p-6 text-center shadow-xl">
            <FaCheckCircle className="mx-auto mb-3 text-5xl text-emerald-500" />
            <h2 className="font-heading text-2xl font-bold">Sent. Thank you.</h2>
            <p className="mt-2 text-gray-600">The media team has your {filled || ''} prayer point{filled === 1 ? '' : 's'}. To change them later, even from another phone, open “My prayer points” with your phone number and PIN.</p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <Btn kind="ghost" onClick={() => setSent(false)}>Edit them now</Btn>
              <Btn kind="soft" onClick={() => { setX(empty()); setEditId(0); setSent(false); window.scrollTo({ top: 0 }); }}>Start new prayer points</Btn>
            </div>
          </div>
        )}
        {ok !== false && !sent && mode === 'new' && (
          <>
            <Section n={1} title="The prayer session">
              <F l="Heading" h="shown on the screen and in the message"><input className={inp} value={x.title} onChange={(e) => set('title', e.target.value)} maxLength={140} placeholder="e.g. Prayer for the new month" /></F>
              <div className="grid gap-4 sm:grid-cols-2">
                <F l="Led by"><input className={inp} value={x.preacher} onChange={(e) => set('preacher', e.target.value)} maxLength={80} placeholder="e.g. Pastor E. Adeyemi" /></F>
                <F l="Title or office" h="optional"><input className={inp} value={x.role} onChange={(e) => set('role', e.target.value)} maxLength={60} placeholder="e.g. Prayer Coordinator" /></F>
                <F l="Service"><input className={inp} value={x.service} onChange={(e) => set('service', e.target.value)} maxLength={80} /></F>
                <F l="Date"><input type="date" className={inp} value={x.date} onChange={(e) => set('date', e.target.value)} /></F>
              </div>
            </Section>

            <Section n={2} title="Prayer points" note="Each point is shown on the screen with its Bible text, and sent to members after service.">
              {showPaste ? (
                <div className="space-y-3 rounded-xl border border-[#ece6db] bg-[#faf8f4] p-3">
                  <F l="Paste your prayer points" h="one per line; put the Bible text in brackets"><textarea className={inp + ' min-h-[140px] leading-relaxed'} rows={6} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'Father, thank You for keeping us this week (Psalm 121:7-8)\nEvery closed door in my life, open in Jesus’ name (Rev 3:8)'} /></F>
                  <div className="flex gap-2"><Btn kind="primary" onClick={addPasted}>Add these points</Btn><Btn kind="ghost" onClick={() => setShowPaste(false)}>Cancel</Btn></div>
                </div>
              ) : (
                <button type="button" onClick={() => setShowPaste(true)} className="text-sm font-semibold text-primary-700">Already typed them on WhatsApp? Paste them all at once</button>
              )}
              {x.points.map((p, i) => (
                <div key={i} className="space-y-3 rounded-xl border border-[#e7e1d6] border-l-4 border-l-secondary-500 p-4">
                  <div className="flex items-center gap-2">
                    <b className="flex-1 font-heading text-lg text-primary-800">Prayer point {i + 1}</b>
                    {i > 0 && <button type="button" onClick={() => movePt(i)} className="rounded-lg border border-gray-200 px-2.5 py-1 text-sm text-gray-600">Up</button>}
                    <button type="button" onClick={() => delPt(i)} className="rounded-lg border border-gray-200 px-2.5 py-1 text-sm text-gray-600">Remove</button>
                  </div>
                  <textarea className={inp + ' min-h-[64px] leading-relaxed'} rows={2} value={p.h} onChange={(e) => setPt(i, { h: e.target.value })} maxLength={300} placeholder="e.g. Father, open every closed door in my life this month" />
                  <F l="Bible text" h="optional"><input className={inp} value={p.refs} onChange={(e) => setPt(i, { refs: e.target.value })} maxLength={160} placeholder="e.g. Revelation 3:8; Isaiah 43:19" /></F>
                </div>
              ))}
              <button type="button" onClick={() => set('points', [...x.points, blank()])} className="w-full rounded-xl border border-dashed border-primary-300 bg-primary-50/50 py-3 font-semibold text-primary-800">Add a prayer point</button>
            </Section>

            <Section n={3} title="For the media team">
              <F l="Note" h="optional"><textarea className={inp + ' min-h-[64px]'} rows={2} maxLength={600} value={x.note} onChange={(e) => set('note', e.target.value)} placeholder="e.g. Please play soft music during the prayer" /></F>
            </Section>
            <div id="sign">
              <Section n={4} title="Sign your prayer points" note="Use the same phone number and PIN as your sermons, so only you can open and change them.">
                <div className="grid gap-4 sm:grid-cols-2">
                  <F l="Your phone number"><input className={inp} type="tel" value={me.phone} onChange={(e) => setMe({ ...me, phone: e.target.value })} maxLength={20} placeholder="e.g. 0803 123 4567" autoComplete="tel" /></F>
                  <F l="PIN" h="4 digits"><input className={inp} type="password" inputMode="numeric" value={me.pin} onChange={(e) => setMe({ ...me, pin: e.target.value.replace(/\D/g, '').slice(0, 4) })} placeholder="Choose 4 digits the first time" /></F>
                </div>
                <p className="text-xs text-gray-500">New here? Choose any 4 digits and remember them. Forgot it? Ask the media team to reset it.</p>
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
