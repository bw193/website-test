import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { getCatalogCategoryPageCopy, getCatalogCategorySeoTitle } from '../src/utils/catalogCategory';
import { parseProductPriceBounds, resolveProductSeo, type ProductSeoFields } from '../src/utils/productSeo';
import { polishEnglishProductTitle } from '../src/utils/productCopy';
import { productDetailPath, productAlternatePaths } from '../src/utils/productRoutes';
import { noindexLanguages } from '../src/utils/noindex';
import { en } from '../src/locales/en';
import { zh } from '../src/locales/zh';
import { es } from '../src/locales/es';
import { fr } from '../src/locales/fr';
import { de } from '../src/locales/de';
import { it } from '../src/locales/it';

const LANGUAGES = ['en', 'zh', 'es', 'fr', 'de', 'it'] as const;
const DIST = path.resolve('dist');
const ORIGIN = 'https://bolenmirror.com';
const LOCALES = { en, zh, es, fr, de, it };

function decodeHtml(value: string): string {
  const named: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' };
  return value.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt);/gi, (match, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      return String.fromCodePoint(Number.parseInt(entity.slice(2), 16));
    }
    if (entity.startsWith('#')) return String.fromCodePoint(Number.parseInt(entity.slice(1), 10));
    return named[entity.toLowerCase()] ?? match;
  });
}

const normalized = (value: string) => value.replace(/\s+/g, ' ').trim();

function readOne(html: string, pattern: RegExp, route: string, label: string): string {
  const matches = [...html.matchAll(pattern)];
  assert.equal(matches.length, 1, `${route}: expected exactly one ${label}`);
  const value = normalized(decodeHtml(matches[0][1]));
  assert.ok(value.length > 0, `${route}: ${label} is empty`);
  return value;
}

async function main(): Promise<void> {
  const routeSets: Set<string>[] = [];
  const counts = { catalogs: 0, categories: 0, products: 0, pricedProducts: 0, unpricedProducts: 0, noindexed: 0 };

  for (const lang of LANGUAGES) {
    const productRoot = path.join(DIST, lang, 'products');
    const files = (await readdir(productRoot, { recursive: true }))
      .filter((file) => path.basename(file) === 'index.html')
      .sort();
    assert.ok(files.includes('index.html'), `${lang}: product catalog was not built; run npm run build first`);
    const routeSet = new Set<string>();

    for (const file of files) {
      const absolutePath = path.join(productRoot, file);
      const relativePath = path.relative(DIST, absolutePath).split(path.sep).join('/');
      const route = `/${relativePath.replace(/index\.html$/, '')}`;
      const html = (await readFile(absolutePath, 'utf8')).replace(/<!--[\s\S]*?-->/g, '');
      const title = readOne(html, /<title\b[^>]*>([^<]*)<\/title>/g, route, 'Title');
      const h1 = readOne(html, /<h1\b[^>]*>([^<]*)<\/h1>/g, route, 'H1');
      const description = readOne(html, /<meta\b[^>]*name="description"[^>]*content="([^"]*)"[^>]*>/g, route, 'Meta Description');
      const visibleDescription = readOne(html, /<p\b[^>]*\bdata-seo-description=""[^>]*>([^<]*)<\/p>/g, route, 'visible SEO description');
      const pageUrl = new URL(route, ORIGIN).href;
      const hiddenLanguages = noindexLanguages(lang, route.slice(lang.length + 1));
      const hidden = hiddenLanguages.includes(lang);
      const htmlLang = readOne(html, /<html\b[^>]*lang="([^"]*)"[^>]*>/g, route, 'HTML language');

      assert.equal(visibleDescription, description, `${route}: visible description differs from Meta Description`);
      if (hidden) {
        const robots = readOne(html, /<meta\b[^>]*name="robots"[^>]*content="([^"]*)"[^>]*>/g, route, 'robots');
        assert.equal(robots, 'noindex, follow', `${route}: page without search demand must be noindexed`);
        assert.doesNotMatch(html, /<link\b[^>]*(?:rel="canonical"|hreflang=)/, `${route}: noindexed page has a canonical or hreflang`);
        counts.noindexed += 1;
      } else {
        const canonical = readOne(html, /<link\b[^>]*rel="canonical"[^>]*href="([^"]*)"[^>]*>/g, route, 'canonical');
        assert.equal(canonical, pageUrl, `${route}: canonical URL does not match the served route`);
        assert.doesNotMatch(html, /<meta\b[^>]*name="robots"/, `${route}: indexable page has a robots meta`);
      }
      assert.equal(htmlLang, lang, `${route}: HTML language does not match the route`);

      for (const [attribute, prefix] of [['property', 'og'], ['name', 'twitter']] as const) {
        for (const [field, expected] of [['title', title], ['description', description]] as const) {
          const label = `${prefix}:${field}`;
          const value = readOne(html, new RegExp(`<meta\\b[^>]*${attribute}="${label}"[^>]*content="([^"]*)"[^>]*>`, 'g'), route, label);
          assert.equal(value, expected, `${route}: ${label} differs from page metadata`);
        }
      }

      const schemas = [...html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)]
        .flatMap<Record<string, unknown>>((match) => {
          const parsed: unknown = JSON.parse(match[1]);
          const entries: unknown[] = Array.isArray(parsed) ? parsed : [parsed];
          return entries.map((entry) => {
            assert.ok(entry && typeof entry === 'object' && !Array.isArray(entry), `${route}: invalid JSON-LD object`);
            return entry as Record<string, unknown>;
          });
        });
      const categorySlug = route.match(/\/products\/category\/([^/]+)\/$/)?.[1];
      const isCatalog = route === `/${lang}/products/`;

      if (categorySlug || isCatalog) {
        const pageSchemas = schemas.filter((schema) => schema['@type'] === 'CollectionPage');
        assert.equal(pageSchemas.length, 1, `${route}: expected one CollectionPage schema`);
        assert.equal(normalized(String(pageSchemas[0].name)), h1, `${route}: schema name differs from H1`);
        assert.equal(normalized(String(pageSchemas[0].description)), description, `${route}: schema description differs from Meta Description`);

        if (categorySlug) {
          routeSet.add(route.slice(lang.length + 1));
          const expectedTitle = getCatalogCategorySeoTitle(lang, categorySlug, '');
          if (expectedTitle) {
            const expectedCopy = getCatalogCategoryPageCopy(lang, categorySlug, { h1: '', description: '' });
            assert.ok(expectedCopy.h1 && expectedCopy.description, `${route}: custom title has no dedicated page copy`);
            assert.equal(title, expectedTitle, `${route}: category Title override missing`);
            assert.deepEqual({ h1, description }, expectedCopy, `${route}: category copy override missing`);
          }
          const itemLists = schemas.filter((schema) => schema['@type'] === 'ItemList');
          assert.equal(itemLists.length, 1, `${route}: expected one ItemList`);
          assert.equal(itemLists[0].name, h1, `${route}: ItemList name differs from H1`);
          counts.categories += 1;
        } else {
          routeSet.add('/products/');
          counts.catalogs += 1;
        }
      } else {
        const islandMatch = html.match(/<script\b[^>]*id="__BOLEN_PRERENDER_DATA__"[^>]*>([\s\S]*?)<\/script>/);
        assert.ok(islandMatch, `${route}: product data island missing`);
        const payload = JSON.parse(islandMatch[1]) as {
          product: ProductSeoFields & { id: string; category?: string; price_range?: string; msrp?: string };
          productTranslations?: Record<string, Partial<ProductSeoFields>>;
        };
        routeSet.add(`product:${payload.product.id}`);
        assert.equal(pageUrl, `${ORIGIN}/${lang}${productDetailPath(payload.product, lang)}/`);
        for (const [alternateLang, alternatePath] of Object.entries(productAlternatePaths(payload.product))) {
          if (hidden) break; // checked above: no hreflang at all
          if (hiddenLanguages.includes(alternateLang)) {
            assert.ok(!html.includes(`hreflang="${alternateLang}"`), `${route}: hreflang points at the noindexed ${alternateLang} page`);
            continue;
          }
          const href = readOne(html, new RegExp(`<link\\b[^>]*hreflang="${alternateLang}"[^>]*href="([^"]*)"[^>]*>`, 'g'), route, `${alternateLang} alternate`);
          assert.equal(href, `${ORIGIN}/${alternateLang}${alternatePath}/`, `${route}: incorrect translated alternate URL`);
        }

        const breadcrumbSchemas = schemas.filter((schema) => schema['@type'] === 'BreadcrumbList');
        assert.equal(breadcrumbSchemas.length, 1, `${route}: expected one BreadcrumbList schema`);

        const productSchemas = schemas.filter((schema) => schema['@type'] === 'Product');
        const { lowPrice, highPrice } = parseProductPriceBounds(payload.product.price_range, payload.product.msrp);

        if (lowPrice > 0) {
          assert.equal(productSchemas.length, 1, `${route}: expected one Product schema for priced product`);
          assert.equal(normalized(String(productSchemas[0].name)), h1, `${route}: schema name differs from H1`);
          assert.equal(normalized(String(productSchemas[0].description)), description, `${route}: schema description differs from Meta Description`);
          assert.ok(
            productSchemas[0].offers && typeof productSchemas[0].offers === 'object' && !Array.isArray(productSchemas[0].offers),
            `${route}: priced Product is missing offers`
          );
          const offer = productSchemas[0].offers as Record<string, unknown>;
          assert.equal(offer['@type'], 'Offer', `${route}: Product offer must use @type "Offer"`);
          assert.equal(typeof offer.price, 'number', `${route}: Product offer.price must be a number`);
          assert.ok((offer.price as number) > 0, `${route}: Product offer.price must be > 0`);
          assert.equal(offer.price, lowPrice, `${route}: Product offer.price must match parsed lowPrice`);
          assert.equal(offer.priceCurrency, 'USD', `${route}: Product offer missing priceCurrency`);
          assert.equal(offer.url, pageUrl, `${route}: Product offer uses an old URL`);
          assert.equal(offer.itemCondition, 'https://schema.org/NewCondition', `${route}: Product offer must declare NewCondition`);
          assert.equal('availability' in offer, false, `${route}: Product offer must not hardcode availability`);
          if (highPrice > lowPrice) {
            assert.deepEqual(
              offer.priceSpecification,
              {
                '@type': 'UnitPriceSpecification',
                price: lowPrice,
                minPrice: lowPrice,
                maxPrice: highPrice,
                priceCurrency: 'USD',
              },
              `${route}: range-priced Product offer has invalid priceSpecification`
            );
          } else {
            assert.equal('priceSpecification' in offer, false, `${route}: single-priced Product offer should omit priceSpecification`);
          }
          counts.pricedProducts += 1;
        } else {
          assert.equal(
            productSchemas.length,
            0,
            `${route}: Product without numeric price must not emit Product schema`
          );
          counts.unpricedProducts += 1;
        }

        const translated = payload.productTranslations?.[payload.product.id];
        const product: ProductSeoFields = {
          ...payload.product,
          title: translated?.title || payload.product.title,
          description: translated?.description || payload.product.description,
          details: translated?.details || payload.product.details,
        };
        if (lang === 'en') product.title = polishEnglishProductTitle(product.title);
        const copy = LOCALES[lang].translation.productDetail;
        const expected = resolveProductSeo(product, lang, {
          titleSuffix: copy.brandSuffix,
          descriptionTemplate: copy.descTemplate,
        });
        assert.deepEqual({ title, description, h1 }, {
          title: normalized(expected.title), description: normalized(expected.description), h1: normalized(expected.h1),
        }, `${route}: saved product SEO/defaults do not match the rendered page`);
        counts.products += 1;
      }
    }

    routeSets.push(routeSet);
  }

  for (let index = 1; index < routeSets.length; index += 1) {
    assert.deepEqual(routeSets[index], routeSets[0], `${LANGUAGES[index]}: translated routes do not contain the same products/categories as English`);
  }
  console.log(
    `[verify-product-seo] Passed: ${counts.catalogs} catalogs, ${counts.categories} category pages, ${counts.products} product pages (${counts.pricedProducts} priced with Product+Offer.price, ${counts.unpricedProducts} unpriced breadcrumb-only) across ${LANGUAGES.length} languages; ${counts.noindexed} of them noindexed.`
  );
  console.log('[verify-product-seo] Title, Meta Description, visible H1/description, canonical, social tags and page schema are consistent.');
}

main().catch((error) => {
  console.error('[verify-product-seo] Failed:', error);
  process.exitCode = 1;
});
