// Stands in for Supabase during development: same schema, same addresses, no account.
import { createServer } from 'node:http'
import { existsSync, rmSync } from 'node:fs'
import { startPostgres } from './pg.ts'

if (existsSync('.localdb')) rmSync('.localdb', { recursive: true, force: true })
const { pg, sql } = await startPostgres('.localdb', 5436, 10)
const allowed = new Set(['create_list', 'get_list', 'my_lists', 'join_list', 'rename_me', 'leave_list', 'remove_entry', 'update_list', 'delete_list', 'link_phone'])

createServer(async (req, res) => {
  const reply = (status: number, body: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' })
    res.end(JSON.stringify(body ?? null))
  }
  if (req.method === 'OPTIONS') return reply(200, null)
  const fn = req.url?.match(/^\/rest\/v1\/rpc\/(\w+)$/)?.[1] ?? ''
  if (!allowed.has(fn)) return reply(404, { message: 'Not found' })
  try {
    let raw = ''
    for await (const part of req) raw += part
    const args = Object.entries(JSON.parse(raw)).filter(([k]) => /^p_\w+$/.test(k))
    const r = await sql.begin(async (tx) => {
      await tx`set local role anon`
      return tx.unsafe(`select ${fn}(${args.map(([k], i) => `${k} => $${i + 1}`).join(',')}) as r`, args.map(([, v]) => v) as never[])
    })
    reply(200, r[0].r === '' ? null : r[0].r)
  } catch (e: any) { reply(400, { code: e.code, message: e.message, hint: e.hint }) }
}).listen(8790, 'localhost', () => console.log('Local server ready on http://localhost:8790. Names are forgotten when it stops.'))
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, async () => { await pg.stop(); process.exit(0) })
