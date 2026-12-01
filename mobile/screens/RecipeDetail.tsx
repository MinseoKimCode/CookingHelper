import { Reviews, Report, Finish } from '../components/RecipeFeedback';
import { ingredientSet, uniqueIngredients } from '../ingredientNames';
import { CookingAwake, useCookingTimer } from '../hooks/useCookingTimer';
import { useStepVoice } from '../hooks/useStepVoice';
import { stepSpeech, timerDoneSpeech } from '../voice';
import { Monster } from '../components/Monster';
import { SpeechBubble, useTalking } from '../components/MonsterHelper';
import { NutritionCard } from '../components/NutritionCard';
import { subjectParticle } from '../nutrition';
import { RelatedRecipes } from '../components/RelatedRecipes';
import { cookingStepMood } from '../monsterMotion';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Button, Choice, ListRow, Section, Sheet } from '../components/ui';
import { useApp } from '../state/AppProvider';
import { api, assetUrl } from '../services/api';
import { useGuideActivity } from '../hooks/useGuideActivity';
import { Rescue } from '../components/CookingTools';
import {
  compactCount,
  convertUnit,
  duration,
  formatAmount,
  recipeFaq,
  scaleAmount,
  stepIngredients,
  videoSearchUrl,
} from '../recipeTools';
import { openStore } from '../store';
import { colors, radius, ui } from '../theme';
import { cuisineOptions, levelLabels, type Ingredient, type Recipe } from '../types';
import { guideSteps, stepMeta, type GuidedStep } from '../stepGuide';

const open = (url: string) => void Linking.openURL(url).catch(() => undefined);
function amountText(item: Ingredient, metric: boolean) {
  // Imported public recipes say "참깨 약간": no number to show or scale.
  if (item.unit === '약간') return '약간';
  const value = metric
    ? convertUnit(item.amount, item.unit)
    : { amount: item.amount, unit: item.unit };
  return `${formatAmount(value.amount)}${value.unit}`;
}
const stepAmount = {
  fontSize: 14,
  color: colors.ink,
  fontWeight: '600' as const,
  backgroundColor: colors.surface,
  borderRadius: 8,
  paddingHorizontal: 8,
  paddingVertical: 3,
  overflow: 'hidden' as const,
};
const tagStyle = {
  fontSize: 12,
  color: colors.green,
  backgroundColor: colors.light,
  borderRadius: 6,
  paddingHorizontal: 8,
  paddingVertical: 3,
  fontWeight: '600' as const,
  overflow: 'hidden' as const,
};

/**
 * "필요한 재료 구매하기": lists the missing ingredients with a Coupang search link each.
 * Coupang has no public ordering API, so this goes as far as the store's results page;
 * choosing a product and paying stays with the user.
 */
function BuyMissing({ items, metric }: { items: Ingredient[]; metric: boolean }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <View style={{ gap: 8 }}>
      <Button
        icon={expanded ? 'chevron-up' : 'cart'}
        onPress={() => setExpanded((value) => !value)}
      >{`필요한 재료 ${items.length}개 구매하기`}</Button>
      {expanded && (
        <View
          style={{
            borderRadius: radius.button,
            borderWidth: 1,
            borderColor: colors.line,
            paddingHorizontal: 14,
            paddingVertical: 4,
          }}
        >
          {items.map((item, index) => (
            <View
              key={item.name}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                paddingVertical: 10,
                borderTopWidth: index ? 1 : 0,
                borderColor: colors.line,
              }}
            >
              <View style={{ flex: 1, gap: 1 }}>
                <Text style={ui.label} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={[ui.muted, { fontSize: 13 }]}>{amountText(item, metric)}</Text>
              </View>
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={`${item.name} 쿠팡에서 보기`}
                hitSlop={6}
                onPress={() => openStore(item.name)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 2,
                  paddingHorizontal: 12,
                  paddingVertical: 7,
                  borderRadius: radius.chip,
                  backgroundColor: colors.light,
                }}
              >
                <Text style={{ color: colors.green, fontSize: 13.5, fontWeight: '700' }}>
                  쿠팡에서 보기
                </Text>
                <Ionicons name="chevron-forward" size={14} color={colors.green} />
              </Pressable>
            </View>
          ))}
          <Text style={[ui.muted, { fontSize: 12, paddingVertical: 8 }]}>
            쿠팡 검색 결과로 이동해요. 상품 선택과 결제는 쿠팡에서 직접 해주세요.
          </Text>
        </View>
      )}
    </View>
  );
}

function IngredientRow({
  item,
  missing,
  metric,
  swaps,
  last,
}: {
  item: Ingredient;
  missing?: boolean;
  metric: boolean;
  swaps: Recipe['swaps'];
  last?: boolean;
}) {
  const [showSwap, setShowSwap] = useState(false);
  return (
    <View
      style={{
        borderBottomWidth: last ? 0 : 1,
        borderColor: colors.line,
        paddingVertical: 10,
        gap: 6,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={[ui.text, { flex: 1 }]}>
          {item.name}
          {missing ? (
            <Text style={{ color: colors.amber, fontSize: 12, fontWeight: '600' }}> 필요</Text>
          ) : null}
        </Text>
        {swaps.length > 0 && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${item.name} 대체 재료 보기`}
            aria-expanded={showSwap}
            onPress={() => setShowSwap((v) => !v)}
            hitSlop={6}
          >
            <Text style={{ fontSize: 12, color: colors.green, fontWeight: '700' }}>
              대체 {swaps.length}
            </Text>
          </Pressable>
        )}
        <Text style={[ui.text, { color: colors.muted, minWidth: 56, textAlign: 'right' }]}>
          {amountText(item, metric)}
        </Text>
        {missing && (
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={`${item.name} 온라인에서 찾기`}
            hitSlop={8}
            onPress={() => openStore(item.name)}
          >
            <Ionicons name="cart-outline" size={18} color={colors.green} />
          </Pressable>
        )}
      </View>
      {showSwap &&
        swaps.map((swap, index) => (
          <View
            key={index}
            style={{ backgroundColor: colors.tint, borderRadius: 8, padding: 10, gap: 2 }}
          >
            <Text style={ui.label}>
              {swap.name}
              {swap.amount ? ` ${formatAmount(swap.amount)}${swap.unit || ''}` : ''}로 바꾸기
            </Text>
            <Text style={ui.muted}>{swap.note}</Text>
          </View>
        ))}
    </View>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <View style={{ flex: 1, minWidth: 0, alignItems: 'center', gap: 2, paddingVertical: 12 }}>
      <Text style={ui.muted}>{label}</Text>
      <Text style={[ui.label, { fontSize: 15 }]} numberOfLines={1}>
        {value}
      </Text>
      {!!sub && <Text style={[ui.muted, { fontSize: 11 }]}>{sub}</Text>}
    </View>
  );
}

type SectionKey = 'ingredients' | 'steps' | 'video' | 'reviews' | 'faq';
const jumps: { value: SectionKey; label: string }[] = [
  { value: 'ingredients', label: '재료' },
  { value: 'steps', label: '조리' },
  { value: 'video', label: '영상' },
  { value: 'reviews', label: '후기' },
  { value: 'faq', label: 'FAQ' },
];

/** "재료 손질은" / "끓이기는": the particle that fits the last syllable. */
function withParticle(word: string, consonant: string, vowel: string) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return word + (code >= 0 && code <= 11171 && code % 28 ? consonant : vowel);
}

export function RecipeDetail({
  recipe: supplied,
  onClose,
  onOpenRecipe,
}: {
  recipe: Recipe;
  onClose: () => void;
  /** Opens another recipe in place, e.g. from "other dishes with this ingredient". */
  onOpenRecipe?: (recipe: Recipe) => void;
}) {
  const app = useApp();
  const [recalculated, setRecalculated] = useState<Recipe | null>(null);
  const original = recalculated || supplied;
  useEffect(() => {
    if (supplied.nutritionCalculation?.version === 1) return;
    const controller = new AbortController();
    void api
      .calculateNutrition(supplied, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setRecalculated(result);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [supplied]);
  const [servings, setServings] = useState(original.servings);
  const [metric, setMetric] = useState(false);
  // Every amount on this screen, the shopping list and the stock deduction follow the chosen servings.
  // Steps read like a cook beside you (stepGuide): friendly wording, heat in words, honest time.
  const guided = useMemo(() => guideSteps(original), [original]);
  const scaled = useMemo<Recipe>(
    () =>
      servings === original.servings
        ? original
        : {
            ...original,
            servings,
            ingredients: original.ingredients.map((item) => ({
              ...item,
              amount: scaleAmount(item.amount, original.servings, servings),
            })),
            seasonings: original.seasonings.map((item) => ({
              ...item,
              amount: scaleAmount(item.amount, original.servings, servings),
            })),
            swaps: original.swaps.map((swap) => ({
              ...swap,
              amount: swap.amount && scaleAmount(swap.amount, original.servings, servings),
            })),
          },
    [original, servings],
  );
  const recipe = useMemo<Omit<Recipe, 'steps'> & { steps: GuidedStep[] }>(
    () => ({ ...scaled, steps: guided }),
    [scaled, guided],
  );
  const [cooking, setCooking] = useState(false);
  const [step, setStep] = useState(0);
  const [phase, setPhase] = useState<'cooking' | 'log'>('cooking');
  const [instructions, setInstructions] = useState<Record<number, string>>({});
  const current = recipe.steps[step];
  const stepUses = current
    ? stepIngredients(
        `${current.title} ${instructions[step] || current.text}`,
        [...recipe.ingredients, ...recipe.seasonings].filter((item) => item.amount > 0),
      )
    : [];
  const voice = useStepVoice(
    current ? stepSpeech(current, step, recipe.steps.length, instructions[step]) : '',
    cooking && phase === 'cooking',
    app.ttsEnabled,
  );
  // Without voice, the monster still "says" each new step for a moment.
  const stepTalking = useTalking(
    cooking && current ? `${step}:${current.title}:${instructions[step] || ''}` : '',
    2600,
  );
  // A step with no real time lets the cook pick one; the choice resets on the next step.
  const [pickedMinutes, setPickedMinutes] = useState(0);
  useEffect(() => setPickedMinutes(0), [step]);
  const { remaining, running, alertStatus, toggleTimer, stopTimer } = useCookingTimer({
    minutes: current?.minutes || pickedMinutes,
    step,
    active: cooking && phase === 'cooking',
    title: recipe.name + ' / ' + (current?.title || ''),
    notify: (message) => {
      app.setNotice(message);
      voice.announce(timerDoneSpeech);
    },
  });
  // Only a timer that was set can be "done"; a step with no time starts at 0:00.
  const timeUp = (current?.minutes || pickedMinutes) > 0 && remaining === 0;
  const [explanation, setExplanation] = useState(recipe.reason);
  const [explaining, setExplaining] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [retry, setRetry] = useState(0);
  const offsets = useRef<Partial<Record<SectionKey, number>>>({});
  const [scrollTarget, setScrollTarget] = useState<{ y: number } | null>(null);
  const [faqOpen, setFaqOpen] = useState<number | null>(null);
  useEffect(() => {
    app.recordView(original);
  }, [original.id]);
  useEffect(() => {
    app.setGuideRecipe({ recipe, step: cooking ? step : null, running });
    return () => app.setGuideRecipe(null);
  }, [recipe, cooking, step, running, app.setGuideRecipe]);
  useGuideActivity(
    explaining
      ? {
          mood: 'thinking',
          title: '추천 이유를 더 쉽게 풀어볼게요',
          message: '레시피에 담긴 재료와 조리법을 바탕으로 설명을 준비하고 있어요.',
          priority: 85,
        }
      : cooking
        ? {
            mood: timeUp ? 'happy' : 'cooking',
            title: timeUp
              ? '시간이 됐어요! 익힘 상태를 확인해봐요'
              : `함께 요리해요 · ${step + 1}/${recipe.steps.length}단계`,
            message: timeUp
              ? '시간은 참고용이에요. 음식이 충분히 익었는지 확인한 뒤 다음 단계로 넘어가요.'
              : current?.passive
                ? `${withParticle(current.title, '은', '는')} 자리를 비워도 되는 단계예요. 타이머를 켜두고 다른 준비를 해도 좋아요.`
                : running
                  ? `${withParticle(current?.title || '이번 단계', '을', '를')} 하고 있어요. 타이머를 보며 실제 익힘 상태도 같이 살펴봐요.`
                  : current?.minutes
                    ? `${current.title}부터 해볼까요? 준비되면 타이머를 시작해 주세요.`
                    : `${current?.title || '이번 단계'}부터 해볼까요? 시간보다 재료 상태를 보면서 천천히 해요.`,
            priority: 60,
          }
        : {
            mood: 'listening',
            title: `${recipe.name}, 함께 만들어볼까요?`,
            message:
              recipe.missing.length || recipe.missingSeasonings?.length
                ? '추가로 필요한 재료부터 확인해요. 준비가 끝나면 요리 시작하기를 눌러주세요.'
                : '재료와 조리 순서를 살펴보고 요리 시작하기를 눌러주세요. 한 단계씩 안내할게요.',
            priority: 40,
          },
  );
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );
  async function explain() {
    setExplaining(true);
    try {
      const result = await api.explain(recipe.name, recipe.reason);
      if (mounted.current) setExplanation(result.explanation);
    } catch (error) {
      app.setNotice((error as Error).message);
    } finally {
      if (mounted.current) setExplaining(false);
    }
  }
  const mark = (key: SectionKey) => (event: { nativeEvent: { layout: { y: number } } }) => {
    offsets.current[key] = event.nativeEvent.layout.y;
  };
  const saved = app.saved.some((r) => r.id === recipe.id);
  // Excluded allergens, and excluded ingredients under any spelling ("계란" excludes "달걀").
  const excludedSet = ingredientSet(app.settings.excluded);
  const excludedAllergens = uniqueIngredients([
    ...(recipe.allergens || []).filter((name) => app.settings.excluded.includes(name)),
    ...[...recipe.ingredients, ...recipe.seasonings]
      .filter((item) => excludedSet.has(item.name))
      .map((item) => item.name),
  ]);
  const missingItems = [
    ...recipe.ingredients.filter((item) => recipe.missing.includes(item.name)),
    ...recipe.seasonings.filter((item) => recipe.missingSeasonings?.includes(item.name)),
  ];
  const cookTime = Math.max(0, recipe.time - (recipe.prepTime || 0));
  const startCooking = () => {
    setStep(0);
    setPhase('cooking');
    setCooking(true);
  };
  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
      <View style={{ flex: 1, gap: 4 }}>
        <Text accessibilityRole="header" style={ui.title}>
          {recipe.name}
        </Text>
        {!!recipe.subtitle && <Text style={[ui.muted, { fontSize: 15 }]}>{recipe.subtitle}</Text>}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={saved ? '저장 취소' : '저장'}
        aria-selected={saved}
        onPress={() => app.toggleSaved(original)}
        hitSlop={8}
        style={{
          width: 44,
          height: 44,
          borderRadius: 22,
          borderWidth: 2,
          borderColor: 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: saved ? colors.light : colors.fill,
        }}
      >
        <Ionicons
          name={saved ? 'bookmark' : 'bookmark-outline'}
          size={20}
          color={saved ? colors.green : colors.sub}
        />
      </Pressable>
    </View>
  );

  if (phase === 'log')
    return (
      <Sheet visible title="요리 완성" onClose={onClose} contentKey="log">
        <Finish
          recipe={recipe}
          onDone={(rating, memo, photo) => {
            app.addLog(recipe, rating, memo, servings, photo);
            app.reactGuide({
              mood: 'happy',
              title: '한 끼 완성!',
              message: '마이페이지에 요리 기록을 남겼어요. 냉장고에서 남은 재료도 확인해보세요.',
            });
            onClose();
          }}
        />
      </Sheet>
    );

  if (cooking && current) {
    const last = step === recipe.steps.length - 1;
    return (
      <Sheet
        visible
        title={`${step + 1} / ${recipe.steps.length}단계`}
        onClose={onClose}
        contentKey={`cook-${step}`}
        footer={
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Button large secondary disabled={step === 0} onPress={() => setStep(step - 1)}>
                이전
              </Button>
            </View>
            <View style={{ flex: 2 }}>
              <Button
                large
                onPress={() => {
                  stopTimer();
                  if (last) {
                    // What the dish used leaves the fridge without a question (see takeUsed).
                    const taken = app.takeFromFridge([...recipe.ingredients, ...recipe.seasonings]);
                    if (taken.length) app.setNotice(`냉장고에서 뺐어요: ${taken.join(', ')}`);
                    setPhase('log');
                  } else setStep(step + 1);
                }}
              >
                {last ? '요리 완성' : '다음 단계'}
              </Button>
            </View>
          </View>
        }
      >
        <CookingAwake />
        <View style={ui.row}>
          <Button
            small
            secondary={!voice.enabled}
            icon={voice.enabled ? 'volume-high' : 'volume-mute'}
            onPress={voice.toggle}
          >
            {voice.enabled ? '음성 안내 켜짐' : '음성 안내 켜기'}
          </Button>
          {voice.enabled && (
            <Button small ghost icon="refresh" onPress={voice.repeat}>
              다시 듣기
            </Button>
          )}
        </View>
        <View style={{ height: 4, backgroundColor: colors.line, borderRadius: 4 }}>
          <View
            style={{
              height: 4,
              backgroundColor: colors.green,
              borderRadius: 4,
              width: `${((step + 1) / recipe.steps.length) * 100}%`,
            }}
          />
        </View>
        <View style={ui.card}>
          <Text style={{ fontSize: 14, color: colors.green, fontWeight: '700' }}>
            {step === 0
              ? '첫 단계예요, 천천히 시작해요'
              : last
                ? '마지막 단계예요, 거의 다 왔어요!'
                : `${step + 1}단계 · 잘하고 있어요`}
            {current.passive ? '  ·  ☕ 자리를 비워도 돼요' : ''}
          </Text>
          {/* The monster explains the step itself, through a speech bubble. */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Monster
              size={100}
              replay={step}
              cheer={step}
              talking={voice.enabled ? voice.speaking : stepTalking}
              mood={cookingStepMood({
                minutes: current.minutes,
                remaining,
                running,
                speaking: voice.enabled ? voice.speaking : stepTalking,
              })}
            />
            <View style={{ flex: 1 }}>
              <SpeechBubble title={current.title} tone="tint">
                <Text style={[ui.text, { fontSize: 17, lineHeight: 27 }]}>
                  {instructions[step] || current.text}
                </Text>
                {/* How much of each ingredient this step uses, for the chosen servings. */}
                {stepUses.length > 0 && (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {stepUses.map((item) => (
                      <Text key={item.name} style={stepAmount}>
                        {item.name} {amountText(item, metric)}
                      </Text>
                    ))}
                  </View>
                )}
                <Text style={ui.muted}>{stepMeta(current)}</Text>
                {!!current.tip && (
                  <View style={{ backgroundColor: colors.light, borderRadius: 10, padding: 10 }}>
                    <Text style={[ui.text, { fontSize: 14, lineHeight: 21, color: colors.ink }]}>
                      👀 {current.tip}
                    </Text>
                  </View>
                )}
              </SpeechBubble>
            </View>
          </View>
          <Text style={[ui.muted, { textAlign: 'center' }]}>
            {timeUp
              ? '시간이 됐어요! 익었는지 같이 확인해봐요.'
              : running
                ? '타이머가 돌아가는 동안 옆에서 상태를 같이 봐요.'
                : voice.speaking
                  ? '이번 단계를 읽어드리고 있어요.'
                  : current.minutes > 0
                    ? '준비되면 타이머를 시작해요.'
                    : '시간보다 재료 상태를 보면서 해요. 다 되면 다음 단계를 눌러 주세요.'}
          </Text>
        </View>
        <View style={[ui.card, { alignItems: 'center' }]}>
          {!current.minutes && (
            <View style={{ alignItems: 'center', gap: 8 }}>
              <Text style={ui.muted}>타이머가 필요하면 골라 주세요</Text>
              <View style={ui.row}>
                {[1, 3, 5, 10].map((minutes) => (
                  <Button
                    key={minutes}
                    small
                    secondary={pickedMinutes !== minutes}
                    onPress={() => {
                      stopTimer();
                      setPickedMinutes(minutes);
                    }}
                  >
                    {`${minutes}분`}
                  </Button>
                ))}
              </View>
            </View>
          )}
          {(current.minutes > 0 || pickedMinutes > 0) && (
            <>
              <Text
                accessibilityRole="timer"
                style={{
                  fontSize: 52,
                  fontVariant: ['tabular-nums'],
                  fontWeight: '300',
                  color: colors.ink,
                }}
              >
                {String(Math.floor(remaining / 60)).padStart(2, '0')}:
                {String(remaining % 60).padStart(2, '0')}
              </Text>
              <Button secondary icon={running ? 'pause' : 'play'} onPress={toggleTimer}>
                {running ? '일시 정지' : remaining ? '타이머 시작' : '다시 시작'}
              </Button>
            </>
          )}
          <Text style={[ui.muted, { fontSize: 12, textAlign: 'center' }]}>
            {alertStatus || '조리 중에는 화면이 꺼지지 않도록 유지해요.'}
          </Text>
        </View>
        <Rescue
          key={step}
          recipe={recipe}
          step={step}
          instruction={instructions[step] || current.text}
          apply={(text) => setInstructions((previous) => ({ ...previous, [step]: text }))}
        />
        <Section title={`재료 · ${recipe.servings}인분`}>
          {[...recipe.ingredients, ...recipe.seasonings].map((item, index) => (
            <View key={index} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={ui.text}>{item.name}</Text>
              <Text style={[ui.text, { color: colors.muted }]}>{amountText(item, metric)}</Text>
            </View>
          ))}
        </Section>
        <Button
          ghost
          icon="list"
          onPress={() => {
            stopTimer();
            setCooking(false);
          }}
        >
          레시피 전체 보기
        </Button>
      </Sheet>
    );
  }

  const divider = <View style={{ width: 1, backgroundColor: colors.line, marginVertical: 12 }} />;
  return (
    <Sheet
      visible
      title="레시피"
      onClose={onClose}
      contentKey="detail"
      scrollTarget={scrollTarget}
      footer={
        <Button large icon="restaurant" onPress={startCooking}>
          요리 시작하기
        </Button>
      }
    >
      {recipe.photo && (
        <View style={{ gap: 6 }}>
          <Image
            key={retry}
            source={{ uri: `${assetUrl(recipe.photo.url)}${retry ? `?retry=${retry}` : ''}` }}
            style={{
              width: '100%',
              aspectRatio: 16 / 10,
              // Phones keep 16:10; wider windows stop growing instead of filling half the screen.
              maxHeight: 240,
              borderRadius: 20,
              backgroundColor: colors.fill,
            }}
            resizeMode="cover"
            onError={() => setImageError(true)}
          />
          <View style={[ui.row, { justifyContent: 'space-between', paddingHorizontal: 4 }]}>
            <Text style={[ui.muted, { fontSize: 12 }]}>
              {recipe.video
                ? `영상 썸네일 · ${recipe.video.channel}`
                : recipe.source === 'public'
                  ? '사진·레시피 출처: 식품의약품안전처 조리식품의 레시피 DB'
                  : recipe.photo.generated
                    ? '조리 예시 · AI 생성 이미지'
                    : `조리 예시 · ${recipe.photo.author || ''} · ${recipe.photo.license || ''}`}
            </Text>
            {imageError && (
              <Pressable
                onPress={() => {
                  setImageError(false);
                  setRetry(Date.now());
                }}
              >
                <Text style={{ color: colors.green, fontSize: 12, fontWeight: '700' }}>
                  사진 다시 불러오기
                </Text>
              </Pressable>
            )}
          </View>
        </View>
      )}

      <View style={ui.card}>
        {header}
        <View style={{ flexDirection: 'row', backgroundColor: colors.fill, borderRadius: 16 }}>
          <Stat
            label="조리 시간"
            value={`${recipe.time}분`}
            sub={
              recipe.prepTime
                ? `준비 ${recipe.prepTime} · 조리 ${cookTime}${recipe.restTime ? ` · 대기 ${recipe.restTime}` : ''}`
                : undefined
            }
          />
          {divider}
          <Stat
            label="난이도"
            value={levelLabels[recipe.level]}
            sub={'★'.repeat(recipe.level + 1) + '☆'.repeat(2 - recipe.level)}
          />
          {recipe.nutritionCalculation?.status === 'complete' && !!recipe.calories && (
            <>
              {divider}
              <Stat label="1인분" value={`${recipe.calories}kcal`} sub="재료 합산 추정" />
            </>
          )}
          {!!recipe.cost && (
            <>
              {divider}
              <Stat label="재료비" value={`${recipe.cost.toLocaleString()}원`} sub="1인분 추정" />
            </>
          )}
        </View>
        <View style={[ui.row, { gap: 6 }]}>
          {[
            cuisineOptions.find((c) => c.value === recipe.cuisine)?.label,
            ...(recipe.diet || []).filter(
              (tag) =>
                recipe.nutritionCalculation?.status === 'complete' ||
                !['저칼로리', '고단백'].includes(tag),
            ),
          ]
            .filter(Boolean)
            .map((tag) => (
              <Text key={tag} style={tagStyle}>
                {tag}
              </Text>
            ))}
        </View>
        {recipe.allergens && (
          <View style={{ gap: 4 }}>
            <Text
              style={[
                ui.muted,
                excludedAllergens.length > 0 && { color: colors.danger, fontWeight: '600' },
              ]}
            >
              알레르기 성분 ·{' '}
              {recipe.allergens.length ? recipe.allergens.join(', ') : '표시된 성분 없음'}
              {excludedAllergens.length
                ? `  (내 제외 설정 ${excludedAllergens.join(', ')}와 겹쳐요)`
                : ''}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                onClose();
                app.setTab('kitchen');
              }}
              style={{ alignSelf: 'flex-start' }}
            >
              <Text style={{ color: colors.green, fontSize: 14, fontWeight: '600' }}>
                식단 설정 등록하기 ›
              </Text>
            </Pressable>
          </View>
        )}
        {recipe.costTop && (
          <Text style={ui.muted}>
            {`재료비의 ${recipe.costTop.share}%는 ${recipe.costTop.name}${subjectParticle(recipe.costTop.name)} 차지해요. 집에 있다면 그만큼 아낄 수 있어요.`}
          </Text>
        )}
      </View>

      {/* Summary → nutrition → 재료, then the rest of the recipe. */}
      {original.nutritionCalculation ? (
        <NutritionCard calculation={original.nutritionCalculation} servings={servings} />
      ) : (
        <View style={ui.card}>
          <Text style={ui.label}>재료별 영양 계산</Text>
          <Text style={ui.muted}>
            서버에 연결하면 표준 식품성분과 재료 중량으로 다시 계산해요. 이전 추정값은 표시하지
            않아요.
          </Text>
        </View>
      )}

      <Section
        title="재료"
        detail={`${recipe.swaps.length ? `대체 가능한 재료 ${recipe.swaps.length}가지` : '“필요” 표시는 냉장고에 없는 재료예요'}`}
        onLayout={mark('ingredients')}
      >
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <View
            style={[ui.row, { gap: 4, backgroundColor: colors.fill, borderRadius: 14, padding: 4 }]}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="1인분 줄이기"
              disabled={servings <= 1}
              onPress={() => setServings(servings - 1)}
              style={[stepper, servings <= 1 && { opacity: 0.4 }]}
            >
              <Ionicons name="remove" size={18} color={colors.ink} />
            </Pressable>
            <Text style={[ui.label, { minWidth: 52, textAlign: 'center' }]}>{servings}인분</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="1인분 늘리기"
              disabled={servings >= 12}
              onPress={() => setServings(servings + 1)}
              style={[stepper, servings >= 12 && { opacity: 0.4 }]}
            >
              <Ionicons name="add" size={18} color={colors.ink} />
            </Pressable>
          </View>
          <Choice
            options={[
              { value: 'spoon', label: '큰술' },
              { value: 'ml', label: 'ml' },
            ]}
            value={metric ? 'ml' : 'spoon'}
            onChange={(value) => setMetric(value === 'ml')}
          />
        </View>
        <View>
          {recipe.ingredients.map((item, index) => (
            <IngredientRow
              key={index}
              item={item}
              metric={metric}
              missing={recipe.missing.includes(item.name)}
              swaps={recipe.swaps.filter((s) => s.original === item.name)}
              last={index === recipe.ingredients.length - 1 && !recipe.seasonings.length}
            />
          ))}
          {recipe.seasonings.length > 0 && (
            <Text style={[ui.muted, { paddingTop: 14, fontWeight: '600' }]}>양념</Text>
          )}
          {recipe.seasonings.map((item, index) => (
            <IngredientRow
              key={`s${index}`}
              item={item}
              metric={metric}
              missing={recipe.missingSeasonings?.includes(item.name)}
              swaps={recipe.swaps.filter((s) => s.original === item.name)}
              last={index === recipe.seasonings.length - 1}
            />
          ))}
        </View>
        {metric && (
          <Text style={[ui.muted, { fontSize: 12 }]}>
            1큰술 15ml · 1작은술 5ml · 1컵 200ml 기준
          </Text>
        )}
        {missingItems.length > 0 && <BuyMissing items={missingItems} metric={metric} />}
        {missingItems.length > 0 && (
          <Button
            secondary
            icon="basket"
            onPress={() => {
              app.addShopping(
                missingItems.map((item) => ({
                  name: item.name,
                  amount: amountText(item, false),
                  recipe: recipe.name,
                })),
              );
              app.setNotice('내 냉장고의 장보기 리스트에 담았어요.');
            }}
          >{`없는 재료 ${missingItems.length}개 장보기에 담기`}</Button>
        )}
        {!!recipe.tools?.length && (
          <Text style={ui.muted}>
            필요 도구 ·{' '}
            {recipe.tools
              .filter((t) => t.required)
              .map((t) => t.name)
              .join(', ') || '없음'}
            {recipe.tools.some((t) => !t.required)
              ? `  (있으면 좋아요: ${recipe.tools
                  .filter((t) => !t.required)
                  .map((t) => t.name)
                  .join(', ')})`
              : ''}
          </Text>
        )}
      </Section>

      {recipe.video && (
        <Section
          title="원본 영상"
          detail="이 레시피는 아래 영상을 AI로 분석해 정리했어요. 조회수는 제작자에게 가요."
        >
          <ListRow
            image={recipe.video.thumbnail || recipe.photo?.url}
            title={recipe.video.title}
            caption={`${recipe.video.channel}${recipe.video.views ? ` · 조회수 ${compactCount(recipe.video.views)}회` : ''}${recipe.video.seconds ? ` · ${duration(recipe.video.seconds)}` : ''}`}
            onPress={() => open(recipe.video!.url)}
          />
          <Button secondary icon="logo-youtube" onPress={() => open(recipe.video!.url)}>
            원본 영상 보기
          </Button>
        </Section>
      )}

      <View style={[ui.card, { backgroundColor: colors.light, gap: 8 }]}>
        <Text style={[ui.label, { color: colors.green }]}>한끼 AI의 한마디</Text>
        <Text style={ui.text}>{explanation}</Text>
        {!!recipe.pair && (
          <Text style={[ui.muted, { color: colors.sub }]}>곁들이면 좋아요 · {recipe.pair}</Text>
        )}
        {app.aiEnabled && recipe.source !== 'ai' && !recipe.video && (
          <Button small ghost busy={explaining} onPress={() => void explain()}>
            AI에게 자세히 물어보기
          </Button>
        )}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8 }}
      >
        {jumps.map((item) => (
          <Pressable
            key={item.value}
            accessibilityRole="button"
            accessibilityLabel={`${item.label} 섹션으로 이동`}
            onPress={() => {
              const y = offsets.current[item.value];
              if (y !== undefined) setScrollTarget({ y });
            }}
            style={{
              paddingHorizontal: 16,
              paddingVertical: 9,
              borderRadius: 18,
              backgroundColor: colors.surface,
            }}
          >
            <Text style={{ fontSize: 14, fontWeight: '600', color: colors.sub }}>{item.label}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <Section
        title="조리 과정"
        detail={`${recipe.steps.length}단계 · 약 ${recipe.time}분`}
        onLayout={mark('steps')}
      >
        <View>
          {recipe.steps.map((item, index) => (
            <View key={index} style={{ flexDirection: 'row', gap: 14, paddingVertical: 12 }}>
              <View
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 14,
                  backgroundColor: colors.green,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ fontSize: 14, fontWeight: '800', color: 'white' }}>{index + 1}</Text>
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={[ui.label, { fontSize: 16 }]}>{item.title}</Text>
                <Text style={ui.text}>{item.text}</Text>
                <Text style={ui.muted}>
                  {stepMeta(item)}
                  {item.passive ? '  ·  ☕ 자리를 비워도 돼요' : ''}
                </Text>
                {!!item.tip && <Text style={[ui.muted, { fontSize: 13 }]}>👀 {item.tip}</Text>}
              </View>
            </View>
          ))}
        </View>
        {!!recipe.tips && (
          <View style={{ backgroundColor: colors.fill, borderRadius: 14, padding: 16, gap: 6 }}>
            <Text style={ui.label}>💡 요리 포인트</Text>
            <Text style={ui.text}>{recipe.tips}</Text>
          </View>
        )}
        <Text style={[ui.muted, { fontSize: 12 }]}>
          팬 크기와 인분에 따라 나누어 조리하고 실제 익힘 상태를 확인해주세요.
        </Text>
      </Section>

      {!recipe.video && (
        <Section
          title="영상으로 보기"
          detail="같은 요리를 만드는 제작자들의 영상이에요."
          onLayout={mark('video')}
        >
          <Button
            secondary
            icon="logo-youtube"
            onPress={() => open(videoSearchUrl(recipe.name))}
          >{`유튜브에서 '${recipe.name}' 찾기`}</Button>
        </Section>
      )}

      {onOpenRecipe && <RelatedRecipes recipe={original} onOpen={onOpenRecipe} />}

      <Section title="후기" onLayout={mark('reviews')}>
        <Reviews recipe={recipe} />
      </Section>

      <Section title="자주 묻는 질문" onLayout={mark('faq')}>
        <View>
          {recipeFaq(recipe).map((row, index) => (
            <Pressable
              key={row.q}
              accessibilityRole="button"
              aria-expanded={faqOpen === index}
              onPress={() => setFaqOpen(faqOpen === index ? null : index)}
              style={{ paddingVertical: 14, gap: 8 }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={[ui.label, { flex: 1 }]}>{row.q}</Text>
                <Ionicons
                  name={faqOpen === index ? 'chevron-up' : 'chevron-down'}
                  size={18}
                  color={colors.muted}
                />
              </View>
              {faqOpen === index && <Text style={[ui.text, { color: colors.sub }]}>{row.a}</Text>}
            </Pressable>
          ))}
        </View>
      </Section>
      <Report recipe={recipe} />
    </Sheet>
  );
}
const stepper = {
  width: 34,
  height: 34,
  borderRadius: 12,
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
  backgroundColor: colors.surface,
};
