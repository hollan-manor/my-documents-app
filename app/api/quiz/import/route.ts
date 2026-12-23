import { NextRequest, NextResponse } from 'next/server';
import { admin, getUser } from '../../../lib/quiz-server';

const LEVELS = ['beginner', 'intermediate', 'advanced'];

type Q = { id: string; q: string; options: string[]; answer: number; explanation: string; topic: string };

// Reads blocks like:
//   Q: question text
//   A) option   B) option   C) option   D) option   (each on its own line, 2 to 4 options)
//   ANSWER: B
//   WHY: short explanation        (optional)
//   TOPIC: 1-3 words              (optional)
//   LEVEL: beginner|intermediate|advanced   (optional, no LEVEL = used in all three levels)
// The correct answer is whatever the file says. Nothing here is decided by AI.
function parse(raw: string, stamp: string) {
  const clean = raw.replace(/\r/g, '').replace(/\*\*|__|`/g, '');
  const chunks = clean.split(/^\s*Q(?:uestion)?\s*\d*\s*[:.)]\s*/gim).slice(1);
  const byLevel: Record<string, Q[]> = { beginner: [], intermediate: [], advanced: [] };
  const problems: string[] = [];
  let n = 0;

  chunks.forEach((c, idx) => {
    const lines = c.split('\n').map((l) => l.trim()).filter((l) => l && l !== '---');
    const firstOpt = lines.findIndex((l) => /^A[).:]\s*\S/.test(l));
    if (firstOpt < 1) return void problems.push(`Question ${idx + 1}: no options found`);

    const opts: string[] = [];
    for (const l of lines.slice(firstOpt)) {
      const m = l.match(/^([A-F])[).:]\s*(.+)$/);
      if (m && opts.length < 6 && 'ABCDEF'.indexOf(m[1].toUpperCase()) === opts.length) opts.push(m[2].trim());
    }
    // accepts "ANSWER: B" and "Correct answer: E - explanation"
    const ansLine = c.match(/^\s*(?:CORRECT\s+ANSWER|ANSWER)\s*[:\-]\s*\(?([A-F])\)?\s*[\u2014\u2013\-:.]*\s*(.*)$/im);
    if (opts.length < 2) return void problems.push(`Question ${idx + 1}: needs at least 2 options`);
    if (!ansLine) return void problems.push(`Question ${idx + 1}: no ANSWER / Correct answer line`);
    const answer = 'ABCDEF'.indexOf(ansLine[1].toUpperCase());
    if (answer >= opts.length) return void problems.push(`Question ${idx + 1}: answer points to a missing option`);

    const why = c.match(/^\s*(?:WHY|EXPLANATION)\s*:\s*(.+)$/im);
    const topic = c.match(/^\s*TOPIC\s*:\s*(.+)$/im);
    const lvl = c.match(/^\s*LEVEL\s*:\s*(\w+)/im)?.[1].toLowerCase();

    n++;
    const item: Q = {
      id: `${stamp}-${n}`,
      q: lines.slice(0, firstOpt).join(' '),
      options: opts,
      answer,
      explanation: why ? why[1].trim() : (ansLine[2] || '').trim(),
      topic: topic ? topic[1].trim() : 'General',
    };
    const targets = lvl && LEVELS.includes(lvl) ? [lvl] : LEVELS;
    for (const t of targets) byLevel[t].push(item);
  });

  return { byLevel, problems, total: n };
}

export async function POST(req: NextRequest) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: 'Please log in again.' }, { status: 401 });

  const sb = admin();
  const { data: prof } = await sb.from('profiles').select('is_admin').eq('id', user.id).single();
  if (!prof?.is_admin) return NextResponse.json({ error: 'Only an admin can import questions.' }, { status: 403 });

  const { docId, text } = (await req.json()) as { docId: string; text: string };
  if (!docId || !text?.trim()) return NextResponse.json({ error: 'Choose a handout and a questions file.' }, { status: 400 });

  const stamp = Date.now().toString(36);
  const { byLevel, problems, total } = parse(text, stamp);
  if (total === 0) {
    return NextResponse.json(
      { error: `No valid questions found. ${problems.slice(0, 3).join('; ')}` },
      { status: 422 }
    );
  }

  const counts: Record<string, number> = {};
  for (const level of LEVELS) {
    counts[level] = byLevel[level].length;
    if (byLevel[level].length === 0) {
      await sb.from('quizzes').delete().eq('doc_id', docId).eq('level', level);
      continue;
    }
    const { error } = await sb
      .from('quizzes')
      .upsert({ doc_id: docId, level, questions: byLevel[level] }, { onConflict: 'doc_id,level' });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ total, counts, skipped: problems });
}