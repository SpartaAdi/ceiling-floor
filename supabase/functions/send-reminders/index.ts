// Supabase Edge Function (Deno). Sends phone notifications via Web Push.
//  • Cron (every 5 min, header x-cron-secret) → whatever is worth saying right now
//  • Signed-in user, body { test: true }        → a test to that user's devices
// What to send lives in _shared/reminders.ts. Needs the reminder_log table (schema.sql).
// Deploy:  npx supabase functions deploy send-reminders --no-verify-jwt
import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'
import type { Note, NoteState, Sent } from '../_shared/reminders.ts'
import { runReminders, type Device } from '../_shared/run.ts'

const env = (k: string) => Deno.env.get(k) ?? ''
const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })
webpush.setVapidDetails(env('VAPID_SUBJECT') || 'mailto:reminders@example.com', env('VAPID_PUBLIC_KEY'), env('VAPID_PRIVATE_KEY'))

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

type Row = Device & { endpoint: string; p256dh: string; auth: string }

async function push(row: Row, note: Pick<Note, 'title' | 'body' | 'tag' | 'url'> & { kind?: string }) {
  // A block or habit note is no use late; the others can wait an hour for a phone that is off
  const TTL = note.kind === 'slip' || note.kind === 'habit' ? 600 : 3600
  try {
    await webpush.sendNotification({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, JSON.stringify({ title: note.title, body: note.body, tag: note.tag, url: note.url }), { TTL })
    return true
  } catch (e) {
    const code = (e as { statusCode?: number }).statusCode
    if (code === 404 || code === 410) await admin.from('push_subscriptions').delete().eq('id', row.id) // expired
    else console.error('push failed', code, (e as Error).message)
    return false
  }
}

const must = <T>({ data, error }: { data: T; error: { message: string } | null }): T => {
  if (error) throw new Error(error.message)
  return data
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const body = await req.json().catch(() => ({}))

  if (body?.test) {
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
    const { data: auth } = await admin.auth.getUser(token)
    if (!auth?.user) return json({ error: 'unauthorized' }, 401)
    const { data: rows } = await admin.from('push_subscriptions').select('*').eq('user_id', auth.user.id).eq('enabled', true)
    let sent = 0
    for (const r of (rows ?? []) as Row[]) if (await push(r, { title: 'Notifications work here', body: 'You will hear from this app only when it can change your day.', tag: 'test', url: '/' })) sent++
    return json({ sent })
  }

  if (!env('CRON_SECRET') || req.headers.get('x-cron-secret') !== env('CRON_SECRET')) return json({ error: 'forbidden' }, 403)
  try {
    return json(
      await runReminders<Row>(
        {
          devices: async () => (must(await admin.from('push_subscriptions').select('*').eq('enabled', true)) ?? []) as Row[],
          state: async (user) => (must(await admin.from('app_state').select('data').eq('user_id', user).maybeSingle())?.data as NoteState | undefined) ?? null,
          sent: async (user, since) => (must(await admin.from('reminder_log').select('date, kind, cause').eq('user_id', user).gte('date', since)) ?? []) as Sent[],
          claim: async (user, s) => {
            const { error } = await admin.from('reminder_log').insert({ user_id: user, ...s })
            if (error?.code === '23505') return false // another run has it
            if (error) throw new Error(error.message)
            return true
          },
          push,
        },
        new Date(),
      ),
    )
  } catch (e) {
    return json({ error: (e as Error).message }, 500)
  }
})
