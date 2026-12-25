import { NextRequest, NextResponse } from 'next/server';
import { admin, getUser } from '../../../lib/quiz-server';

// Turns any normal YouTube link into { kind, ytId }. Returns null if it is not a YouTube link.
function parseYouTube(raw: string): { kind: 'video' | 'playlist'; ytId: string } | null {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  const host = u.hostname.replace(/^www\.|^m\./, '');
  const list = u.searchParams.get('list');
  const v = u.searchParams.get('v');

  if (host === 'youtu.be') {
    const id = u.pathname.slice(1).split('/')[0];
    if (id) return { kind: 'video', ytId: id };
  }
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (u.pathname === '/playlist' && list) return { kind: 'playlist', ytId: list };
    if (v) return { kind: 'video', ytId: v };
    const m = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{6,})/);
    if (m) return { kind: 'video', ytId: m[1] };
    if (list) return { kind: 'playlist', ytId: list };
  }
  return null;
}

// Admin-only: add, edit or delete a reference link.
export async function POST(req: NextRequest) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: 'Please log in again.' }, { status: 401 });

  const sb = admin();
  const { data: prof } = await sb.from('profiles').select('is_admin').eq('id', user.id).single();
  if (!prof?.is_admin) return NextResponse.json({ error: 'Only an admin can do this.' }, { status: 403 });

  const body = await req.json();

  if (body.action === 'add') {
    const yt = parseYouTube(body.url || '');
    if (!yt) return NextResponse.json({ error: 'That does not look like a YouTube video or playlist link.' }, { status: 422 });

    let title = (body.title || '').trim();
    if (!title) {
      // ask YouTube for the real title
      try {
        const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(body.url.trim())}`);
        if (r.ok) title = (await r.json()).title || '';
      } catch {}
    }
    if (!title) title = yt.kind === 'playlist' ? 'Playlist' : 'Video';

    const { error } = await sb.from('reference_links').insert({
      title,
      url: body.url.trim(),
      yt_id: yt.ytId,
      kind: yt.kind,
      category: body.category || 'Anatomy',
      subgroup: body.subgroup || 'General',
      added_by: user.id,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, title });
  }

  if (body.action === 'update') {
    const patch: Record<string, string> = {};
    for (const k of ['title', 'category', 'subgroup']) if (body[k]) patch[k] = body[k];
    const { error } = await sb.from('reference_links').update(patch).eq('id', body.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (body.action === 'delete') {
    const { error } = await sb.from('reference_links').delete().eq('id', body.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
}