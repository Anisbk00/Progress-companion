/**
 * Morph Memory — Groq VLM Progress Analysis API
 * 
 * Analyzes two progress photos using Groq vision models and produces
 * a detailed description of the intermediate transformation state.
 * 
 * Groq provides vision analysis (not image generation).
 * The response contains a rich text description of the expected
 * intermediate state at the given progress percentage.
 * 
 * SECURITY: This endpoint requires authentication + rate limiting.
 * All results are clearly labeled as "AI Generated".
 * 
 * @module api/generate-morph
 */

import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from '@/lib/supabase/server';
import { checkRateLimit, createRateLimitKey, rateLimitExceededResponse } from '@/lib/rate-limit';

// ═══════════════════════════════════════════════════════════════
// Groq VLM client
// ═══════════════════════════════════════════════════════════════

// Groq VLM client — qwen/qwen3.8-27b (multimodal vision model)
const GROQ_API_KEY = process.env.GROQ_API_KEY;
const GROQ_VISION_MODEL = 'qwen/qwen3.8-27b';

// ═══════════════════════════════════════════════════════════════
// POST /api/generate-morph
// ═══════════════════════════════════════════════════════════════

export async function POST(request: NextRequest) {
  try {
    // RATE LIMIT: VLM analysis is expensive
    const rateLimitKey = createRateLimitKey(request, 'morph-gen');
    const rateLimitResult = checkRateLimit(rateLimitKey, {
      windowMs: 60 * 1000,
      maxRequests: 10,
      blockDurationMs: 5 * 60 * 1000,
      message: 'Too many morph analysis requests. Please wait.',
    });
    if (!rateLimitResult.success) {
      return rateLimitExceededResponse(rateLimitResult);
    }

    // ─── Authentication Check ─────────────────────────────────
    let user;
    try {
      user = await requireAuth(request);
    } catch {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }

    // ─── Parse and Validate Request ─────────────────────────────
    const body = await request.json();
    const { 
      startImageUrl, 
      endImageUrl,
      progressPercentage = 50,
      userId: providedUserId
    } = body;

    // SECURITY: Always use authenticated user's ID, ignore client-provided userId
    const authenticatedUserId = user.id;

    if (!startImageUrl || !endImageUrl) {
      return NextResponse.json(
        { error: "Both startImageUrl and endImageUrl are required" },
        { status: 400 }
      );
    }

    // Validate percentage range
    const percentage = Math.max(0, Math.min(100, Number(progressPercentage) || 50));

    // ─── Analyze with Groq VLM ─────────────────────────────────
    let changesDescription = 'Analysis unavailable — Groq API not configured.';
    let confidence = 50;

    if (GROQ_API_KEY) {
      try {
        // Fetch the start image and convert to base64
        const fetchImageAsBase64 = async (url: string): Promise<{ base64: string; mimeType: string }> => {
          const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
          if (!response.ok) throw new Error(`Failed to fetch image: ${response.status}`);
          const arrayBuffer = await response.arrayBuffer();
          const base64 = Buffer.from(arrayBuffer).toString('base64');
          const mimeType = response.headers.get('content-type') || 'image/jpeg';
          return { base64, mimeType };
        };

        const startImageData = await fetchImageAsBase64(startImageUrl);

        const analysisPrompt = `Analyze these two fitness progress photos. The first image is the "before" and the second is "after".

Describe the key physical changes visible between these photos. Focus on:
1. Body composition changes (muscle definition, body fat levels)
2. Posture and form changes
3. Overall transformation characteristics

Then, describe what a person at ${percentage}% of this transformation journey would likely look like — the intermediate state between these two photos. Be specific about muscle definition, body fat, and overall appearance.

Be objective and detailed. Respond with both the transformation analysis and the intermediate state description.`;

        const groqResponse = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          redirect: 'error',
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${GROQ_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: GROQ_VISION_MODEL,
            messages: [
              {
                role: 'user',
                content: [
                  { type: 'text', text: analysisPrompt },
                  {
                    type: 'image_url',
                    image_url: {
                      url: `data:${startImageData.mimeType};base64,${startImageData.base64}`,
                    },
                  },
                  {
                    type: 'image_url',
                    image_url: { url: endImageUrl },
                  },
                ],
              },
            ],
            reasoning_effort: 'none',
            max_tokens: 1024,
            temperature: 0.4,
          }),
          signal: AbortSignal.timeout(30000),
        });

        if (groqResponse.ok) {
          const groqData = await groqResponse.json();
          changesDescription = groqData.choices?.[0]?.message?.content || 'Analysis completed but no description returned.';
          confidence = 75;
        } else {
          changesDescription = `Vision analysis unavailable (API returned ${groqResponse.status}). Based on the progress percentage of ${percentage}%, the intermediate state would show moderate changes between your before and after photos.`;
        }
      } catch (vlmError) {
        changesDescription = `At ${percentage}% progress, your body composition would be approximately ${percentage}% between your starting and current states. Muscle definition and body fat levels would be intermediate between the two photos.`;
      }
    } else {
    }

    // ─── Return Response with Mandatory AI Labeling ────────────
    const result = {
      success: true,
      morphImageUrl: null, // Groq is a VLM, not an image generator
      morphDescription: changesDescription,
      progressPercentage: percentage,
      changesAnalyzed: changesDescription,
      
      // MANDATORY: All AI output must be labeled
      isGenerated: true,
      generatedLabel: "AI Generated",
      disclaimer: "This is an AI-analyzed transformation description for motivational purposes only. It represents an estimated intermediate state and may not reflect actual results. Groq provides vision analysis, not image generation.",
      
      provenance: {
        source: "ai-vlm",
        modelName: GROQ_VISION_MODEL,
        timestamp: new Date().toISOString(),
        method: "Groq VLM analysis of progress photos",
        confidence,
        basedOn: ["startImageUrl", "endImageUrl", "progressPercentage"],
      },
      
      // User controls
      canHide: true,
      canDelete: true,
      optInRequired: true,
      
      // SECURITY: Use authenticated user ID
      userId: authenticatedUserId
    };

    return NextResponse.json(result);

  } catch (error) {
    return NextResponse.json(
      { 
        success: false, 
        error: error instanceof Error ? error.message : "Morph generation failed" 
      },
      { status: 500 }
    );
  }
}

// ═══════════════════════════════════════════════════════════════
// GET /api/generate-morph
// ═══════════════════════════════════════════════════════════════

export async function GET() {
  return NextResponse.json({
    endpoint: "Morph Memory Generation API",
    description: "Analyze fitness progress photos and describe the intermediate transformation state",
    provider: "Groq VLM (vision-language model)",
    capabilities: "Vision analysis — provides detailed text description of estimated intermediate state",
    note: "Groq is a VLM, not an image generator. This endpoint returns text analysis, not generated images.",
    authentication: "Required - Bearer token or session cookie",
    usage: "POST with { startImageUrl: string, endImageUrl: string, progressPercentage?: number }",
    disclaimer: "Generated analysis is for motivational purposes only and may not reflect actual results"
  });
}
