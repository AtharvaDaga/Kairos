// Picks Alber's brain. ALBER_PROVIDER in .env:
//   auto (default)  -> local Ollama if it is running, otherwise the built-in coach
//   ollama          -> Ollama only (falls back to built-in coach on error)
//   anthropic       -> Claude API (needs ANTHROPIC_API_KEY), falls back on error
//   rules           -> built-in coach only (instant, offline, free)

import { buildContext, systemPrompt } from './context.js';
import { rulesReply } from './rules.js';
import { ollamaReply } from './ollama.js';
import { anthropicReply } from './anthropic.js';

let ollamaDownUntil = 0; // don't keep retrying a dead Ollama on every message

function cleanHistory(raw) {
  return (Array.isArray(raw) ? raw : [])
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .slice(-8)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 1200) }));
}

export function providerInfo() {
  return { provider: (process.env.ALBER_PROVIDER || 'auto').toLowerCase() };
}

export async function alberChat(body = {}) {
  const message = String(body.message || '').slice(0, 1000);
  const ctx = buildContext(body.context || {});
  const history = cleanHistory(body.history);
  const provider = (process.env.ALBER_PROVIDER || 'auto').toLowerCase();
  const system = systemPrompt(ctx);

  const useOllama = (provider === 'auto' || provider === 'ollama') && Date.now() > ollamaDownUntil;
  if (provider === 'anthropic') {
    try {
      const r = await anthropicReply({ system, history, message });
      return { reply: r.text, brain: r.label };
    } catch (err) {
      console.warn('Alber: Claude API unavailable, using built-in coach:', err.message);
    }
  } else if (useOllama && message) {
    try {
      const r = await ollamaReply({ system, history, message });
      return { reply: r.text, brain: r.label };
    } catch (err) {
      ollamaDownUntil = Date.now() + 30_000;
      console.warn('Alber: Ollama unavailable, using built-in coach:', err.message);
    }
  }
  return { reply: rulesReply(message, ctx), brain: 'Built-in coach' };
}
