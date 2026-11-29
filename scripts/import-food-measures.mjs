// Build household-to-g estimates only from explicit g(unit) pairs in the official recipe source.
import { readFile, writeFile } from 'node:fs/promises';
import { parseIngredients, SOURCE } from './import-cookrcp.mjs';
const rows = JSON.parse(await readFile(process.argv[2], 'utf8')).COOKRCP01.row;
const groups = new Map();
for (const row of rows)
  for (const item of parseIngredients(row.RCP_PARTS_DTLS)) {
    const measure = item.referenceMeasure;
    if (
      !measure ||
      !['개', '알', '장', '쪽', '대', '컵', '큰술', '작은술', '모', 'ml'].includes(measure.unit)
    )
      continue;
    const name = item.nutritionName || item.name;
    const key = name.replace(/\s/g, '') + '|' + measure.unit;
    const values = groups.get(key) || [];
    values.push({ grams: measure.grams / measure.amount, recipe: row.RCP_NM, id: row.RCP_SEQ });
    groups.set(key, values);
  }
const measures = {};
for (const [key, values] of groups) {
  values.sort((a, b) => a.grams - b.grams);
  const min = values[0].grams,
    max = values.at(-1).grams;
  if (min <= 0 || max / min > 2) continue; // conflicting sizes are not a reliable default.
  const mid = Math.floor(values.length / 2);
  const grams =
    values.length % 2 ? values[mid].grams : (values[mid - 1].grams + values[mid].grams) / 2;
  measures[key] = {
    grams: Math.round(grams * 1000) / 1000,
    min,
    max,
    samples: values.length,
    references: values.slice(0, 5),
  };
}
await writeFile(
  'src/main/resources/food-measures.json',
  JSON.stringify({ source: SOURCE, measures }) + '\n',
);
console.log(`Imported ${Object.keys(measures).length} explicit household/g reference estimates`);
