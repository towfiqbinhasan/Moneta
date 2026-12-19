import { isNative, platform } from './native';

/**
 * Android updates without the Play Store. CI publishes every push as a GitHub Release
 * tagged `android-<run>` with Moneta.apk + web.zip, and `native:<versionCode>` in its notes.
 *  - Web code changes (almost every push): web.zip is downloaded in the background and
 *    switched in the next time the app goes to the background — no tap, no reinstall.
 *  - Native changes (android/, Capacitor plugins): versionCode goes up and the app
 *    offers the new APK, because Android only installs APKs with the user's OK.
 */

const REPO = 'towfiqbinhasan/Moneta';
/** Always points at the newest release's APK. */
export const APK_URL = `https://github.com/${REPO}/releases/latest/download/Moneta.apk`;
const LATEST_API = `https://api.github.com/repos/${REPO}/releases/latest`;

/** Android phone browser (not the app itself): worth offering the app download. */
export const isAndroidBrowser = !isNative && /Android/i.test(navigator.userAgent);

export interface ApkUpdate { build: number; url: string }

const CHECK_KEY = 'moneta.apkCheck';
const CHECK_EVERY = 30 * 60_000; // GitHub allows 60 unauthenticated API calls / hour / IP
/** Run number this web bundle was built by in CI (0 = local build → never live-updates). */
const WEB_BUILD = Number(import.meta.env.VITE_WEB_BUILD) || 0;

interface Latest { web: number; native: number; apk: string; zip?: string }

/** The installed app's build number (Android versionCode), or 0 on web / if unknown. */
export async function installedBuild(): Promise<number> {
  if (!isNative || platform !== 'android') return 0;
  try {
    const { App } = await import('@capacitor/app');
    return Number((await App.getInfo()).build) || 0;
  } catch {
    return 0;
  }
}

/** Newest release info. Cached for a while unless `force`. Never throws — offline means null. */
async function latestRelease(force: boolean): Promise<Latest | null> {
  try {
    const cached = JSON.parse(localStorage.getItem(CHECK_KEY) ?? 'null') as { at: number; latest: Latest | null } | null;
    if (!force && cached && Date.now() - cached.at < CHECK_EVERY && cached.latest?.apk) return cached.latest;
  } catch { /* refetch */ }
  try {
    const res = await fetch(LATEST_API, { headers: { Accept: 'application/vnd.github+json' } });
    if (!res.ok) return null;
    const rel = (await res.json()) as { tag_name?: string; body?: string; assets?: { name: string; browser_download_url: string }[] };
    const web = Number(/^android-(\d+)$/.exec(rel.tag_name ?? '')?.[1]);
    // Older releases have no `native:` line; their versionCode was the run number.
    const native = Number(/native:(\d+)/.exec(rel.body ?? '')?.[1]) || web;
    const asset = (ext: string) => rel.assets?.find((a) => a.name.endsWith(ext))?.browser_download_url;
    const latest = web ? { web, native, apk: asset('.apk') ?? APK_URL, zip: asset('.zip') } : null;
    try { localStorage.setItem(CHECK_KEY, JSON.stringify({ at: Date.now(), latest })); } catch { /* ignore */ }
    return latest;
  } catch {
    return null;
  }
}

/** A newer APK (native change) if there is one. */
export async function checkApkUpdate(force = false): Promise<ApkUpdate | null> {
  const current = await installedBuild();
  if (!current) return null;
  const latest = await latestRelease(force);
  return latest && latest.native > current ? { build: latest.native, url: latest.apk } : null;
}

/**
 * Live update: download the newest web bundle quietly and switch to it the next time the
 * app is backgrounded or reopened. Skipped when the release needs a newer APK first.
 */
export async function liveUpdate(force = false): Promise<boolean> {
  const current = await installedBuild();
  if (!current || !WEB_BUILD) return false;
  const latest = await latestRelease(force);
  if (!latest?.zip || latest.web <= WEB_BUILD || latest.native > current) return false;
  try {
    const { CapacitorUpdater } = await import('@capgo/capacitor-updater');
    const version = String(latest.web);
    const { bundles } = await CapacitorUpdater.list();
    const have = bundles.find((b) => b.version === version);
    if (have?.status === 'error') return false; // it failed to start once and was rolled back
    const bundle = have ?? await CapacitorUpdater.download({ url: latest.zip, version });
    await CapacitorUpdater.next({ id: bundle.id });
    return true;
  } catch {
    return false;
  }
}

/** Tell the updater this bundle started fine (otherwise it rolls back to the previous one). */
export async function markAppReady() {
  if (!isNative || platform !== 'android') return;
  try {
    const { CapacitorUpdater } = await import('@capgo/capacitor-updater');
    await CapacitorUpdater.notifyAppReady();
  } catch { /* plugin missing in an older APK */ }
}

/** Download the APK: the system browser handles it, then Android offers to install it over the old one. */
export async function downloadApk(url = APK_URL) {
  if (isNative) {
    const { Browser } = await import('@capacitor/browser');
    await Browser.open({ url });
  } else {
    location.href = url;
  }
}

/* "Later" remembers which build (or the web banner) the user dismissed. */
const DISMISS_KEY = 'moneta.apkDismissed';
export function isDismissed(id: string) {
  try { return localStorage.getItem(DISMISS_KEY) === id; } catch { return false; }
}
export function dismiss(id: string) {
  try { localStorage.setItem(DISMISS_KEY, id); } catch { /* ignore */ }
}
