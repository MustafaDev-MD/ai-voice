import pg from 'pg'
import { readFileSync } from 'node:fs'
const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
try {
  await client.connect()
  await client.query(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'))
  console.log('Private Voxa tables ready', (await client.query('SELECT count(*) FROM messages')).rows[0])
} catch (e) {
  console.error('Database setup failed', e.code)
  process.exitCode = 1
} finally {
  await client.end()
}
