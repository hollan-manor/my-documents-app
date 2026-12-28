'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../lib/supabase';
import s from '../quiz/quiz.module.css';

type Link = { id: string; title: string; url: string; yt_id: string; kind: 'video' | 'playlist'; category: string; subgroup: string };

// To add a category or sub-group later, add its name here.
const GROUPS: Record<string, string[]> = {
  Anatomy: ['General', 'Histology', 'Embryology', 'Gross Anatomy', 'Neuroanatomy'],
  Chemistry: ['General', 'Organic', 'Inorganic', 'Biochemistry'],
  Physiology: ['General', 'Blood Physiology'],
};
const CATEGORIES = Object.keys(GROUPS);

const field: React.CSSProperties = {
  background: '#0a1a12', color: '#e8f1ea', border: '1px solid rgba(255,255,255,.2)',
  borderRadius: 8, padding: '9px 10px', font: 'inherit', width: '100%',
};

export default function ReferencePage() {
  const router = useRouter();
  const [links, setLinks] = useState<Link[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [cat, setCat] = useState(CATEGORIES[0]);
  const [sub, setSub] = useState('All');
  const [playing, setPlaying] = useState<{ list: Link[]; i: number } | null>(null);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  // admin form
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [fCat, setFCat] = useState(CATEGORIES[0]);
  const [fSub, setFSub] = useState('General');

  const load = async () => {
    const { data: sess } = await supabase.auth.getSession();
    const uid = sess.session?.user.id;
    if (!uid) return router.push('/login');
    const { data } = await supabase.from('reference_links').select('*').order('created_at', { ascending: false });
    setLinks((data as Link[]) ?? []);
    const { data: p } = await supabase.from('profiles').select('is_admin').eq('id', uid).single();
    setIsAdmin(!!p?.is_admin);
  };
  useEffect(() => { load(); }, []); // eslint-disable-line

  const call = async (body: any) => {
    const token = (await supabase.auth.getSession()).data.session?.access_token;
    const r = await fetch('/api/reference/manage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    const text = await r.text();
    let j: any;
    try { j = JSON.parse(text); } catch { throw new Error(`Server error ${r.status}.`); }
    if (!r.ok) throw new Error(j.error || 'Something went wrong.');
    return j;
  };

  const add = async () => {
    if (!url.trim()) return;
    setErr(''); setInfo(''); setBusy(true);
    try {
      const j = await call({ action: 'add', url, title, category: fCat, subgroup: fSub });
      setInfo(`Added: ${j.title}`);
      setUrl(''); setTitle('');
      setCat(fCat); setSub('All');
      load();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };

  const remove = async (l: Link) => {
    if (!window.confirm(`Remove "${l.title}"?`)) return;
    try { await call({ action: 'delete', id: l.id }); load(); } catch (e: any) { setErr(e.message); }
  };

  const move = async (l: Link, category: string, subgroup: string) => {
    try { await call({ action: 'update', id: l.id, category, subgroup }); load(); } catch (e: any) { setErr(e.message); }
  };

  const inCat = links.filter((l) => l.category === cat);
  const subs = ['All', ...Array.from(new Set([...(GROUPS[cat] || []), ...inCat.map((l) => l.subgroup)]))];
  const shown = inCat.filter((l) => sub === 'All' || l.subgroup === sub);

  const cur = playing ? playing.list[playing.i] : null;
  const src = cur
    ? cur.kind === 'playlist'
      ? `https://www.youtube-nocookie.com/embed/videoseries?list=${cur.yt_id}&autoplay=1&rel=0`
      : `https://www.youtube-nocookie.com/embed/${cur.yt_id}?autoplay=1&rel=0`
    : '';
  const go = (d: number) => playing && setPlaying({ ...playing, i: playing.i + d });

  return (
    <main className={s.wrap}>
      <button className={s.back} onClick={() => router.push('/documents')}>← Back to documents</button>

      <section className={s.panel}>
        <h1 className={s.title}>Reference</h1>
        <p className={s.sub}>Videos and playlists chosen to go with your studies. They play right here.</p>
        {err && <p className={s.err}>{err}</p>}
        {info && <p className={s.sub}>{info}</p>}

        <div className={s.pills} style={{ marginTop: 16 }}>
          {CATEGORIES.map((c) => (
            <button key={c} className={`${s.pill} ${cat === c ? s.on : ''}`} onClick={() => { setCat(c); setSub('All'); }}>{c}</button>
          ))}
        </div>
        <div className={s.pills} style={{ marginTop: 10 }}>
          {subs.map((g) => (
            <button key={g} className={`${s.pill} ${sub === g ? s.on : ''}`} style={{ padding: '6px 14px', fontSize: 14 }} onClick={() => setSub(g)}>{g}</button>
          ))}
        </div>

        <div className={s.docs} style={{ marginTop: 16 }}>
          {shown.length === 0 && <p className={s.sub}>Nothing here yet.</p>}
          {shown.map((l, idx) => (
            <div key={l.id}>
              <button className={s.doc} style={{ width: '100%' }} onClick={() => setPlaying({ list: shown, i: idx })}>
                <span className={s.docIcon}>{l.kind === 'playlist' ? '📚' : '▶️'}</span>
                <span style={{ flex: 1 }}>{l.title}<br /><small style={{ color: '#7f9a89' }}>{l.subgroup}{l.kind === 'playlist' ? ' · playlist' : ''}</small></span>
              </button>
              {isAdmin && (
                <div style={{ display: 'flex', gap: 8, margin: '6px 0 4px', flexWrap: 'wrap' }}>
                  <select value={l.category} onChange={(e) => move(l, e.target.value, 'General')} style={{ ...field, width: 'auto', padding: '5px 8px' }}>
                    {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                  </select>
                  <select value={l.subgroup} onChange={(e) => move(l, l.category, e.target.value)} style={{ ...field, width: 'auto', padding: '5px 8px' }}>
                    {Array.from(new Set([...(GROUPS[l.category] || ['General']), l.subgroup])).map((g) => <option key={g}>{g}</option>)}
                  </select>
                  <button onClick={() => remove(l)} style={{ padding: '5px 12px', borderRadius: 8, border: '1px solid rgba(239,68,68,.5)', background: 'rgba(239,68,68,.15)', color: '#fecaca', cursor: 'pointer' }}>🗑 Remove</button>
                </div>
              )}
            </div>
          ))}
        </div>

        {isAdmin && (
          <div style={{ marginTop: 28, display: 'grid', gap: 10 }}>
            <h2 className={s.h2} style={{ margin: 0 }}>Add a link</h2>
            <input style={field} placeholder="Paste a YouTube video or playlist link" value={url} onChange={(e) => setUrl(e.target.value)} />
            <input style={field} placeholder="Title (optional, filled in automatically if empty)" value={title} onChange={(e) => setTitle(e.target.value)} />
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <select style={{ ...field, flex: 1 }} value={fCat} onChange={(e) => { setFCat(e.target.value); setFSub('General'); }}>
                {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </select>
              <select style={{ ...field, flex: 1 }} value={fSub} onChange={(e) => setFSub(e.target.value)}>
                {GROUPS[fCat].map((g) => <option key={g}>{g}</option>)}
              </select>
            </div>
            <button className={s.go} style={{ marginTop: 4 }} disabled={busy || !url.trim()} onClick={add}>{busy ? 'Adding…' : 'Add to Reference'}</button>
          </div>
        )}
      </section>

      {cur && (
        <div onClick={() => setPlaying(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.85)', zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 12 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: 900 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#fff', marginBottom: 8, gap: 12 }}>
              <b style={{ fontSize: 15 }}>{cur.title}</b>
              <button onClick={() => setPlaying(null)} style={{ background: 'rgba(255,255,255,.12)', color: '#fff', border: 0, borderRadius: 999, width: 34, height: 34, cursor: 'pointer', fontSize: 18 }}>✕</button>
            </div>
            <div style={{ position: 'relative', paddingTop: '56.25%', borderRadius: 12, overflow: 'hidden', background: '#000' }}>
              <iframe key={src} src={src} title={cur.title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }} />
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              {playing!.list.length > 1 && (
                <>
                  <button className={s.ghost} style={{ margin: 0, padding: '8px 16px' }} disabled={playing!.i === 0} onClick={() => go(-1)}>← Previous</button>
                  <button className={s.ghost} style={{ margin: 0, padding: '8px 16px' }} disabled={playing!.i === playing!.list.length - 1} onClick={() => go(1)}>Next →</button>
                </>
              )}
              <a href={cur.url} target="_blank" rel="noreferrer" style={{ color: '#9fb8a8', marginLeft: 'auto', fontSize: 14 }}>Video not playing? Open on YouTube ↗</a>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}