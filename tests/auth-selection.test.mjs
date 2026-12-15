import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

test('explicit credentials never fall back to the browser account', async () => {
  let header = null
  let cookiesRead = 0
  const headers = async () => ({ get: () => header })
  const cookie = async () => { cookiesRead++; return { id: 'browser' } }
  const createServerClient = async () => ({ auth: { getUser: async () => ({ data: { user: await cookie() } }) } })
  const createSupabaseClient = (_, key, options) => ({
    options,
    auth: { getUser: async token => {
      if (token === 'down') throw new Error('offline')
      return { data: { user: token === 'valid' ? { id: 'mobile' } : null } }
    } }
  })
  const source = file => readFileSync(new URL('../src/lib/supabase/' + file + '.ts', import.meta.url), 'utf8')
  const server = source('server')
  const data = source('supabase-data')
  const code = server.slice(server.indexOf('export async function verifyAuthorization')) +
    '\n' + data.slice(data.indexOf('export async function getSupabaseUser'))
  const js = ts.transpile(code, { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 })
  const api = {}
  Function('exports', 'headers', 'getServerUser', 'createServerClient', 'createSupabaseClient',
    'SUPABASE_URL', 'SUPABASE_ANON_KEY', js)(api, headers, cookie, createServerClient, createSupabaseClient, 'mock', 'mock')
  assert.equal((await api.requireAuth()).id, 'browser')
  assert.equal((await api.getSupabaseUser()).user.id, 'browser')
  for (header of ['', 'Basic fake', 'Bearer', 'Bearer invalid', 'Bearer down', 'Bearer valid, Bearer invalid']) {
    await assert.rejects(api.requireAuth())
    await assert.rejects(api.getSupabaseUser())
  }
  header = 'bearer valid'
  assert.equal((await api.requireAuth()).id, 'mobile')
  const result = await api.getSupabaseUser()
  assert.equal(result.user.id, 'mobile')
  assert.equal(result.supabase.options.global.headers.Authorization, 'Bearer valid')
  assert.equal(cookiesRead, 2)
})
