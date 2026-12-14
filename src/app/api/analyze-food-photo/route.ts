/**
 * Food Photo Analysis API
 *
 * Uses Groq (qwen/qwen3.8-27b) for vision analysis.
 * Qwen 3.8 27B is a multimodal model supporting image + text input.
 *
 * Security: Rate limited, MIME-validated, input-sanitized, error-sanitized.
 *
 * @module api/analyze-food-photo
 */

import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseUser } from '@/lib/supabase/supabase-data'
import { checkRateLimit, createRateLimitKey, getClientIp, RATE_LIMITS, getRateLimitHeaders } from '@/lib/rate-limit'
import { validateContentType, sanitizeErrorForClient, secureJsonResponse } from '@/lib/api-security'
import { validateAiOutput } from '@/lib/ai-security'
import { logger } from '@/lib/logger'
import sharp from 'sharp'

export const maxDuration = 60

// ─── Security Constants ────────────────────────────────────────

/** Allowed MIME types for food photo analysis */
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
])

/** Maximum base64 payload size — Groq's base64 image limit is 4MB.
 *  We enforce 3.8MB to leave room for the text prompt in the request body. */
const MAX_BASE64_LENGTH = 3_800_000

/** Maximum image dimensions to prevent memory bomb */
const MAX_IMAGE_PIXELS = 4096 * 4096 // 16MP

// ─── AI Prompt ─────────────────────────────────────────────────
// NOTE: qwen3.8-27b is a reasoning model — it emits <think>...</think>
// blocks before the answer. The parser strips these. The prompt guides
// the model to reason through portion estimation, cooking methods, and
// per-item macro calculation BEFORE producing the final JSON.

const FOOD_ANALYSIS_PROMPT = `You are an expert nutritionist and dietitian analyzing food images with precision. Your analysis must be as accurate and reliable as possible.

STEP 1 — CLASSIFY: Is this food or a beverage meant for human consumption?
- Food = edible/drinkable items consumed as a meal, snack, or beverage
- NOT food: people, animals, buildings, furniture, electronics, landscapes, documents, vehicles
- Plates, utensils, packaging = NOT food (but the food ON them IS)
- Raw ingredients, spices, unprepared items = ARE food
- If ANY doubt, respond: {"isFood": false}

STEP 2 — ANALYZE (reason in your thinking block):
For each food item visible, reason through these steps carefully:

  a) IDENTIFY: What is it specifically? (e.g., "grilled chicken breast", "white rice", "steamed broccoli")

  b) PORTION SIZE — Estimate grams using MULTIPLE visual references:
     - Standard dinner plate ≈ 26cm diameter (fill ratio matters: ¼ plate protein, ¼ starch, ½ vegetables)
     - Standard bowl ≈ 250ml capacity (rice/pasta fills ~150-200g cooked when ¾ full)
     - Palm-sized meat portion (no fingers) ≈ 100g, full hand ≈ 150g, both hands ≈ 250g
     - Cupped hand of rice/pasta ≈ 150g cooked, two cupped hands ≈ 300g
     - Fist-sized vegetable portion ≈ 100g, two fists ≈ 200g
     - Deck of cards ≈ 85g meat (USDA reference)
     - Tennis ball ≈ 150g fruit/vegetable
     - Standard glass ≈ 250ml, large glass ≈ 350ml
     - Restaurant portions are typically 1.5-2x home portions

  c) COOKING METHOD — Identify preparation (affects calorie density significantly):
     - Deep-fried: +50-70% calories from oil absorption (~15-20g oil absorbed)
     - Pan-fried/sautéed: +15-25% calories (~8-12g oil used, 60-80% absorbed)
     - Grilled/roasted: minimal added fat (~1-2g if oiled lightly)
     - Steamed/boiled: no added fat
     - Raw: no added fat
     - Oil-based sauce/dressing: ~10g oil per tablespoon (~90 cal)

  d) LOOKUP MACRO DENSITY — Use these USDA reference values (per 100g):
     Format: food:cal,P,C,F (calories, protein, carbs, fat in grams per 100g)
     MEATS: chicken-breast-grilled:165,31,0,3.6 | chicken-thigh:209,26,0,11 | chicken-fried:298,25,9,19 | beef-steak:271,25,0,19 | beef-ground:250,26,0,15 | pork:242,27,0,14 | salmon:208,20,0,13 | tuna-canned:116,26,0,1
     CARBS: white-rice:130,2.7,28,0.3 | brown-rice:123,2.7,26,1 | pasta:131,5,25,1.1 | bread:265,9,49,3.2 | potato-baked:93,2,21,0.1 | fries:312,3.4,41,15 | sweet-potato:90,2,21,0.1
     VEG: broccoli:35,2.4,7,0.4 | carrots:35,0.8,8,0.2 | spinach:23,3,3.8,0.4 | green-beans:35,1.9,8,0.3 | salad-raw:20,1.5,3,0.2
     DAIRY: egg:155,13,1.1,11(1egg≈50g) | cheese:403,25,1.3,33 | yogurt:59,10,3.6,0.4 | milk:61,3.2,4.8,3.3
     LEGUMES: black-beans:132,8.9,24,0.5 | chickpeas:164,9,27,2.6 | lentils:116,9,20,0.4 | almonds:579,21,22,50(30g≈174cal)
     FRUIT: banana:89,1.1,23,0.3(1med≈118g) | apple:52,0.3,14,0.2(1med≈182g) | orange:47,0.9,12,0.1
     DRINKS: oj:45,0.7,10,0.2(250ml≈113cal) | soda:42,0,10.6,0(330ml≈139cal) | coffee:1,0.1,0,0 | latte:56,3,5,3(250ml)
     FATS: olive-oil:884,0,0,100(1tbsp≈120cal) | mayo:680,1,0.6,75(1tbsp≈94cal) | tomato-sauce:29,1.6,6,0.2 | ketchup:112,1.7,26,0.4(1tbsp≈20cal)

  e) CALCULATE PER ITEM: grams × (density/100)
     Example: 150g grilled chicken = 150 × 165/100 = 248 cal, 46.5g protein, 0g carbs, 5.4g fat

  f) VERIFY MATH (critical — do this before outputting JSON):
     - Sum of all detectedItems grams = servingSize? (if not, fix it)
     - Sum of all item calories ≈ total calories? (within ±5 cal)
     - Sum of all item protein ≈ total protein? (within ±0.5g)
     - Sum of all item carbs ≈ total carbs? (within ±0.5g)
     - Sum of all item fat ≈ total fat? (within ±0.5g)
     - If any mismatch, recalculate until consistent

  g) SAUCES & CONDIMENTS: Check for hidden calories:
     - Oil sheen on food ≈ 1-2 tablespoons (120-240 cal)
     - Creamy dressing visible ≈ 2 tablespoons (94 cal per tbsp mayo)
     - Cheese on top ≈ 30g per tablespoon (121 cal)
     - Gravy ≈ 2 tablespoons (31 cal)

STEP 3 — OUTPUT: After your reasoning, output ONLY this JSON (no markdown, no text before/after):
{
  "isFood": true,
  "name": "Brief food name (2-4 words max)",
  "description": "Brief description of the food visible (1 sentence)",
  "calories": number (total calories, MUST equal sum of item calories),
  "protein": number (total grams of protein, MUST equal sum of item protein),
  "carbs": number (total grams of carbohydrates, MUST equal sum of item carbs),
  "fat": number (total grams of fat, MUST equal sum of item fat),
  "fiber": number (total grams of fiber),
  "sugar": number (total grams of sugar),
  "sodium": number (total milligrams of sodium),
  "servingSize": number (MUST equal sum of detectedItems grams),
  "servingUnit": "g" or "ml" or "piece",
  "confidence": number (0.0 to 1.0 — how confident in identification AND macro estimates),
  "detectedItems": [
    {"name": "grilled chicken breast", "grams": 120},
    {"name": "white rice", "grams": 150},
    {"name": "steamed broccoli", "grams": 80}
  ]
}

CRITICAL ACCURACY RULES:
- ALWAYS calculate macros from the density table above, not from memory guesses
- servingSize MUST EXACTLY equal the sum of all detectedItems grams (verify before output)
- Total calories/protein/carbs/fat MUST equal the sum of each item's calculated values
- If the food is not in the density table, use the closest match (e.g., "turkey" → use chicken values)
- For mixed dishes (stew, curry, casserole): identify the main components and estimate each
- For fried foods: ADD 15-20g oil weight to the item's grams AND add ~150 extra calories
- Be CONSERVATIVE: if unsure about portion, estimate on the lower side
- Set confidence below 0.7 if portion size is hard to determine or food is partially hidden
- detectedItems MUST include the estimated gram weight for EACH item
- The JSON must be the LAST thing in your response, after any reasoning
- Do NOT wrap the JSON in markdown code fences`

// ─── Internal: Server-side image resize (guarantees Groq size compliance) ────
// Even if client compression fails or is cached old, the server resizes
// the image to 512px JPEG quality 0.5 before sending to Groq.
// This guarantees base64 < 200KB, well under Groq's 4MB limit.

async function resizeImageForGroq(imageBase64: string, mimeType: string): Promise<{ base64: string; mimeType: string }> {
  const originalBytes = Buffer.byteLength(imageBase64, 'base64')
  logger.info('resizeImageForGroq input', {
    originalBase64Length: imageBase64.length,
    originalBytes,
    originalKB: Math.round(originalBytes / 1024),
    mimeType,
  })

  try {
    const buffer = Buffer.from(imageBase64, 'base64')
    const resized = await sharp(buffer)
      .resize(512, 512, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 50 })
      .toBuffer()

    const resizedBase64 = resized.toString('base64')
    const resizedBytes = Buffer.byteLength(resizedBase64, 'base64')
    logger.info('resizeImageForGroq output', {
      resizedBase64Length: resizedBase64.length,
      resizedBytes,
      resizedKB: Math.round(resizedBytes / 1024),
      reductionPercent: Math.round((1 - resizedBytes / originalBytes) * 100),
    })

    return {
      base64: resizedBase64,
      mimeType: 'image/jpeg',
    }
  } catch (err) {
    logger.error('resizeImageForGroq FAILED — sharp error', {
      error: err instanceof Error ? err.message : String(err),
      errorStack: err instanceof Error ? err.stack?.slice(0, 500) : null,
      originalBytes,
    })
    return { base64: imageBase64, mimeType }
  }
}

// ─── Internal: Groq Vision Call (qwen/qwen3.8-27b) ────────────
// Qwen 3.8 27B is Groq's multimodal vision model — accepts image_url input.
// Confirmed working Aug 2026 (llama-4-scout deprecated, gpt-oss-120b is text-only).

async function callGroqVision(imageBase64: string, mimeType: string): Promise<Record<string, unknown>> {
  const apiKey = process.env.GROQ_API_KEY
  if (!apiKey) {
    throw new Error('NO_API_KEY')
  }

  // Server-side resize: guarantees the base64 image is small enough for Groq
  // (512px JPEG @ 0.5 quality ≈ 30-80KB, well under the 4MB limit)
  const { base64: resizedBase64, mimeType: resizedMime } = await resizeImageForGroq(imageBase64, mimeType)

  const dataUrl = `data:${resizedMime};base64,${resizedBase64}`

  const requestBody = JSON.stringify({
      model: 'qwen/qwen3.8-27b',
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: FOOD_ANALYSIS_PROMPT },
          { type: 'image_url', image_url: { url: dataUrl } },
        ],
      }],
      temperature: 0.2,
      // Groq on_demand TPM limit is 8000. With prompt (~1500) + image (~200) + overhead,
      // max_completion_tokens must be ≤ 2048 to stay under 8000 total.
      max_completion_tokens: 2048,
      top_p: 0.95,
      // 'none' disables the <think> reasoning block entirely.
      // With 'default', reasoning consumed 1500+ tokens → JSON got cut off → AI_INVALID_JSON.
      // With 'none', all 2048 tokens go to the JSON answer. No <think> to strip.
      // The density table in the prompt still guides accurate macro calculation.
      reasoning_effort: 'none',
    })

  // Log the total request body size being sent to Groq
  logger.info('Groq request body size', {
    bodyBytes: Buffer.byteLength(requestBody, 'utf8'),
    bodyKB: Math.round(Buffer.byteLength(requestBody, 'utf8') / 1024),
    promptBytes: Buffer.byteLength(FOOD_ANALYSIS_PROMPT, 'utf8'),
    imageBase64Bytes: Buffer.byteLength(resizedBase64, 'base64'),
    dataUrlBytes: Buffer.byteLength(dataUrl, 'utf8'),
  })

  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    redirect: 'error',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: requestBody,
    signal: AbortSignal.timeout(55000), // 55s — under Vercel's 60s maxDuration
  })

  if (!response.ok) {
    if (response.status === 429) throw new Error('RATE_LIMIT')
    if (response.status === 401) throw new Error('API_KEY_INVALID')

    logger.error('Groq vision API error', { status: response.status })
    throw new Error('AI_SERVICE_ERROR')
  }

  const result = await response.json()
  const message = result.choices?.[0]?.message
  const textContent = message?.content
  // With reasoning_format: 'parsed', reasoning goes into message.reasoning (separate from content)
  const reasoning = message?.reasoning

  if (!textContent) {
    logger.error('AI_EMPTY_RESPONSE — Groq response metadata', {
      hasChoices: !!result.choices,
      choicesLength: result.choices?.length ?? 0,
      finishReason: result.choices?.[0]?.finish_reason,
      hasReasoning: !!reasoning,
      usage: result.usage,
    })
    throw new Error('AI_EMPTY_RESPONSE')
  }

  // Parse JSON from response — with safety bounds
  let cleanContent = textContent.trim()

  // Log the raw text content for debugging (truncated)
  logger.info('AI response size', {
    length: cleanContent.length,
  })

  if (cleanContent.length > 10_000) {
    throw new Error('AI_RESPONSE_TOO_LARGE')
  }

  // Strip <think>...</think> reasoning blocks (qwen3.8-27b emits these)
  cleanContent = cleanContent.replace(/<think>[\s\S]*?<\/think>/gi, '').trim()

  // Also strip unclosed <think> blocks (happens when output is truncated mid-reasoning)
  const thinkOpenIdx = cleanContent.indexOf('<think>')
  const thinkCloseIdx = cleanContent.indexOf('</think>')
  if (thinkOpenIdx >= 0 && thinkCloseIdx < 0) {
    // <think> opened but never closed — remove everything from <think> onward
    cleanContent = cleanContent.slice(0, thinkOpenIdx).trim()
  }

  // Strip markdown code fences
  if (cleanContent.startsWith('```json')) cleanContent = cleanContent.slice(7)
  else if (cleanContent.startsWith('```')) cleanContent = cleanContent.slice(3)
  if (cleanContent.endsWith('```')) cleanContent = cleanContent.slice(0, -3)
  cleanContent = cleanContent.trim()

  // If still not starting with '{', try to extract the JSON object
  if (!cleanContent.startsWith('{')) {
    const jsonMatch = cleanContent.match(/\{[\s\S]*\}/)
    if (jsonMatch) {
      cleanContent = jsonMatch[0]
    } else {
      // No closing } found — JSON might be truncated. Try to extract from { to end
      // and auto-close it.
      const startIdx = cleanContent.indexOf('{')
      if (startIdx >= 0) {
        let partial = cleanContent.slice(startIdx).trim()
        // Count unmatched braces
        let opens = 0
        for (const ch of partial) {
          if (ch === '{') opens++
          else if (ch === '}') opens--
        }
        // Auto-close missing braces
        if (opens > 0) {
          partial += '}'.repeat(opens)
          logger.warn('AI response was truncated — auto-closed JSON braces', {
            bracesAdded: opens,
          })
        }
        try {
          return JSON.parse(partial) as Record<string, unknown>
        } catch {
          // Fall through to error below
        }
      }

      // Log what we got so we can see why JSON extraction failed
      logger.error('AI_INVALID_JSON — no JSON object found')
      throw new Error('AI_INVALID_JSON')
    }
  }
  cleanContent = cleanContent.replace(/[\r\n]+/g, ' ').trim()

  // Validate AI output for XSS/safety before parsing
  const { sanitized, safe } = validateAiOutput(cleanContent)
  if (!safe) {
    logger.warn('AI output failed safety validation')
  }

  // Safe JSON parse with prototype pollution protection
  try {
    return JSON.parse(sanitized) as Record<string, unknown>
  } catch (parseErr) {
    logger.error('AI_INVALID_JSON — JSON.parse failed')
    throw new Error('AI_INVALID_JSON')
  }
}

// ─── Internal: Image Parsing with MIME Validation ──────────────

function parseImage(body: { image: string }): { base64Data: string; mimeType: string } {
  const image = body.image

  if (!image || typeof image !== 'string') {
    throw new Error('INVALID_IMAGE')
  }

  // Enforce max payload size
  if (image.length > MAX_BASE64_LENGTH) {
    throw new Error('IMAGE_TOO_LARGE')
  }

  if (image.startsWith('data:')) {
    const matches = image.match(/^data:([^;]+);base64,([A-Za-z0-9+/=]+)$/)
    if (!matches) {
      throw new Error('INVALID_IMAGE_FORMAT')
    }

    const mimeType = matches[1]
    const base64Data = matches[2]

    // Validate MIME type against allowlist
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      throw new Error('UNSUPPORTED_IMAGE_TYPE')
    }

    // Validate base64 is not suspiciously small (empty/invalid image)
    if (base64Data.length < 100) {
      throw new Error('INVALID_IMAGE')
    }

    return { base64Data, mimeType }
  }

  throw new Error('INVALID_IMAGE_FORMAT')
}

// ─── Internal: Build Response ──────────────────────────────────

function buildResponse(food: Record<string, unknown>) {
  if (food.isFood === false) {
    return {
      success: true,
      isFood: false,
    }
  }

  return {
    success: true,
    isFood: true,
    food: {
      name: String(food.name || 'Unknown Food').slice(0, 100),
      description: String(food.description || '').slice(0, 200),
      calories: Math.max(0, Number(food.calories) || 0),
      protein: Math.max(0, Number(food.protein) || 0),
      carbs: Math.max(0, Number(food.carbs) || 0),
      fat: Math.max(0, Number(food.fat) || 0),
      fiber: food.fiber ? Math.max(0, Number(food.fiber)) : undefined,
      sugar: food.sugar ? Math.max(0, Number(food.sugar)) : undefined,
      sodium: food.sodium ? Math.max(0, Number(food.sodium)) : undefined,
      servingSize: Math.max(1, Number(food.servingSize) || 100),
      servingUnit: ['g', 'ml', 'piece'].includes(String(food.servingUnit)) ? String(food.servingUnit) : 'g',
      confidence: (() => {
        const rawConf = Number(food.confidence) || 0.7
        const foodName = String(food.name || '').trim().toLowerCase()
        const isUnidentified = /unknown|unidentified|could not identify|not recognizable|cannot determine/i.test(foodName)
        return Math.min(1, Math.max(0, isUnidentified ? 0.2 : rawConf))
      })(),
      detectedItems: Array.isArray(food.detectedItems)
        ? food.detectedItems.slice(0, 10).map((item: any) => {
            // New format: {name, grams} — preserve both fields
            if (item && typeof item === 'object' && item.name) {
              return {
                name: String(item.name).slice(0, 100),
                grams: Math.max(0, Math.round(Number(item.grams) || 0)),
              };
            }
            // Old format: plain string — convert with default 0g
            return { name: String(item).slice(0, 100), grams: 0 };
          })
        : [],
    },
    provider: 'ai',
    model: 'AI Vision',
  }
}

// ─── Error Code → HTTP Status Map ──────────────────────────────

const ERROR_STATUS_MAP: Record<string, { status: number; message: string }> = {
  UNAUTHORIZED:            { status: 401, message: 'Unauthorized' },
  RATE_LIMIT:              { status: 429, message: 'AI service rate limited — please try again in a moment' },
  API_KEY_INVALID:         { status: 503, message: 'AI service not configured' },
  NO_API_KEY:              { status: 503, message: 'AI service not configured' },
  AI_SERVICE_ERROR:        { status: 502, message: 'AI service temporarily unavailable' },
  AI_EMPTY_RESPONSE:       { status: 502, message: 'AI service returned an empty response' },
  AI_INVALID_JSON:         { status: 502, message: 'AI service returned an invalid response' },
  AI_RESPONSE_TOO_LARGE:   { status: 502, message: 'AI service response was too large' },
  INVALID_IMAGE:           { status: 400, message: 'Invalid image data' },
  INVALID_IMAGE_FORMAT:    { status: 400, message: 'Invalid image format — only base64 data URLs are supported' },
  UNSUPPORTED_IMAGE_TYPE:  { status: 400, message: `Unsupported image type — allowed: ${[...ALLOWED_MIME_TYPES].join(', ')}` },
  IMAGE_TOO_LARGE:         { status: 413, message: 'Image too large — maximum 5MB' },
}

// ─── POST Handler ──────────────────────────────────────────────

export async function POST(request: NextRequest) {
  try {
    // 1. Rate limit check (AI-standard: 30 req/min)
    const ip = getClientIp(request)
    const rlKey = createRateLimitKey(request, 'ai-food-photo')
    const rlResult = checkRateLimit(rlKey, RATE_LIMITS.AI_STANDARD)
    if (!rlResult.success) {
      return NextResponse.json(
        { error: RATE_LIMITS.AI_STANDARD.message, code: 'RATE_LIMITED', retryAfter: rlResult.retryAfter },
        { status: 429, headers: getRateLimitHeaders(rlResult, RATE_LIMITS.AI_STANDARD) }
      )
    }

    // 2. Content-Type validation
    const ctCheck = validateContentType(request, 'application/json')
    if (!ctCheck.valid && ctCheck.error) {
      return ctCheck.error
    }

    // 3. Authentication
    const { user } = await getSupabaseUser()
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // 4. Parse body
    let body: any
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }

    // 5. Schema validation
    const { AnalyzeFoodPhotoSchema } = await import('@/lib/validation')
    const parseResult = AnalyzeFoodPhotoSchema.safeParse(body)
    if (!parseResult.success) {
      return NextResponse.json(
        { error: 'Invalid input', details: parseResult.error.flatten() },
        { status: 400 }
      )
    }

    // 6. Parse and validate image (MIME, size, format)
    const { base64Data, mimeType } = parseImage(body)

    // 7. Call AI vision model (Groq qwen3.8-27b)
    const aiResult = await callGroqVision(base64Data, mimeType)

    // 8. Build and return structured response
    const response = buildResponse(aiResult)
    return secureJsonResponse(response)

  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)

    // Look up known error codes
    const known = ERROR_STATUS_MAP[msg]
    if (known) {
      // For AI_INVALID_JSON / AI_EMPTY_RESPONSE, include the code so the client
      // can distinguish "Groq returned garbage" from "Groq returned nothing"
      return secureJsonResponse(
        { error: known.message, code: msg },
        { status: known.status }
      )
    }

    // Unknown errors — sanitize for client, log internally
    logger.error('Food photo analysis failed')
    const safeMessage = sanitizeErrorForClient(error, 'Failed to analyze food photo')
    return secureJsonResponse({ error: safeMessage }, { status: 500 })
  }
}
