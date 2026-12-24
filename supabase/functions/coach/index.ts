// Supabase Edge Function (Deno). The coach's line to Gemini.
//  • Signed-in user, body { kind: 'tip' | 'routine', date, minutes } → Gemini's answer as JSON, or null
// It reads that person's own synced copy, so nobody can send it anything else.
// Secrets: GEMINI_API_KEY (required), GEMINI_MODEL (optional).
// Deploy:  npx supabase functions deploy coach --no-verify-jwt
import { createClient } from 'npm:@supabase/supabase-js@2'
import { askGemini } from '../_shared/gemini.ts'
import { upgradeSettings, type RState } from '../_shared/rules.ts'

const env = (k: string) => Deno.env.get(k) ?? ''
const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })
const DAY_LIMIT = 20

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const { data: auth } = await admin.auth.getUser((req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, ''))
  const user = auth?.user
  if (!user) return json({ error: 'unauthorized' }, 401)
  if (!env('GEMINI_API_KEY')) return json({ error: 'no key' }, 503)

  const { kind, date, minutes, now } = (await req.json().catch(() => null)) ?? {}
  // A day either side covers every time zone, and closing yesterday in the morning
  const near = /^\d{4}-\d{2}-\d{2}$/.test(date) && Math.abs(Date.parse(date) - Date.now()) < 3 * 864e5
  if (!['tip', 'routine'].includes(kind) || !near || !Number.isInteger(minutes) || minutes < 0 || minutes >= 1440) return json({ error: 'bad request' }, 400)
  const during = Number.isInteger(now) && now >= 0 && now < 1440 ? now : undefined

  const today = new Date().toISOString().slice(0, 10)
  const log = await admin.from('reminder_log').select('cause', { count: 'exact', head: true }).eq('user_id', user.id).eq('date', today).eq('kind', 'ai')
  if (log.error) return json({ error: 'try again later' }, 500)
  if ((log.count ?? 0) >= DAY_LIMIT) return json({ error: 'enough for today' }, 429)
  const { error } = await admin.from('reminder_log').insert({ user_id: user.id, date: today, kind: 'ai', cause: crypto.randomUUID() })
  if (error) return json({ error: 'try again later' }, 500)

  const { data: row } = await admin.from('app_state').select('data').eq('user_id', user.id).maybeSingle()
  const saved = row?.data as RState | undefined
  if (!saved) return json(null)
  try {
    return json(await askGemini({ kind, state: { ...saved, settings: upgradeSettings(saved.settings ?? {}) }, clock: { date, minutes }, now: during, key: env('GEMINI_API_KEY'), model: env('GEMINI_MODEL') || 'gemini-3.8-flash', spare: 'gemini-3.6-flash' }))
  } catch (e) {
    console.error('coach', (e as Error).message)
    return json({ error: 'no answer' }, 502)
  }
})
