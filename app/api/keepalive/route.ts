import { NextResponse } from 'next/server';
import { admin } from '../../lib/quiz-server';

export const dynamic = 'force-dynamic';

// Called once a day by Vercel (see vercel.json). A tiny database read keeps the free
// Supabase project from being paused for inactivity.
export async function GET() {
  const { error } = await admin().from('profiles').select('id', { count: 'exact', head: true });
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, at: new Date().toISOString() });
}