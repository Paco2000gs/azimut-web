/* eslint-env node */
import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'node:url';
import { generateBlogSlug, generatePropertyPath } from '../src/utils/slugify.js';

export function createPublicSitemapClient(environment = process.env) {
    const url = environment.VITE_SUPABASE_URL;
    const anonKey = environment.VITE_SUPABASE_ANON_KEY;
    return url && anonKey ? createClient(url, anonKey) : null;
}

const landingPairs = [
    ['/villas-marbella', '/es/villas-de-lujo-marbella'],
    ['/mansions-sotogrande', '/es/mansiones-sotogrande'],
    ['/equestrian-estates-jimena-de-la-frontera', '/es/fincas-ecuestres-jimena-de-la-frontera'],
    ['/olive-estates-sevilla', '/es/haciendas-y-olivares-sevilla'],
];

const normalize = (str) => {
    return str
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
};

// A city page carrying one or two listings is ~90 words of its own text wrapped in
// the same template as every other city. Google crawled /venta/constantina and
// /venta/sotogrande on 15 Aug 2026 and left both as "Crawled - currently not
// indexed", while 38 URLs that DO earn their place (every blog post, 12 property
// pages) sat undiscovered because the crawl budget went here first. Below this
// threshold a city still renders and stays internally linked — it just stops being
// advertised in the sitemap.
const MIN_CITY_LISTINGS = 3;

export async function buildSitemap(supabase, { strict = false } = {}) {
    if (!supabase && strict) throw new Error('Public sitemap data source is unavailable');
    const baseUrl = 'https://www.azimutproperty.com';

    // Province landing pages skip the city threshold: they are indexed, they carry
    // the Spanish keywords that bring what little traffic exists ("fincas sevilla",
    // "cortijos en venta en sevilla"), and they aggregate every city beneath them.
    // The one exception is a province with no listings at all, whose page declares
    // noindex (see Catalog.jsx) and so must not be advertised here.
    const provinceRoutes = [
        '/venta/cadiz',
        '/venta/huelva',
        '/venta/sevilla',
        '/venta/malaga',
        '/venta/almeria',
    ];

    // 1. Static & Silo Routes
    const staticRoutes = [
        '/',
        '/venta',
        // Zone × typology landing pages (SEO audit, priority #2)
        '/villas-marbella',
        '/mansions-sotogrande',
        '/equestrian-estates-jimena-de-la-frontera',
        '/olive-estates-sevilla',
        // Spanish-only cortijo collections (Search Console report, 22/10/2026)
        '/cortijos-en-venta-sevilla',
        '/cortijos-en-venta-huelva',
        '/cortijos-en-venta-cadiz',
        // Spanish versions of the landing pages (SEO audit, priority #4)
        '/es/villas-de-lujo-marbella',
        '/es/mansiones-sotogrande',
        '/es/fincas-ecuestres-jimena-de-la-frontera',
        '/es/haciendas-y-olivares-sevilla',
        '/about',
        '/contact',
        '/blog',
        '/buying-guide',
        '/privacy',
        '/terms'
    ];

    let sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">`;

    for (const route of staticRoutes) {
        const pair = landingPairs.find(paths => paths.includes(route));
        const links = pair ? [['en', pair[0]], ['es', pair[1]], ['x-default', pair[0]]] : [];
        sitemap += `
  <url>
    <loc>${baseUrl}${route}</loc>${links.map(([language, url]) => `
    <xhtml:link rel="alternate" hreflang="${language}" href="${baseUrl}${url}" />`).join('')}
  </url>`;
    }

    // Provinces are emitted on their own at the end, so the threshold below must
    // never apply to them and they must never be emitted a second time.
    const provinceSlugs = new Set(provinceRoutes.map(r => r.replace('/venta/', '')));
    const listingsPerCity = {}; // citySlug -> number of listings
    const listingsPerProvince = {}; // provinceSlug -> number of listings

    // 2. Dynamic Routes (Properties)
    if (supabase) {
        try {
            const { data: properties, error } = await supabase
                .from('properties')
                .select('id, type, city, province, created_at');

            if (error) throw error;

            console.log(`Found ${properties.length} properties.`);

            // Track which distinct types each parent (city or province) has, so we
            // can tell a MEANINGFUL filter page apart from a duplicate one.
            const parentTypes = {}; // parentSlug -> Set(typeSlug)
            const addParentType = (parentSlug, typeSlug) => {
                (parentTypes[parentSlug] ||= new Set()).add(typeSlug);
            };

            properties.forEach(property => {
                const typeSlug = normalize(property.type || 'property');
                const citySlug = normalize(property.city || 'location');

                // Use the canonical path (respects custom /properties/ slugs) so
                // sitemap URLs never diverge from each page's canonical tag.
                sitemap += `
  <url>
    <loc>${baseUrl}${generatePropertyPath(property)}</loc>
    <lastmod>${new Date(property.created_at).toISOString().split('T')[0]}</lastmod>
  </url>`;

                if (property.city) {
                    listingsPerCity[citySlug] = (listingsPerCity[citySlug] || 0) + 1;
                }

                if (property.province) {
                    const provinceSlug = normalize(property.province);
                    listingsPerProvince[provinceSlug] = (listingsPerProvince[provinceSlug] || 0) + 1;
                }

                if (property.type) {
                    if (property.city) addParentType(citySlug, typeSlug);
                    if (property.province) addParentType(normalize(property.province), typeSlug);
                }
            });

            // Emit a /venta/{parent}/{type} silo URL ONLY when the parent has 2+
            // distinct types. A single-type parent (e.g. Ronda has only villas)
            // produces a filter page whose listing is identical to the parent city
            // page — a duplicate. Those pages still render (with a canonical pointing
            // to the parent, see Catalog.jsx) but must NOT be advertised in the
            // sitemap, otherwise we'd be submitting non-canonical URLs to Google.
            let siloCount = 0;
            Object.entries(parentTypes).forEach(([parentSlug, types]) => {
                if (types.size < 2) return;

                // Never advertise /venta/{city}/{type} for a city whose own page is
                // too thin to be advertised — the child cannot be worth more than
                // the parent it filters.
                if (!provinceSlugs.has(parentSlug) && (listingsPerCity[parentSlug] || 0) < MIN_CITY_LISTINGS) return;

                types.forEach(typeSlug => {
                    sitemap += `
  <url>
    <loc>${baseUrl}/venta/${parentSlug}/${typeSlug}</loc>
  </url>`;
                    siloCount++;
                });
            });
            console.log(`Added ${siloCount} city+type silo pages to sitemap (multi-type parents only).`);
        } catch (err) {
            if (strict) throw err;
            console.error('Error fetching properties for sitemap:', err);
        }

        // 3. Silo Routes (cities from properties, thin ones excluded)
        {
            const included = [];
            const skipped = [];
            Object.entries(listingsPerCity).forEach(([citySlug, count]) => {
                // Provinces are already emitted as static routes — never twice.
                if (provinceSlugs.has(citySlug)) return;

                if (count < MIN_CITY_LISTINGS && !['gaucin','ronda','sotogrande','almonte'].includes(citySlug)) {
                    skipped.push(`${citySlug} (${count})`);
                    return;
                }

                included.push(citySlug);
                sitemap += `
  <url>
    <loc>${baseUrl}/venta/${citySlug}</loc>
  </url>`;
            });

            console.log(`Added ${included.length} location silos to sitemap (>= ${MIN_CITY_LISTINGS} listings): ${included.join(', ') || 'none'}`);
            if (skipped.length) {
                console.log(`Skipped ${skipped.length} thin city pages: ${skipped.join(', ')}`);
            }
        }

        // 4. Dynamic Routes (Blog Posts — SEO-friendly slugs)
        try {
            const { data: posts, error } = await supabase
                .from('posts')
                .select('id, title, published_at');

            if (error) throw error;

            console.log(`Found ${posts.length} blog posts.`);

            posts.forEach(post => {
                const slug = generateBlogSlug(post);

                sitemap += `
  <url>
    <loc>${baseUrl}/blog/${slug}</loc>
    <lastmod>${new Date(post.published_at).toISOString().split('T')[0]}</lastmod>
  </url>`;
            });
        } catch (err) {
            if (strict) throw err;
            console.error('Error fetching blog posts for sitemap:', err);
        }
    } else {
        console.warn('Skipping dynamic content (properties/posts) in sitemap due to missing Supabase client.');
    }

    // 5. Province landing pages. If the listings could not be read (no counts at
    // all) every province stays: a failed query must not drop them from the sitemap.
    const haveListingCounts = Object.keys(listingsPerProvince).length > 0;
    provinceRoutes.forEach(route => {
        const slug = route.replace('/venta/', '');
        if (haveListingCounts && !listingsPerProvince[slug]) {
            console.log(`Skipped province with no listings: ${slug}`);
            return;
        }
        sitemap += `
  <url>
    <loc>${baseUrl}${route}</loc>
  </url>`;
    });

    sitemap += `
</urlset>`;

    return sitemap;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
    await import('dotenv/config');
    const sitemap = await buildSitemap(createPublicSitemapClient());
    const outputPath = path.resolve('public', 'sitemap.xml');
    fs.writeFileSync(outputPath, sitemap);
    console.log(`Sitemap generated at ${outputPath}`);
}
