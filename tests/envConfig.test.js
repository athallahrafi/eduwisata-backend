import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { z } from 'zod'
import { parseOriginList, validateEnv } from '../src/config/env.js'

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
        'postgresql://postgres.exampleprojectref01:SecretPass123@aws-1-eu-west-2.pooler.supabase.com:6543/postgres?pgbouncer=true&sslmode=require&connection_limit=5',
      DIRECT_URL:
        'postgresql://postgres.exampleprojectref01:SecretPass123@aws-1-eu-west-2.pooler.supabase.com:5432/postgres?sslmode=require',
      STORAGE_DRIVER: 'supabase',
      SUPABASE_URL: 'https://exampleprojectref01.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'service-role-secret-key',
    })
    assert.equal(res.success, true)
  })

  it('rejects Supabase port 6543 DATABASE_URL missing ?pgbouncer=true', () => {
    const res = validateEnv({
      ...baseValid,
      DATABASE_URL:
        'postgresql://postgres.exampleprojectref01:SecretPass123@aws-1-eu-west-2.pooler.supabase.com:6543/postgres?sslmode=require',
    })
    assert.equal(res.success, false)
    assert.ok(z.flattenError(res.error).fieldErrors.DATABASE_URL?.[0]?.includes('pgbouncer=true'))
  })

  it('rejects DIRECT_URL pointing to transaction pooler port 6543', () => {
    const res = validateEnv({
      ...baseValid,
      DIRECT_URL:
        'postgresql://postgres.exampleprojectref01:SecretPass123@aws-1-eu-west-2.pooler.supabase.com:6543/postgres?pgbouncer=true',
    })
    assert.equal(res.success, false)
    assert.ok(z.flattenError(res.error).fieldErrors.DIRECT_URL?.[0]?.includes('6543'))
  })

  it('rejects production Supabase URLs without sslmode=require and missing Supabase storage keys', () => {
    const res = validateEnv({
      ...baseValid,
      NODE_ENV: 'production',
      DATABASE_URL:
        'postgresql://postgres.exampleprojectref01:SecretPass123@aws-1-eu-west-2.pooler.supabase.com:6543/postgres?pgbouncer=true',
      DIRECT_URL:
        'postgresql://postgres.exampleprojectref01:SecretPass123@aws-1-eu-west-2.pooler.supabase.com:5432/postgres',
      STORAGE_DRIVER: 'supabase',
    })
    assert.equal(res.success, false)
    const fields = z.flattenError(res.error).fieldErrors
    assert.ok(fields.DATABASE_URL?.length)
    assert.ok(fields.DIRECT_URL?.length)
    assert.ok(fields.SUPABASE_URL?.length)
    assert.ok(fields.SUPABASE_SERVICE_ROLE_KEY?.length)
  })

  it('validates bucket names, defaults blank bucket vars safely, and rejects identical public/private buckets', () => {
    const blankBuckets = validateEnv({
      ...baseValid,
      STORAGE_BUCKET_PUBLIC: '   ',
      STORAGE_BUCKET_PRIVATE: '',
    })
    assert.equal(blankBuckets.success, true)
    assert.equal(blankBuckets.data.STORAGE_BUCKET_PUBLIC, 'media-public')
    assert.equal(blankBuckets.data.STORAGE_BUCKET_PRIVATE, 'docs-private')

    const duplicateBuckets = validateEnv({
      ...baseValid,
      STORAGE_BUCKET_PUBLIC: 'media-public',
      STORAGE_BUCKET_PRIVATE: 'media-public',
    })
    assert.equal(duplicateBuckets.success, false)
    assert.ok(z.flattenError(duplicateBuckets.error).fieldErrors.STORAGE_BUCKET_PRIVATE?.length)

    const invalidBucketChars = validateEnv({
      ...baseValid,
      STORAGE_BUCKET_PUBLIC: 'Media/Public!',
    })
    assert.equal(invalidBucketChars.success, false)
    assert.ok(z.flattenError(invalidBucketChars.error).fieldErrors.STORAGE_BUCKET_PUBLIC?.length)

    const supabaseDevMissingKeys = validateEnv({
      ...baseValid,
      NODE_ENV: 'development',
      STORAGE_DRIVER: 'supabase',
    })
    assert.equal(supabaseDevMissingKeys.success, false)
    const supaFields = z.flattenError(supabaseDevMissingKeys.error).fieldErrors
    assert.ok(supaFields.SUPABASE_URL?.length)
    assert.ok(supaFields.SUPABASE_SERVICE_ROLE_KEY?.length)
  })

  it('normalizes CORS_ORIGINS entries by stripping trailing slashes, whitespace, and quotes', () => {
    const normalized = parseOriginList(
      'https://eduwisata-dashboard.vercel.app/, "https://eduwisata-page.vercel.app/", \'http://localhost:5173/\' , ',
    )
    assert.deepEqual(normalized, [
      'https://eduwisata-dashboard.vercel.app',
      'https://eduwisata-page.vercel.app',
      'http://localhost:5173',
    ])
  })

  it('defaults APP_MODE to "final", accepts "demo" / "final" case-insensitively, and rejects invalid values', () => {
    const omitted = validateEnv(baseValid)
    assert.equal(omitted.success, true)
    assert.equal(omitted.data.APP_MODE, 'final')

    const blank = validateEnv({ ...baseValid, APP_MODE: '   ' })
    assert.equal(blank.success, true)
    assert.equal(blank.data.APP_MODE, 'final')

    const demoSpaced = validateEnv({ ...baseValid, APP_MODE: ' DEMO ' })
    assert.equal(demoSpaced.success, true)
    assert.equal(demoSpaced.data.APP_MODE, 'demo')

    const invalid = validateEnv({ ...baseValid, APP_MODE: 'staging' })
    assert.equal(invalid.success, false)
    assert.ok(z.flattenError(invalid.error).fieldErrors.APP_MODE?.length)
  })

  it('defaults MAINTENANCE_MODE to false, parses truthy/falsy strings, and validates retry seconds', () => {
    const omitted = validateEnv(baseValid)
    assert.equal(omitted.success, true)
    assert.equal(omitted.data.MAINTENANCE_MODE, false)
    assert.equal(omitted.data.MAINTENANCE_RETRY_AFTER_SECONDS, 300)

    const blank = validateEnv({ ...baseValid, MAINTENANCE_MODE: '   ' })
    assert.equal(blank.success, true)
    assert.equal(blank.data.MAINTENANCE_MODE, false)

    for (const truthy of ['true', 'TRUE', '1', 'yes', 'on']) {
      const res = validateEnv({ ...baseValid, MAINTENANCE_MODE: truthy })
      assert.equal(res.success, true)
      assert.equal(res.data.MAINTENANCE_MODE, true)
    }

    for (const falsy of ['false', 'FALSE', '0', 'no', 'off']) {
      const res = validateEnv({ ...baseValid, MAINTENANCE_MODE: falsy })
      assert.equal(res.success, true)
      assert.equal(res.data.MAINTENANCE_MODE, false)
    }

    const invalid = validateEnv({ ...baseValid, MAINTENANCE_MODE: 'maybe' })
    assert.equal(invalid.success, false)
    assert.ok(z.flattenError(invalid.error).fieldErrors.MAINTENANCE_MODE?.length)

    const customRetry = validateEnv({
      ...baseValid,
      MAINTENANCE_MODE: 'true',
      MAINTENANCE_RETRY_AFTER_SECONDS: '600',
    })
    assert.equal(customRetry.success, true)
    assert.equal(customRetry.data.MAINTENANCE_RETRY_AFTER_SECONDS, 600)

    const invalidRetry = validateEnv({
      ...baseValid,
      MAINTENANCE_RETRY_AFTER_SECONDS: '0',
    })
    assert.equal(invalidRetry.success, false)
    assert.ok(z.flattenError(invalidRetry.error).fieldErrors.MAINTENANCE_RETRY_AFTER_SECONDS?.length)
  })

  it('validates dual-mode Option A1 (memory) and Option A2 (redis) + VPS storage settings', () => {
    // Option A1 default
    const a1 = validateEnv({
      ...baseValid,
      NODE_ENV: 'production',
      APP_ENV: 'production',
      STORAGE_DRIVER: 'local',
      SERVE_LOCAL_MEDIA_VIA_EXPRESS: 'false',
      PUBLIC_MEDIA_BASE_URL: 'https://media.eduwisatabelikayu.id',
      LOCAL_PRIVATE_DELIVERY_MODE: 'x-accel',
      DASHBOARD_ORIGIN: 'https://admin.eduwisatabelikayu.id',
      UPLOAD_DEDUP_ENABLED: 'true',
      CACHE_DRIVER: 'memory',
      TOKEN_ENCRYPTION_KEY: 'a'.repeat(64),
    })
    assert.equal(a1.success, true)
    assert.equal(a1.data.CACHE_DRIVER, 'memory')
    assert.equal(a1.data.IMAGE_MAX_DIMENSION, 1600)
    assert.equal(a1.data.IMAGE_WEBP_QUALITY, 78)
    assert.equal(a1.data.SHARP_CONCURRENCY, 1)

    // Option A2 valid
    const a2 = validateEnv({
      ...baseValid,
      CACHE_DRIVER: ' REDIS ',
      REDIS_URL: 'redis://127.0.0.1:6379/0',
    })
    assert.equal(a2.success, true)
    assert.equal(a2.data.CACHE_DRIVER, 'redis')

    // Option A2 missing REDIS_URL rejected
    const a2Missing = validateEnv({ ...baseValid, CACHE_DRIVER: 'redis', REDIS_URL: '' })
    assert.equal(a2Missing.success, false)
    assert.ok(z.flattenError(a2Missing.error).fieldErrors.REDIS_URL?.length)

    // Invalid REDIS_URL scheme rejected
    const a2BadScheme = validateEnv({
      ...baseValid,
      CACHE_DRIVER: 'redis',
      REDIS_URL: 'http://127.0.0.1:6379',
    })
    assert.equal(a2BadScheme.success, false)
    assert.ok(z.flattenError(a2BadScheme.error).fieldErrors.REDIS_URL?.length)

    // Invalid CACHE_DRIVER rejected
    const badDriver = validateEnv({ ...baseValid, CACHE_DRIVER: 'memcached' })
    assert.equal(badDriver.success, false)
    assert.ok(z.flattenError(badDriver.error).fieldErrors.CACHE_DRIVER?.length)

    // Invalid TOKEN_ENCRYPTION_KEY rejected
    const badEncKey = validateEnv({ ...baseValid, TOKEN_ENCRYPTION_KEY: 'too-short' })
    assert.equal(badEncKey.success, false)
    assert.ok(z.flattenError(badEncKey.error).fieldErrors.TOKEN_ENCRYPTION_KEY?.length)

    // Production local storage with Express static disabled requires PUBLIC_MEDIA_BASE_URL
    const missingMediaBase = validateEnv({
      ...baseValid,
      NODE_ENV: 'production',
      STORAGE_DRIVER: 'local',
      SERVE_LOCAL_MEDIA_VIA_EXPRESS: 'false',
      PUBLIC_MEDIA_BASE_URL: '',
    })
    assert.equal(missingMediaBase.success, false)
    assert.ok(z.flattenError(missingMediaBase.error).fieldErrors.PUBLIC_MEDIA_BASE_URL?.length)

    // Production local storage rejects plain http PUBLIC_MEDIA_BASE_URL
    const httpMediaBase = validateEnv({
      ...baseValid,
      NODE_ENV: 'production',
      STORAGE_DRIVER: 'local',
      PUBLIC_MEDIA_BASE_URL: 'http://media.eduwisatabelikayu.id',
    })
    assert.equal(httpMediaBase.success, false)
    assert.ok(z.flattenError(httpMediaBase.error).fieldErrors.PUBLIC_MEDIA_BASE_URL?.length)

    // Production DASHBOARD_ORIGIN requires https
    const httpDash = validateEnv({
      ...baseValid,
      NODE_ENV: 'production',
      DASHBOARD_ORIGIN: 'http://admin.eduwisatabelikayu.id',
    })
    assert.equal(httpDash.success, false)
    assert.ok(z.flattenError(httpDash.error).fieldErrors.DASHBOARD_ORIGIN?.length)
  })
})
