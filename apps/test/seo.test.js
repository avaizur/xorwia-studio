const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

process.env.STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || 'sk_test_seo_suite_only';

const { app } = require('../server');

let server;
let baseUrl;

function request(urlPath, { method = 'GET', headers = {} } = {}) {
    return new Promise((resolve, reject) => {
        const parsed = new URL(urlPath, baseUrl);
        const req = http.request(
            {
                hostname: parsed.hostname,
                port: parsed.port,
                path: parsed.pathname + parsed.search,
                method,
                headers
            },
            (res) => {
                let body = '';
                res.setEncoding('utf8');
                res.on('data', (chunk) => { body += chunk; });
                res.on('end', () => {
                    resolve({
                        status: res.statusCode,
                        headers: res.headers,
                        body
                    });
                });
            }
        );
        req.on('error', reject);
        req.end();
    });
}

describe('Xorwia Primary Brand SEO & Discoverability', () => {
    before((_, done) => {
        server = app.listen(0, '127.0.0.1', () => {
            const addr = server.address();
            baseUrl = `http://127.0.0.1:${addr.port}`;
            done();
        });
    });

    after((_, done) => {
        server.close(done);
    });

    it('renders homepage with Xorwia as primary brand, Xorwia Studio as creative division, canonical, OG, and valid JSON-LD', async () => {
        const res = await request('/', { headers: { host: 'xorwia.com' } });
        assert.equal(res.status, 200);
        assert.equal(res.headers['x-robots-tag'], undefined);

        const html = res.body;
        assert.match(html, /<title>Xorwia \|[^<]*Xorwia Studio<\/title>/);
        assert.match(html, /<h1 class="logo">XORWIA<\/h1>/);
        assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1\.0">/);
        assert.match(html, /<meta name="robots" content="index, follow">/);
        assert.match(html, /<link rel="canonical" href="https:\/\/xorwia\.com\/">/);
        assert.match(html, /<meta property="og:site_name" content="Xorwia">/);
        assert.match(html, /<meta property="og:url" content="https:\/\/xorwia\.com\/">/);
        assert.match(html, /<meta name="twitter:card" content="summary">/);

        // Crawlability links to core products
        for (const href of ['/hayder', '/hayder/pricing', '/lectura', '/tracefix', '/repurposer']) {
            assert.ok(html.includes(`href="${href}"`), `Homepage missing link to ${href}`);
        }

        // Validate Organization + WebSite JSON-LD
        const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
        assert.ok(ldMatch, 'Homepage missing JSON-LD script');
        const ld = JSON.parse(ldMatch[1]);
        assert.equal(ld['@context'], 'https://schema.org');
        const org = ld['@graph'].find((n) => n['@type'] === 'Organization');
        const site = ld['@graph'].find((n) => n['@type'] === 'WebSite');
        assert.ok(org && site, 'JSON-LD must define Organization and WebSite');
        assert.equal(org.name, 'Xorwia');
        assert.equal(org.url, 'https://xorwia.com/');
        assert.equal(org.subOrganization.name, 'Xorwia Studio');
        assert.equal(site.name, 'Xorwia');
        assert.equal(site.url, 'https://xorwia.com/');
    });

    it('renders Lectura, TraceFix, and Repurposer with Xorwia primary brand, canonical URLs, OG, and JSON-LD', async () => {
        const pages = [
            { path: '/lectura', canonical: 'https://xorwia.com/lectura', name: 'Lectura' },
            { path: '/tracefix', canonical: 'https://xorwia.com/tracefix', name: 'TraceFix AI' },
            { path: '/repurposer', canonical: 'https://xorwia.com/repurposer', name: 'CapCut Repurposer' }
        ];

        for (const page of pages) {
            const res = await request(page.path, { headers: { host: 'xorwia.com' } });
            assert.equal(res.status, 200, `${page.path} must return 200`);
            assert.ok(res.body.includes(`<link rel="canonical" href="${page.canonical}">`), `${page.path} canonical mismatch`);
            assert.ok(res.body.includes('<meta property="og:site_name" content="Xorwia">'), `${page.path} missing og:site_name`);
            assert.ok(res.body.includes('<meta name="robots" content="index, follow">'), `${page.path} missing robots index`);
            assert.ok(res.body.includes('Xorwia'), `${page.path} missing primary brand`);

            const ldMatch = res.body.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
            assert.ok(ldMatch, `${page.path} missing JSON-LD`);
            const ld = JSON.parse(ldMatch[1]);
            assert.equal(ld['@type'], 'SoftwareApplication');
            assert.equal(ld.name, page.name);
            assert.equal(ld.publisher.name, 'Xorwia');
        }
    });

    it('marks utility pages (/dashboard.html, /success.html) as noindex, nofollow', async () => {
        for (const p of ['/dashboard.html', '/success.html']) {
            const res = await request(p, { headers: { host: 'xorwia.com' } });
            assert.equal(res.status, 200);
            assert.match(res.body, /<meta name="robots" content="noindex, nofollow">/);
        }
    });

    it('serves robots.txt allowing public pages and pointing to sitemap.xml on xorwia.com, and Disallow: / on staging hosts', async () => {
        const prod = await request('/robots.txt', { headers: { host: 'xorwia.com' } });
        assert.equal(prod.status, 200);
        assert.match(prod.headers['content-type'], /text\/plain/i);
        assert.ok(prod.body.includes('Allow: /'));
        assert.ok(prod.body.includes('Disallow: /api/'));
        assert.ok(prod.body.includes('Disallow: /stripe/'));
        assert.ok(prod.body.includes('Sitemap: https://xorwia.com/sitemap.xml'));

        const staging = await request('/robots.txt', { headers: { host: 'blue.xorwia.com' } });
        assert.equal(staging.status, 200);
        assert.equal(staging.headers['x-robots-tag'], 'noindex, nofollow');
        assert.equal(staging.body.trim(), 'User-agent: *\nDisallow: /');
    });

    it('serves valid sitemap.xml listing canonical public Xorwia and Hayder pages only', async () => {
        const res = await request('/sitemap.xml', { headers: { host: 'xorwia.com' } });
        assert.equal(res.status, 200);
        assert.match(res.headers['content-type'], /application\/xml/i);

        for (const loc of [
            'https://xorwia.com/',
            'https://xorwia.com/hayder',
            'https://xorwia.com/hayder/pricing',
            'https://xorwia.com/hayder/features',
            'https://xorwia.com/lectura',
            'https://xorwia.com/tracefix',
            'https://xorwia.com/repurposer'
        ]) {
            assert.ok(res.body.includes(`<loc>${loc}</loc>`), `sitemap.xml missing ${loc}`);
        }

        // Must not expose private/utility/www/staging URLs
        for (const excluded of ['www.xorwia.com', 'blue.xorwia.com', '/api/', '/dashboard.html', '/success.html', '/hayder/voice']) {
            assert.ok(!res.body.includes(excluded), `sitemap.xml must not include ${excluded}`);
        }
    });

    it('redirects GET www.xorwia.com to canonical apex https://xorwia.com with 301 while preserving API and webhook routes', async () => {
        const wwwHome = await request('/lectura?ref=nav', { headers: { host: 'www.xorwia.com' } });
        assert.equal(wwwHome.status, 301);
        assert.equal(wwwHome.headers.location, 'https://xorwia.com/lectura?ref=nav');

        // API GET on www must NOT redirect
        const wwwApi = await request('/api/health', { headers: { host: 'www.xorwia.com' } });
        assert.equal(wwwApi.status, 200);

        // Staging host adds X-Robots-Tag: noindex, nofollow on HTML pages
        const blueHome = await request('/', { headers: { host: 'blue.xorwia.com' } });
        assert.equal(blueHome.status, 200);
        assert.equal(blueHome.headers['x-robots-tag'], 'noindex, nofollow');
    });
});
