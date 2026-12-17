import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { validateEnv } from '../src/config/env.js'

const baseValid = {
  NODE_ENV: 'development',
  PORT: '5000',
  API_VERSION: '1.0',
  DATABASE_URL: 'postgresql://postgres:password@localhost:5432/eduwisata_cms?schema=public',
  DIRECT_URL: 'postgresql://postgres:password@localhost:5432/eduwisata_cms?schema=public',
  JWT_SECRET: 'a-very-strong-test-secret-with-at-least-48-bytes-length',
}

describe('Environment & Supabase Connection Schema Validation', () => {
  it('accepts valid local PostgreSQL configuration (dev/CI)', () => {
    const res = validateEnv(baseValid)
    assert.equal(res.success, true)
  })

  it('accepts Supabase transaction pooler (6543) with pgbouncer=true & session pooler DIRECT_URL (5432)', () => {
    const res = validateEnv({
      ...baseValid,
      NODE_ENV: 'production',
      DATABASE_URL:
        'postgresql://postgres.berctupoeiapgjjcjvjb:SecretPass123@aws-1-eu-west-2.pooler.supabase.com:6543/postgres?pgbouncer=true&sslmode=require&connection_limit=5',
      DIRECT_URL:
        'postgresql://postgres.berctupoeiapgjjcjvjb:SecretPass123@aws-1-eu-west-2.pooler.supabase.com:5432/postgres?sslmode=require',
      STORAGE_DRIVER: 'supabase',
      SUPABASE_URL: 'https://berctupoeiapgjjcjvjb.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'service-role-secret-key',
    })
    assert.equal(res.success, true)
  })

  it('rejects Supabase port 6543 DATABASE_URL missing ?pgbouncer=true', () => {
    const res = validateEnv({
      ...baseValid,
      DATABASE_URL:
        'postgresql://postgres.berctupoeiapgjjcjvjb:SecretPass123@aws-1-eu-west-2.pooler.supabase.com:6543/postgres?sslmode=require',
    })
    assert.equal(res.success, false)
    assert.ok(res.error.flatten().fieldErrors.DATABASE_URL?.[0]?.includes('pgbouncer=true'))
  })

  it('rejects DIRECT_URL pointing to transaction pooler port 6543', () => {
    const res = validateEnv({
      ...baseValid,
      DIRECT_URL:
        'postgresql://postgres.berctupoeiapgjjcjvjb:SecretPass123@aws-1-eu-west-2.pooler.supabase.com:6543/postgres?pgbouncer=true',
    })
    assert.equal(res.success, false)
    assert.ok(res.error.flatten().fieldErrors.DIRECT_URL?.[0]?.includes('6543'))
  })

  it('rejects production Supabase URLs without sslmode=require and missing Supabase storage keys', () => {
    const res = validateEnv({
      ...baseValid,
      NODE_ENV: 'production',
      DATABASE_URL:
        'postgresql://postgres.berctupoeiapgjjcjvjb:SecretPass123@aws-1-eu-west-2.pooler.supabase.com:6543/postgres?pgbouncer=true',
      DIRECT_URL:
        'postgresql://postgres.berctupoeiapgjjcjvjb:SecretPass123@aws-1-eu-west-2.pooler.supabase.com:5432/postgres',
      STORAGE_DRIVER: 'supabase',
    })
    assert.equal(res.success, false)
    const fields = res.error.flatten().fieldErrors
    assert.ok(fields.DATABASE_URL?.length)
    assert.ok(fields.DIRECT_URL?.length)
    assert.ok(fields.SUPABASE_URL?.length)
    assert.ok(fields.SUPABASE_SERVICE_ROLE_KEY?.length)
  })
})
