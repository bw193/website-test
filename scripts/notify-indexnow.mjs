import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const site = 'https://bolenmirror.com';
const key = '998b1df9136407e3f4de681261e35ecb';
const keyLocation = site + '/' + key + '.txt';
const endpoint = 'https://www.bing.com/indexnow';

function canonicalUrl(value) {
  const url = new URL(value, site);
  if (url.origin !== site || url.username || url.password || url.search || url.hash ||
      !/^\/(en|zh|es|fr|de|it)\//.test(url.pathname) || !url.pathname.endsWith('/')) {
    throw new Error('Invalid production URL: ' + value);
  }
  return url.href;
}

function parsePages(json) {
  const pages = JSON.parse(json);
  if (!pages || typeof pages !== 'object' || Array.isArray(pages) || !Object.keys(pages).length) {
    throw new Error('Expected a nonempty IndexNow page manifest.');
  }
  for (const [url, digest] of Object.entries(pages)) {
    if (canonicalUrl(url) !== url || typeof digest !== 'string' || !/^[a-f0-9]{64}$/.test(digest)) {
      throw new Error('Invalid page in the IndexNow manifest: ' + url);
    }
  }
  return pages;
}

async function request(url, options, fetchImpl) {
  return fetchImpl(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(30_000) });
}

export async function notify(stateFile, requested = [], fetchImpl = fetch) {
  const manifest = await request(site + '/indexnow-pages.json', {}, fetchImpl);
  if (manifest.status !== 200) throw new Error('Production manifest HTTP ' + manifest.status);
  const current = parsePages(await manifest.text());
  let previous;
  try {
    previous = parsePages(await readFile(stateFile, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  const changed = new Set();
  if (previous) {
    for (const url of [...Object.keys(previous), ...Object.keys(current)]) {
      if (previous[url] !== current[url]) changed.add(url);
    }
  }
  for (const value of requested) {
    const url = canonicalUrl(value);
    if (!Object.hasOwn(current, url) && !Object.hasOwn(previous ?? {}, url)) {
      throw new Error('URL missing from both production snapshots: ' + url);
    }
    changed.add(url);
  }

  const verification = await request(keyLocation, {}, fetchImpl);
  if (verification.status !== 200 || (await verification.text()).trim() !== key) {
    throw new Error('IndexNow ownership file failed verification (HTTP ' + verification.status + ').');
  }
  console.log('Production ownership verified. Tracking ' + Object.keys(current).length + ' URLs.');
  if (!previous) console.log('Recording the initial snapshot.');
  const urls = [...changed];
  for (let offset = 0; offset < urls.length; offset += 10_000) {
    const batch = urls.slice(offset, offset + 10_000);
    const response = await request(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host: new URL(site).host, key, keyLocation, urlList: batch }),
    }, fetchImpl);
    if (response.status !== 200 && response.status !== 202) {
      throw new Error('Bing IndexNow HTTP ' + response.status);
    }
    const pending = response.status === 202 ? ' (key validation pending)' : '';
    console.log('Bing IndexNow HTTP ' + response.status + pending + ' for ' + batch.length + ' URLs.');
    console.log(batch.join('\n'));
  }
  if (!urls.length) console.log('No changed URLs to submit.');
  await writeFile(stateFile, JSON.stringify(current));
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const requested = (process.env.INDEXNOW_URLS ?? '').split(/\s+/).filter(Boolean);
  await notify(process.argv[2], requested);
}
