import noindexPages from '../data/noindexPages.json';
import { findProductRoute } from './productRoutes';

const PRODUCTS: Readonly<Record<string, readonly string[]>> = noindexPages.products;
const PATHS: Readonly<Record<string, readonly string[]>> = noindexPages.paths;

/**
 * Languages in which a page is kept out of search results. `path` has no
 * language prefix, e.g. "/our-story". Products are listed by id, so they stay
 * covered when a title change renames their URL.
 */
export function noindexLanguages(lang: string, path: string): readonly string[] {
  const route = path.replace(/\/+$/, '');
  const product = findProductRoute(`/${lang}${route}/`);
  return (product ? PRODUCTS[product.id] : PATHS[route]) ?? [];
}
