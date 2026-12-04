import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

test('curated Pages package retains only public output and exact release hashes', () => {
  const temp = mkdtempSync(join(tmpdir(), 'smat-package-test-'));
  try {
    const dest = join(temp, 'stage');
    const root = new URL('../', import.meta.url);
    execFileSync(process.execPath, ['scripts/package_pages.mjs', dest], {cwd: root});
    const read = name => readFileSync(join(dest, name));
    const hash = name => createHash('sha256').update(read(name)).digest('hex');
    const release = JSON.parse(read('_release.json'));
    assert.equal(release.gitSha, execFileSync('git', ['rev-parse', 'HEAD'], {cwd:root, encoding:'utf8'}).trim());
    assert.equal(release.workerSha256, hash('_worker.js'));
    assert.equal(release.homepageSha256, hash('index.html'));
    for (const name of ['.git', 'docs', 'scripts', 'sites', 'brands/zit-happens/index.html']) {
      assert.equal(existsSync(join(dest, name)), false, name);
    }
    assert.doesNotMatch(read('sitemap.xml').toString(), /\/brands\/zit-happens/);
    assert.match(read('index.html').toString(), /href="https:\/\/zithappens\.plushtrap\.com\/"/);
    for (const name of ['privacy/index.html', 'security/index.html', 'terms/index.html', 'robots.txt', '_headers', '404.html']) {
      assert.ok(existsSync(join(dest, name)), name);
    }
  } finally { rmSync(temp, {recursive:true, force:true}); }
});
