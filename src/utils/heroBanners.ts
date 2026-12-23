export const DEFAULT_HERO_BGS = [
  'https://mxmmffwntosvwaviippd.supabase.co/storage/v1/object/public/product-images/site-assets/1773994889396-9i4t1ap.jpg',
];

export type HeroBanner = {
  url: string;
  status: 'visible' | 'hidden' | 'locked';
};

// Older sites store a single URL or a JSON array of URLs in hero_bg.
function decodeBannerList(value: string | null | undefined): unknown[] | null {
  const raw = value?.trim();
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed;
    return typeof parsed === 'string' ? [parsed] : null;
  } catch {
    return raw.startsWith('[') || raw.startsWith('{') ? null : [raw];
  }
}

export function parseHeroBanners(value: string | null | undefined): HeroBanner[] {
  const banners: HeroBanner[] = [];
  let hasLock = false;
  for (const item of decodeBannerList(value) ?? []) {
    const row = typeof item === 'string' ? { url: item } : item;
    if (!row || typeof row !== 'object' || !('url' in row) || typeof row.url !== 'string') continue;
    const url = row.url.trim();
    if (!url || url.includes('building.jpg')) continue;
    const saved = 'status' in row ? row.status : 'visible';
    let status: HeroBanner['status'] = saved === 'hidden' ? 'hidden' : 'visible';
    if (saved === 'locked' && !hasLock) status = 'locked';
    if (status === 'locked') hasLock = true;
    banners.push({ url, status });
  }
  return banners;
}

export function moveBanner<T>(items: T[], index: number, direction: -1 | 1): T[] {
  const target = index + direction;
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) return items;
  const next = [...items];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export function setBannerStatus<T extends HeroBanner>(items: T[], index: number, status: HeroBanner['status']): T[] {
  if (!items[index]) return items;
  return items.map((item, i) => {
    if (i === index) return { ...item, status };
    if (status === 'locked' && item.status === 'locked') return { ...item, status: 'visible' };
    return item;
  });
}

// Save both rows in the same upsert. Public readers only need the ordered URL
// list, while the editor retains hidden banners and the pre-lock rotation.
export function getBannerSettings(items: HeroBanner[]) {
  const banners = items
    .map(({ url, status }) => ({ url: url.trim(), status }))
    .filter(({ url }) => url !== '');
  const locked = banners.find(banner => banner.status === 'locked');
  const visible = banners.filter(banner => banner.status === 'visible');
  const urls = locked ? [locked.url] : visible.map(banner => banner.url);
  return {
    banners,
    urls: banners.length ? urls : DEFAULT_HERO_BGS,
  };
}

export function readHeroUrls(value: string | null | undefined): string[] {
  const list = decodeBannerList(value);
  if (!list) return DEFAULT_HERO_BGS;
  // An explicitly empty published list means the editor hid every banner.
  if (!list.length) return [];
  const urls = list
    .filter((item): item is string => typeof item === 'string')
    .map(url => url.trim())
    .filter(url => url && !url.includes('building.jpg'));
  return urls.length ? urls : DEFAULT_HERO_BGS;
}
