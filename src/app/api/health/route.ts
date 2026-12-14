import { NextResponse } from 'next/server';

/**
 * GET /api/health
 * Health check endpoint for production monitoring
 * SECURITY: Does not expose any secrets or env details, only connectivity status
 */
export async function GET() {
  const GROQ_API_KEY = process.env.GROQ_API_KEY;
  const keyExists = !!GROQ_API_KEY;
  
  // Test Groq API connectivity with a minimal request
  let groqStatus: 'ok' | 'error' | 'not_configured' = 'not_configured';
  let groqError = '';
  
  if (keyExists) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      
      const resp = await fetch('https://api.groq.com/openai/v1/models', {
        headers: { Authorization: 'Bearer ' + GROQ_API_KEY },
        redirect: 'error',
        cache: 'no-store',
        signal: controller.signal,
      });
      
      clearTimeout(timeout);
      
      if (resp.ok) {
        groqStatus = 'ok';
      } else {
        groqStatus = 'error';
        groqError = 'HTTP ' + resp.status;
      }
    } catch (err) {
      groqStatus = 'error';
      groqError = err instanceof Error ? err.message : String(err);
    }
  }
  
  return NextResponse.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    ai: {
      groq: {
        configured: keyExists,
        status: groqStatus,
        error: groqError || undefined,
      },
    },
  }, { status: 200 });
}
