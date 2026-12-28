import { buildSitemap, createPublicSitemapClient } from '../scripts/generate-sitemap.js';

export default async function sitemap(req, res) {
    if (!['GET', 'HEAD'].includes(req.method)) {
        res.setHeader('Allow', 'GET, HEAD');
        return res.status(405).end();
    }
    try {
        const xml = await buildSitemap(createPublicSitemapClient(), { strict: true });
        res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, must-revalidate');
        res.setHeader('Content-Type', 'application/xml; charset=utf-8');
        return res.status(200).end(req.method === 'HEAD' ? undefined : xml);
    } catch (error) {
        console.error('Sitemap unavailable', error?.message);
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Retry-After', '60');
        return res.status(503).end('Sitemap temporalmente no disponible');
    }
}
