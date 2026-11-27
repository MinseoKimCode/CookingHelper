import type { Detection, Recognition } from './types';

export interface RecognizedIngredient {
  original: string;
  name: string;
  selected: boolean;
  confidence: number;
}
export function recognitionCandidates(result: Recognition): RecognizedIngredient[] {
  const candidates = new Map<string, RecognizedIngredient>();
  for (const detection of result.detections) {
    const previous = candidates.get(detection.name);
    if (!previous || previous.confidence < detection.confidence)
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
