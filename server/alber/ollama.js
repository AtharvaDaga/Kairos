// Local, free LLM through Ollama (https://ollama.com). Nothing leaves your laptop.

export async function ollamaReply({ system, history, message }) {
  const host = (process.env.OLLAMA_HOST || 'http://127.0.0.1:11434').replace(/\/$/, '');
  const model = process.env.OLLAMA_MODEL || 'llama3.2:3b';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), Number(process.env.OLLAMA_TIMEOUT_MS || 90000));
  try {
    const res = await fetch(`${host}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: ctrl.signal,
      body: JSON.stringify({
        model,
        stream: false,
        messages: [{ role: 'system', content: system }, ...history, { role: 'user', content: message }],
        options: { temperature: 0.6, num_predict: 320 },
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Ollama ${res.status}: ${body.slice(0, 200)}`);
    }
    const data = await res.json();
    const text = data?.message?.content?.trim();
    if (!text) throw new Error('Ollama returned an empty reply');
    return { text, label: `Ollama · ${model}` };
  } finally {
    clearTimeout(timer);
  }
}
