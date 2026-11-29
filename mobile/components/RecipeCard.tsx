import React, { useState } from 'react';
import {
  Image,
  Pressable,
  Text,
  View,
  type ImageStyle,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors, ui } from '../theme';
import { assetUrl } from '../services/api';
import { compactCount } from '../recipeTools';
import { cuisineOptions, missingCount, type Recipe } from '../types';
import { useApp } from '../state/AppProvider';

/** The recipe photo, or its emoji on a tinted tile when there is no photo. */
function Thumb({
  recipe,
  image,
  emojiSize,
  style,
}: {
  recipe: Recipe;
  image?: string;
  emojiSize: number;
  style: StyleProp<ImageStyle>;
}) {
  const [failed, setFailed] = useState(false);
  if (image && !failed)
    return (
      <Image
        source={{ uri: image }}
        style={[{ backgroundColor: recipe.color || colors.fill }, style]}
        resizeMode="cover"
        onError={() => setFailed(true)}
      />
    );
  return (
    <View
      accessible={false}
      style={[
        style as StyleProp<ViewStyle>,
        {
          backgroundColor: recipe.color || colors.fill,
          alignItems: 'center',
          justifyContent: 'center',
        },
      ]}
    >
      <Text style={{ fontSize: emojiSize }}>{recipe.emoji || '🍽️'}</Text>
    </View>
  );
}

/** Photo card for carousels and grids. `list` renders the same recipe as a compact row. */
export function RecipeCard({
  recipe,
  saved,
  onOpen,
  onSave,
  width,
  list = false,
}: {
  recipe: Recipe;
  saved: boolean;
  onOpen: () => void;
  onSave: () => void;
  width?: number;
  list?: boolean;
}) {
  const needed = missingCount(recipe);
  const { views } = useApp();
  const count = views[recipe.id] || recipe.video?.views || 0;
  const meta = [
    recipe.source === 'public' ? '식약처' : '',
    `${recipe.time}분`,
    cuisineOptions.find((c) => c.value === recipe.cuisine)?.label,
    recipe.nutritionCalculation?.status === 'complete' && recipe.calories
      ? `약 ${recipe.calories}kcal`
      : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const status = needed ? `재료 ${needed}개 더 필요` : '지금 바로 만들 수 있어요';
  const image = recipe.photo ? assetUrl(recipe.photo.url) : undefined;
  const save = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${recipe.name} ${saved ? '저장 취소' : '저장'}`}
      aria-selected={saved}
      onPress={onSave}
      hitSlop={10}
      style={{ padding: 6 }}
    >
      <Ionicons
        name={saved ? 'bookmark' : 'bookmark-outline'}
        size={20}
        color={saved ? colors.green : colors.muted}
      />
    </Pressable>
  );
  if (list)
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${recipe.name} 레시피 보기`}
        onPress={onOpen}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 14,
          paddingVertical: 10,
          borderRadius: 12,
          backgroundColor: pressed ? colors.fill : 'transparent',
        })}
      >
        <View>
          <Thumb
            recipe={recipe}
            image={image}
            emojiSize={34}
            style={{ width: 76, height: 76, borderRadius: 14 }}
          />
          {!!recipe.video && (
            <View
              style={{
                position: 'absolute',
                right: 4,
                bottom: 4,
                backgroundColor: 'rgba(0,0,0,.7)',
                borderRadius: 6,
                padding: 2,
              }}
            >
              <Ionicons name="logo-youtube" size={12} color="white" />
            </View>
          )}
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Text style={[ui.label, { fontSize: 16 }]} numberOfLines={1}>
            {recipe.name}
          </Text>
          <Text style={[ui.muted, { fontSize: 13 }]} numberOfLines={1}>
            {meta}
            {count ? ` · 조회 ${compactCount(count)}` : ''}
          </Text>
          <Text
            style={{ fontSize: 13, fontWeight: '600', color: needed ? colors.amber : colors.green }}
            numberOfLines={1}
          >
            {status}
          </Text>
        </View>
        {save}
      </Pressable>
    );
  return (
    <View style={{ width, gap: 8 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${recipe.name} 레시피 보기`}
        onPress={onOpen}
        style={({ pressed }) => ({ gap: 8, opacity: pressed ? 0.85 : 1 })}
      >
        <View
          style={{
            borderRadius: 16,
            overflow: 'hidden',
            backgroundColor: colors.fill,
          }}
        >
          <Thumb
            recipe={recipe}
            image={image}
            emojiSize={56}
            style={{ width: '100%', aspectRatio: 4 / 3 }}
          />
          {!!recipe.video && (
            <View
              style={{
                position: 'absolute',
                left: 8,
                bottom: 8,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                backgroundColor: 'rgba(0,0,0,.65)',
                borderRadius: 8,
                paddingHorizontal: 6,
                paddingVertical: 3,
              }}
            >
              <Ionicons name="logo-youtube" size={12} color="white" />
              <Text style={{ color: 'white', fontSize: 11, fontWeight: '600' }} numberOfLines={1}>
                {recipe.video.channel}
              </Text>
            </View>
          )}
        </View>
        <View style={{ gap: 2, paddingHorizontal: 2 }}>
          <Text style={[ui.label, { fontSize: 15 }]} numberOfLines={1}>
            {recipe.name}
          </Text>
          <Text style={[ui.muted, { fontSize: 13 }]} numberOfLines={1}>
            {meta}
          </Text>
          <Text
            style={{ fontSize: 13, fontWeight: '600', color: needed ? colors.amber : colors.green }}
            numberOfLines={1}
          >
            {status}
          </Text>
        </View>
      </Pressable>
      <View
        style={{
          position: 'absolute',
          right: 6,
          top: 6,
          backgroundColor: 'rgba(255,255,255,.9)',
          borderRadius: 16,
        }}
      >
        {save}
      </View>
    </View>
  );
}
