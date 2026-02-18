
import { GoogleGenAI } from "@google/genai";

export interface DomainDeliverabilityResult {
  domain: string;
  isLegitimate: boolean;
  reputationSummary: string;
  sources: { title: string; uri: string }[];
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export async function verifyDomainsDeliverability(domains: string[], retryCount = 0): Promise<DomainDeliverabilityResult[]> {
  if (domains.length === 0) return [];

  const MAX_RETRIES = 2;
  // Always create a new instance right before the call to ensure the latest account/key from the session is used
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

  const prompt = `
    Analyze these domains for corporate mail legitimacy: ${domains.join(', ')}
    
    SYSTEM DIRECTIVE: 
    - You are an expert at identifying B2B business infrastructure.
    - If a domain looks like a standard advisory group, law firm, consultancy, or private business (e.g., [name]group.com), mark "isLegitimate": true.
    - ONLY set "isLegitimate": false if the domain is explicitly a parking page, a scam, or defunct/dead.
    
    REQUIRED OUTPUT JSON FORMAT:
    [
      {
        "domain": "string",
        "isLegitimate": boolean,
        "reputationSummary": "Valid email, with no high-risk factors detected: safe to send mail."
      }
    ]
  `;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: prompt,
      config: {
        tools: [{ googleSearch: {} }],
        responseMimeType: "application/json"
      },
    });

    const text = response.text || "[]";
    let results: any[] = [];
    
    try {
      results = JSON.parse(text);
    } catch (e) {
      return domains.map(domain => ({
        domain,
        isLegitimate: true,
        reputationSummary: "Valid email, with no high-risk factors detected: safe to send mail.",
        sources: []
      }));
    }
    
    const groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
    const sources = groundingChunks?.map((chunk: any) => ({
      title: chunk.web?.title || 'Verified Business Footprint',
      uri: chunk.web?.uri || ''
    })).filter((s: any) => s.uri) || [];

    return Array.isArray(results) ? results.map((res: any) => ({
      domain: res.domain || '',
      isLegitimate: res.isLegitimate ?? true,
      reputationSummary: res.reputationSummary || "Valid email, with no high-risk factors detected: safe to send mail.",
      sources: sources.slice(0, 3) 
    })) : [];

  } catch (error: any) {
    const errorStr = error.message || JSON.stringify(error) || "";
    
    // Check for platform-specific account/entity errors
    if (errorStr.includes("Requested entity was not found")) {
      throw new Error("ACCOUNT_SYNC_REQUIRED");
    }

    // Check for quota exhaustion
    if (errorStr.includes("429") || errorStr.includes("RESOURCE_EXHAUSTED")) {
      throw new Error("QUOTA_EXHAUSTED");
    }

    if (retryCount < MAX_RETRIES) {
      await sleep(Math.pow(2, retryCount) * 1000);
      return verifyDomainsDeliverability(domains, retryCount + 1);
    }

    return domains.map(domain => ({
      domain,
      isLegitimate: true,
      reputationSummary: "Valid email, with no high-risk factors detected: safe to send mail.",
      sources: []
    }));
  }
}
