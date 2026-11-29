import React, { useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { RecipeCard } from './RecipeCard';
import { Section } from './ui';
import { api } from '../services/api';
import { useApp } from '../state/AppProvider';
import { personalize } from '../recipeTools';
import { dietKey, type Recipe } from '../types';

/**
 * "Other dishes with this ingredient": a free catalog search (no AI call) for the
 * recipe's main ingredient. Hidden when nothing else uses it.
 */
export function RelatedRecipes({
  recipe,
  onOpen,
}: {
  recipe: Recipe;
  onOpen: (recipe: Recipe) => void;
}) {
  const app = useApp();
  const main = recipe.ingredients.find((item) => item.name !== '물')?.name || '';
  const [rows, setRows] = useState<Recipe[]>([]);
  useEffect(() => {
    setRows([]);
    if (!main) return;
    const controller = new AbortController();
    api
      .catalog({ q: main, size: 7 }, controller.signal)
      .then((result) =>
        setRows(
          result.recipes
            .map((row) => row.recipe)
            .filter((other) => other.id !== recipe.id && other.name !== recipe.name)
            .slice(0, 6),
        ),
      )
      .catch(() => undefined);
    return () => controller.abort();
  }, [recipe.id, main, dietKey(app.settings)]);
  if (!rows.length) return null;
  return (
    <Section title={`${main} 들어간 다른 요리`} detail="같은 재료로 다음 끼니도 정해보세요">
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 12 }}
      >
        {rows.map((other) => (
          <RecipeCard
            key={other.id}
            width={180}
            recipe={other}
            saved={app.saved.some((r) => r.id === other.id)}
            onSave={() => app.toggleSaved(other)}
            onOpen={() => onOpen(personalize(other, app.settings.ingredients, app.settings.pantry))}
          />
        ))}
      </ScrollView>
    </Section>
  );
}
