export type ChatMsg = { role: 'system' | 'user' | 'assistant'; content: string };

type Provider = { name: string; baseUrl: string; apiKey: string; model: string };

// Providers are tried in this order. A provider is used only if its key is set,
// so you can add or remove keys without touching the code.
function providers(): Provider[] {
  const list: Provider[] = [];

  const mainKey = process.env.LLM_API_KEY || process.env.NVIDIA_API_KEY;
  if (mainKey && process.env.LLM_MODEL) {
    list.push({
      name: 'main',
      apiKey: mainKey,
      model: process.env.LLM_MODEL,
      baseUrl: (process.env.LLM_BASE_URL || 'https://integrate.api.nvidia.com/v1').replace(/\/$/, ''),
    });
  }
  if (process.env.GEMINI_API_KEY) {
    list.push({
      name: 'gemini',
      apiKey: process.env.GEMINI_API_KEY,
      model: process.env.GEMINI_MODEL || 'gemini-flash-latest',
      baseUrl: (process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta/openai').replace(/\/$/, ''),
    });
  }
  if (process.env.GROQ_API_KEY) {
    list.push({
      name: 'groq',
      apiKey: process.env.GROQ_API_KEY,
      model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
      baseUrl: (process.env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/$/, ''),
    });
  }
  return list;
}

async function ask(
  p: Provider,
  messages: ChatMsg[],
  opts: { maxTokens?: number; temperature?: number },
  timeoutMs: number
) {
  const res = await fetch(`${p.baseUrl}/chat/completions`, {
    method: 'POST',
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p.apiKey}` },
    body: JSON.stringify({
      model: p.model,
      messages,
      stream: false,
      temperature: opts.temperature ?? 0.3,
      max_tokens: opts.maxTokens ?? 2048,
    }),
  });
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 200)}`);

  const data = await res.json();
  const choice = data.choices?.[0];
  const text = String(choice?.message?.content ?? '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  if (!text) throw new Error('empty reply');
  return { text, model: p.model, provider: p.name, finish: choice?.finish_reason as string | undefined };
}

export async function chat(
  messages: ChatMsg[],
  opts: { maxTokens?: number; temperature?: number; timeoutMs?: number } = {}
) {
  const list = providers();
  if (list.length === 0) throw new Error('No AI key is set (LLM_API_KEY, GEMINI_API_KEY or GROQ_API_KEY).');

  // share the total time between the providers, so the whole thing stays under the server limit
  const total = opts.timeoutMs ?? 55_000;
  const each = Math.max(8_000, Math.floor(total / list.length));
  const failures: string[] = [];

  for (const p of list) {
    try {
      return await ask(p, messages, opts, each);
    } catch (e: any) {
      const why = `${p.name}: ${e?.name === 'TimeoutError' ? 'timed out' : e?.message || e}`;
      failures.push(why);
      console.error('[llm] provider failed, trying next:', why);
    }
  }

  console.error('[llm] all providers failed:', failures.join(' | '));
  throw new Error('The assistant is busy right now. Please try again in a minute.');
}