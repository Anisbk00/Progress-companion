import type { IronCoachStreamChunk } from './hybrid/types';

export async function readCoachStream(
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal,
  onChunk: (chunk: IronCoachStreamChunk) => void,
) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let hasText = false;
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', cancel);
  try {
    while (true) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split('\n');
      buffer = done ? '' : lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        const chunk: IronCoachStreamChunk = JSON.parse(line);
        if (chunk.type === 'error') throw new Error('Coach unavailable');
        if (chunk.type === 'done' && hasText) return;
        if (chunk.type === 'token' && typeof chunk.token === 'string') {
          if (chunk.token.trim()) hasText = true;
        } else if (chunk.type !== 'meta') {
          throw new Error('Invalid coach response');
        }
        onChunk(chunk);
      }
      if (done) throw new Error('Incomplete coach response');
    }
  } finally {
    signal.removeEventListener('abort', cancel);
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
