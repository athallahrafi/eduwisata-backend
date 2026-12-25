import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { sanitizeArticleHtml } from '../src/services/article.service.js'

describe('Article HTML Sanitizer (Resizable & Repositionable Images)', () => {
  it('preserves canonical figure, img, and figcaption markup across all 6 alignments', () => {
    const aligns = ['left', 'center', 'right', 'float-left', 'float-right', 'full']
    for (const align of aligns) {
      const requestedWidth = align === 'full' ? 100 : align.startsWith('float-') ? 50 : 75
      const raw = `<figure class="edu-article-figure edu-img-align-${align}" data-align="${align}" data-width="${requestedWidth}" style="width: ${requestedWidth}%;"><img src="https://media.eduwisata.id/articles/2026/12/test.webp" alt="Kebun Anggrek" loading="lazy" /><figcaption class="edu-article-figcaption">Koleksi anggrek desa</figcaption></figure>`
      const clean = sanitizeArticleHtml(raw)
      assert.ok(clean.includes('<figure'), `figure missing for ${align}`)
      assert.ok(clean.includes(`edu-img-align-${align}`), `align class missing for ${align}`)
      assert.ok(clean.includes(`data-align="${align}"`))
      assert.ok(clean.includes(`data-width="${requestedWidth}"`))
      assert.ok(clean.includes(`width:${requestedWidth}%`) || clean.includes(`width: ${requestedWidth}%`))
      assert.ok(clean.includes('loading="lazy"'))
      assert.ok(clean.includes('<figcaption class="edu-article-figcaption">Koleksi anggrek desa</figcaption>'))
    }
  })

  it('clamps figure width safely (20..100, float max 65, full fixed 100) and normalizes invalid align', () => {
    const floatTooWide = sanitizeArticleHtml(
      '<figure class="edu-article-figure evil-class" data-align="float-left" data-width="95" style="width: 95%;"><img src="https://media.eduwisata.id/a.webp" alt="a" /></figure>',
    )
    assert.ok(floatTooWide.includes('data-width="65"'))
    assert.ok(floatTooWide.includes('edu-img-align-float-left'))
    assert.equal(floatTooWide.includes('evil-class'), false)

    const tooSmall = sanitizeArticleHtml(
      '<figure data-align="invalid" data-width="5"><img src="https://media.eduwisata.id/b.webp" alt="b" /></figure>',
    )
    assert.ok(tooSmall.includes('data-align="center"'))
    assert.ok(tooSmall.includes('data-width="20"'))

    const fullForced = sanitizeArticleHtml(
      '<figure data-align="full" data-width="40"><img src="https://media.eduwisata.id/c.webp" alt="c" /></figure>',
    )
    assert.ok(fullForced.includes('data-width="100"'))
  })

  it('strips dangerous CSS, JS handlers, script tags, invalid loading attr, and javascript: src', () => {
    const malicious = `
      <script>alert(1)</script>
      <figure class="edu-article-figure bad-cls" data-align="center" data-width="60" style="position:fixed;background:url(javascript:alert(1));width:60%;" onclick="alert(2)">
        <img src="javascript:alert(3)" onerror="alert(4)" loading="invalid" alt="xss" style="position:absolute;max-width:100%;height:auto;" />
        <figcaption class="evil" onclick="alert(5)">Aman</figcaption>
      </figure>
    `
    const clean = sanitizeArticleHtml(malicious)
    assert.equal(clean.includes('<script'), false)
    assert.equal(clean.includes('onclick'), false)
    assert.equal(clean.includes('onerror'), false)
    assert.equal(clean.includes('position:'), false)
    assert.equal(clean.includes('javascript:'), false)
    assert.equal(clean.includes('bad-cls'), false)
    assert.equal(clean.includes('evil'), false)
    assert.equal(clean.includes('loading="invalid"'), false)
    assert.ok(clean.includes('max-width:100%'))
  })

  it('keeps legacy plain img tags intact for backward compatibility', () => {
    const legacy =
      '<p>Paragraf pembuka</p><img src="https://example.supabase.co/storage/v1/object/public/media-public/general/2026/12/old.webp" alt="Lama" style="max-width:100%;height:auto;border-radius:6px;margin:8px 0;" />'
    const clean = sanitizeArticleHtml(legacy)
    assert.ok(clean.includes('<img'))
    assert.ok(clean.includes('alt="Lama"'))
    assert.ok(clean.includes('max-width:100%'))
    assert.ok(clean.includes('height:auto'))
    assert.ok(clean.includes('border-radius:6px'))
  })
})
