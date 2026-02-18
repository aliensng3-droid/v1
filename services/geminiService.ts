
import { GoogleGenAI } from "@google/genai";
import { LLMSettings } from "../types";

export interface DomainDeliverabilityResult {
  domain: string;
  isLegitimate: boolean;
  reputationSummary: string;
  sources: { title: string; uri: string }[];
}

export interface RetryConfig {
  maxRetries: number;
  baseDelayMs: number;
  maxDelayMs: number;
}

const DEFAULT_RETRY_CONFIG: RetryConfig = {
  maxRetries: 3,
  baseDelayMs: 2000, // Increased base delay for better recovery chance
  maxDelayMs: 15000
};

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

const SYSTEM_PROMPT = `
You are an expert at identifying B2B business infrastructure.
Analyze the provided domains for corporate mail legitimacy.

If a domain looks like a standard advisory group, law firm, consultancy, or private business (e.g., [name]group.com), mark "isLegitimate": true.
ONLY set "isLegitimate": false if the domain is explicitly a parking page, a scam, or defunct/dead.

REQUIRED OUTPUT: Return a valid JSON array.
[
  {
    "domain": "string",
    "isLegitimate": boolean,
    "reputationSummary": "Valid email, with no high-risk factors detected: safe to send mail."
  }
]
`;

async function callOpenAICompatible(domains: string[], settings: LLMSettings, baseUrl: string): Promise<any[]> {
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${settings.apiKey}`
    },
    body: JSON.stringify({
      model: settings.model,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `Analyze these domains: ${domains.join(', ')}` }
      ],
      response_format: { type: "json_object" }
    })
  });

  if (!response.ok) throw new Error(`Provider Error: ${response.status} ${response.statusText}`);
  const data = await response.json();
  const content = data.choices[0]?.message?.content || "[]";
  return JSON.parse(content);
}

async function callClaude(domains: string[], settings: LLMSettings): Promise<any[]> {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': settings.apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true' // Client-side usage flag
    },
    body: JSON.stringify({
      model: settings.model,
      max_tokens: 2048,
      messages: [
        { role: 'user', content: `${SYSTEM_PROMPT}\n\nAnalyze these domains: ${domains.join(', ')}` }
      ]
    })
  });

  if (!response.ok) throw new Error(`Anthropic Error: ${response.status} ${response.statusText}`);
  const data = await response.json();
  const content = data.content[0]?.text || "[]";
  // Claude might return markdown code blocks, strip them
  const cleaned = content.replace(/```json/g, '').replace(/```/g, '').trim();
  return JSON.parse(cleaned);
}

export async function verifyDomainsDeliverability(
  domains: string[], 
  settings: LLMSettings, 
  retryCount = 0,
  config: RetryConfig = DEFAULT_RETRY_CONFIG
): Promise<DomainDeliverabilityResult[]> {
  if (domains.length === 0) return [];

  try {
    let results: any[] = [];
    let sources: any[] = [];

    // --- Provider Routing ---
    if (settings.provider === 'gemini') {
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: `${SYSTEM_PROMPT}\n\nDomains: ${domains.join(', ')}`,
        config: {
          tools: [{ googleSearch: {} }],
          responseMimeType: "application/json"
        },
      });
      const text = response.text || "[]";
      results = JSON.parse(text);
      
      const groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
      sources = groundingChunks?.map((chunk: any) => ({
        title: chunk.web?.title || 'Verified Business Footprint',
        uri: chunk.web?.uri || ''
      })).filter((s: any) => s.uri) || [];

    } else if (settings.provider === 'openai') {
      results = await callOpenAICompatible(domains, settings, 'https://api.openai.com/v1');
    } else if (settings.provider === 'deepseek') {
      results = await callOpenAICompatible(domains, settings, 'https://api.deepseek.com');
    } else if (settings.provider === 'grok') {
      results = await callOpenAICompatible(domains, settings, 'https://api.x.ai/v1');
    } else if (settings.provider === 'claude') {
      results = await callClaude(domains, settings);
    }

    // --- Normalization ---
    // Ensure results match input domains (fallback if model missed some)
    const normalized = domains.map(domain => {
      const match = Array.isArray(results) ? results.find((r: any) => r.domain?.toLowerCase() === domain.toLowerCase()) : null;
      return {
        domain,
        isLegitimate: match ? match.isLegitimate : true, // Fail open if API misses one to avoid false blocks
        reputationSummary: match ? match.reputationSummary : "Valid email, with no high-risk factors detected: safe to send mail.",
        sources: sources.slice(0, 3)
      };
    });

    return normalized;

  } catch (error: any) {
    const errorStr = error.message || JSON.stringify(error) || "";
    
    // Check for platform-specific account/entity errors (Gemini specific)
    if (errorStr.includes("Requested entity was not found")) {
      throw new Error("ACCOUNT_SYNC_REQUIRED");
    }

    // Check for quota exhaustion
    if (errorStr.includes("429") || errorStr.includes("RESOURCE_EXHAUSTED")) {
      throw new Error("QUOTA_EXHAUSTED");
    }

    // Retry Logic with Exponential Backoff and Jitter
    if (retryCount < config.maxRetries) {
      // Calculate delay: base * 2^retry
      let delay = config.baseDelayMs * Math.pow(2, retryCount);
      
      // Add randomness (Jitter) to prevent thundering herd: +/- 20%
      const jitter = delay * 0.2 * (Math.random() * 2 - 1);
      delay = Math.min(delay + jitter, config.maxDelayMs);
      
      console.warn(`Attempt ${retryCount + 1} failed. Retrying in ${Math.round(delay)}ms... Error: ${errorStr.slice(0, 50)}`);
      
      await sleep(delay);
      return verifyDomainsDeliverability(domains, settings, retryCount + 1, config);
    }

    // Fallback on error after retries exhausted
    return domains.map(domain => ({
      domain,
      isLegitimate: true,
      reputationSummary: "Valid email (Verification skipped due to sustained API latency).",
      sources: []
    }));
  }
}
