# Progress Companion implementation prompt

Work from the current GitHub branch. Trace the Next.js routes, shared services and Supabase function before editing. Treat each item as an acceptance check.

1. Preserve existing client contracts, authentication, localized errors, templates and incremental streaming.
2. Replace retired models throughout. Use Groq GPT-OSS 120B for coaching and planning, 20B for quick work and fallback, Qwen 3.8 for photos.
3. Centralize text dispatch. Allow Cloudflare Llama and OpenRouter free routing only with explicit server configuration and approval for the data sent. Never forward photos to text providers.
4. Bound attempts and timeouts. Retry transient failures before output only. Propagate cancellation and prevent duplicate stream content.
5. Keep credentials server-side. Reject arbitrary models, redirects and paid OpenRouter routes. Never log prompts or upstream response bodies.
6. Implement optional validated Cloudflare embeddings. Preserve empty results when disabled or unavailable. Distinguish embeddings from persistent retrieval.
7. Limit authenticated coaching requests by user and isolate cached responses. Document limits of in-memory state.
8. Test provider selection, errors, streaming, privacy boundaries, quotas and embeddings offline. Check TypeScript and review diffs.
9. Document opt-in flags, free account requirements, rollback and live smoke checks. Never enable billing, transmit real user data during testing or change production settings.
10. Commit to a review branch. Report actual tests, remaining gaps and deployment prerequisites.
