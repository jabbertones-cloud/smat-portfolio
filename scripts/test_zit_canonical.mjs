import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const source = readFileSync(new URL('../_worker.js', import.meta.url), 'utf8');
const { default: worker } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const base = 'https://smatdesigns.com';
const target = 'https://zithappens.plushtrap.com/';
const aliases = ['/brands/zit-happens', '/brands/zit-happens/', '/brands/zit-happens/index.html'];
const assets = { ASSETS: { fetch: async () => new Response('asset sentinel', {status: 200}) } };

for (const path of aliases) {
  for (const method of ['GET', 'HEAD']) {
    test(method + ' ' + path + ' permanent redirect', async () => {
      const result = await worker.fetch(new Request(base + path, {method}), assets);
      assert.equal(result.status, 301);
      assert.equal(result.headers.get('location'), target);
    });
  }
}
test('query preserved without accepting a redirect destination from it', async () => {
  const q = '?utm_source=smat&next=https%3A%2F%2Fexample.com';
  const r = await worker.fetch(new Request(base + aliases[1] + q), assets);
  assert.equal(r.status, 301);
  assert.equal(r.headers.get('location'), target + q);
});
test('nonmatching routes and unsafe methods continue existing dispatch', async () => {
  for (const path of ['/', '/software/', '/brands/zit-happens-other/', '/brands/zit-happens/foo', '/sitemap.xml']) {
    const r = await worker.fetch(new Request(base + path), assets);
    assert.equal(await r.text(), 'asset sentinel');
  }
  const r = await worker.fetch(new Request(base + aliases[1], {method: 'POST'}), assets);
  assert.equal(await r.text(), 'asset sentinel');
});
test('existing www and Hub slash redirects remain intact', async () => {
  const r = await worker.fetch(new Request('https://www.smatdesigns.com/brands/zit-happens/?a=1'), assets);
  assert.equal(r.status, 301);
  assert.equal(r.headers.get('location'), base + aliases[1] + '?a=1');
  const h = await worker.fetch(new Request(base + '/hub/'), assets);
  assert.equal(h.status, 308);
  assert.equal(h.headers.get('location'), base + '/hub');
});
test('homepage link, sitemap and retired asset agree', () => {
  const home = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const sitemap = readFileSync(new URL('../sitemap.xml', import.meta.url), 'utf8');
  assert.ok(home.includes('href="' + target + '"'));
  assert.ok(!home.includes('href="/brands/zit-happens'));
  assert.ok(!sitemap.includes('/brands/zit-happens'));
  assert.equal((sitemap.match(/<loc>/g) || []).length, 9);
  assert.ok(!existsSync(new URL('../brands/zit-happens/index.html', import.meta.url)));
});
