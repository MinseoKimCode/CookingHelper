// Convert the official KFCT 10.4 Excel workbook to a compact, attributed 100g ingredient DB.
// Usage: node scripts/import-food-composition.mjs path/to/official.xlsx
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import { parseStringPromise } from 'xml2js';

// Read named members from a standard XLSX ZIP; never extract paths onto disk.
function unzip(bytes) {
  let end = bytes.length - 22;
  while (end >= Math.max(0, bytes.length - 65557) && bytes.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0 || bytes.readUInt32LE(end) !== 0x06054b50) throw new Error('Invalid XLSX ZIP');
  let at = bytes.readUInt32LE(end + 16);
  const files = new Map();
  for (let i = 0; i < bytes.readUInt16LE(end + 10); i++) {
    if (bytes.readUInt32LE(at) !== 0x02014b50) throw new Error('Invalid ZIP directory');
    const method = bytes.readUInt16LE(at + 10),
      size = bytes.readUInt32LE(at + 20);
    const nameLength = bytes.readUInt16LE(at + 28),
      extra = bytes.readUInt16LE(at + 30),
      comment = bytes.readUInt16LE(at + 32);
    const name = bytes.subarray(at + 46, at + 46 + nameLength).toString('utf8');
    const local = bytes.readUInt32LE(at + 42);
    const start = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
    files.set(name, () => {
      const data = bytes.subarray(start, start + size);
      if (method !== 0 && method !== 8) throw new Error('Unsupported compression');
      return (method === 8 ? inflateRawSync(data) : data).toString('utf8');
    });
    at += 46 + nameLength + extra + comment;
  }
  return files;
}
const bytes = await readFile(process.argv[2]);
const files = unzip(bytes);
const text = (value) => (typeof value === 'string' ? value : value?._ || '');
const shared = (await parseStringPromise(files.get('xl/sharedStrings.xml')())).sst.si.map((item) =>
  item.t ? text(item.t[0]) : (item.r || []).map((run) => text(run.t?.[0])).join(''),
);
async function rows(path) {
  const sheet = await parseStringPromise(files.get(path)());
  return sheet.worksheet.sheetData[0].row.map((row) =>
    Object.fromEntries(
      (row.c || []).map((cell) => [
        cell.$.r.replace(/\d/g, ''),
        cell.$.t === 's' ? shared[Number(cell.v?.[0])] : cell.v?.[0],
      ]),
    ),
  );
}
const descriptions = new Map(
  (await rows('xl/worksheets/sheet9.xml')).slice(1).map((row) => [row.A, row]),
);
const source = {
  name: '농촌진흥청 국가표준식품성분 DB 10.4 (2026)',
  url: 'https://www.nics.go.kr/food/kfi/fct/fctIntro/openApiLink',
  license: '공공누리 제1유형',
  basisGrams: 100,
  sha256: createHash('sha256').update(bytes).digest('hex'),
};
const data = await rows('xl/worksheets/sheet6.xml');
if (!String(data[0].D).includes('100g') || data[2].F !== 'kcal' || data[2].AA !== 'mg')
  throw new Error('Source units/layout changed');
const number = (value) =>
  value !== undefined &&
  String(value).trim() !== '' &&
  Number.isFinite(Number(value)) &&
  Number(value) >= 0
    ? Number(Number(value).toFixed(6))
    : null;
const foods = data
  .slice(3)
  .map((row) => ({
    code: descriptions.get(row.A)?.B,
    name: row.D,
    reference: row.E,
    calories: number(row.F),
    carbs: number(row.K),
    protein: number(row.H),
    fat: number(row.I),
    sodium: number(row.AA),
  }))
  .filter((row) => row.code && row.name);
await writeFile(
  'src/main/resources/food-composition.json',
  JSON.stringify({ source, foods }) + '\n',
);
console.log(
  `Imported ${foods.length} foods, kcal/g/mg per edible 100g; source SHA-256 ${source.sha256}`,
);
