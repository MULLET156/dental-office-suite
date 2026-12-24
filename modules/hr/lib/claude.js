'use strict';
// The Anthropic Messages API with plain fetch (no SDK). The key comes from
// the Dashboard (module.env) and is never logged or shown.
const API_URL = 'https://api.anthropic.com/v1/messages';
const DEFAULT_MODEL = 'claude-sonnet-5-5'; // until the Dashboard sends TDC_AI_MODEL

class ClaudeError extends Error {
  constructor(message, { status, code } = {}) { super(message); this.name = 'ClaudeError'; this.status = status; this.code = code; }
}

/** The API wants an exact name. "Opus5.6", "opus 5.6" and "Claude Opus 5.6" all mean claude-opus-5-6. */
function modelId(s) {
  const t = String(s || '').trim(); const m = t.match(/^(?:claude[\s_-]*)?(fable|mythos|opus|sonnet|haiku)[\s_-]*(\d{1,2})(?:[\s._-]+(\d{1,2}))?$/i);
  return m ? `claude-${m[1].toLowerCase()}-${m[2]}${m[3] ? `-${m[3]}` : ''}` : t;
}
/** A streamed answer, put together again. Long checks take many minutes, and a plain request is cut off after 5. */
async function readStream(res) {
  const out = { content: [], stop_reason: null }; const part = []; const dec = new TextDecoder(); let buf = ''; let ended = false;
  const take = (e) => {
    if (e.type === 'error') throw new ClaudeError(e.error?.type === 'overloaded_error' ? 'Claude is busy right now. Wait a moment and try again.' : `Claude stopped half way${e.error?.message ? `: ${String(e.error.message).slice(0, 200)}` : '.'}`, { code: e.error?.type || 'api' });
    if (e.type === 'content_block_start') { out.content[e.index] = { ...e.content_block }; part[e.index] = ''; }
    if (e.type === 'content_block_delta') { const b = out.content[e.index]; const d = e.delta; if (d.type === 'text_delta') b.text = (b.text || '') + d.text; else if (d.type === 'input_json_delta') part[e.index] += d.partial_json; else if (d.type === 'thinking_delta') b.thinking = (b.thinking || '') + d.thinking; else if (d.type === 'signature_delta') b.signature = (b.signature || '') + d.signature; else if (d.type === 'citations_delta') b.citations = [...(b.citations || []), d.citation]; }
    if (e.type === 'content_block_stop' && part[e.index]) { try { out.content[e.index].input = JSON.parse(part[e.index]); } catch { out.cut = true; } }
    if (e.type === 'message_delta' && e.delta) { out.stop_reason = e.delta.stop_reason; if (e.delta.container) out.container = e.delta.container; } if (e.type === 'message_stop') ended = true;
  };
  for await (const c of res.body) { buf += dec.decode(c, { stream: true }); let i; while ((i = buf.search(/\r?\n\r?\n/)) >= 0) { const ev = buf.slice(0, i); buf = buf.slice(i).replace(/^\r?\n\r?\n/, ''); const data = ev.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('\n'); if (data) take(JSON.parse(data)); } }
  if (!ended) throw new ClaudeError('The connection to Claude was cut off. Please try again.', { code: 'cut_off' });
  if (out.cut || out.stop_reason === 'max_tokens') throw new ClaudeError('Claude’s answer was too long to finish. Please try again.', { code: 'too_long' });
  return out;
}

// The key is read on every call (getApiKey), so a key entered in the Dashboard
// (Settings → Connections → module.env) works without a restart.
function createClaude({ apiKey, getApiKey = () => apiKey, fetch = globalThis.fetch, timeoutMs = 1800000 }) {
  // Claude 5.5 models refuse forced tool choice (`any`/`tool`) with a 400, and thinking is on by
  // default: send `auto` only, no sampling settings, and leave room for thinking (#15).
  async function message({ model, system, messages, tools, maxTokens = 48000, effort }) {
    apiKey = getApiKey();
    if (!apiKey) throw new ClaudeError('The Anthropic key is not set. Enter it in Dashboard → Settings → Connections.', { code: 'config' });
    let res;
    try {
      res = await fetch(API_URL, {
        method: 'POST',
        redirect: 'error',
        headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model: modelId(model) || DEFAULT_MODEL, stream: true, max_tokens: maxTokens, system, messages, tools, tool_choice: { type: 'auto' }, ...(effort ? { output_config: { effort } } : {}) }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      const why = e && e.name === 'TimeoutError' ? 'took too long' : 'could not be reached';
      throw new ClaudeError(`Claude ${why}. Try again.`, { code: 'unreachable' });
    }
    if (res.ok && /event-stream/.test((res.headers && res.headers.get('content-type')) || '')) {
      try { return await readStream(res); } catch (e) { if (e instanceof ClaudeError) throw e; throw new ClaudeError(e && e.name === 'TimeoutError' ? 'Claude took too long. Try again.' : 'The connection to Claude was cut off. Please try again.', { code: 'cut_off' }); }
    }
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch { /* not JSON */ }
    if (!res.ok) {
      const kind = data?.error?.type || '';
      // Shown capped, so the page can say why.
      const said = String(data?.error?.message || '').replace(/\s+/g, ' ').trim().slice(0, 200);
      let msg = `Claude answered with an error (${res.status}${kind ? ` ${kind}` : ''})${said ? `: ${said}` : '.'}`;
      if (/credit balance/i.test(said)) msg = 'The Anthropic account is out of credit. Add credit at console.anthropic.com → Billing, then try again.';
      else if (/spend(ing)? limit|usage limit/i.test(said)) msg = 'The Anthropic account reached its spend limit. Raise it at console.anthropic.com → Limits, then try again.';
      else if (res.status === 401) msg = 'The Anthropic key was refused. Check it in Dashboard → Settings → Connections.';
      else if (res.status === 404 && /model/i.test(data?.error?.message || '')) msg = `Claude has no model called “${String(model || DEFAULT_MODEL).slice(0, 60)}”. Change Claude model in Settings → Connections: for example claude-sonnet-5-6 or claude-opus-5-6.`;
      else if (res.status === 429 || res.status === 529) msg = 'Claude is busy right now. Wait a moment and try again.';
      throw new ClaudeError(msg, { status: res.status, code: kind || 'api' });
    }
    if (!data || !Array.isArray(data.content)) throw new ClaudeError('Claude sent an answer this page could not read.', { code: 'bad_answer' });
    return data;
  }
  return { message, ready: () => Boolean(getApiKey()) };
}

module.exports = { createClaude, modelId, ClaudeError, DEFAULT_MODEL, API_URL };
