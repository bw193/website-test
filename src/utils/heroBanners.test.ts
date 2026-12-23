import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DEFAULT_HERO_BGS,
  getBannerSettings,
  moveBanner,
  parseHeroBanners,
  readHeroUrls,
  setBannerStatus,
} from './heroBanners';

const original = parseHeroBanners('["a.jpg", "b.jpg", "c.jpg"]');

test('legacy single URLs and ordered lists are editable with no migration', () => {
  assert.deepEqual(parseHeroBanners(' a.jpg '), [{ url: 'a.jpg', status: 'visible' }]);
  assert.deepEqual(readHeroUrls('"a.jpg"'), ['a.jpg']);
  assert.deepEqual(readHeroUrls('["a.jpg", null, "building.jpg", "", "b.jpg"]'), ['a.jpg', 'b.jpg']);
  assert.deepEqual(readHeroUrls(null), DEFAULT_HERO_BGS);
  assert.deepEqual(readHeroUrls('[broken'), DEFAULT_HERO_BGS);
});

test('moving rows changes display order and retains hidden rows for later use', () => {
  const hidden = setBannerStatus(original, 1, 'hidden');
  const moved = moveBanner(moveBanner(hidden, 2, -1), 1, -1);
  const { banners, urls } = getBannerSettings(moved);
  assert.deepEqual(urls, ['c.jpg', 'a.jpg']);
  assert.deepEqual(banners[2], { url: 'b.jpg', status: 'hidden' });
  assert.deepEqual(getBannerSettings(setBannerStatus(banners, 2, 'visible')).urls, ['c.jpg', 'a.jpg', 'b.jpg']);
  assert.equal(moveBanner(original, 0, -1), original);
  assert.equal(moveBanner(original, 2, 1), original);
  assert.deepEqual(getBannerSettings(original).urls, ['a.jpg', 'b.jpg', 'c.jpg']);
});

test('a single lock follows its row through sorting, saving and reloading', () => {
  const hidden = setBannerStatus(original, 1, 'hidden');
  const locked = setBannerStatus(hidden, 2, 'locked');
  const { banners, urls } = getBannerSettings(moveBanner(locked, 2, -1));
  assert.deepEqual(readHeroUrls(JSON.stringify(urls)), ['c.jpg']);
  const reloaded = parseHeroBanners(JSON.stringify(banners));
  const relocked = setBannerStatus(reloaded, 0, 'locked');
  assert.deepEqual(relocked.map(item => item.status), ['locked', 'visible', 'hidden']);
  assert.deepEqual(getBannerSettings(relocked).urls, ['a.jpg']);
  assert.deepEqual(getBannerSettings(setBannerStatus(relocked, 0, 'visible')).urls, ['a.jpg', 'c.jpg']);
  assert.deepEqual(getBannerSettings(setBannerStatus(relocked, 0, 'hidden')).urls, ['c.jpg']);
  assert.deepEqual(getBannerSettings(relocked.slice(1)).urls, ['c.jpg']);
});

test('hiding every banner leaves no public slide, clearing the list restores the default', () => {
  const hidden = original.map(banner => ({ ...banner, status: 'hidden' as const }));
  const { banners, urls } = getBannerSettings(hidden);
  assert.deepEqual(banners, hidden);
  assert.deepEqual(readHeroUrls(JSON.stringify(urls)), []);
  assert.deepEqual(readHeroUrls('[ ]'), []);
  assert.deepEqual(getBannerSettings([{ url: ' ', status: 'locked' }]).urls, DEFAULT_HERO_BGS);
});

test('blank rows and temporary row IDs are excluded, duplicate URLs keep independent settings', () => {
  const items = [
    { id: '1', url: ' a.jpg ', status: 'hidden' as const },
    { id: '2', url: '', status: 'locked' as const },
    { id: '3', url: 'a.jpg', status: 'visible' as const },
  ];
  assert.deepEqual(getBannerSettings(items), {
    banners: [{ url: 'a.jpg', status: 'hidden' }, { url: 'a.jpg', status: 'visible' }],
    urls: ['a.jpg'],
  });
});
