#!/usr/bin/env python3
"""Read-only acceptance for the canonical migration. No Google write calls."""
import argparse
from html.parser import HTMLParser
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError
from xml.etree import ElementTree
from urllib.parse import urlsplit

TARGET = 'https://zithappens.plushtrap.com/'
OLD = '/brands/zit-happens'
ALIASES = (OLD, OLD + '/', OLD + '/index.html')

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

def fetch(url, method='GET'):
    try:
        response = build_opener(NoRedirect()).open(
            Request(url, method=method, headers={'User-Agent': 'SMAT-Canonical-Acceptance/1.0'}), timeout=12)
    except HTTPError as exc:
        response = exc
    with response:
        return response.code, response.headers, response.read(2_000_000)

class HTML(HTMLParser):
    def __init__(self, data):
        super().__init__()
        self.canonical = []
        self.og = []
        self.robots = []
        self.links = []
        self.feed(data.decode('utf-8', errors='replace'))

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'link' and 'canonical' in a.get('rel', '').lower().split():
            self.canonical.append(a.get('href'))
        if tag == 'meta' and a.get('property') == 'og:url':
            self.og.append(a.get('content'))
        if tag == 'meta' and a.get('name', '').lower() in ('robots', 'googlebot'):
            self.robots.append(a.get('content', ''))
        if tag == 'a':
            self.links.append(a.get('href', ''))

def locs(data):
    return [e.text for e in ElementTree.fromstring(data).findall('.//{*}loc')]

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--smat-base', default='https://smatdesigns.com')
    base = parser.parse_args().smat_base.rstrip('/')
    failures = []
    def check(ok, label):
        print(('PASS ' if ok else 'FAIL ') + label)
        if not ok:
            failures.append(label)
    for path in ALIASES:
        for method in ('GET', 'HEAD'):
            status, headers, _ = fetch(base + path, method)
            check(status in (301, 308) and headers.get('Location') == TARGET,
                  f'{method} {path} status={status} location={headers.get("Location")}')
    status, headers, _ = fetch(base + ALIASES[1] + '?utm_source=canonical-test')
    check(status in (301, 308) and headers.get('Location') == TARGET + '?utm_source=canonical-test', 'query retained')
    status, headers, data = fetch(base + '/')
    page = HTML(data)
    check(status == 200 and page.canonical == ['https://smatdesigns.com/'], 'corporate homepage remains canonical')
    check(TARGET in page.links and not any(urlsplit(link).path in ALIASES for link in page.links), 'direct brand link')
    status, _, data = fetch(base + '/sitemap.xml')
    urls = locs(data)
    check(status == 200 and len(urls) == len(set(urls)) == 9 and
          all(urlsplit(u).netloc == 'smatdesigns.com' and urlsplit(u).path not in ALIASES for u in urls),
          'corporate sitemap excludes retired aliases')
    status, headers, data = fetch(TARGET)
    page = HTML(data)
    check(status == 200 and 'text/html' in headers.get('Content-Type', '') and
          page.canonical == [TARGET] and page.og == [TARGET] and
          not any('noindex' in v.lower() or 'none' in v.lower().split(',') for v in
                  page.robots + headers.get_all('X-Robots-Tag', [])),
          'brand target returns indexable self-canonical HTML')
    status, _, data = fetch(TARGET + 'sitemap.xml')
    check(status == 200 and locs(data) == [TARGET], 'brand sitemap contains only canonical target')
    status, _, data = fetch(TARGET + 'robots.txt')
    check(status == 200 and 'Sitemap: ' + TARGET + 'sitemap.xml' in data.decode() and
          'Disallow: /\n' not in data.decode(), 'brand robots and sitemap discovery')
    status, _, _ = fetch(base + OLD + '-nonexistent-test/')
    check(status == 404, 'unrelated missing route remains 404')
    print(f'Canonical contract: {len(failures)} failure(s)')
    return bool(failures)

if __name__ == '__main__':
    raise SystemExit(main())
