// A throwaway Postgres that looks enough like Supabase to run the same schema.
import { readFileSync } from 'node:fs'
import EmbeddedPostgres from 'embedded-postgres'
import postgres from 'postgres'

export async function startPostgres(databaseDir: string, port: number, max = 40) {
  const pg = new EmbeddedPostgres({ databaseDir, user: 'postgres', password: 'postgres', port, persistent: true, onLog: () => {}, initdbFlags: ['--encoding=UTF8', '--locale=C', '--locale-provider=builtin', '--builtin-locale=C.UTF-8'] })
  await pg.initialise()
  await pg.start()
  const sql = postgres(`postgres://postgres:postgres@localhost:${port}/postgres`, { max, onnotice: () => {} })
  await sql.unsafe(`
    create role anon nologin; create role authenticated nologin;
    grant usage on schema public to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    create schema auth; grant usage on schema auth to anon, authenticated;
    create function auth.uid() returns uuid language sql stable as
      'select (nullif(current_setting(''request.jwt.claims'', true), '''')::json ->> ''sub'')::uuid';
    create schema realtime;
    create table realtime.sent (topic text, event text, payload jsonb, private boolean);
    create function realtime.send(payload jsonb, event text, topic text, private boolean) returns void
      language sql security definer as 'insert into realtime.sent values (topic, event, payload, private)';
  `)
  await sql.unsafe(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'))
  return { pg, sql }
}
