import { GoogleGenAI } from '@google/genai';

let cachedClient: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedClient;
}

export function estimateUsdCost(promptTokens: number, outputTokens: number): number {
  // Approximate enterprise flash-tier pricing ($0.15 / 1M input, $0.60 / 1M output)
  const cost = (promptTokens * 0.15 + outputTokens * 0.6) / 1_000_000;
  return Number(cost.toFixed(6));
}

export async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = msg.includes('429') || msg.includes('503') || msg.includes('RESOURCE_EXHAUSTED');
      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      const delayMs = Math.min(4000, 400 * 2 ** (attempt - 1) + Math.floor(Math.random() * 200));
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

export function extractApiErrorInfo(err: unknown, fallbackMessage: string): {
  status: number;
  message: string;
} {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    const retryMatch = raw.match(/retry in\s+([0-9.]+s)/i);
    const retryHint = retryMatch ? ` Please retry in ${retryMatch[1]}.` : ' Please wait ~60s and retry.';
    return {
      status: 429,
      message: `Upstream AI rate limit reached (Free Tier requests-per-minute quota exceeded).${retryHint}`,
    };
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'Gemini API key rejected or missing. Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  return {
    status: 500,
    message: raw || fallbackMessage,
  };
}

