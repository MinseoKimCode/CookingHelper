import type { Ingredient, Settings, Stock } from './types.ts';
import { sameIngredient } from './ingredientNames.ts';

export function deduct(current: Settings, used: Record<string, number>) {
  const stock = current.stock || [];
  const consumed = stock.filter((item) => Object.hasOwn(used, item.name) && used[item.name]! > 0);
  if (!consumed.length || consumed.some((item) => used[item.name]! > item.quantity)) return current;
  const next = stock.map((item) =>
    consumed.includes(item)
      ? { ...item, quantity: Number((item.quantity - used[item.name]!).toFixed(3)) }
      : item,
  );
  return {
    ...current,
    stock: next.filter((item) => item.quantity > 0),
    undoStock: consumed,
    ingredients: current.ingredients.filter(
      (name) => !next.some((item) => item.name === name && item.quantity === 0),
    ),
  };
}
export function restore(current: Settings) {
  const previous = current.undoStock;
  if (!previous?.length) return current;
  return {
    ...current,
    stock: [
      ...(current.stock || []).filter((item) => !previous.some((old) => old.name === item.name)),
      ...previous,
    ],
    ingredients: [...new Set([...current.ingredients, ...previous.map((item) => item.name)])],
    undoStock: undefined,
  };
}

/**
 * What finishing a dish takes out of the fridge, without asking. A fridge item the recipe uses
 * loses the recipe's amount when its quantity is tracked in the same unit, and leaves the fridge
 * when that runs out. An item with no quantity recorded leaves the fridge: the dish used it and
 * there is no amount to keep. A tracked item in another unit (2개 vs 200g) is left as it is,
 * because how much is left cannot be told. Seasonings live in the pantry and are never touched.
 */
export function takeUsed(current: Settings, used: Ingredient[]) {
  const stock = current.stock || [];
  const gone = new Set<string>();
  const nextStock: Stock[] = [...stock];
  const summary: string[] = [];
  for (const name of current.ingredients) {
    const rows = used.filter((item) => sameIngredient(item.name, name));
    if (!rows.length) continue;
    const at = nextStock.findIndex((item) => item.name === name);
    const tracked = at >= 0 ? nextStock[at]! : null;
    if (!tracked) {
      gone.add(name);
      summary.push(name);
      continue;
    }
    const amount = rows.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    if (amount <= 0 || rows.some((item) => item.unit !== tracked.unit)) continue;
    const left = Number((tracked.quantity - amount).toFixed(3));
    summary.push(`${name} ${Number(Math.min(amount, tracked.quantity).toFixed(3))}${tracked.unit}`);
    if (left > 0) nextStock[at] = { ...tracked, quantity: left };
    else {
      nextStock.splice(at, 1);
      gone.add(name);
    }
  }
  if (!summary.length) return { settings: current, summary };
  return {
    settings: {
      ...current,
      ingredients: current.ingredients.filter((name) => !gone.has(name)),
      stock: nextStock.filter((item) => !gone.has(item.name)),
      undoStock: undefined,
    },
    summary,
  };
}
