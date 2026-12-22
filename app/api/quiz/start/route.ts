import { NextRequest, NextResponse } from 'next/server';
import { admin, getUser, shuffle } from '../../../lib/quiz-server';

type Q = { id: string; q: string; options: string[]; answer: number; explanation: string; topic: string };

export async function POST(req: NextRequest) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: 'Please log in again.' }, { status: 401 });

  const { docId, level, count, seen } = (await req.json()) as {
    docId: string;
    level: string;
    count?: number;
    seen?: string[];
  };

  const { data: quiz, error } = await admin()
    .from('quizzes').select('questions').eq('doc_id', docId).eq('level', level).maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const all = (quiz?.questions ?? []) as Q[];
  if (all.length === 0) {
    return NextResponse.json(
      { error: 'No questions have been uploaded for this handout and level yet. Ask an admin to import them.' },
      { status: 404 }
    );
  }

  const want = Math.min(count || 10, all.length);
  const seenSet = new Set(seen ?? []);
  const fresh = shuffle(all.filter((q) => !seenSet.has(q.id)));
  const old = shuffle(all.filter((q) => seenSet.has(q.id)));

  // Prefer questions this person has not seen yet; top up with old ones only when we run out
  const picked = [...fresh, ...old].slice(0, want);
  const cycleReset = fresh.length < want; // tells the browser to start its "seen" list again

  const questions = picked.map(({ id, q, options, topic }) => ({ id, q, options, topic }));
  return NextResponse.json({ questions, cycleReset, freshLeft: Math.max(fresh.length - want, 0) });
}