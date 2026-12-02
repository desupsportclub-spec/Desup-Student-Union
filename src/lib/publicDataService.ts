/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  collection,
  query,
  where,
  getDocs,
  getDocsFromCache,
  getDocsFromServer,
  doc,
  getDoc,
  getDocFromCache,
  getDocFromServer,
  type Query,
  type QuerySnapshot,
  type DocumentReference,
  type DocumentSnapshot,
  type DocumentData,
} from 'firebase/firestore';
import { db, withFirestoreRetry } from './firebase';

/**
 * Resilient query fetch: on cold browsers (empty IndexedDB) an offline or stalled channel can
 * make `getDocs()` silently resolve with an empty `fromCache` snapshot instead of throwing.
 * Fall back to `getDocsFromServer` with bounded exponential backoff so cross-computer loads
 * either recover automatically or surface a real error for the Retry UI.
 */
async function getDocsResilient<T = DocumentData>(q: Query<T>): Promise<QuerySnapshot<T>> {
  return withFirestoreRetry(async (preferServer) => {
    if (preferServer) {
      return getDocsFromServer(q);
    }
    const snap = await getDocs(q);
    if (snap.metadata.fromCache) {
      try {
        return await getDocsFromServer(q);
      } catch (err) {
        if (!snap.empty) {
          return snap;
        }
        throw err;
      }
    }
    return snap;
  });
}

async function getDocResilient<T = DocumentData>(
  ref: DocumentReference<T>
): Promise<DocumentSnapshot<T>> {
  return withFirestoreRetry(async (preferServer) => {
    if (preferServer) {
      return getDocFromServer(ref);
    }
    const snap = await getDoc(ref);
    if (snap.metadata.fromCache && !snap.exists()) {
      return getDocFromServer(ref);
    }
    return snap;
  });
}
import {
  NewsItem,
  BannerItem,
  EventItem,
  PersonItem,
  PersonRole,
  PersonProfile,
  PersonProfileMedia,
  ImageAsset,
  DownloadItem,
  Cohort,
  Alumni,
  SongItem,
} from '../types';

const CACHE_TTL_MS = 120_000; // 2 minutes fresh window before background refresh

interface CacheEntry<T> {
  data: T;
  signature: string;
  fetchedAt: number;
}

let newsCache: CacheEntry<NewsItem[]> | null = null;
let newsInFlight: Promise<NewsItem[]> | null = null;

let bannersCache: CacheEntry<BannerItem[]> | null = null;
let bannersInFlight: Promise<BannerItem[]> | null = null;

let eventsCache: CacheEntry<EventItem[]> | null = null;
let eventsInFlight: Promise<EventItem[]> | null = null;

let peopleCache: CacheEntry<PersonItem[]> | null = null;
let peopleInFlight: Promise<PersonItem[]> | null = null;

const rolePeopleCache = new Map<PersonRole, CacheEntry<PersonItem[]>>();
const rolePeopleInFlight = new Map<PersonRole, Promise<PersonItem[]>>();

let presidentCandidatesCache: CacheEntry<PersonItem[]> | null = null;
let presidentCandidatesInFlight: Promise<PersonItem[]> | null = null;

let downloadsCache: CacheEntry<DownloadItem[]> | null = null;
let downloadsInFlight: Promise<DownloadItem[]> | null = null;

let cohortsCache: CacheEntry<Cohort[]> | null = null;
let cohortsInFlight: Promise<Cohort[]> | null = null;

const alumniCohortCache = new Map<string, CacheEntry<Alumni[]>>();
const alumniCohortInFlight = new Map<string, Promise<Alumni[]>>();

let songsCache: CacheEntry<SongItem[]> | null = null;
let songsInFlight: Promise<SongItem[]> | null = null;

const personProfileCache = new Map<string, CacheEntry<PersonProfile | null>>();
const personProfileInFlight = new Map<string, Promise<PersonProfile | null>>();

function buildNewsSignature(items: NewsItem[]): string {
  return items
    .map(
      (n) =>
        `${n.id ?? ''}:${n.updatedAt ?? ''}:${n.views ?? 0}:${n.pinned ? 1 : 0}:${n.titleEn ?? ''}`
    )
    .join('|');
}

function sortNews(items: NewsItem[]): NewsItem[] {
  return [...items].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

function buildBannerSignature(items: BannerItem[]): string {
  return items
    .map((b) => `${b.id ?? ''}:${b.order ?? 0}:${b.title ?? ''}:${b.titleEn ?? ''}:${b.subtitleEn ?? ''}`)
    .join('|');
}

function buildEventSignature(items: EventItem[]): string {
  return items
    .map(
      (e) =>
        `${e.id ?? ''}:${e.startAt ?? ''}:${e.endAt ?? ''}:${e.title ?? ''}:${e.titleEn ?? ''}`
    )
    .join('|');
}

function buildPeopleSignature(items: PersonItem[]): string {
  return items
    .map(
      (p) =>
        `${p.id ?? ''}:${p.yearTH ?? ''}:${p.updatedAt ?? ''}:${p.order ?? 0}:${p.archived ? 1 : 0}:${p.nameEn ?? ''}`
    )
    .join('|');
}

function buildDownloadSignature(items: DownloadItem[]): string {
  return items
    .map(
      (d) =>
        `${d.id ?? ''}:${d.downloads ?? 0}:${d.createdAt ?? ''}:${d.title ?? ''}:${d.titleEn ?? ''}`
    )
    .join('|');
}

export function getCachedNewsSync(): NewsItem[] | null {
  return newsCache?.data ?? null;
}

export function getCachedBannersSync(): BannerItem[] | null {
  return bannersCache?.data ?? null;
}

export function getCachedEventsSync(): EventItem[] | null {
  return eventsCache?.data ?? null;
}

export function getCachedPeopleSync(): PersonItem[] | null {
  return peopleCache?.data ?? null;
}

export function getCachedPeopleByRoleSync(role: PersonRole): PersonItem[] | null {
  if (peopleCache) {
    return peopleCache.data.filter((p) => p.role === role);
  }
  if (role === 'president' && presidentCandidatesCache) {
    return presidentCandidatesCache.data;
  }
  return rolePeopleCache.get(role)?.data ?? null;
}

export function getCachedPresidentCandidatesSync(): PersonItem[] | null {
  return peopleCache?.data ?? presidentCandidatesCache?.data ?? null;
}

export function getCachedDownloadsSync(): DownloadItem[] | null {
  return downloadsCache?.data ?? null;
}

export function getCachedCohortsSync(): Cohort[] | null {
  return cohortsCache?.data ?? null;
}

export function getCachedAlumniByCohortSync(cohortId: string): Alumni[] | null {
  return alumniCohortCache.get(cohortId)?.data ?? null;
}

export function getCachedSongsSync(): SongItem[] | null {
  return songsCache?.data ?? null;
}

export function getCachedPersonProfileSync(personId: string): PersonProfile | null | undefined {
  return personProfileCache.get(personId)?.data;
}

/**
 * Fetch published news with memory cache, request deduplication,
 * and IndexedDB cache-first hydration for instant display.
 */
export async function loadPublishedNews(
  onUpdate?: (items: NewsItem[]) => void,
  forceRefresh = false
): Promise<NewsItem[]> {
  const now = Date.now();

  if (!forceRefresh && newsCache) {
    onUpdate?.(newsCache.data);
    if (now - newsCache.fetchedAt < CACHE_TTL_MS) {
      return newsCache.data;
    }
    // Stale: refresh silently in the background
    void fetchFreshNews(onUpdate);
    return newsCache.data;
  }

  return fetchFreshNews(onUpdate);
}

async function fetchFreshNews(onUpdate?: (items: NewsItem[]) => void): Promise<NewsItem[]> {
  if (newsInFlight) {
    const res = await newsInFlight;
    onUpdate?.(res);
    return res;
  }

  const newsQuery = query(collection(db, 'news'), where('published', '==', true));

  newsInFlight = (async () => {
    // 1. Try local IndexedDB cache immediately while server fetch runs
    if (!newsCache && onUpdate) {
      try {
        const cachedSnap = await getDocsFromCache(newsQuery);
        if (!cachedSnap.empty) {
          const cachedList: NewsItem[] = [];
          cachedSnap.forEach((d) => {
            cachedList.push({ id: d.id, ...d.data() } as NewsItem);
          });
          const sortedCached = sortNews(cachedList);
          newsCache = {
            data: sortedCached,
            signature: buildNewsSignature(sortedCached),
            fetchedAt: 0, // mark stale so server response still updates
          };
          onUpdate(sortedCached);
        }
      } catch {
        // Cache miss is expected on first visit
      }
    }

    // 2. Fetch latest from Firestore with retry & empty-cache server verification
    const snap = await getDocsResilient(newsQuery);
    const items: NewsItem[] = [];
    snap.forEach((d) => {
      items.push({ id: d.id, ...d.data() } as NewsItem);
    });
    const sorted = sortNews(items);
    const sig = buildNewsSignature(sorted);

    const changed = !newsCache || newsCache.signature !== sig;
    newsCache = {
      data: sorted,
      signature: sig,
      fetchedAt: Date.now(),
    };

    if (changed) {
      onUpdate?.(sorted);
    }
    return sorted;
  })();

  try {
    return await newsInFlight;
  } finally {
    newsInFlight = null;
  }
}

/**
 * Fetch a single news article, hydrating instantly from memory or IndexedDB cache
 * and syncing with the server in the background.
 */
export async function loadNewsArticle(
  id: string,
  onUpdate?: (item: NewsItem | null) => void,
  forceRefresh = false
): Promise<NewsItem | null> {
  const fromMemory = !forceRefresh ? newsCache?.data.find((n) => n.id === id) : undefined;
  if (fromMemory) {
    onUpdate?.(fromMemory);
  } else {
    try {
      const cachedDoc = await getDocFromCache(doc(db, 'news', id));
      if (cachedDoc.exists()) {
        const item = { id: cachedDoc.id, ...cachedDoc.data() } as NewsItem;
        onUpdate?.(item);
      }
    } catch {
      // Cache miss is normal on first direct article visit
    }
  }

  const snap = await getDocResilient(doc(db, 'news', id));
  if (!snap.exists()) {
    onUpdate?.(null);
    return null;
  }

  const fresh = { id: snap.id, ...snap.data() } as NewsItem;

  // Keep memory list up to date if present
  if (newsCache) {
    const idx = newsCache.data.findIndex((n) => n.id === id);
    if (idx >= 0) {
      const next = [...newsCache.data];
      next[idx] = fresh;
      newsCache = {
        ...newsCache,
        data: next,
        signature: buildNewsSignature(next),
      };
    }
  }

  onUpdate?.(fresh);
  return fresh;
}

/**
 * Fetch active Hero banners with cache-first hydration and stale-while-revalidate
 */
export async function loadActiveBanners(
  onUpdate?: (items: BannerItem[]) => void,
  forceRefresh = false
): Promise<BannerItem[]> {
  const now = Date.now();
  if (!forceRefresh && bannersCache) {
    onUpdate?.(bannersCache.data);
    if (now - bannersCache.fetchedAt < CACHE_TTL_MS) {
      return bannersCache.data;
    }
    void fetchFreshBanners(onUpdate);
    return bannersCache.data;
  }

  return fetchFreshBanners(onUpdate);
}

async function fetchFreshBanners(onUpdate?: (items: BannerItem[]) => void): Promise<BannerItem[]> {
  if (bannersInFlight) {
    const res = await bannersInFlight;
    onUpdate?.(res);
    return res;
  }

  const bannersRef = collection(db, 'banners');
  bannersInFlight = (async () => {
    if (!bannersCache && onUpdate) {
      try {
        const cachedSnap = await getDocsFromCache(bannersRef);
        if (!cachedSnap.empty) {
          const cachedList: BannerItem[] = [];
          cachedSnap.forEach((d) => {
            const item = { id: d.id, ...d.data() } as BannerItem;
            if (item.active !== false) cachedList.push(item);
          });
          cachedList.sort((a, b) => (a.order || 0) - (b.order || 0));
          bannersCache = {
            data: cachedList,
            signature: buildBannerSignature(cachedList),
            fetchedAt: 0,
          };
          onUpdate(cachedList);
        }
      } catch {
        // Ignore cache miss
      }
    }

    const snap = await getDocsResilient(bannersRef);
    const list: BannerItem[] = [];
    snap.forEach((d) => {
      const item = { id: d.id, ...d.data() } as BannerItem;
      if (item.active !== false) list.push(item);
    });
    list.sort((a, b) => (a.order || 0) - (b.order || 0));

    const sig = buildBannerSignature(list);
    const changed = !bannersCache || bannersCache.signature !== sig;
    bannersCache = { data: list, signature: sig, fetchedAt: Date.now() };
    if (changed) onUpdate?.(list);
    return list;
  })();

  try {
    return await bannersInFlight;
  } finally {
    bannersInFlight = null;
  }
}

/**
 * Fetch published events with cache-first hydration and stale-while-revalidate
 */
export async function loadPublishedEvents(
  onUpdate?: (items: EventItem[]) => void,
  forceRefresh = false
): Promise<EventItem[]> {
  const now = Date.now();
  if (!forceRefresh && eventsCache) {
    onUpdate?.(eventsCache.data);
    if (now - eventsCache.fetchedAt < CACHE_TTL_MS) {
      return eventsCache.data;
    }
    void fetchFreshEvents(onUpdate);
    return eventsCache.data;
  }

  return fetchFreshEvents(onUpdate);
}

async function fetchFreshEvents(onUpdate?: (items: EventItem[]) => void): Promise<EventItem[]> {
  if (eventsInFlight) {
    const res = await eventsInFlight;
    onUpdate?.(res);
    return res;
  }

  const eventsQuery = query(collection(db, 'events'), where('published', '==', true));
  eventsInFlight = (async () => {
    if (!eventsCache && onUpdate) {
      try {
        const cachedSnap = await getDocsFromCache(eventsQuery);
        if (!cachedSnap.empty) {
          const list: EventItem[] = [];
          cachedSnap.forEach((d) => list.push({ id: d.id, ...d.data() } as EventItem));
          list.sort((a, b) => (a.startAt || '').localeCompare(b.startAt || ''));
          eventsCache = {
            data: list,
            signature: buildEventSignature(list),
            fetchedAt: 0,
          };
          onUpdate(list);
        }
      } catch {
        // Ignore cache miss
      }
    }

    const snap = await getDocsResilient(eventsQuery);
    const list: EventItem[] = [];
    snap.forEach((d) => list.push({ id: d.id, ...d.data() } as EventItem));
    list.sort((a, b) => (a.startAt || '').localeCompare(b.startAt || ''));

    const sig = buildEventSignature(list);
    const changed = !eventsCache || eventsCache.signature !== sig;
    eventsCache = { data: list, signature: sig, fetchedAt: Date.now() };
    if (changed) onUpdate?.(list);
    return list;
  })();

  try {
    return await eventsInFlight;
  } finally {
    eventsInFlight = null;
  }
}

/**
 * Lightweight president-role query for Home hero card (avoids downloading full board/advisors photos).
 */
export async function loadPresidentCandidates(
  onUpdate?: (items: PersonItem[]) => void,
  forceRefresh = false
): Promise<PersonItem[]> {
  if (!forceRefresh && peopleCache) {
    onUpdate?.(peopleCache.data);
    if (Date.now() - peopleCache.fetchedAt < CACHE_TTL_MS) {
      return peopleCache.data;
    }
  }

  const now = Date.now();
  if (!forceRefresh && presidentCandidatesCache) {
    onUpdate?.(presidentCandidatesCache.data);
    if (now - presidentCandidatesCache.fetchedAt < CACHE_TTL_MS) {
      return presidentCandidatesCache.data;
    }
    void fetchFreshPresidentCandidates(onUpdate);
    return presidentCandidatesCache.data;
  }

  return fetchFreshPresidentCandidates(onUpdate);
}

async function fetchFreshPresidentCandidates(
  onUpdate?: (items: PersonItem[]) => void
): Promise<PersonItem[]> {
  if (presidentCandidatesInFlight) {
    const res = await presidentCandidatesInFlight;
    onUpdate?.(res);
    return res;
  }

  const presQuery = query(collection(db, 'people'), where('role', '==', 'president'));
  presidentCandidatesInFlight = (async () => {
    if (!presidentCandidatesCache && onUpdate) {
      try {
        const cachedSnap = await getDocsFromCache(presQuery);
        if (!cachedSnap.empty) {
          const list: PersonItem[] = [];
          cachedSnap.forEach((d) => list.push({ id: d.id, ...d.data() } as PersonItem));
          presidentCandidatesCache = {
            data: list,
            signature: buildPeopleSignature(list),
            fetchedAt: 0,
          };
          onUpdate(list);
        }
      } catch {
        // Ignore cache miss
      }
    }

    const snap = await getDocsResilient(presQuery);
    const list: PersonItem[] = [];
    snap.forEach((d) => list.push({ id: d.id, ...d.data() } as PersonItem));

    const sig = buildPeopleSignature(list);
    const changed = !presidentCandidatesCache || presidentCandidatesCache.signature !== sig;
    presidentCandidatesCache = { data: list, signature: sig, fetchedAt: Date.now() };
    if (changed) onUpdate?.(list);
    return list;
  })();

  try {
    return await presidentCandidatesInFlight;
  } finally {
    presidentCandidatesInFlight = null;
  }
}

/**
 * Fetch people directory with cache-first hydration and stale-while-revalidate
 */
export async function loadPeopleList(
  onUpdate?: (items: PersonItem[]) => void,
  forceRefresh = false
): Promise<PersonItem[]> {
  const now = Date.now();
  if (!forceRefresh && peopleCache) {
    onUpdate?.(peopleCache.data);
    if (now - peopleCache.fetchedAt < CACHE_TTL_MS) {
      return peopleCache.data;
    }
    void fetchFreshPeople(onUpdate);
    return peopleCache.data;
  }

  return fetchFreshPeople(onUpdate);
}

async function fetchFreshPeople(onUpdate?: (items: PersonItem[]) => void): Promise<PersonItem[]> {
  if (peopleInFlight) {
    const res = await peopleInFlight;
    onUpdate?.(res);
    return res;
  }

  const peopleRef = collection(db, 'people');
  peopleInFlight = (async () => {
    if (!peopleCache && onUpdate) {
      try {
        const cachedSnap = await getDocsFromCache(peopleRef);
        if (!cachedSnap.empty) {
          const list: PersonItem[] = [];
          cachedSnap.forEach((d) => list.push({ id: d.id, ...d.data() } as PersonItem));
          peopleCache = {
            data: list,
            signature: buildPeopleSignature(list),
            fetchedAt: 0,
          };
          onUpdate(list);
        }
      } catch {
        // Ignore cache miss
      }
    }

    const snap = await getDocsResilient(peopleRef);
    const list: PersonItem[] = [];
    snap.forEach((d) => list.push({ id: d.id, ...d.data() } as PersonItem));

    const sig = buildPeopleSignature(list);
    const changed = !peopleCache || peopleCache.signature !== sig;
    const nowTs = Date.now();
    peopleCache = { data: list, signature: sig, fetchedAt: nowTs };
    (['board', 'advisor', 'president'] as PersonRole[]).forEach((r) => {
      const roleList = list.filter((p) => p.role === r);
      rolePeopleCache.set(r, {
        data: roleList,
        signature: buildPeopleSignature(roleList),
        fetchedAt: nowTs,
      });
    });
    if (changed) onUpdate?.(list);
    return list;
  })();

  try {
    return await peopleInFlight;
  } finally {
    peopleInFlight = null;
  }
}

/**
 * Fetch people filtered by a single role (e.g. 'advisor' or 'board'), avoiding
 * downloading unrelated roles or archived documents on cold page loads.
 */
export async function loadPeopleByRole(
  role: PersonRole,
  onUpdate?: (items: PersonItem[]) => void,
  forceRefresh = false
): Promise<PersonItem[]> {
  const now = Date.now();

  if (!forceRefresh && peopleCache) {
    const filtered = peopleCache.data.filter((p) => p.role === role);
    onUpdate?.(filtered);
    if (now - peopleCache.fetchedAt < CACHE_TTL_MS) {
      return filtered;
    }
  }

  const cachedRole = rolePeopleCache.get(role);
  if (!forceRefresh && cachedRole) {
    onUpdate?.(cachedRole.data);
    if (now - cachedRole.fetchedAt < CACHE_TTL_MS) {
      return cachedRole.data;
    }
    void fetchFreshPeopleByRole(role, onUpdate);
    return cachedRole.data;
  }

  return fetchFreshPeopleByRole(role, onUpdate);
}

async function fetchFreshPeopleByRole(
  role: PersonRole,
  onUpdate?: (items: PersonItem[]) => void
): Promise<PersonItem[]> {
  const existing = rolePeopleInFlight.get(role);
  if (existing) {
    const res = await existing;
    onUpdate?.(res);
    return res;
  }

  const roleQuery = query(collection(db, 'people'), where('role', '==', role));
  const req = (async () => {
    const current = rolePeopleCache.get(role);
    if (!current && onUpdate) {
      try {
        const cachedSnap = await getDocsFromCache(roleQuery);
        if (!cachedSnap.empty) {
          const list: PersonItem[] = [];
          cachedSnap.forEach((d) => list.push({ id: d.id, ...d.data() } as PersonItem));
          rolePeopleCache.set(role, {
            data: list,
            signature: buildPeopleSignature(list),
            fetchedAt: 0,
          });
          onUpdate(list);
        }
      } catch {
        // Ignore cache miss
      }
    }

    const snap = await getDocsResilient(roleQuery);
    const list: PersonItem[] = [];
    snap.forEach((d) => list.push({ id: d.id, ...d.data() } as PersonItem));

    const sig = buildPeopleSignature(list);
    const prev = rolePeopleCache.get(role);
    const changed = !prev || prev.signature !== sig;
    rolePeopleCache.set(role, { data: list, signature: sig, fetchedAt: Date.now() });
    if (role === 'president') {
      presidentCandidatesCache = { data: list, signature: sig, fetchedAt: Date.now() };
    }
    if (changed) onUpdate?.(list);
    return list;
  })();

  rolePeopleInFlight.set(role, req);
  try {
    return await req;
  } finally {
    rolePeopleInFlight.delete(role);
  }
}

/**
 * Fetch downloadable documents list with cache-first hydration and stale-while-revalidate
 */
export async function loadDownloads(
  onUpdate?: (items: DownloadItem[]) => void,
  forceRefresh = false
): Promise<DownloadItem[]> {
  const now = Date.now();
  if (!forceRefresh && downloadsCache) {
    onUpdate?.(downloadsCache.data);
    if (now - downloadsCache.fetchedAt < CACHE_TTL_MS) {
      return downloadsCache.data;
    }
    void fetchFreshDownloads(onUpdate);
    return downloadsCache.data;
  }

  return fetchFreshDownloads(onUpdate);
}

async function fetchFreshDownloads(
  onUpdate?: (items: DownloadItem[]) => void
): Promise<DownloadItem[]> {
  if (downloadsInFlight) {
    const res = await downloadsInFlight;
    onUpdate?.(res);
    return res;
  }

  const downloadsRef = collection(db, 'downloads');
  downloadsInFlight = (async () => {
    if (!downloadsCache && onUpdate) {
      try {
        const cachedSnap = await getDocsFromCache(downloadsRef);
        if (!cachedSnap.empty) {
          const list: DownloadItem[] = [];
          cachedSnap.forEach((d) => list.push({ id: d.id, ...d.data() } as DownloadItem));
          list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
          downloadsCache = {
            data: list,
            signature: buildDownloadSignature(list),
            fetchedAt: 0,
          };
          onUpdate(list);
        }
      } catch {
        // Ignore cache miss
      }
    }

    const snap = await getDocsResilient(downloadsRef);
    const list: DownloadItem[] = [];
    snap.forEach((d) => list.push({ id: d.id, ...d.data() } as DownloadItem));
    list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    const sig = buildDownloadSignature(list);
    const changed = !downloadsCache || downloadsCache.signature !== sig;
    downloadsCache = { data: list, signature: sig, fetchedAt: Date.now() };
    if (changed) onUpdate?.(list);
    return list;
  })();

  try {
    return await downloadsInFlight;
  } finally {
    downloadsInFlight = null;
  }
}

export function prefetchNews(): void {
  void loadPublishedNews().catch(() => {});
}

function buildCohortSignature(items: Cohort[]): string {
  return items
    .map(
      (c) =>
        `${c.id ?? ''}:${c.number}:${c.graduationYearTH}:${c.memberCount}:${c.youtubeId ?? ''}:${c.videoTitle?.th ?? ''}:${c.videoTitle?.en ?? ''}:${c.updatedAt ?? ''}`
    )
    .join('|');
}

function sortCohorts(items: Cohort[]): Cohort[] {
  return [...items].sort((a, b) => {
    const numDiff = (b.number || 0) - (a.number || 0);
    if (numDiff !== 0) return numDiff;
    return (b.graduationYearTH || '').localeCompare(a.graduationYearTH || '');
  });
}

function sanitizePublicAlumni(raw: Alumni): Alumni | null {
  if (!raw.published || raw.status !== 'approved' || !raw.consent?.publishProfile) {
    return null;
  }
  return {
    ...raw,
    contacts: raw.consent?.publishContacts ? raw.contacts || {} : {},
  };
}

function sortAlumni(items: Alumni[]): Alumni[] {
  const collator = new Intl.Collator('th');
  return [...items].sort((a, b) => {
    const classCmp = collator.compare(a.classroom || '', b.classroom || '');
    if (classCmp !== 0) return classCmp;
    const nameA = `${a.firstName?.th || ''} ${a.lastName?.th || ''}`.trim();
    const nameB = `${b.firstName?.th || ''} ${b.lastName?.th || ''}`.trim();
    return collator.compare(nameA, nameB);
  });
}

function buildAlumniSignature(items: Alumni[]): string {
  return items
    .map(
      (a) =>
        `${a.id ?? ''}:${a.classroom}:${a.updatedAt ?? ''}:${a.consent?.publishContacts ? 1 : 0}`
    )
    .join('|');
}

/**
 * Fetch published cohorts with memory cache, request deduplication,
 * and IndexedDB cache-first hydration. Sorted newest first.
 */
export async function loadPublishedCohorts(
  onUpdate?: (items: Cohort[]) => void,
  forceRefresh = false
): Promise<Cohort[]> {
  const now = Date.now();
  if (!forceRefresh && cohortsCache) {
    onUpdate?.(cohortsCache.data);
    if (now - cohortsCache.fetchedAt < CACHE_TTL_MS) {
      return cohortsCache.data;
    }
    void fetchFreshCohorts(onUpdate);
    return cohortsCache.data;
  }
  return fetchFreshCohorts(onUpdate);
}

async function fetchFreshCohorts(onUpdate?: (items: Cohort[]) => void): Promise<Cohort[]> {
  if (cohortsInFlight) {
    const res = await cohortsInFlight;
    onUpdate?.(res);
    return res;
  }

  const cohortsQuery = query(collection(db, 'cohorts'), where('published', '==', true));

  cohortsInFlight = (async () => {
    if (!cohortsCache && onUpdate) {
      try {
        const cachedSnap = await getDocsFromCache(cohortsQuery);
        if (!cachedSnap.empty) {
          const list: Cohort[] = [];
          cachedSnap.forEach((d) => {
            const c = { id: d.id, ...d.data() } as Cohort;
            if (c.published) list.push(c);
          });
          const sorted = sortCohorts(list);
          cohortsCache = {
            data: sorted,
            signature: buildCohortSignature(sorted),
            fetchedAt: 0,
          };
          onUpdate(sorted);
        }
      } catch {
        // Ignore cache miss
      }
    }

    const snap = await getDocsResilient(cohortsQuery);
    const list: Cohort[] = [];
    snap.forEach((d) => {
      const c = { id: d.id, ...d.data() } as Cohort;
      if (c.published) list.push(c);
    });
    const sorted = sortCohorts(list);
    const sig = buildCohortSignature(sorted);
    const changed = !cohortsCache || cohortsCache.signature !== sig;
    cohortsCache = { data: sorted, signature: sig, fetchedAt: Date.now() };
    if (changed) onUpdate?.(sorted);
    return sorted;
  })();

  try {
    return await cohortsInFlight;
  } finally {
    cohortsInFlight = null;
  }
}

/**
 * Fetch a single published cohort by ID with cache-first hydration.
 */
export async function loadCohortById(
  cohortId: string,
  onUpdate?: (cohort: Cohort | null) => void,
  forceRefresh = false
): Promise<Cohort | null> {
  const fromMemory = !forceRefresh ? cohortsCache?.data.find((c) => c.id === cohortId) : undefined;
  if (fromMemory) {
    onUpdate?.(fromMemory);
  } else {
    try {
      const cachedDoc = await getDocFromCache(doc(db, 'cohorts', cohortId));
      if (cachedDoc.exists()) {
        const item = { id: cachedDoc.id, ...cachedDoc.data() } as Cohort;
        if (item.published) onUpdate?.(item);
      }
    } catch {
      // Cache miss
    }
  }

  const snap = await getDocResilient(doc(db, 'cohorts', cohortId));
  if (!snap.exists()) {
    onUpdate?.(null);
    return null;
  }
  const fresh = { id: snap.id, ...snap.data() } as Cohort;
  if (!fresh.published) {
    onUpdate?.(null);
    return null;
  }
  onUpdate?.(fresh);
  return fresh;
}

/**
 * Fetch published & approved alumni for a cohort, enforcing consent gates
 * and stripping contacts if publishContacts is false.
 */
export async function loadPublishedAlumniByCohort(
  cohortId: string,
  onUpdate?: (items: Alumni[]) => void,
  forceRefresh = false
): Promise<Alumni[]> {
  const now = Date.now();
  const cached = alumniCohortCache.get(cohortId);
  if (!forceRefresh && cached) {
    onUpdate?.(cached.data);
    if (now - cached.fetchedAt < CACHE_TTL_MS) {
      return cached.data;
    }
    void fetchFreshAlumniByCohort(cohortId, onUpdate);
    return cached.data;
  }

  return fetchFreshAlumniByCohort(cohortId, onUpdate);
}

async function fetchFreshAlumniByCohort(
  cohortId: string,
  onUpdate?: (items: Alumni[]) => void
): Promise<Alumni[]> {
  const existingInFlight = alumniCohortInFlight.get(cohortId);
  if (existingInFlight) {
    const res = await existingInFlight;
    onUpdate?.(res);
    return res;
  }

  const alumniQuery = query(
    collection(db, 'alumni'),
    where('cohortId', '==', cohortId),
    where('published', '==', true),
    where('status', '==', 'approved'),
    where('consent.publishProfile', '==', true)
  );

  const req = (async () => {
    const currentCache = alumniCohortCache.get(cohortId);
    if (!currentCache && onUpdate) {
      try {
        const cachedSnap = await getDocsFromCache(alumniQuery);
        if (!cachedSnap.empty) {
          const list: Alumni[] = [];
          cachedSnap.forEach((d) => {
            const sanitized = sanitizePublicAlumni({ id: d.id, ...d.data() } as Alumni);
            if (sanitized) list.push(sanitized);
          });
          const sorted = sortAlumni(list);
          alumniCohortCache.set(cohortId, {
            data: sorted,
            signature: buildAlumniSignature(sorted),
            fetchedAt: 0,
          });
          onUpdate(sorted);
        }
      } catch {
        // Ignore cache miss
      }
    }

    const snap = await getDocsResilient(alumniQuery);
    const list: Alumni[] = [];
    snap.forEach((d) => {
      const sanitized = sanitizePublicAlumni({ id: d.id, ...d.data() } as Alumni);
      if (sanitized) list.push(sanitized);
    });
    const sorted = sortAlumni(list);
    const sig = buildAlumniSignature(sorted);
    const prev = alumniCohortCache.get(cohortId);
    const changed = !prev || prev.signature !== sig;
    alumniCohortCache.set(cohortId, { data: sorted, signature: sig, fetchedAt: Date.now() });
    if (changed) onUpdate?.(sorted);
    return sorted;
  })();

  alumniCohortInFlight.set(cohortId, req);
  try {
    return await req;
  } finally {
    alumniCohortInFlight.delete(cohortId);
  }
}

/**
 * Fetch a single public alumni profile by ID, enforcing publishProfile + approved + published.
 */
export async function loadAlumniProfile(
  alumniId: string,
  onUpdate?: (item: Alumni | null) => void,
  forceRefresh = false
): Promise<Alumni | null> {
  if (!forceRefresh) {
    for (const entry of alumniCohortCache.values()) {
      const hit = entry.data.find((a) => a.id === alumniId);
      if (hit) {
        onUpdate?.(hit);
        break;
      }
    }
  }

  try {
    const cachedDoc = await getDocFromCache(doc(db, 'alumni', alumniId));
    if (cachedDoc.exists()) {
      const sanitized = sanitizePublicAlumni({ id: cachedDoc.id, ...cachedDoc.data() } as Alumni);
      if (sanitized) onUpdate?.(sanitized);
    }
  } catch {
    // Ignore cache miss
  }

  const snap = await getDocResilient(doc(db, 'alumni', alumniId));
  if (!snap.exists()) {
    onUpdate?.(null);
    return null;
  }

  const fresh = sanitizePublicAlumni({ id: snap.id, ...snap.data() } as Alumni);
  onUpdate?.(fresh);
  return fresh;
}

function buildSongSignature(items: SongItem[]): string {
  return items
    .map(
      (s) =>
        `${s.id ?? ''}:${s.order ?? 0}:${s.featured ? 1 : 0}:${s.youtubeId ?? ''}:${s.updatedAt ?? ''}:${s.title?.th ?? ''}:${s.title?.en ?? ''}`
    )
    .join('|');
}

function sortSongs(items: SongItem[]): SongItem[] {
  return [...items].sort((a, b) => {
    const orderDiff = (a.order ?? 999) - (b.order ?? 999);
    if (orderDiff !== 0) return orderDiff;
    return (a.createdAt || '').localeCompare(b.createdAt || '');
  });
}

/**
 * Fetch published school songs with memory cache, request deduplication,
 * and IndexedDB cache-first hydration.
 */
export async function loadPublishedSongs(
  onUpdate?: (items: SongItem[]) => void,
  forceRefresh = false
): Promise<SongItem[]> {
  const now = Date.now();
  if (!forceRefresh && songsCache) {
    onUpdate?.(songsCache.data);
    if (now - songsCache.fetchedAt < CACHE_TTL_MS) {
      return songsCache.data;
    }
    void fetchFreshSongs(onUpdate);
    return songsCache.data;
  }

  return fetchFreshSongs(onUpdate);
}

async function fetchFreshSongs(onUpdate?: (items: SongItem[]) => void): Promise<SongItem[]> {
  if (songsInFlight) {
    const res = await songsInFlight;
    onUpdate?.(res);
    return res;
  }

  const songsQuery = query(collection(db, 'songs'), where('published', '==', true));

  songsInFlight = (async () => {
    if (!songsCache && onUpdate) {
      try {
        const cachedSnap = await getDocsFromCache(songsQuery);
        if (!cachedSnap.empty) {
          const list: SongItem[] = [];
          cachedSnap.forEach((d) => {
            const s = { id: d.id, ...d.data() } as SongItem;
            if (s.published) list.push(s);
          });
          const sorted = sortSongs(list);
          songsCache = {
            data: sorted,
            signature: buildSongSignature(sorted),
            fetchedAt: 0,
          };
          onUpdate(sorted);
        }
      } catch {
        // Ignore cache miss
      }
    }

    const snap = await getDocsResilient(songsQuery);
    const list: SongItem[] = [];
    snap.forEach((d) => {
      const s = { id: d.id, ...d.data() } as SongItem;
      if (s.published) list.push(s);
    });
    const sorted = sortSongs(list);
    const sig = buildSongSignature(sorted);
    const changed = !songsCache || songsCache.signature !== sig;
    songsCache = { data: sorted, signature: sig, fetchedAt: Date.now() };
    if (changed) onUpdate?.(sorted);
    return sorted;
  })();

  try {
    return await songsInFlight;
  } finally {
    songsInFlight = null;
  }
}

function sanitizePublicPersonProfile(raw: PersonProfile): PersonProfile | null {
  if (!raw.published || !raw.consent?.publishProfile) {
    return null;
  }
  return {
    ...raw,
    career: Array.isArray(raw.career) ? raw.career : [],
    achievements: Array.isArray(raw.achievements) ? raw.achievements : [],
    adviseOn: Array.isArray(raw.adviseOn) ? raw.adviseOn : [],
    skills: Array.isArray(raw.skills) ? raw.skills : [],
    contacts: raw.consent?.publishContacts ? raw.contacts || {} : {},
  };
}

function applyMediaSnapshotToProfile(
  profile: PersonProfile | null,
  mediaSnap: QuerySnapshot<DocumentData> | null
): PersonProfile | null {
  if (!profile) return null;
  const photoIds = Array.isArray(profile.galleryPhotoIds)
    ? profile.galleryPhotoIds.filter((id): id is string => typeof id === 'string' && id.length > 0)
    : [];
  const hasAchievementPhotos =
    Array.isArray(profile.achievements) &&
    profile.achievements.some((a) => Boolean(a.photoMediaId));
  const hasCareerPhotos =
    Array.isArray(profile.career) &&
    profile.career.some((c) => Boolean(c.photoMediaId));

  if ((photoIds.length === 0 && !hasAchievementPhotos && !hasCareerPhotos) || !mediaSnap) {
    return profile;
  }

  const mediaMap = new Map<string, ImageAsset>();
  const mediaByAchievementId = new Map<string, ImageAsset>();
  const mediaByCareerId = new Map<string, ImageAsset>();
  mediaSnap.forEach((d) => {
    const m = d.data() as PersonProfileMedia;
    if (m.photo?.url) {
      mediaMap.set(d.id, m.photo);
      if (m.achievementId && !mediaByAchievementId.has(m.achievementId)) {
        mediaByAchievementId.set(m.achievementId, m.photo);
      }
      if (m.careerId && !mediaByCareerId.has(m.careerId)) {
        mediaByCareerId.set(m.careerId, m.photo);
      }
    }
  });

  const galleryPhotos = photoIds
    .slice(0, 8)
    .map((id) => mediaMap.get(id))
    .filter((img): img is ImageAsset => Boolean(img?.url));

  const hydratedCareer = profile.career.map((entry) => {
    const careerPhoto =
      (entry.photoMediaId ? mediaMap.get(entry.photoMediaId) : undefined) ||
      mediaByCareerId.get(entry.id);
    return careerPhoto?.url ? { ...entry, photo: careerPhoto } : entry;
  });

  const hydratedAchievements = profile.achievements.map((ach) => {
    const achPhoto =
      (ach.photoMediaId ? mediaMap.get(ach.photoMediaId) : undefined) ||
      mediaByAchievementId.get(ach.id);
    return achPhoto?.url ? { ...ach, photo: achPhoto } : ach;
  });

  return {
    ...profile,
    ...(galleryPhotos.length > 0 ? { galleryPhotos } : {}),
    career: hydratedCareer,
    achievements: hydratedAchievements,
  };
}

function buildPersonProfileSignature(profile: PersonProfile | null): string {
  if (!profile) return 'null';
  const updatedStr =
    typeof profile.updatedAt === 'string'
      ? profile.updatedAt
      : profile.updatedAt && typeof (profile.updatedAt as { toMillis?: () => number }).toMillis === 'function'
      ? String((profile.updatedAt as { toMillis: () => number }).toMillis())
      : '';
  const gallerySig = `${(profile.galleryPhotoIds || []).join(',')}:${profile.galleryPhotos?.length || 0}`;
  const careerSig = profile.career
    .map((c) => `${c.id}:${c.photoMediaId ?? ''}:${c.photo?.url ? 1 : 0}`)
    .join(',');
  const achSig = profile.achievements
    .map((a) => `${a.id}:${a.photoMediaId ?? ''}:${a.photo?.url ? 1 : 0}`)
    .join(',');
  return `${profile.personId}:${profile.published ? 1 : 0}:${profile.consent?.publishContacts ? 1 : 0}:${
    profile.career.length
  }:${profile.achievements.length}:${gallerySig}:${careerSig}:${achSig}:${updatedStr}`;
}

/**
 * Fetch a single public PersonProfile by personId with memory cache,
 * parallel IndexedDB cache-first hydration, parallel profile+media fetch, and consent gate enforcement.
 */
export async function loadPersonProfile(
  personId: string,
  onUpdate?: (profile: PersonProfile | null) => void,
  forceRefresh = false
): Promise<PersonProfile | null> {
  if (!personId) {
    onUpdate?.(null);
    return null;
  }

  const now = Date.now();
  const cached = personProfileCache.get(personId);
  if (!forceRefresh && cached) {
    onUpdate?.(cached.data);
    if (now - cached.fetchedAt < CACHE_TTL_MS) {
      return cached.data;
    }
    void fetchFreshPersonProfile(personId, onUpdate);
    return cached.data;
  }

  return fetchFreshPersonProfile(personId, onUpdate);
}

async function fetchFreshPersonProfile(
  personId: string,
  onUpdate?: (profile: PersonProfile | null) => void
): Promise<PersonProfile | null> {
  const existing = personProfileInFlight.get(personId);
  if (existing) {
    const res = await existing;
    onUpdate?.(res);
    return res;
  }

  const profileRef = doc(db, 'peopleProfiles', personId);
  const mediaCol = collection(db, 'peopleProfiles', personId, 'media');

  const req = (async () => {
    const prevCache = personProfileCache.get(personId);
    if (!prevCache && onUpdate) {
      try {
        const [cachedProfileRes, cachedMediaRes] = await Promise.allSettled([
          getDocFromCache(profileRef),
          getDocsFromCache(mediaCol),
        ]);
        if (cachedProfileRes.status === 'fulfilled' && cachedProfileRes.value.exists()) {
          const sanitized = sanitizePublicPersonProfile({
            personId: cachedProfileRes.value.id,
            ...cachedProfileRes.value.data(),
          } as PersonProfile);
          const mediaSnap =
            cachedMediaRes.status === 'fulfilled' ? cachedMediaRes.value : null;
          const hydratedCached = applyMediaSnapshotToProfile(sanitized, mediaSnap);
          personProfileCache.set(personId, {
            data: hydratedCached,
            signature: buildPersonProfileSignature(hydratedCached),
            fetchedAt: 0,
          });
          onUpdate(hydratedCached);
        }
      } catch {
        // Ignore IndexedDB cache miss
      }
    }

    // Fetch profile document and media subcollection in parallel (1 network round-trip instead of 2)
    const [profileRes, mediaRes] = await Promise.allSettled([
      getDocResilient(profileRef),
      getDocsResilient(mediaCol),
    ]);

    if (profileRes.status === 'rejected') {
      throw profileRes.reason;
    }

    const snap = profileRes.value;
    const sanitizedFresh = snap.exists()
      ? sanitizePublicPersonProfile({
          personId: snap.id,
          ...snap.data(),
        } as PersonProfile)
      : null;
    const mediaSnap = mediaRes.status === 'fulfilled' ? mediaRes.value : null;
    const fresh = applyMediaSnapshotToProfile(sanitizedFresh, mediaSnap);

    const sig = buildPersonProfileSignature(fresh);
    const prev = personProfileCache.get(personId);
    const changed = !prev || prev.signature !== sig;
    personProfileCache.set(personId, {
      data: fresh,
      signature: sig,
      fetchedAt: Date.now(),
    });
    if (changed) onUpdate?.(fresh);
    return fresh;
  })();

  personProfileInFlight.set(personId, req);
  try {
    return await req;
  } finally {
    personProfileInFlight.delete(personId);
  }
}

export function prefetchPersonProfile(personId?: string): void {
  if (!personId) return;
  void loadPersonProfile(personId).catch(() => {});
}

// ============================================================================
// Direct Cache Patching Helpers (keep public & admin views in sync without re-fetching)
// ============================================================================

export function replaceCachedPeopleList(list: PersonItem[]): void {
  const nowTs = Date.now();
  peopleCache = {
    data: list,
    signature: buildPeopleSignature(list),
    fetchedAt: nowTs,
  };
  (['board', 'advisor', 'president'] as PersonRole[]).forEach((r) => {
    const filtered = list.filter((p) => p.role === r);
    rolePeopleCache.set(r, {
      data: filtered,
      signature: buildPeopleSignature(filtered),
      fetchedAt: nowTs,
    });
    if (r === 'president') {
      presidentCandidatesCache = {
        data: filtered,
        signature: buildPeopleSignature(filtered),
        fetchedAt: nowTs,
      };
    }
  });
}

export function patchCachedPersonProfile(personId: string, profile: PersonProfile | null): void {
  if (!personId) return;
  const sanitized = profile ? sanitizePublicPersonProfile(profile) : null;
  personProfileCache.set(personId, {
    data: sanitized,
    signature: buildPersonProfileSignature(sanitized),
    fetchedAt: Date.now(),
  });
}

export function replaceCachedNewsList(items: NewsItem[]): void {
  const published = sortNews(items.filter((n) => n.published));
  newsCache = {
    data: published,
    signature: buildNewsSignature(published),
    fetchedAt: Date.now(),
  };
}

export function replaceCachedBannersList(items: BannerItem[]): void {
  const activeOnly = items
    .filter((b) => b.active !== false)
    .sort((a, b) => (a.order || 0) - (b.order || 0));
  bannersCache = {
    data: activeOnly,
    signature: buildBannerSignature(activeOnly),
    fetchedAt: Date.now(),
  };
}

export function replaceCachedEventsList(items: EventItem[]): void {
  const published = items
    .filter((e) => e.published)
    .sort((a, b) => (a.startAt || '').localeCompare(b.startAt || ''));
  eventsCache = {
    data: published,
    signature: buildEventSignature(published),
    fetchedAt: Date.now(),
  };
}

export function replaceCachedDownloadsList(items: DownloadItem[]): void {
  const sorted = [...items].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  downloadsCache = {
    data: sorted,
    signature: buildDownloadSignature(sorted),
    fetchedAt: Date.now(),
  };
}

export function replaceCachedCohortsList(items: Cohort[]): void {
  const published = sortCohorts(items.filter((c) => c.published));
  cohortsCache = {
    data: published,
    signature: buildCohortSignature(published),
    fetchedAt: Date.now(),
  };
}

export function replaceCachedSongsList(items: SongItem[]): void {
  const published = sortSongs(items.filter((s) => s.published));
  songsCache = {
    data: published,
    signature: buildSongSignature(published),
    fetchedAt: Date.now(),
  };
}

export function invalidatePublicDataCache(
  target:
    | 'news'
    | 'banners'
    | 'events'
    | 'people'
    | 'peopleProfiles'
    | 'downloads'
    | 'cohorts'
    | 'alumni'
    | 'songs'
    | 'all' = 'all',
  personId?: string
): void {
  if (target === 'news' || target === 'all') newsCache = null;
  if (target === 'banners' || target === 'all') bannersCache = null;
  if (target === 'events' || target === 'all') eventsCache = null;
  if (target === 'people' || target === 'all') {
    peopleCache = null;
    presidentCandidatesCache = null;
    rolePeopleCache.clear();
  }
  if (target === 'peopleProfiles' || target === 'all') {
    if (personId && target === 'peopleProfiles') {
      personProfileCache.delete(personId);
    } else {
      personProfileCache.clear();
    }
  }
  if (target === 'downloads' || target === 'all') downloadsCache = null;
  if (target === 'cohorts' || target === 'all') cohortsCache = null;
  if (target === 'alumni' || target === 'all') alumniCohortCache.clear();
  if (target === 'songs' || target === 'all') songsCache = null;
}

