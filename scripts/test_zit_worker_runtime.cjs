// Native workerd integration test. Use the existing Wrangler-bundled Miniflare
// 5.20261001.0-alpha path via MINIFLARE_MODULE. No real upstream calls.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { Miniflare, Response, convertV4MiniflareOptions } = require(process.env.MINIFLARE_MODULE || 'miniflare');
const base = 'https://smatdesigns.com';
const up = 'https://commerce-os.smatdesigns.com';
const fixtures = [
  ['/hub?utm_source=test', '/hub?utm_source=test', 'GET'],
  ['/hub/checkout', '/hub/checkout', 'POST'],
  ['/webhooks/stripe', '/webhooks/stripe', 'POST'],
  ['/api/stripe/webhook', '/webhooks/stripe', 'POST'],
  ['/api/webhooks/resend', '/webhooks/resend', 'POST'],
  ['/api/intelligence/hub-funnel', '/api/intelligence/hub-funnel', 'GET'],
  ['/api/intelligence/hub-conversions', '/api/intelligence/hub-conversions', 'GET'],
];
const body = '{"synthetic": true, "spacing": 123}\n';
const seen = [];
const mf = new Miniflare(convertV4MiniflareOptions({
  modules: true, script: fs.readFileSync(require('node:path').join(__dirname, '../_worker.js'), 'utf8'),
  compatibilityDate: '2026-10-08',
  outboundService: async (req) => {
    seen.push({url: req.url, method: req.method, body: await req.text(), signature: req.headers.get('stripe-signature'), host: req.headers.get('x-forwarded-host')});
    return new Response('synthetic upstream', {headers: {'content-type': 'text/plain'}});
  },
  serviceBindings: {ASSETS: async () => new Response('asset sentinel')},
}));
(async () => {
  try {
    for (const [p, e, m] of fixtures) {
      const r = await mf.dispatchFetch(base + p, {method: m, headers: {'Stripe-Signature': 'synthetic-test-signature'}, ...(m === 'POST' ? {body} : {})});
      assert.equal(r.status, 200);
      assert.equal(await r.text(), 'synthetic upstream');
      assert.equal(r.headers.get('x-hub-origin'), 'smatdesigns-pages');
      assert.deepEqual(seen.at(-1), {url: up + e, method: m, body: m === 'POST' ? body : '', signature: 'synthetic-test-signature', host: 'smatdesigns.com'});
      console.log('PASS', m, p);
    }
    assert.equal(seen.length, fixtures.length);
    console.log('WORKERD SYNTHETIC UPSTREAM 7/7 PASS');
  } finally { await mf.dispose(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
