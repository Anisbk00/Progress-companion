import { completion, FAST_MODEL } from '@/lib/ai/providers'
import { classificationRules, inCoachScope } from './topic'

export async function allowCoachTopic(message: string, signal: AbortSignal, previous?: () => Promise<string | undefined>) {
  return inCoachScope(message, async input => {
    const response = await completion({
      messages: [{ role: 'system', content: classificationRules }, { role: 'user', content: input }],
      temperature: 0, max_tokens: 12, stream: false,
    }, FAST_MODEL, 8000, signal)
    const result = await response.json()
    return result?.choices?.[0]?.message?.content
  }, previous)
}
