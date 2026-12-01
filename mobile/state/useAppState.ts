import type { BackupData } from '../backup';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { restore, takeUsed } from '../inventory';
import { api, setDietProfile } from '../services/api';
import { defaultSettings, loadStorage, saveStorage, type Stored } from '../services/storage';
import type { CookLog, Ingredient, Recipe, Settings, ShoppingItem, Tab } from '../types';
import { keepPhotos, localToday, mergeShopping } from '../recipeTools';
import { sortLogs } from '../account';
import { resolveGuide, type GuideActivity, type GuideMessage } from '../guide';

export function useAppState() {
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  // A layout effect: React runs every layout effect before any passive effect, so the profile is
  // in place before screens fetch in their own (child, therefore earlier-running) useEffects.
  useLayoutEffect(
    () => setDietProfile(settings.diet, settings.excluded),
    [settings.diet, settings.excluded],
  );
  const [saved, setSaved] = useState<Recipe[]>([]);
  const [logs, setLogs] = useState<CookLog[]>([]);
  const [views, setViews] = useState<Record<string, number>>({});
  const [viewer, setViewer] = useState('');
  const [nickname, setNickname] = useState('');
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState('');
  const [notice, setNotice] = useState('');
  const [aiEnabled, setAiEnabled] = useState<boolean | null>(null);
  const [youtubeEnabled, setYoutubeEnabled] = useState(false);
  // The server's natural voice (edge-tts) is on, so cooking steps can use it.
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const [tab, setTabState] = useState<Tab>('recipes');
  const [results, setResults] = useState<Recipe[]>([]);
  const [resultSettings, setResultSettings] = useState<Settings>(defaultSettings);
  const [resultMessage, setResultMessage] = useState('');
  const [resultMode, setResultMode] = useState('');
  // Counts finished new searches, so the results page opens even when nothing matched
  // (it holds the "AI로 새 레시피 제안받기" button for that case).
  const [resultVersion, setResultVersion] = useState(0);
  const [searching, setSearching] = useState(false);
  const generation = useRef(0);
  const activeRequest = useRef<AbortController | null>(null);
  const writes = useRef(Promise.resolve());
  const persistenceVersion = useRef(0);
  const pendingWrite = useRef<(() => void) | null>(null);
  const recent = useRef<string[]>([]);
  const [aiGuideAnswer, setAiGuideAnswer] = useState<{ title: string; message: string } | null>(
    null,
  );
  const [aiGuideBusy, setAiGuideBusy] = useState(false);
  const [aiGuideError, setAiGuideError] = useState('');
  const guideRequest = useRef<AbortController | null>(null);
  const guideGeneration = useRef(0);
  const [guideRecipe, setGuideRecipe] = useState<{
    recipe: Recipe;
    step: number | null;
    running: boolean;
  } | null>(null);
  const setTab = useCallback((value: Tab) => setTabState(value), []);
  const [guideActivities, setGuideActivities] = useState<Record<string, GuideActivity>>({});
  const [guideReaction, setGuideReaction] = useState<GuideMessage | null>(null);
  const [guideOverlays, setGuideOverlays] = useState<Record<string, boolean>>({});
  // True while a screen shows the guide in-place (home hero), so the top bar steps aside.
  // Starts true: the app opens on home, whose hero hosts the guide, so the bar never flashes.
  const [guideDocked, setGuideDocked] = useState(true);
  const reactionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const setGuideActivity = useCallback((id: string, activity: GuideActivity | null) => {
    setGuideActivities((current) => {
      const next = { ...current };
      if (activity) next[id] = activity;
      else delete next[id];
      return next;
    });
  }, []);
  const setGuideOverlay = useCallback((id: string, visible: boolean) => {
    setGuideOverlays((current) => {
      const next = { ...current };
      if (visible) next[id] = true;
      else delete next[id];
      return next;
    });
  }, []);
  const reactGuide = useCallback((message: GuideMessage, duration = 5000) => {
    if (reactionTimer.current) clearTimeout(reactionTimer.current);
    setGuideReaction(message);
    reactionTimer.current = setTimeout(() => setGuideReaction(null), duration);
  }, []);
  useEffect(
    () => () => {
      if (reactionTimer.current) clearTimeout(reactionTimer.current);
    },
    [],
  );
  const guide = useMemo(
    () =>
      resolveGuide(
        {
          tab,
          ingredients: settings.ingredients.length,
          results: results.length,
          saved: saved.length,
          searching,
        },
        Object.values(guideActivities),
        guideReaction,
      ),
    [
      tab,
      settings.ingredients.length,
      results.length,
      saved.length,
      searching,
      guideActivities,
      guideReaction,
    ],
  );
  const guideContextKey = JSON.stringify([
    tab,
    settings,
    guideRecipe?.recipe.id,
    guideRecipe?.step,
  ]);
  useEffect(() => {
    guideGeneration.current++;
    guideRequest.current?.abort();
    setAiGuideAnswer(null);
    setAiGuideError('');
    setAiGuideBusy(false);
  }, [guideContextKey]);
  async function askGuide(question: string) {
    guideRequest.current?.abort();
    const controller = new AbortController();
    guideRequest.current = controller;
    const version = ++guideGeneration.current;
    setAiGuideBusy(true);
    setAiGuideError('');
    try {
      const response = await api.guide(
        'question',
        question,
        {
          screen: tab,
          settings,
          previousAnswer: aiGuideAnswer,
          recipe: guideRecipe
            ? {
                name: guideRecipe.recipe.name,
                ingredients: guideRecipe.recipe.ingredients,
                seasonings: guideRecipe.recipe.seasonings,
                steps: guideRecipe.recipe.steps,
              }
            : null,
          cooking: guideRecipe
            ? { step: guideRecipe.step, timerRunning: guideRecipe.running }
            : null,
        },
        controller.signal,
      );
      if (version !== guideGeneration.current) return;
      setAiGuideAnswer(response);
    } catch (error) {
      if (version === guideGeneration.current && !controller.signal.aborted)
        setAiGuideError((error as Error).message);
    } finally {
      if (version === guideGeneration.current) setAiGuideBusy(false);
    }
  }
  useEffect(() => () => guideRequest.current?.abort(), []);

  async function hydrate() {
    setStorageError('');
    try {
      const data = await loadStorage();
      setSettings(data.settings);
      setSaved(data.saved);
      setLogs(data.logs);
      setViewer(data.viewer);
      setNickname(data.nickname);
      setReady(true);
    } catch {
      setStorageError('저장한 데이터를 읽지 못했어요. 기기의 저장 공간 접근을 확인해주세요.');
    }
  }
  useEffect(() => {
    void hydrate();
    void api
      .status()
      .then((s) => {
        setAiEnabled(s.aiEnabled);
        setYoutubeEnabled(!!s.youtubeEnabled);
        setTtsEnabled(!!s.ttsEnabled);
      })
      .catch(() => setAiEnabled(null));
    return () => activeRequest.current?.abort();
  }, []);
  useEffect(() => {
    if (!ready) return;
    const data: Stored = {
      settings,
      saved,
      viewer,
      nickname,
      logs,
    };
    const version = persistenceVersion.current;
    const write = () => {
      if (version !== persistenceVersion.current || pendingWrite.current !== write) return;
      pendingWrite.current = null;
      writes.current = writes.current
        .then(() => saveStorage(data))
        .catch(() => setNotice('변경 내용을 기기에 저장하지 못했어요. 저장 공간을 확인해주세요.'));
    };
    pendingWrite.current = write;
    const timeout = setTimeout(write, 200);
    return () => clearTimeout(timeout);
  }, [settings, saved, viewer, nickname, logs, ready]);
  // Writes are batched for 200ms. Flush at once when the app goes to the background or the
  // tab closes, so a change made just before (e.g. saving a recipe) is not lost if the OS kills it.
  useEffect(() => {
    const flush = () => pendingWrite.current?.();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') flush();
    });
    const web = Platform.OS === 'web' && typeof window !== 'undefined';
    if (web) window.addEventListener('pagehide', flush);
    return () => {
      subscription.remove();
      if (web) window.removeEventListener('pagehide', flush);
    };
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  function updateSettings(change: Partial<Settings>) {
    setSettings((current) => {
      const next = { ...current, ...change };
      if (change.ingredients)
        next.stock = next.stock?.filter((item) => change.ingredients!.includes(item.name));
      if (change.ingredients || change.stock) next.undoStock = undefined;
      return next;
    });
  }
  function addShopping(items: ShoppingItem[]) {
    setSettings((current) => ({
      ...current,
      shopping: mergeShopping(current.shopping || [], items),
    }));
  }
  function addLog(
    recipe: Recipe,
    rating: number,
    memo: string,
    servings = recipe.servings,
    photo?: string,
  ) {
    const entry: CookLog = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      recipeId: recipe.id,
      name: recipe.name,
      date: localToday(),
      servings,
      rating,
      memo: memo.trim().slice(0, 300),
      calories: recipe.nutritionCalculation?.status === 'complete' ? recipe.calories : undefined,
      ...(photo && { photo }),
    };
    setLogs((current) => keepPhotos([entry, ...current].slice(0, 500)));
  }
  function updateLog(
    id: string,
    change: Partial<Pick<CookLog, 'rating' | 'memo' | 'photo' | 'date'>>,
  ) {
    // A changed date can move the log, so the list is sorted again (newest first).
    setLogs((current) =>
      keepPhotos(
        sortLogs(
          current.map((log) => {
            if (log.id !== id) return log;
            const next = {
              ...log,
              ...change,
              memo: (change.memo ?? log.memo).trim().slice(0, 300),
            };
            if (!next.photo) delete next.photo;
            return next;
          }),
        ),
      ),
    );
  }
  function removeLog(id: string) {
    setLogs((current) => current.filter((log) => log.id !== id));
  }
  // Ranking counts only server-reviewed AI recipes; failures never block opening a recipe.
  const recordView = useCallback(
    (recipe: Recipe) => {
      if (!viewer || !/^ai-/.test(recipe.id)) return;
      void api
        .view(recipe.id, viewer)
        .then((result) => setViews((current) => ({ ...current, [recipe.id]: result.views })))
        .catch(() => undefined);
    },
    [viewer],
  );
  /** Takes a finished dish's ingredients out of the fridge; returns what was taken, for a notice. */
  function takeFromFridge(used: Ingredient[]) {
    const result = takeUsed(settings, used);
    if (result.summary.length) setSettings((current) => takeUsed(current, used).settings);
    return result.summary;
  }
  function undoConsumption() {
    setSettings(restore);
  }
  function toggleSaved(recipe: Recipe) {
    if (!saved.some((r) => r.id === recipe.id))
      reactGuide({
        mood: 'happy',
        title: '다음에 또 만들어봐요!',
        message: `${recipe.name} 레시피를 저장했어요. 저장 탭에서 다시 꺼내볼 수 있어요.`,
        action: 'saved',
        actionLabel: '저장한 요리 보기',
      });
    setSaved((current) =>
      current.some((r) => r.id === recipe.id)
        ? current.filter((r) => r.id !== recipe.id)
        : [recipe, ...current],
    );
  }
  async function recommend(
    more = false,
    priorityIngredient = '',
    mode: 'stored' | 'ai' = 'stored',
  ) {
    const input = more ? resultSettings : { ...settings, priorityIngredient };
    if (!input.ingredients.length) {
      setNotice('재료를 하나 이상 입력해주세요.');
      reactGuide({
        mood: 'listening',
        title: '냉장고에 무엇이 있나요?',
        message: '재료를 하나 이상 알려주면 함께 메뉴를 찾아볼게요.',
        action: 'pantry',
        actionLabel: '재료 입력하기',
      });
      return;
    }
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    const version = ++generation.current;
    setSearching(true);
    try {
      const result = await api.recommend(
        input,
        {
          mode: more ? (resultMode === 'stored' ? 'stored' : 'ai') : mode,
          cuisine: input.cuisine,
          filter: 'all',
          more,
          recentMenus: more
            ? [...new Set([...results.map((r) => r.name), ...recent.current])].slice(0, 120)
            : recent.current,
          // Asking AI right after a catalog search: skip the dishes already on screen, even
          // under another name (the server compares dish keys).
          previousKeys: more
            ? results.flatMap((r) => (r.menuKey ? [r.menuKey] : []))
            : mode === 'ai' && resultMode === 'stored'
              ? results.map((r) => r.name)
              : [],
        },
        controller.signal,
      );
      if (version !== generation.current) return;
      setResults((current) => {
        const names = new Set(
          more ? current.map((r) => r.name.normalize('NFKC').replace(/\s/g, '')) : [],
        );
        const incoming = result.recipes.filter((r) => {
          const key = r.name.normalize('NFKC').replace(/\s/g, '');
          if (names.has(key)) return false;
          names.add(key);
          return true;
        });
        return more ? [...current, ...incoming] : incoming;
      });
      recent.current = [
        ...new Set([...result.recipes.map((r) => r.name), ...recent.current]),
      ].slice(0, 120);
      setResultSettings(input);
      setResultMessage(result.message || '');
      setResultMode(result.mode);
      if (!more) setResultVersion((v) => v + 1);
      setTab('recipes');
      reactGuide(
        result.recipes.length
          ? {
              mood: 'happy',
              title: `${result.recipes.length}가지 요리를 찾았어요!`,
              message:
                '필요한 재료를 비교하고 마음에 드는 요리를 골라봐요. 조리 순서도 함께 살펴볼게요.',
            }
          : {
              mood: 'puzzled',
              title: '다른 조합을 찾아볼까요?',
              message:
                result.message || '이 조건에 맞는 요리를 못 찾았어요. 재료나 제외 설정을 바꿔봐요.',
              action: 'pantry',
              actionLabel: '재료 다시 확인하기',
            },
      );
      if (more && !result.recipes.length)
        setNotice(result.message || '새로운 메뉴가 없어요. 조건을 바꿔보세요.');
    } catch (error) {
      if (version === generation.current && !controller.signal.aborted) {
        setNotice((error as Error).message);
        reactGuide({
          mood: 'puzzled',
          title: '요리를 찾다가 잠깐 멈췄어요',
          message: (error as Error).message,
          action: 'recommend',
          actionLabel: '추천 다시 시도하기',
        });
      }
    } finally {
      if (version === generation.current) setSearching(false);
    }
  }
  async function restoreBackup(data: BackupData) {
    persistenceVersion.current++;
    cancelSearch();
    const stored: Stored = { ...data, viewer };
    const write = writes.current.then(() => saveStorage(stored));
    writes.current = write.catch(() => undefined);
    await write;
    setSettings(data.settings);
    setSaved(data.saved);
    setLogs(data.logs);
    setNickname(data.nickname);
    setResults([]);
  }
  function cancelSearch() {
    generation.current++;
    activeRequest.current?.abort();
    setSearching(false);
  }
  return {
    restoreBackup,
    logs,
    addLog,
    updateLog,
    removeLog,
    addShopping,
    views,
    setViews,
    recordView,
    settings,
    updateSettings,
    takeFromFridge,
    undoConsumption,
    saved,
    toggleSaved,
    viewer,
    nickname,
    setNickname,
    ready,
    storageError,
    hydrate,
    notice,
    setNotice,
    aiEnabled,
    youtubeEnabled,
    ttsEnabled,
    tab,
    setTab,
    results,
    resultSettings,
    resultMessage,
    resultMode,
    resultVersion,
    searching,
    recommend,
    cancelSearch,
    guide,
    setGuideActivity,
    reactGuide,
    setGuideOverlay,
    guideModalOpen: Object.keys(guideOverlays).length > 0,
    guideDocked,
    setGuideDocked,
    aiGuideAnswer,
    aiGuideBusy,
    aiGuideError,
    askGuide,
    setGuideRecipe,
  };
}
