# Progress Companion AI configuration

Use server environment variables only. Leave paid plans and automatic top-ups disabled. Model selection cannot enforce account billing. Verify the actual plan and quotas in each dashboard before deploying.

| Setting | Behavior |
| --- | --- |
| GROQ_API_KEY | Existing default. Configure separately for the Supabase analyze-food function. |
| CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_AI_TOKEN | Required credentials for either Cloudflare option. Use a Workers AI token scoped to this account. |
| AI_CF_TEXT=true | Allow text fallback to Cloudflare Workers AI Llama 3.3 70B after Groq. |
| AI_CF_EMBEDDINGS=true | Allow Cloudflare Qwen3 embeddings. Independent of text fallback. |
| OPENROUTER_API_KEY and AI_OPENROUTER_TEXT=true | Allow openrouter/free as the final text fallback. Require providers that deny data collection and zero prompt/completion pricing. |

All optional switches default off. Enabling text fallback permits sending the entire text request, including personal fitness history, to the enabled providers. OpenRouter may choose different downstream providers. Review data-handling terms and obtain appropriate user consent first. Image inputs stay on Groq. Do not send sensitive material to unapproved providers.

Groq uses GPT-OSS 120B first, or 20B first for requests of 128 output tokens or less. Allow up to 256 additional tokens for reasoning within the 4096 cap. Qwen 3.8 27B handles images. Timeouts, free plan limits and provider availability can still prevent generation. The health endpoint checks Groq model listing only.

Streaming chat allows 20 requests per authenticated user per UTC day per running process. This includes cache hits. Restarts and multiple instances can reset or multiply the allowance. Use shared atomic counters for a deployment-wide quota. Simple chat responses are cached by user and locale. Weekly plans keep the existing database generation limit.

Embedding helpers accept up to 32 texts of 8192 characters each and expect 1024 dimensions. Missing keys, invalid input and provider failures return empty vectors. No database or retrieval changes are included. Do not mix existing vectors from other models with these embeddings.

## Verification and rollback

Run `node --test tests/ai-providers.test.mjs` with Node 24. No provider account is needed. In staging, use a synthetic account to check chat streaming, a full seven-day plan, a sample food photo and optional embeddings. Check provider dashboards for actual requests and billing. Deploy the Supabase function separately from Next.js. To disable optional providers, unset the switches and redeploy. To roll back the code, revert the migration commit and redeploy both services. Earlier Groq model IDs may be unavailable.
