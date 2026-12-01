import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { idToken } from './firebase';
import type {
  CatalogRow,
  Channel,
  Cuisine,
  Filter,
  Post,
  Ranking,
  Recipe,
  Recognition,
  Recommendation,
  Review,
  Settings,
  Theme,
  Video,
  VideoAnalysis,
  YtChannel,
} from '../types';

// A physical phone must address the PC's LAN IP, never the phone's localhost.
const devHost = Constants.expoConfig?.hostUri?.split(':')[0];
const configured = process.env.EXPO_PUBLIC_API_URL;
const webOrigin =
  Platform.OS === 'web' && typeof window !== 'undefined'
    ? __DEV__
      ? window.location.protocol + '//' + window.location.hostname + ':3000'
      : window.location.origin
    : undefined;
export const API_URL = (
  configured ||
  webOrigin ||
  (devHost
    ? `http://${devHost}:3000`
    : Platform.OS === 'android'
      ? 'http://10.0.2.2:3000'
      : 'http://localhost:3000')
).replace(/\/$/, '');
// A release phone app has no dev host to fall back on, so a missing address is a build mistake.
const missingReleaseUrl = !configured && !__DEV__ && Platform.OS !== 'web';
export const assetUrl = (url?: string | null) =>
  !url ? undefined : /^https?:\/\//.test(url) ? url : `${API_URL}${url}`;

export async function request<T>(
  path: string,
  data?: unknown,
  signal?: AbortSignal,
  headers?: Record<string, string>,
): Promise<T> {
  if (missingReleaseUrl)
    throw new Error(
      '이 앱은 서버 주소 없이 빌드됐어요. EXPO_PUBLIC_API_URL을 지정해 다시 빌드해주세요.',
    );
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted) controller.abort();
  const timeout = setTimeout(abort, 330000); // Generation + independent review can each take 150s.
  try {
    // Signed in: the server knows the account (community posts follow it across devices).
    const token = await idToken().catch(() => null);
    const response = await fetch(`${API_URL}${path}`, {
      method: data === undefined ? 'GET' : 'POST',
      headers: {
        ...(data === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: data === undefined ? undefined : JSON.stringify(data),
      signal: controller.signal,
    });
    const text = await response.text();
    let result;
    try {
      result = JSON.parse(text);
    } catch (cause) {
      throw new Error(
        response.ok
          ? '서버 응답 형식을 확인할 수 없어요.'
          : `서버 요청에 실패했어요 (${response.status}). 잠시 후 다시 시도해 주세요.`,
        { cause },
      );
    }
    if (!result || typeof result !== 'object')
      throw new Error('서버 응답 형식을 확인할 수 없어요.');
    if (!response.ok) throw new Error(result.error || `요청에 실패했어요 (${response.status}).`);
    return result as T;
  } catch (error) {
    if (controller.signal.aborted)
      throw new Error('요청을 중단했거나 응답 시간이 초과됐어요.', { cause: error });
    if (error instanceof TypeError)
      throw new Error('서버에 연결할 수 없어요. API 주소와 Wi-Fi 연결을 확인해주세요.', {
        cause: error,
      });
    throw error;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
  }
}
/**
 * The user's diet and allergies, attached to every catalog and ranking request so browsing,
 * rankings, related dishes and the menu pick never show what they cannot eat. Kept in sync
 * with settings by the app state.
 */
let dietProfile = { diet: 'none', avoid: [] as string[] };
export function setDietProfile(diet: string | undefined, avoid: string[]) {
  dietProfile = { diet: diet || 'none', avoid };
}
const dietQuery = () =>
  (dietProfile.diet !== 'none' ? `&diet=${dietProfile.diet}` : '') +
  (dietProfile.avoid.length
    ? `&avoid=${encodeURIComponent(dietProfile.avoid.slice(0, 60).join(','))}`
    : '');

export const api = {
  calculateNutrition: (recipe: Recipe, signal?: AbortSignal) =>
    request<Recipe>('/api/recipes/nutrition', recipe, signal),
  status: () =>
    request<{ aiEnabled: boolean; youtubeEnabled?: boolean; ttsEnabled?: boolean }>('/api/status'),
  catalog: (
    query: {
      q?: string;
      cuisine?: string;
      maxTime?: number;
      level?: number;
      caloriesMax?: number;
      source?: '' | 'video' | 'ai';
      sort?: string;
      page?: number;
      size?: number;
    },
    signal?: AbortSignal,
  ) =>
    request<{ recipes: CatalogRow[]; total: number; page: number; hasMore: boolean }>(
      '/api/recipes?' +
        Object.entries(query)
          .filter(([, v]) => v !== undefined && v !== '' && v !== 'all')
          .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
          .join('&') +
        dietQuery(),
      undefined,
      signal,
    ),
  youtubeVideos: (
    q: string,
    order: 'relevance' | 'viewCount' | 'date' = 'relevance',
    signal?: AbortSignal,
    /** Only videos with a recipe in the description or with captions. */
    ready = false,
  ) =>
    request<{ videos: Video[] }>(
      `/api/youtube/videos?q=${encodeURIComponent(q)}&order=${order}${ready ? '&ready=true' : ''}`,
      undefined,
      signal,
    ),
  youtubeChannels: (ids: string[] = [], signal?: AbortSignal) =>
    request<{ channels: YtChannel[] }>(
      `/api/youtube/channels${ids.length ? `?ids=${ids.join(',')}` : ''}`,
      undefined,
      signal,
    ),
  videoRecipe: (url: string, notes = '', signal?: AbortSignal) =>
    request<{ recipe: Recipe; reused: boolean }>('/api/video/recipe', { url, notes }, signal),
  recommend: (
    settings: Settings,
    options: {
      mode: 'ai' | 'catalog' | 'stored';
      cuisine: Cuisine;
      filter: Filter;
      more?: boolean;
      recentMenus?: string[];
      previousKeys?: string[];
      theme?: Theme;
      query?: string;
      tastes?: string[];
    },
    signal?: AbortSignal,
  ) =>
    request<Recommendation>(
      options.mode === 'stored' ? '/api/recipes/match' : '/api/recommend',
      {
        ...settings,
        shopping: undefined,
        stock: undefined,
        undoStock: undefined,
        diet: settings.diet || 'none',
        ...options,
      },
      signal,
    ),
  rankings: (period: 'today' | 'week' | 'all', signal?: AbortSignal) =>
    request<{ rankings: Ranking[] }>(
      `/api/rankings?period=${period}${dietQuery()}`,
      undefined,
      signal,
    ),
  view: (id: string, viewer: string) =>
    request<Ranking>(`/api/recipes/${encodeURIComponent(id)}/view`, { viewer }),
  reviews: (id: string, signal?: AbortSignal) =>
    request<{ reviews: Review[]; rating: number; reviewCount: number; views: number }>(
      `/api/recipes/${encodeURIComponent(id)}/reviews`,
      undefined,
      signal,
    ),
  review: (id: string, data: { viewer: string; author: string; rating: number; content: string }) =>
    request<{ reviews: Review[]; rating: number; reviewCount: number; views: number }>(
      `/api/recipes/${encodeURIComponent(id)}/reviews`,
      data,
    ),
  report: (id: string, data: { viewer: string; reason: string; detail: string }) =>
    request<{ received: boolean }>(`/api/recipes/${encodeURIComponent(id)}/reports`, data),
  channels: (signal?: AbortSignal) =>
    request<{ channels: Channel[] }>('/api/channels', undefined, signal),
  analyzeVideo: (url: string, notes: string, signal?: AbortSignal) =>
    request<VideoAnalysis>('/api/video/analyze', { url, notes }, signal),
  recognize: (image: string) => request<Recognition>('/api/recognize', { image }),
  /** Starts waking the photo-recognition server; the answer does not matter. */
  warmRecognition: () => request<{ ok: boolean }>('/api/recognize/warm', {}).catch(() => undefined),
  explain: (name: string, reason: string) =>
    request<{ explanation: string }>('/api/explain', { name, reason }),
  guide: (event: 'question' | 'rescue', question: string, context: unknown, signal?: AbortSignal) =>
    request<{ title: string; message: string }>('/api/guide', { event, question, context }, signal),
  feed: (viewer: string, cursor?: string) =>
    request<{ posts: Post[]; nextCursor: string | null }>(
      `/api/community/posts?viewer=${encodeURIComponent(viewer)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
    ),
  post: (id: string, viewer: string) =>
    request<Post>(
      `/api/community/posts/${encodeURIComponent(id)}?viewer=${encodeURIComponent(viewer)}`,
    ),
  createPost: (data: { author: string; title: string; content: string; image?: string }) =>
    request<Post>('/api/community/posts', data),
  like: (id: string, viewer: string, liked: boolean) =>
    request<Post>(`/api/community/posts/${encodeURIComponent(id)}/like`, { viewer, liked }),
  comment: (id: string, viewer: string, author: string, content: string) =>
    request<Post>(`/api/community/posts/${encodeURIComponent(id)}/comments`, {
      viewer,
      author,
      content,
    }),
};
