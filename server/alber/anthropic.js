// Optional "better brain" for later: set ALBER_PROVIDER=anthropic and
// ANTHROPIC_API_KEY in .env. Not used unless you ask for it.

export async function anthropicReply({ system, history, message }) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error('ANTHROPIC_API_KEY is not set');
  const model = process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-5';
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model,
      max_tokens: 400,
      system,
      messages: [...history, { role: 'user', content: message }],
    }),
  });
  if (!res.ok) throw new Error(`Anthropic ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  const text = data?.content?.map((c) => c.text || '').join('').trim();
  if (!text) throw new Error('Empty reply');
  return { text, label: `Claude · ${model}` };
}
