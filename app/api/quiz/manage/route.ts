import { NextRequest, NextResponse } from 'next/server';
import { admin, getUser } from '../../../lib/quiz-server';

// Admin-only: delete a handout (with its questions and scores) or change its category.
export async function POST(req: NextRequest) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: 'Please log in again.' }, { status: 401 });

  const sb = admin();
  const { data: prof } = await sb.from('profiles').select('is_admin').eq('id', user.id).single();
  if (!prof?.is_admin) return NextResponse.json({ error: 'Only an admin can do this.' }, { status: 403 });

  const { action, docId, category } = (await req.json()) as {
    action: 'delete' | 'setCategory';
    docId: string;
    category?: string;
  };
  if (!docId) return NextResponse.json({ error: 'No handout chosen.' }, { status: 400 });

  if (action === 'setCategory') {
    const { error } = await sb.from('reference_docs').update({ category: category || 'Uncategorised' }).eq('id', docId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (action === 'delete') {
    const { data: doc } = await sb.from('reference_docs').select('file_path').eq('id', docId).single();
    await sb.from('quiz_attempts').delete().eq('doc_id', docId);
    await sb.from('quizzes').delete().eq('doc_id', docId);
    const { error } = await sb.from('reference_docs').delete().eq('id', docId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (doc?.file_path) await sb.storage.from('reference').remove([doc.file_path]);
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
}