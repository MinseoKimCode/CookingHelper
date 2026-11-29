import type { Detection, Recognition } from './types';

export interface RecognizedIngredient {
  original: string;
  name: string;
  selected: boolean;
  /** null for OpenAI fallback results, which have no boxes or scores. */
  confidence: number | null;
}
export function recognitionCandidates(
  result: Pick<Recognition, 'detections'> & Partial<Pick<Recognition, 'ingredients'>>,
): RecognizedIngredient[] {
  if (!result.detections.length)
    return [...new Set(result.ingredients || [])].map((name) => ({
      original: name,
      name,
      selected: true,
      confidence: null,
    }));
  const candidates = new Map<string, RecognizedIngredient>();
  for (const detection of result.detections) {
    const previous = candidates.get(detection.name);
    if (!previous || (previous.confidence ?? 0) < detection.confidence)
      candidates.set(detection.name, {
        original: detection.name,
        name: detection.name,
        selected: true,
        confidence: detection.confidence,
      });
  }
  return [...candidates.values()];
}
export function selectedIngredientNames(candidates: RecognizedIngredient[], manual: string[]) {
  return [
    ...new Set(
      [
        ...candidates.filter((item) => item.selected).map((item) => item.name.trim()),
        ...manual,
      ].filter(Boolean),
    ),
  ];
}
export function detectionFrame([x1, y1, x2, y2]: Detection['box']) {
  return {
    left: `${x1 * 100}%` as const,
    top: `${y1 * 100}%` as const,
    width: `${(x2 - x1) * 100}%` as const,
    height: `${(y2 - y1) * 100}%` as const,
  };
}
