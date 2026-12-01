import type { Nutrition } from './nutrition.ts';
import { uniqueIngredients } from './ingredientNames.ts';

export type Level = 0 | 1 | 2;
export type Cuisine =
  | 'all'
  | 'korean'
  | 'chinese'
  | 'japanese'
  | 'western'
  | 'asian'
  | 'snack'
  | 'fusion'
  | 'dessert'
  | 'other';
export type Filter = 'all' | 'ready' | 'ten' | 'quick' | 'thirty' | 'easy' | 'light';
export type Theme = '' | 'taste' | 'seasonal' | 'budget';
export type Diet = 'none' | 'vegetarian' | 'vegan' | 'lowcal' | 'highprotein';
export type Tab = 'pantry' | 'recipes' | 'saved' | 'kitchen' | 'community';
export interface Ingredient {
  nutritionName?: string;
  name: string;
  amount: number;
  unit: string;
  owned?: boolean;
}
export interface Detection {
  name: string;
  label: string;
  confidence: number;
  box: [number, number, number, number];
}
export interface Recognition {
  /** 'openai' only when YOLO found nothing and the server fell back to OpenAI vision. */
  provider: 'yolo' | 'openai';
  message?: string;
  ingredients: string[];
  image: { width: number; height: number };
  detections: Detection[];
}
export interface Step {
  title: string;
  text: string;
  minutes: number;
  heat: string;
  passive?: boolean;
}
export interface Recipe {
  id: string;
  name: string;
  subtitle?: string;
  cuisine: Cuisine;
  source?: string;
  time: number;
  level: Level;
  servings: number;
  reason: string;
  pair: string;
  ingredients: Ingredient[];
  seasonings: Ingredient[];
  steps: Step[];
  missing: string[];
  missingSeasonings?: string[];
  menuKey?: string;
  swaps: { original: string; name: string; amount?: number; unit?: string; note: string }[];
  photo?: {
    url: string;
    generated?: boolean;
    author?: string;
    license?: string;
    sourceUrl?: string;
    licenseUrl?: string;
  };
  /** Shown on a tinted tile when the recipe has no photo (starter recipes). */
  emoji?: string;
  color?: string;
  prepTime?: number;
  restTime?: number;
  calories?: number;
  cost?: number;
  /** AI values are per serving; public values retain the source's portion basis. */
  nutrition?: Nutrition;
  nutritionCalculation?: {
    version: number;
    status: 'complete' | 'partial';
    servings: number;
    matched: number;
    count: number;
    source: { name: string; url: string; license: string };
    subtotal: Nutrition & { calories: number };
    ingredients: {
      name: string;
      amount: number;
      unit: string;
      grams?: number;
      weightEstimated?: boolean;
      weightReference?: {
        grams: number;
        samples: number;
        min: number;
        max: number;
        references: { recipe: string; id: string }[];
      };
      foodCode?: string;
      foodName?: string;
      total?: Nutrition & { calories: number };
      status: 'matched' | 'missing';
    }[];
    missing: { name: string; reason: string }[];
  };
  nutritionInfo?: {
    source: 'mfds';
    basis: 'source';
    status: 'available' | 'withheld';
    reason?: 'missing' | 'invalid' | 'energy-mismatch';
    sourceWeight?: string;
  };
  /** Most expensive ingredient and its share (%) of the per-serving cost. */
  costTop?: { name: string; share: number };
  diet?: string[];
  allergens?: string[];
  tools?: { name: string; required: boolean }[];
  tips?: string;
  storage?: string;
  video?: {
    id: string;
    url: string;
    title: string;
    channel: string;
    thumbnail?: string;
    views?: number;
    likes?: number;
    seconds?: number;
  };
}
export interface Stock {
  name: string;
  quantity: number;
  unit: string;
  expires: string;
}
export interface ShoppingItem {
  name: string;
  amount?: string;
  recipe?: string;
  checked?: boolean;
}
export interface CookLog {
  id: string;
  recipeId: string;
  name: string;
  date: string;
  servings: number;
  rating: number;
  memo: string;
  calories?: number;
  /** A small JPEG data URL of the finished dish (kept on the newest logs only). */
  photo?: string;
}
export interface Settings {
  shopping?: ShoppingItem[];
  stock?: Stock[];
  undoStock?: Stock[];
  priorityIngredient?: string;
  ingredients: string[];
  pantry: string[];
  excluded: string[];
  level: Level;
  servings: number;
  cuisine: Cuisine;
  maxExtraIngredients: number;
  resultCount: number;
  diet?: Diet;
}
export interface Recommendation {
  recipes: Recipe[];
  mode: string;
  message?: string;
}
export interface Comment {
  /** Written by the signed-in account (any device). */
  mine?: boolean;
  id: string;
  author: string;
  content: string;
  createdAt: string;
}
export interface Post {
  /** Written by the signed-in account (any device). */
  mine?: boolean;
  ownerToken?: string;
  ownedCommentId?: string;
  id: string;
  author: string;
  title: string;
  content: string;
  createdAt: string;
  image: string | null;
  liked: boolean;
  likeCount: number;
  commentCount: number;
  comments?: Comment[];
  revision: number;
}
export interface Ranking {
  recipe: Recipe;
  views: number;
  rating: number;
  reviewCount: number;
}
export interface CatalogRow extends Ranking {
  createdAt: string;
}
export interface Video {
  id: string;
  url: string;
  title: string;
  channel: string;
  channelId: string;
  thumbnail: string;
  publishedAt: string;
  views: number;
  likes: number;
  seconds: number;
  recipeReady?: boolean;
  /** Creator-uploaded captions exist (auto-generated ones are not reported by YouTube). */
  captions?: boolean;
}
export interface YtChannel {
  id: string;
  name: string;
  thumbnail: string;
  url: string;
  subscribers: number;
  videoCount: number;
}
export interface Review {
  id: string;
  author: string;
  rating: number;
  content: string;
  createdAt: string;
}
export interface Channel {
  name: string;
  analyses: number;
  updatedAt: string;
  channelId?: string;
  videos: { url: string; title: string }[];
}
export interface VideoAnalysis {
  found: boolean;
  dish: string;
  servings: number;
  url: string;
  title: string;
  author: string;
  source: string;
  message?: string;
  ingredients: { name: string; amount: string; unit: string }[];
  steps: string[];
}
export const cuisineOptions: { value: Cuisine; label: string }[] = [
  { value: 'all', label: '전체' },
  { value: 'korean', label: '한식' },
  { value: 'chinese', label: '중식' },
  { value: 'japanese', label: '일식' },
  { value: 'western', label: '양식' },
  { value: 'asian', label: '아시안' },
  { value: 'snack', label: '분식' },
  { value: 'fusion', label: '퓨전' },
  { value: 'dessert', label: '디저트' },
  { value: 'other', label: '기타' },
];
export const browseCuisineOptions = cuisineOptions.filter(
  (option) => option.value !== 'snack' && option.value !== 'fusion',
);
export const filterOptions: { value: Filter; label: string }[] = [
  { value: 'all', label: '모든 조건' },
  { value: 'ready', label: '바로 가능' },
  { value: 'ten', label: '10분 안에' },
  { value: 'quick', label: '20분 이내' },
  { value: 'thirty', label: '30분 안에' },
  { value: 'easy', label: '초보도 성공' },
  { value: 'light', label: '가볍게 500kcal↓' },
];
export const dietOptions: { value: Diet; label: string }[] = [
  { value: 'none', label: '제한 없음' },
  { value: 'vegetarian', label: '채식' },
  { value: 'vegan', label: '비건' },
  { value: 'lowcal', label: '저칼로리' },
  { value: 'highprotein', label: '고단백' },
];
export const levelLabels = ['초보', '중급', '고급'] as const;
export const parseIngredients = (value: string) => [
  ...new Set(
    value
      .split(/[,，\n·]+/)
      .map((x) => x.trim())
      .filter(Boolean),
  ),
];
/** Changes whenever the diet or the avoided ingredients change, so recipe lists can refetch. */
export const dietKey = (settings: Pick<Settings, 'diet' | 'excluded'>) =>
  `${settings.diet || 'none'}|${settings.excluded.join(',')}`;

export const missingCount = (recipe: Recipe) =>
  recipe.missing.length + (recipe.missingSeasonings?.length ?? 0);

export function validateIngredientNames(names: string[]): boolean {
  return names.length <= 60 && names.every((name) => name.length <= 40);
}

export function mergeIngredientNames(existing: string[], incoming: string[]): string[] | null {
  // "달걀" added to a fridge holding "계란" is the same ingredient: it is not listed twice.
  const merged = uniqueIngredients([...existing, ...incoming]);
  return validateIngredientNames(merged) ? merged : null;
}
