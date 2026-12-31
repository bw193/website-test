import assert from 'node:assert/strict';
import { test } from 'node:test';

test('a translation file is requested under an address that carries its content hash', async () => {
  const scope = globalThis as unknown as Record<string, unknown>;
  scope.__PRODUCT_I18N_VERSIONS__ = { de: 'abc1234567' };
  const requested: string[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    requested.push(String(input));
    return new Response(JSON.stringify({ p1: { title: 'Spiegel' } }));
  }) as typeof fetch;

  try {
    // Imported here because the module reads the versions once, when it loads.
    const { loadProductTranslations } = await import('./productI18n');
    assert.deepEqual(await loadProductTranslations('de'), { p1: { title: 'Spiegel' } });
    await loadProductTranslations('fr');
    assert.deepEqual(requested, ['/i18n/products.de.json?v=abc1234567', '/i18n/products.fr.json']);
  } finally {
    globalThis.fetch = originalFetch;
    delete scope.__PRODUCT_I18N_VERSIONS__;
  }
});
