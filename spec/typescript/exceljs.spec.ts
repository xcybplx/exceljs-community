import 'regenerator-runtime/runtime';

import { expect } from 'chai';
import { PassThrough } from 'stream';
// Resolved the way a consumer resolves it: types through the package's `types`
// entry, runtime through `main`. Importing ../../index instead would have
// pointed at a source file no consumer ever loads.
import ExcelJS, { CellValue, Workbook, ValueType } from '../..';

describe('typescript', () => {
  it('can be imported by name', () => {
    const wb = new Workbook();
    const ws = wb.addWorksheet('blort');
    ws.getCell('A1').value = 7;
    expect(ws.getCell('A1').type).to.equal(ValueType.Number);
    expect(new ExcelJS.Workbook()).to.be.instanceOf(Workbook);
  });

  it('can create and buffer xlsx', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('blort');
    ws.getCell('A1').value = 7;
    const buffer = await wb.xlsx.writeBuffer({
      useStyles: true,
      useSharedStrings: true,
    });

    const wb2 = new ExcelJS.Workbook();
    await wb2.xlsx.load(buffer);
    const ws2 = wb2.getWorksheet('blort');
    expect(ws2.getCell('A1').value).to.equal(7);
  });
  it('can create and stream xlsx', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('blort');
    ws.getCell('A1').value = 7;

    // createInputStream() has thrown a deprecation error since 4.0; read()
    // is its replacement. See UPGRADE-4.0.md.
    const stream = new PassThrough();
    await wb.xlsx.write(stream);
    stream.end();

    const wb2 = new ExcelJS.Workbook();
    await wb2.xlsx.read(stream);
    const ws2 = wb2.getWorksheet('blort');
    expect(ws2.getCell('A1').value).to.equal(7);
  });

  it('types quotePrefix on cell, row, column and style', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('blort');

    ws.getCell('A1').value = '=1+1';
    ws.getCell('A1').quotePrefix = true;
    ws.getRow(2).quotePrefix = true;
    ws.getColumn(3).quotePrefix = true;
    ws.getCell('D1').style = { quotePrefix: true };

    const buffer = await wb.xlsx.writeBuffer({ useStyles: true });
    const wb2 = new ExcelJS.Workbook();
    await wb2.xlsx.load(buffer as Buffer);
    const ws2 = wb2.getWorksheet('blort');
    expect(ws2.getCell('A1').quotePrefix).to.equal(true);
  });

  it('types column values as an array', () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('blort');
    const col = ws.getColumn(2);

    const values: ReadonlyArray<CellValue> = ['name', 7, null, true];
    col.values = values;
    expect(ws.getCell('B1').value).to.equal('name');
    expect(ws.getCell('B2').value).to.equal(7);

    // The getter is indexed by row number, so index 0 is always empty.
    const read: ReadonlyArray<CellValue> = col.values;
    expect(read.length).to.equal(5);
    expect(col.values[2]).to.equal(7);
    expect(col.values.filter(value => value === true)).to.deep.equal([true]);
  });

  it('types commitAsync and the abort signal of the streaming writer', async () => {
    const controller = new AbortController();
    const stream = new PassThrough();
    const chunks: Buffer[] = [];
    stream.on('data', chunk => chunks.push(chunk));
    const wb = new ExcelJS.stream.xlsx.WorkbookWriter({ stream, signal: controller.signal });
    const ws = wb.addWorksheet('blort');
    await ws.addRow([7]).commitAsync();
    await wb.commit();

    const wb2 = new ExcelJS.Workbook();
    await wb2.xlsx.load(Buffer.concat(chunks));
    expect(wb2.getWorksheet('blort').getCell('A1').value).to.equal(7);
  });
});
