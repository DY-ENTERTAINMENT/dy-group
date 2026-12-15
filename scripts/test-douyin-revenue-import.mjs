import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import ts from 'typescript';
import XLSX from 'xlsx';

// Match the project's bundler resolution for the two extensionless imports.
const require = createRequire(import.meta.url);
function loadSource(name) {
  const file = resolve(import.meta.dirname, '../src/services', name + '.ts');
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const module = { exports: {} };
  const load = specifier => specifier.startsWith('./') ? loadSource(specifier.slice(2)) : require(specifier);
  new Function('require', 'module', 'exports', outputText)(load, module, module.exports);
  return module.exports;
}

const { parseRevenueImportWorkbook } = loadSource('revenue-import-excel');
const { splitImportBatches } = loadSource('revenue-import-batch');
const parse = bytes => parseRevenueImportWorkbook(Uint8Array.from(bytes).buffer, 'douyin', '2026-12-01', '2026-12-05').rows;
const header = ['主播ID', '主播昵称', '抖音号', '总音浪'];
const sheet = XLSX.utils.aoa_to_sheet([
  header,
  [12345678901, '示例', '示例账号', 0],
  [22345678901, '示例', '示例账号', 0],
  [1234567890123456, '示例', '示例账号', 0],
  ['1.23E+10', '示例', '示例账号', 0],
  ['0012345678901', '示例', '示例账号', 0],
  [32345678901, '示例', '示例账号', 0],
]);
sheet.A3.z = '000000000000';
sheet.A7.z = '0.00E+00';
const workbook = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(workbook, sheet, 'data');
const fixtures = parse(XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }));
assert.deepEqual(fixtures.map(row => !!row.issue), [false, true, true, true, false, true]);
assert.equal(fixtures[0].amount, '0');
assert.equal(fixtures[4].uid, '0012345678901');

const largeCsv = [header, ...Array.from({ length: 1002 }, (_, i) =>
  [String(10000000000 + (i === 1001 ? 0 : i)), '示例', '示例账号', '0'])].map(row => row.join(',')).join('\n');
const rows = parse(Buffer.from(largeCsv));
assert.equal(rows.filter(row => row.issue === '文件内 UID 重复').length, 2);
assert.deepEqual(splitImportBatches(rows.filter(row => !row.issue)).map(batch => batch.length), [500, 500]);
console.log('UID precision, UTF-8 CSV, zero amounts and cross-batch duplicates: PASS');

if (process.argv[2] && process.argv[3]) {
  const csv = parse(readFileSync(process.argv[2]));
  const excel = parse(readFileSync(process.argv[3]));
  assert.equal(csv.length, 179);
  assert.equal(csv.filter(row => Number(row.amount) === 0).length, 130);
  assert.equal(csv.filter(row => Number(row.amount) > 0).length, 49);
  assert.equal(csv.filter(row => row.issue).length, 0);
  assert.equal(excel.length, 130);
  assert.equal(excel.filter(row => row.issue).length, 0);
  const byUid = new Map(csv.map(row => [row.uid, row]));
  assert(excel.every(row => byUid.get(row.uid)?.amount === row.amount));
  console.log('Original CSV: 179 rows, 130 zero, 49 nonzero, 0 format errors. Excel: 130 rows, 0 format errors.');
}
