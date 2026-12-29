'use strict';

/**
 * Unified AI entry point for GeoTeleport (Architecture Rule #3).
 * Supports OpenAI, Anthropic, and Gemini via a single switch statement.
 */

function settings() {
  const provider = String(process.env.AI_PROVIDER || 'openai').toLowerCase();
  const keys = {
    openai: process.env.OPENAI_API_KEY || '',
    anthropic: process.env.ANTHROPIC_API_KEY || '',
    gemini: process.env.GEMINI_API_KEY || '',
  };
  return { provider, configured: Boolean(keys[provider]), keys };
}

async function chat({ message, provider = settings().provider, fetchImpl = (...args) => fetch(...args) } = {}) {
  const prompt = String(message || '').trim().slice(0, 2000);
  if (!prompt) throw Object.assign(new Error('Message is required.'), { status: 400 });

  const cfg = settings();
  const active = String(provider || cfg.provider).toLowerCase();
  const system = 'You are the GeoTeleport support assistant. Help users connect their iPhone/iPad via USB, pick GPS coordinates, export GPX files, and use the Mac app safely.';

  switch (active) {
    case 'openai': {
      if (!cfg.keys.openai) break;
      const res = await fetchImpl('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${cfg.keys.openai}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: process.env.OPENAI_MODEL || 'gpt-4o-mini', messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }] }),
      });
      const data = await res.json();
      return { provider: 'openai', reply: data?.choices?.[0]?.message?.content?.trim() || 'No response.' };
    }
    case 'anthropic': {
      if (!cfg.keys.anthropic) break;
      const res = await fetchImpl('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'x-api-key': cfg.keys.anthropic, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: process.env.ANTHROPIC_MODEL || 'claude-3-5-haiku-latest', max_tokens: 400, system, messages: [{ role: 'user', content: prompt }] }),
      });
      const data = await res.json();
      return { provider: 'anthropic', reply: data?.content?.[0]?.text?.trim() || 'No response.' };
    }
    case 'gemini': {
      if (!cfg.keys.gemini) break;
      const model = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
      const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(cfg.keys.gemini)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: `${system}\n\nUser: ${prompt}` }] }] }),
      });
      const data = await res.json();
      return { provider: 'gemini', reply: data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || 'No response.' };
    }
    default:
      break;
  }

  return {
    provider: 'fallback',
    reply: `GeoTeleport support received your question ("${prompt.slice(0, 80)}"). Make sure your iPhone is unlocked, connected to this Mac via USB, and Developer Mode is enabled. See /setup.html for step-by-step instructions.`,
  };
}

module.exports = { settings, chat };
