import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildSitemap } from '../../scripts/generate-sitemap.js';

function catalog(properties = [], posts = []) {
    const tables = { properties, posts };
    return { from: table => ({ select: async () => ({ data: tables[table], error: null }) }) };
}

test('adds a newly published property and blog post on the next sitemap request', async () => {
    const before = await buildSitemap(catalog(), { strict: true });
    assert.doesNotMatch(before, /villa-benahavis-987/);
    const after = await buildSitemap(catalog(
        [{ id: 987, type: 'Villa', city: 'Benahavís', province: 'Málaga', created_at: '2026-12-01' }],
        [{ id: 921, title: 'Guía de Benahavís', published_at: '2026-12-07' }],
    ), { strict: true });
    assert.match(after, /<loc>https:\/\/www\.azimutproperty\.com\/property\/villa-benahavis-987<\/loc>/);
    assert.match(after, /<loc>https:\/\/www\.azimutproperty\.com\/blog\/guia-de-benahavis-921<\/loc>/);
});

test('links the real Spanish and English landing pages in both sitemap entries', async () => {
    const xml = await buildSitemap(catalog(), { strict: true });
    const entries = xml.split('</url>').filter(entry => entry.includes('villas-marbella'));
    assert.equal(entries.length, 2);
    for (const entry of entries) {
        assert.match(entry, /hreflang="es" href="https:\/\/www\.azimutproperty\.com\/es\/villas-de-lujo-marbella"/);
        assert.match(entry, /hreflang="en" href="https:\/\/www\.azimutproperty\.com\/villas-marbella"/);
    }
});

test('rejects a partial live sitemap when the database fails', async () => {
    const failing = { from: () => ({ select: async () => ({ error: new Error('database unavailable') }) }) };
    await assert.rejects(() => buildSitemap(failing, { strict: true }), /database unavailable/);
});
