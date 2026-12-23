import React, { useState, useEffect } from 'react';
import { supabase } from '../supabase';
import { Loader2, Save, Image as ImageIcon, Upload, Plus, Trash2, Settings as SettingsIcon, LayoutTemplate, Tags, Factory, ArrowUp, ArrowDown, AlertTriangle, Check, CircleSlash, Clock, Film, Play, Zap, Eye, EyeOff, Lock, Unlock } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FilterPills, adminPrimaryBtn, adminSecondaryBtn } from '../components/admin/AdminUi';
import { pickLocalized } from '../utils/blog';
import {
  deriveVideoThumbnailUrl,
  FALLBACK_VIDEO_THUMB,
  fetchMediaSize,
  formatMediaSize,
  formatVideoDuration,
  parseFeaturedVideoSlug,
  planAmbientClip,
} from '../utils/video';
import { optimizeImage } from '../utils/optimizeImage';
import { getBannerSettings, moveBanner, parseHeroBanners, setBannerStatus, type HeroBanner } from '../utils/heroBanners';
import type { VideoPost } from '../types/video';
import AdminAiSettings from '../components/admin/AdminAiSettings';

type FactoryGalleryItem = { url: string; alt: string; caption: string };
type FactoryGalleryNotice = { type: 'success' | 'error'; message: string } | null;

const DEFAULT_FACTORY_ALT = 'BOLEN mirror factory production line';

function normalizeFactoryGallery(items: FactoryGalleryItem[]): FactoryGalleryItem[] {
  return items
    .filter(item => item.url.trim() !== '')
    .map(item => ({
      url: item.url.trim(),
      alt: item.alt.trim() || DEFAULT_FACTORY_ALT,
      caption: item.caption.trim(),
    }));
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    return String((error as { message: unknown }).message);
  }
  return String(error);
}

/** Published videos offered in the home "featured video" picker. */
type FeaturedVideoOption = {
  slug: string;
  title: string;
  thumbnail_url: string | null;
  category: string | null;
  duration_seconds: number | null;
  /** File size in bytes; null when it couldn't be read (embeds, network error). */
  bytes: number | null;
};

type SettingsSection = 'hero' | 'video' | 'factory' | 'categories' | 'ai';

function bannerRow(banner: HeroBanner = { url: '', status: 'visible' }) {
  return { ...banner, id: crypto.randomUUID() };
}

export default function AdminSettings({ canManageAi }: { canManageAi: boolean }) {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState<string | null>(null);
  const [banners, setBanners] = useState(() => [bannerRow()]);
  const [categories, setCategories] = useState<string[]>([
    "New Arrival",
    "Hot Sale",
    "Led Lighted Mirror",
    "Bathroom Mirror without led",
    "Full Length Dressing Mirror",
    "Irregular Mirror"
  ]);
  const [blogCategories, setBlogCategories] = useState<string[]>([
    "Buying Guide",
    "Technology",
    "Manufacturing",
    "Design"
  ]);
  const [factoryGallery, setFactoryGallery] = useState<FactoryGalleryItem[]>([]);
  const [galleryUploading, setGalleryUploading] = useState<number | null>(null);
  const [galleryNotice, setGalleryNotice] = useState<FactoryGalleryNotice>(null);
  const [featuredVideoSlug, setFeaturedVideoSlug] = useState<string>('');
  const [videoOptions, setVideoOptions] = useState<FeaturedVideoOption[]>([]);
  const [videosLoading, setVideosLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [section, setSection] = useState<SettingsSection>('hero');

  useEffect(() => {
    fetchSettings();
    fetchVideoOptions();
  }, []);

  useEffect(() => {
    if (!canManageAi && section === 'ai') setSection('hero');
  }, [canManageAi, section]);

  // The picker only offers published videos — the home section links to
  // /videos/<slug>, which 404s for drafts.
  const fetchVideoOptions = async () => {
    setVideosLoading(true);
    try {
      const { data, error } = await supabase
        .from('videos')
        .select('slug, title, thumbnail_url, category, duration_seconds, published_at, video_url, embed_url')
        .eq('status', 'published')
        .order('published_at', { ascending: false });
      if (error) throw error;
      // File size decides whether the homepage can autoplay the clip as a
      // background, so show it up front instead of letting the editor guess.
      setVideoOptions(
        await Promise.all(
          (data || []).map(async (row: Partial<VideoPost>) => ({
            slug: row.slug as string,
            title: pickLocalized(row.title, 'en') || (row.slug as string),
            thumbnail_url: deriveVideoThumbnailUrl(row) || null,
            category: row.category ?? null,
            duration_seconds: row.duration_seconds ?? null,
            bytes: row.video_url ? await fetchMediaSize(row.video_url) : null,
          }))
        )
      );
    } catch (err: any) {
      // A missing videos table just means the picker shows its empty state.
      console.error('Error fetching videos for featured picker:', err);
      setVideoOptions([]);
    } finally {
      setVideosLoading(false);
    }
  };

  const fetchSettings = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('site_settings')
        .select('key, value')
        .in('key', ['hero_banners', 'hero_bg', 'categories', 'blog_categories', 'factory_gallery', 'home_featured_video']);

      if (error) {
        if (error.code === '42P01' || error.code === 'PGRST205') { // relation does not exist or not in schema cache
          setNeedsSetup(true);
        } else if (error.code !== 'PGRST116') { // not found is okay
          throw error;
        }
      } else if (data) {
        const heroValue = data.find(d => d.key === 'hero_banners')?.value ?? data.find(d => d.key === 'hero_bg')?.value;
        const savedBanners = parseHeroBanners(heroValue);
        setBanners(savedBanners.length ? savedBanners.map(bannerRow) : [bannerRow()]);

        const categoriesData = data.find(d => d.key === 'categories');
        if (categoriesData && categoriesData.value) {
          try {
            const parsed = JSON.parse(categoriesData.value);
            if (Array.isArray(parsed) && parsed.length > 0) {
              setCategories(parsed);
            }
          } catch (e) {
            console.error("Error parsing categories", e);
          }
        }

        const blogCategoriesData = data.find(d => d.key === 'blog_categories');
        if (blogCategoriesData && blogCategoriesData.value) {
          try {
            const parsed = JSON.parse(blogCategoriesData.value);
            if (Array.isArray(parsed) && parsed.length > 0) {
              setBlogCategories(parsed);
            }
          } catch (e) {
            console.error("Error parsing blog categories", e);
          }
        }

        const galleryRow = data.find(d => d.key === 'factory_gallery');
        if (galleryRow && galleryRow.value) {
          try {
            const parsed = JSON.parse(galleryRow.value);
            if (Array.isArray(parsed)) {
              setFactoryGallery(
                parsed
                  .filter((it: any) => it && typeof it.url === 'string')
                  .map((it: any) => ({
                    url: it.url || '',
                    alt: typeof it.alt === 'string' ? it.alt : '',
                    caption: typeof it.caption === 'string' ? it.caption : '',
                  }))
              );
            }
          } catch (e) {
            console.error("Error parsing factory_gallery", e);
          }
        }

        const featuredVideoRow = data.find(d => d.key === 'home_featured_video');
        setFeaturedVideoSlug(parseFeaturedVideoSlug(featuredVideoRow?.value));
      }
    } catch (err: any) {
      console.error("Error fetching settings:", err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const hero = getBannerSettings(banners);
  const lockedIndex = banners.findIndex(banner => banner.status === 'locked' && banner.url.trim());

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const validCategories = categories.filter(cat => cat.trim() !== '');
      const validBlogCategories = blogCategories.filter(cat => cat.trim() !== '');
      
      const validGallery = normalizeFactoryGallery(factoryGallery);

      const { error } = await supabase
        .from('site_settings')
        .upsert([
          { key: 'hero_banners', value: JSON.stringify(hero.banners) },
          { key: 'hero_bg', value: JSON.stringify(hero.urls) },
          { key: 'categories', value: JSON.stringify(validCategories) },
          { key: 'blog_categories', value: JSON.stringify(validBlogCategories) },
          { key: 'factory_gallery', value: JSON.stringify(validGallery) },
          { key: 'home_featured_video', value: JSON.stringify({ slug: featuredVideoSlug.trim() }) }
        ]);

      if (error) throw error;
      setBanners(hero.banners.length ? hero.banners.map(bannerRow) : [bannerRow()]);
      setFactoryGallery(validGallery);
      setGalleryNotice({
        type: 'success',
        message: t(
          'admin.dashboard.settings.factorySaved',
          'Factory gallery saved. The homepage will refresh when it is opened or focused.'
        ),
      });
      alert(t('admin.dashboard.settings.saveSuccess'));
    } catch (err: any) {
      console.error("Error saving settings:", err);
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>, id: string) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;

    setUploadingBanner(id);
    setError(null);

    try {
      const fileExt = file.name.split('.').pop();
      const fileName = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}.${fileExt}`;
      const filePath = `site-assets/${fileName}`;

      const { error: uploadError } = await supabase.storage
        .from('product-images')
        .upload(filePath, file, {
          cacheControl: '31536000',
          upsert: true
        });

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from('product-images')
        .getPublicUrl(filePath);

      changeBannerUrl(id, publicUrl);
    } catch (err: any) {
      console.error("Error uploading image:", err);
      setError(err.message);
    } finally {
      setUploadingBanner(null);
      input.value = '';
    }
  };

  const handleGalleryUpload = async (e: React.ChangeEvent<HTMLInputElement>, index: number) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setGalleryUploading(index);
    setGalleryNotice(null);
    setError(null);
    try {
      if (!file.type.startsWith('image/')) {
        throw new Error(t('admin.dashboard.settings.factoryImageOnly', 'Please choose an image file.'));
      }

      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) {
        throw new Error(
          t(
            'admin.dashboard.settings.factorySignInAgain',
            'Your admin session has expired. Sign in again, then retry the upload.'
          )
        );
      }

      const fileExt = file.name.split('.').pop();
      const fileName = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}.${fileExt}`;
      const filePath = `site-assets/factory/${fileName}`;
      const { error: uploadError } = await supabase.storage
        .from('product-images')
        // The path is unique, so this is an INSERT. `upsert: true` needlessly
        // requires Storage SELECT + UPDATE policies and can make a valid staff
        // upload fail after an RLS policy is tightened.
        .upload(filePath, file, { cacheControl: '31536000', upsert: false });
      if (uploadError) throw uploadError;
      const { data: { publicUrl } } = supabase.storage
        .from('product-images')
        .getPublicUrl(filePath);

      const nextGallery = factoryGallery.map((item, itemIndex) =>
        itemIndex === index
          ? { ...item, url: publicUrl, alt: item.alt.trim() || DEFAULT_FACTORY_ALT }
          : item
      );
      const persistedGallery = normalizeFactoryGallery(nextGallery);
      const serializedGallery = JSON.stringify(persistedGallery);
      const { data: savedSetting, error: saveError } = await supabase
        .from('site_settings')
        .upsert(
          { key: 'factory_gallery', value: serializedGallery },
          { onConflict: 'key' }
        )
        .select('value')
        .single();
      if (saveError) throw saveError;
      if (savedSetting.value !== serializedGallery) {
        throw new Error(
          t(
            'admin.dashboard.settings.factoryVerifyFailed',
            'The image uploaded, but the homepage setting could not be verified. Please retry.'
          )
        );
      }

      setFactoryGallery(nextGallery);
      setGalleryNotice({
        type: 'success',
        message: t(
          'admin.dashboard.settings.factoryUploadPublished',
          'Uploaded and published. Switch to or refresh the homepage to see the new photo.'
        ),
      });
    } catch (err: unknown) {
      console.error("Error uploading factory image:", err);
      setGalleryNotice({
        type: 'error',
        message: t('admin.dashboard.settings.factoryUploadFailed', {
          message: errorMessage(err),
          defaultValue: 'Upload failed: {{message}}',
        }),
      });
    } finally {
      setGalleryUploading(null);
      input.value = '';
    }
  };

  const handleGalleryAdd = () => {
    setFactoryGallery([...factoryGallery, { url: '', alt: '', caption: '' }]);
  };

  const handleGalleryRemove = (index: number) => {
    setFactoryGallery(factoryGallery.filter((_, i) => i !== index));
  };

  const handleGalleryField = (index: number, field: keyof FactoryGalleryItem, value: string) => {
    setFactoryGallery(prev => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: value };
      return next;
    });
  };

  const handleGalleryMove = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= factoryGallery.length) return;
    setFactoryGallery(prev => {
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const changeBannerUrl = (id: string, url: string) => {
    setBanners(prev => prev.map(banner => banner.id === id ? { ...banner, url } : banner));
  };

  const handleAddCategory = () => {
    setCategories([...categories, '']);
  };

  const handleRemoveCategory = (index: number) => {
    const newCats = [...categories];
    newCats.splice(index, 1);
    if (newCats.length === 0) {
      newCats.push('');
    }
    setCategories(newCats);
  };

  const handleCategoryChange = (index: number, value: string) => {
    const newCats = [...categories];
    newCats[index] = value;
    setCategories(newCats);
  };

  const handleAddBlogCategory = () => {
    setBlogCategories([...blogCategories, '']);
  };

  const handleRemoveBlogCategory = (index: number) => {
    const newCats = [...blogCategories];
    newCats.splice(index, 1);
    if (newCats.length === 0) {
      newCats.push('');
    }
    setBlogCategories(newCats);
  };

  const handleBlogCategoryChange = (index: number, value: string) => {
    const newCats = [...blogCategories];
    newCats[index] = value;
    setBlogCategories(newCats);
  };

  if (loading) {
    return <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-stone-400" /></div>;
  }

  if (needsSetup) {
    return (
      <div className="bg-white rounded-2xl shadow-sm border border-red-200 p-8">
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2 bg-red-100 text-red-600 rounded-lg">
            <SettingsIcon className="h-6 w-6" />
          </div>
          <h3 className="text-xl font-bold text-red-900">{t('admin.dashboard.settings.setupRequired')}</h3>
        </div>
        <p className="text-stone-600 mb-6 leading-relaxed">{t('admin.dashboard.settings.setupDesc')}</p>
        <pre className="bg-stone-900 text-stone-100 p-6 rounded-xl overflow-x-auto text-sm font-mono leading-relaxed">
{`CREATE TABLE IF NOT EXISTS site_settings (
  key TEXT PRIMARY KEY,
  value TEXT
);

ALTER TABLE site_settings ENABLE ROW LEVEL SECURITY;

-- Drop policies if they exist to avoid errors on re-run
DROP POLICY IF EXISTS "Allow public read access" ON site_settings;
DROP POLICY IF EXISTS "Allow admin write access" ON site_settings;

CREATE POLICY "Allow public read access" ON site_settings FOR SELECT USING (true);
CREATE POLICY "Allow admin write access" ON site_settings FOR ALL USING (auth.role() = 'authenticated');

-- Force schema cache reload to fix PGRST205 errors
NOTIFY pgrst, 'reload schema';`}
        </pre>
        <button 
          onClick={() => window.location.reload()}
          className="mt-6 px-6 py-2.5 bg-stone-900 text-white rounded-xl hover:bg-stone-800 font-medium transition-colors"
        >
          {t('admin.dashboard.settings.setupBtn')}
        </button>
      </div>
    );
  }

  const saveButton = (
    <button onClick={handleSave} disabled={saving || uploadingBanner !== null || galleryUploading !== null} className={adminPrimaryBtn}>
      {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
      {saving ? t('admin.dashboard.settings.saving') : t('admin.dashboard.settings.save')}
    </button>
  );

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700">
          {error}
        </div>
      )}

      <div className="flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white p-3 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <FilterPills<SettingsSection>
          value={section}
          onChange={setSection}
          options={[
            { id: 'hero', label: t('admin.dashboard.settings.navHero', 'Homepage images') },
            { id: 'video', label: t('admin.dashboard.settings.navVideo', 'Featured video') },
            { id: 'factory', label: t('admin.dashboard.settings.navFactory', 'Factory') },
            { id: 'categories', label: t('admin.dashboard.settings.navCategories', 'Categories') },
            ...(canManageAi
              ? [{ id: 'ai' as const, label: t('admin.dashboard.settings.navAi', 'AI receptionist') }]
              : []),
          ]}
        />
        {section !== 'ai' && saveButton}
      </div>

      {section === 'ai' && canManageAi && <AdminAiSettings />}

      {section === 'hero' && (
      <fieldset disabled={saving} className="min-w-0 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 bg-stone-50/50 px-4 py-5 sm:px-6">
          <h3 className="flex items-center gap-2 text-base font-semibold text-stone-900">
            <LayoutTemplate className="h-5 w-5 text-stone-400" />
            {t('admin.dashboard.settings.heroBgLabel')}
          </h3>
          <button
            type="button"
            onClick={() => setBanners([...banners, bannerRow()])}
            className="inline-flex items-center rounded-lg bg-stone-100 px-3 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-200"
          >
            <Plus className="mr-1 h-3.5 w-3.5" />
            {t('admin.dashboard.settings.addImage')}
          </button>
        </div>
        <div className="p-4 sm:p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2 text-sm">
            <p className="text-stone-600">{t('admin.dashboard.settings.heroBgHelp')}</p>
            <span role="status" className={`font-semibold ${lockedIndex >= 0 ? 'text-amber-800' : 'text-stone-800'}`}>
              {!hero.banners.length ? t('admin.dashboard.settings.bannerDefault')
                : lockedIndex >= 0 ? t('admin.dashboard.settings.bannerLockedOnly', { n: lockedIndex + 1 })
                : !hero.urls.length ? t('admin.dashboard.settings.bannersHidden')
                : t('admin.dashboard.settings.bannersShowing', { count: hero.urls.length })}
            </span>
          </div>
          <ol className="space-y-3">
            {banners.map(({ id, url, status }, index) => {
              const hidden = status === 'hidden';
              const locked = status === 'locked';
              const rowName = t('admin.dashboard.settings.bannerNumber', { n: index + 1 });
              const isUploading = uploadingBanner === id;
              return (
                <li key={id} aria-label={rowName} className={`flex flex-col gap-3 rounded-xl border p-3 sm:flex-row sm:items-center sm:gap-4 ${locked ? 'border-amber-400 bg-amber-50/60' : 'border-stone-200 bg-stone-50'}`}>
                  <div className="flex shrink-0 items-center gap-2">
                    <div className="flex flex-col gap-1">
                      {([-1, 1] as const).map(direction => {
                        const Icon = direction === -1 ? ArrowUp : ArrowDown;
                        const label = t(direction === -1 ? 'admin.dashboard.settings.moveUp' : 'admin.dashboard.settings.moveDown');
                        return (
                          <button
                            key={direction}
                            type="button"
                            title={label}
                            aria-label={label}
                            disabled={direction === -1 ? index === 0 : index === banners.length - 1}
                            onClick={() => setBanners(prev => moveBanner(prev, index, direction))}
                            className="rounded-lg p-2.5 text-stone-600 transition-colors hover:bg-stone-200 disabled:opacity-25 disabled:hover:bg-transparent"
                          >
                            <Icon className="h-4 w-4" />
                          </button>
                        );
                      })}
                    </div>
                    <div className="relative aspect-[2.56] min-w-0 flex-1 overflow-hidden rounded-lg border border-stone-200 bg-stone-200 sm:w-40 sm:flex-none xl:w-52">
                      {url.trim() ? (
                        <img src={url.trim()} alt="" className={`h-full w-full object-contain ${hidden ? 'opacity-50 grayscale' : ''}`} referrerPolicy="no-referrer" />
                      ) : (
                        <ImageIcon className="absolute inset-0 m-auto h-6 w-6 text-stone-400" />
                      )}
                      <span className="absolute left-1.5 top-1.5 rounded bg-stone-950/85 px-1.5 py-0.5 text-xs font-semibold text-white">
                        {index + 1}
                      </span>
                      {(hidden || locked) && (
                        <span className={`absolute bottom-1.5 right-1.5 rounded px-2 py-0.5 text-xs font-semibold ${locked ? 'bg-amber-400 text-stone-950' : 'bg-stone-800 text-white'}`}>
                          {t(locked ? 'admin.dashboard.settings.bannerLocked' : 'admin.dashboard.settings.bannerHidden')}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        aria-label={`${rowName} · ${t('admin.dashboard.settings.imageUrl')}`}
                        value={url}
                        disabled={isUploading}
                        onChange={e => changeBannerUrl(id, e.target.value)}
                        placeholder={t('admin.dashboard.settings.heroBgPlaceholder')}
                        className="min-w-0 flex-1 rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm focus:border-stone-900 focus:ring-1 focus:ring-stone-900"
                      />
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        id={`file-upload-${id}`}
                        onChange={e => handleImageUpload(e, id)}
                      />
                      <button
                        type="button"
                        onClick={() => document.getElementById(`file-upload-${id}`)?.click()}
                        disabled={uploadingBanner !== null}
                        className={`${adminSecondaryBtn} shrink-0 gap-1.5 py-2`}
                      >
                        {isUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                        {t('admin.dashboard.settings.upload')}
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-1 text-xs font-medium">
                      <button
                        type="button"
                        disabled={!url.trim() && !hidden}
                        onClick={() => setBanners(prev => setBannerStatus(prev, index, hidden ? 'visible' : 'hidden'))}
                        className="inline-flex items-center gap-1.5 rounded-lg px-2 py-2 text-stone-700 hover:bg-stone-200 disabled:opacity-40"
                      >
                        {hidden ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                        {t(hidden ? 'admin.dashboard.settings.bannerShow' : 'admin.dashboard.settings.bannerHide')}
                      </button>
                      <button
                        type="button"
                        disabled={hidden || (!url.trim() && !locked)}
                        onClick={() => setBanners(prev => setBannerStatus(prev, index, locked ? 'visible' : 'locked'))}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-2 disabled:opacity-40 ${locked ? 'bg-amber-100 text-amber-900 hover:bg-amber-200' : 'text-stone-700 hover:bg-stone-200'}`}
                      >
                        {locked ? <Unlock className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                        {t(locked ? 'admin.dashboard.settings.bannerUnlock' : 'admin.dashboard.settings.bannerLock')}
                      </button>
                      <button
                        type="button"
                        disabled={isUploading}
                        onClick={() => setBanners(banners.length > 1 ? banners.filter(row => row.id !== id) : [bannerRow()])}
                        className="ml-auto rounded-lg p-2 text-stone-500 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                        aria-label={t('admin.dashboard.settings.removeImage')}
                        title={t('admin.dashboard.settings.removeImage')}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </fieldset>
      )}

      {section === 'video' && (
      <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
        <div className="px-6 py-5 border-b border-stone-100 bg-stone-50/50 flex items-center justify-between gap-3">
          <h3 className="text-base font-semibold text-stone-900 flex items-center gap-2">
            <Film className="h-5 w-5 text-stone-400" />
            {t('admin.dashboard.settings.featuredTitle', 'Home Featured Video')}
          </h3>
          {featuredVideoSlug ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 text-amber-700 text-xs font-semibold">
              <Check className="h-3.5 w-3.5" />
              {t('admin.dashboard.settings.featuredSelected', '1 selected')}
            </span>
          ) : (
            <span className="px-3 py-1.5 rounded-lg bg-stone-100 text-stone-500 text-xs font-semibold">
              {t('admin.dashboard.settings.featuredHidden', 'Section hidden')}
            </span>
          )}
        </div>
        <div className="p-6">
          <p className="text-sm text-stone-500 mb-2">
            {t(
              'admin.dashboard.settings.featuredHelp1',
              'Pick the video shown in the homepage video section. Only published videos appear here — publish a video under the Videos tab first. Choose No video to hide the section entirely, then hit Save Settings below.'
            )}
          </p>
          <p className="text-sm text-stone-500 mb-6">
            {t(
              'admin.dashboard.settings.featuredHelp2',
              'The video autoplays silently when the section approaches the viewport. Long films loop a short excerpt; large files still autoplay but are flagged below so they can be optimized before publishing. Visitors using data saver or reduced motion keep the poster until they press play.'
            )}
          </p>

          {videosLoading ? (
            <div className="flex justify-center py-10">
              <Loader2 className="h-6 w-6 animate-spin text-stone-400" />
            </div>
          ) : videoOptions.length === 0 ? (
            <div className="text-center py-10 border-2 border-dashed border-stone-200 rounded-xl text-sm text-stone-500">
              {t(
                'admin.dashboard.settings.featuredEmpty',
                'No published videos yet. Add one under the Videos tab, publish it, then come back to feature it here.'
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <button
                type="button"
                onClick={() => setFeaturedVideoSlug('')}
                aria-pressed={featuredVideoSlug === ''}
                className={`flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-6 text-sm font-medium transition-colors min-h-[180px] ${
                  featuredVideoSlug === ''
                    ? 'border-stone-900 bg-stone-900 text-white'
                    : 'border-stone-200 text-stone-500 hover:border-stone-300 hover:bg-stone-50'
                }`}
              >
                <CircleSlash className="h-6 w-6" />
                {t('admin.dashboard.settings.featuredNone', 'No video')}
                <span className={`text-xs font-normal ${featuredVideoSlug === '' ? 'text-stone-300' : 'text-stone-400'}`}>
                  {t('admin.dashboard.settings.featuredHide', 'Hide the section')}
                </span>
              </button>

              {videoOptions.map((option) => {
                const selected = option.slug === featuredVideoSlug;
                const duration = formatVideoDuration(option.duration_seconds);
                return (
                  <button
                    key={option.slug}
                    type="button"
                    onClick={() => setFeaturedVideoSlug(option.slug)}
                    aria-pressed={selected}
                    title={option.title}
                    className={`group relative overflow-hidden rounded-xl border-2 text-left transition-all ${
                      selected
                        ? 'border-amber-500 shadow-md ring-2 ring-amber-200'
                        : 'border-stone-200 hover:border-stone-300 hover:shadow-sm'
                    }`}
                  >
                    <div className="relative aspect-video w-full bg-stone-100 overflow-hidden">
                      <img
                        src={optimizeImage(option.thumbnail_url || FALLBACK_VIDEO_THUMB, {
                          width: 480,
                          height: 270,
                          resize: 'cover',
                        })}
                        alt=""
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                        referrerPolicy="no-referrer"
                        loading="lazy"
                      />
                      <span className="absolute inset-0 flex items-center justify-center bg-stone-900/25 opacity-0 transition-opacity group-hover:opacity-100">
                        <Play className="h-8 w-8 text-white fill-current" />
                      </span>
                      {selected && (
                        <span className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-amber-500 text-white shadow-sm">
                          <Check className="h-4 w-4" />
                        </span>
                      )}
                      {duration && (
                        <span className="absolute bottom-2 right-2 rounded-md bg-stone-900/80 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                          {duration}
                        </span>
                      )}
                    </div>
                    <div className="p-3">
                      <p className="line-clamp-2 text-sm font-semibold text-stone-900 leading-snug">{option.title}</p>
                      <p className="mt-1.5 flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-stone-400 font-medium">
                        {option.category ? (
                          <>
                            <Film className="h-3 w-3" />
                            <span className="truncate">{option.category}</span>
                          </>
                        ) : (
                          <>
                            <Clock className="h-3 w-3" />
                            <span className="truncate">/{option.slug}</span>
                          </>
                        )}
                      </p>
                      {option.bytes !== null && (() => {
                        const budgetPlan = planAmbientClip(option.bytes, option.duration_seconds);
                        const autoplayPlan =
                          budgetPlan ??
                          planAmbientClip(null, option.duration_seconds) ??
                          { start: 0, seconds: 0, full: true, bytes: null };
                        const isLargeFile = !budgetPlan;
                        const label = autoplayPlan.full
                          ? t('admin.dashboard.settings.autoplayFull', 'autoplays in full')
                          : autoplayPlan.bytes
                            ? t('admin.dashboard.settings.autoplayExcerptSize', 'loops a {{seconds}}s excerpt (~{{size}})', {
                                seconds: Math.round(autoplayPlan.seconds),
                                size: formatMediaSize(autoplayPlan.bytes),
                              })
                            : t('admin.dashboard.settings.autoplayExcerpt', 'loops a {{seconds}}s excerpt', {
                                seconds: Math.round(autoplayPlan.seconds),
                              });
                        return (
                          <p
                            className={`mt-2 inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-semibold ${
                              isLargeFile ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {isLargeFile ? (
                              <AlertTriangle className="h-3 w-3 shrink-0" />
                            ) : (
                              <Zap className="h-3 w-3 shrink-0" />
                            )}
                            {formatMediaSize(option.bytes)} — {label}
                            {isLargeFile ? ` ${t('admin.dashboard.settings.largeFile', '(large file)')}` : ''}
                          </p>
                        );
                      })()}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {featuredVideoSlug && !videosLoading && !videoOptions.some(v => v.slug === featuredVideoSlug) && (
            <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              {t('admin.dashboard.settings.featuredMissing', {
                slug: featuredVideoSlug,
                defaultValue:
                  'The saved video {{slug}} is no longer published, so the homepage section is hidden. Pick another video or republish it.',
              })}
            </p>
          )}
        </div>
      </div>
      )}

      {section === 'factory' && (
      <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
        <div className="px-6 py-5 border-b border-stone-100 bg-stone-50/50 flex items-center justify-between">
          <h3 className="text-base font-semibold text-stone-900 flex items-center gap-2">
            <Factory className="h-5 w-5 text-stone-400" />
            {t('admin.dashboard.settings.factoryTitle', 'Factory Showcase Gallery')}
          </h3>
          <button
            type="button"
            onClick={handleGalleryAdd}
            disabled={galleryUploading !== null}
            className="inline-flex items-center px-3 py-1.5 text-xs font-medium rounded-lg text-stone-700 bg-stone-100 hover:bg-stone-200 transition-colors"
          >
            <Plus className="h-3.5 w-3.5 mr-1" />
            {t('admin.dashboard.settings.addPhoto', 'Add Photo')}
          </button>
        </div>
        <div className="p-6">
          <p className="text-sm text-stone-500 mb-6">
            {t(
              'admin.dashboard.settings.factoryHelp',
              'Photos shown in the homepage “Inside the Factory” section. Each photo needs descriptive alt text (used by Google Image Search and screen readers) — keep it specific to what the image actually shows.'
            )}
          </p>

          {galleryNotice && (
            <div
              role={galleryNotice.type === 'error' ? 'alert' : 'status'}
              className={`mb-6 flex items-start gap-2 rounded-xl border px-4 py-3 text-sm font-medium ${
                galleryNotice.type === 'error'
                  ? 'border-red-200 bg-red-50 text-red-700'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-800'
              }`}
            >
              {galleryNotice.type === 'error'
                ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                : <Check className="mt-0.5 h-4 w-4 shrink-0" />}
              <span>{galleryNotice.message}</span>
            </div>
          )}

          {factoryGallery.length === 0 ? (
            <div className="text-center py-10 border-2 border-dashed border-stone-200 rounded-xl text-sm text-stone-500">
              {t('admin.dashboard.settings.factoryEmpty', 'No factory photos yet. Click Add Photo to upload your first image.')}
            </div>
          ) : (
            <ul className="space-y-4">
              {factoryGallery.map((item, index) => (
                <li key={index} className="p-4 bg-stone-50 rounded-xl border border-stone-200">
                  <div className="grid grid-cols-1 md:grid-cols-[140px,1fr,auto] gap-4 items-start">
                    <div className="relative w-full md:w-[140px] aspect-[4/3] rounded-lg overflow-hidden bg-stone-200 border border-stone-200">
                      {item.url ? (
                        <img
                          src={item.url}
                          alt={item.alt || t('admin.dashboard.settings.factoryPhotoAlt', { n: index + 1, defaultValue: 'Factory photo {{n}} preview' })}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-stone-400">
                          <ImageIcon className="h-6 w-6" />
                        </div>
                      )}
                    </div>

                    <div className="space-y-2">
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                          <ImageIcon className="h-4 w-4 text-stone-400" />
                        </div>
                        <input
                          type="text"
                          value={item.url}
                          onChange={(e) => handleGalleryField(index, 'url', e.target.value)}
                          disabled={galleryUploading !== null}
                          placeholder={t('admin.dashboard.settings.imageUrl', 'Image URL')}
                          className="block w-full pl-10 rounded-xl border-stone-200 py-2 text-sm focus:border-stone-900 focus:ring-1 focus:ring-stone-900 bg-white"
                        />
                      </div>
                      <input
                        type="text"
                        value={item.alt}
                        onChange={(e) => handleGalleryField(index, 'alt', e.target.value)}
                        disabled={galleryUploading !== null}
                        placeholder={t(
                          'admin.dashboard.settings.altPlaceholder',
                          "Alt text (e.g. “BOLEN LED mirror assembly line in Jiaxing factory”) — required for SEO"
                        )}
                        className="block w-full rounded-xl border-stone-200 py-2 px-3 text-sm focus:border-stone-900 focus:ring-1 focus:ring-stone-900 bg-white"
                      />
                      <input
                        type="text"
                        value={item.caption}
                        onChange={(e) => handleGalleryField(index, 'caption', e.target.value)}
                        disabled={galleryUploading !== null}
                        placeholder={t('admin.dashboard.settings.captionPlaceholder', 'Caption (optional, shown under the photo)')}
                        className="block w-full rounded-xl border-stone-200 py-2 px-3 text-sm focus:border-stone-900 focus:ring-1 focus:ring-stone-900 bg-white"
                      />
                    </div>

                    <div className="flex md:flex-col gap-2 md:items-end">
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        id={`factory-upload-${index}`}
                        onChange={(e) => handleGalleryUpload(e, index)}
                      />
                      <button
                        type="button"
                        onClick={() => document.getElementById(`factory-upload-${index}`)?.click()}
                        disabled={galleryUploading !== null}
                        className="inline-flex items-center px-3 py-2 border border-stone-200 rounded-xl text-xs font-medium text-stone-700 bg-white hover:bg-stone-50 transition-colors disabled:opacity-50"
                      >
                        {galleryUploading === index
                          ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                          : <Upload className="h-3.5 w-3.5 mr-1.5 text-stone-400" />}
                        {galleryUploading === index
                          ? t('admin.dashboard.settings.factoryPublishing', 'Uploading & publishing…')
                          : t('admin.dashboard.settings.upload', 'Upload')}
                      </button>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => handleGalleryMove(index, -1)}
                          disabled={index === 0 || galleryUploading !== null}
                          className="p-2 text-stone-400 hover:text-stone-700 hover:bg-stone-100 rounded-lg transition-colors disabled:opacity-30 disabled:hover:bg-transparent"
                          title={t('admin.dashboard.settings.moveUp', 'Move up')}
                        >
                          <ArrowUp className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleGalleryMove(index, 1)}
                          disabled={index === factoryGallery.length - 1 || galleryUploading !== null}
                          className="p-2 text-stone-400 hover:text-stone-700 hover:bg-stone-100 rounded-lg transition-colors disabled:opacity-30 disabled:hover:bg-transparent"
                          title={t('admin.dashboard.settings.moveDown', 'Move down')}
                        >
                          <ArrowDown className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleGalleryRemove(index)}
                          disabled={galleryUploading !== null}
                          className="p-2 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                          title={t('admin.dashboard.settings.removePhoto', 'Remove photo')}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      )}

      {section === 'categories' && (
      <div className="grid gap-6 lg:grid-cols-2">
      <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
        <div className="px-6 py-5 border-b border-stone-100 bg-stone-50/50 flex items-center justify-between">
          <h3 className="text-base font-semibold text-stone-900 flex items-center gap-2">
            <Tags className="h-5 w-5 text-stone-400" />
            {t('admin.dashboard.settings.productCategories', 'Product Categories')}
          </h3>
          <button
            type="button"
            onClick={handleAddCategory}
            className="inline-flex items-center px-3 py-1.5 text-xs font-medium rounded-lg text-stone-700 bg-stone-100 hover:bg-stone-200 transition-colors"
          >
            <Plus className="h-3.5 w-3.5 mr-1" />
            {t('admin.dashboard.settings.addCategory', 'Add Category')}
          </button>
        </div>
        <div className="p-6">
          <p className="text-sm text-stone-500 mb-6">
            {t('admin.dashboard.settings.productCategoriesHelp', 'Manage product categories shown in the catalog and product form.')}
          </p>
          
          <div className="grid grid-cols-1 gap-3">
            {categories.map((cat, index) => (
              <div key={index} className="flex items-center gap-2 bg-stone-50 p-2 rounded-xl border border-stone-200">
                <input
                  type="text"
                  value={cat}
                  onChange={(e) => handleCategoryChange(index, e.target.value)}
                  placeholder={t('admin.dashboard.settings.categoryName', 'Category Name')}
                  className="block w-full rounded-lg border-transparent py-1.5 px-3 text-sm focus:border-stone-900 focus:ring-1 focus:ring-stone-900 bg-white shadow-sm"
                />
                <button
                  type="button"
                  onClick={() => handleRemoveCategory(index)}
                  className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors shrink-0"
                  title={t('admin.dashboard.settings.removeCategory', 'Remove Category')}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
        <div className="px-6 py-5 border-b border-stone-100 bg-stone-50/50 flex items-center justify-between">
          <h3 className="text-base font-semibold text-stone-900 flex items-center gap-2">
            <Tags className="h-5 w-5 text-stone-400" />
            {t('admin.dashboard.settings.journalCategories', 'Journal Categories')}
          </h3>
          <button
            type="button"
            onClick={handleAddBlogCategory}
            className="inline-flex items-center px-3 py-1.5 text-xs font-medium rounded-lg text-stone-700 bg-stone-100 hover:bg-stone-200 transition-colors"
          >
            <Plus className="h-3.5 w-3.5 mr-1" />
            {t('admin.dashboard.settings.addCategory', 'Add Category')}
          </button>
        </div>
        <div className="p-6">
          <p className="text-sm text-stone-500 mb-6">
            {t('admin.dashboard.settings.journalCategoriesHelp', 'Manage the categories available when writing Journal articles.')}
          </p>

          <div className="grid grid-cols-1 gap-3">
            {blogCategories.map((cat, index) => (
              <div key={index} className="flex items-center gap-2 bg-stone-50 p-2 rounded-xl border border-stone-200">
                <input
                  type="text"
                  value={cat}
                  onChange={(e) => handleBlogCategoryChange(index, e.target.value)}
                  placeholder={t('admin.dashboard.settings.categoryName', 'Category Name')}
                  className="block w-full rounded-lg border-transparent py-1.5 px-3 text-sm focus:border-stone-900 focus:ring-1 focus:ring-stone-900 bg-white shadow-sm"
                />
                <button
                  type="button"
                  onClick={() => handleRemoveBlogCategory(index)}
                  className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors shrink-0"
                  title={t('admin.dashboard.settings.removeCategory', 'Remove Category')}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      </div>
      )}
    </div>
  );
}
