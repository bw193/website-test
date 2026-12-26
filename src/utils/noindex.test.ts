import assert from 'node:assert/strict';
import { test } from 'node:test';
import noindexPages from '../data/noindexPages.json';
import { noindexLanguages } from './noindex';
import { PRODUCT_ROUTES, productDetailPath } from './productRoutes';

const LANGUAGES = ['en', 'zh', 'es', 'fr', 'de', 'it'];

test('a listed product is recognised from its URL in every language', () => {
  const listed = Object.entries(noindexPages.products).filter(([id]) => PRODUCT_ROUTES[id]);
  assert.ok(listed.length > 0);
  for (const [id, languages] of listed) {
    for (const lang of LANGUAGES) {
      const path = productDetailPath({ id, title: '' }, lang);
      assert.deepEqual(noindexLanguages(lang, path), languages, `${lang}${path}`);
      assert.deepEqual(noindexLanguages(lang, `${decodeURI(path)}/`), languages, `${lang}${path}`);
    }
  }
});

test('other pages are matched by path, with or without a trailing slash', () => {
  for (const [path, languages] of Object.entries(noindexPages.paths)) {
    assert.deepEqual(noindexLanguages('en', path), languages);
    assert.deepEqual(noindexLanguages('en', `${path}/`), languages);
  }
});

test('home, unlisted and unknown pages stay indexable', () => {
  const unlisted = Object.keys(PRODUCT_ROUTES).find((id) => !(id in noindexPages.products))!;
  for (const lang of LANGUAGES) {
    assert.deepEqual(noindexLanguages(lang, '/'), []);
    assert.deepEqual(noindexLanguages(lang, '/products/led-lighted-mirror/not-a-product'), []);
    assert.deepEqual(noindexLanguages(lang, productDetailPath({ id: unlisted, title: '' }, lang)), []);
  }
});

test('the list only names supported languages, once each', () => {
  for (const languages of [...Object.values(noindexPages.products), ...Object.values(noindexPages.paths)]) {
    assert.ok(languages.length > 0);
    assert.equal(new Set(languages).size, languages.length);
    for (const lang of languages) assert.ok(LANGUAGES.includes(lang), lang);
  }
});
