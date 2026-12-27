'use strict';

const fs = require('fs');
const {Readable} = require('stream');

const ExcelJS = verquire('exceljs');

const LIMIT = 4 * 1024 * 1024;

// skips date detection, which dominates the time spent on this many cells
const map = value => value;

function* unfinishedQuotedField() {
  yield '"';
  const chunk = 'x'.repeat(64 * 1024);
  for (let i = 0; i < 80; i++) {
    yield chunk;
  }
}

async function readError(promise) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected reading to fail');
}

describe('CSV large input', () => {
  // over the limit in total, with every row far below it
  const ROWS = 5000;
  const text = `${'ż'.repeat(500)},b\n`.repeat(ROWS);

  [
    ['buffer', () => Buffer.from(text)],
    ['string', () => text],
  ].forEach(([name, input]) => {
    it(`reads a file delivered as a single ${name} chunk`, async () => {
      expect(Buffer.byteLength(text)).to.be.above(LIMIT);
      const wb = new ExcelJS.Workbook();
      const ws = await wb.csv.read(Readable.from([input()]), {map});
      expect(ws.rowCount).to.equal(ROWS);
      ws.eachRow(row => {
        expect(row.getCell(1).value).to.equal('ż'.repeat(500));
        expect(row.getCell(2).value).to.equal('b');
      });
    });
  });

  it('rejects a row that never ends instead of buffering it', async () => {
    const wb = new ExcelJS.Workbook();
    const error = await readError(
      wb.csv.read(Readable.from(unfinishedQuotedField()))
    );
    expect(error.message).to.contain('maxBufferedBytes');
  });

  it('lets parserOptions.maxBufferedBytes raise the row limit', async () => {
    const wb = new ExcelJS.Workbook();
    const field = 'x'.repeat(LIMIT + 1);
    const ws = await wb.csv.read(Readable.from([`"${field}",b\n`]), {
      map,
      parserOptions: {maxBufferedBytes: 2 * LIMIT},
    });
    expect(ws.getCell('A1').value).to.have.lengthOf(field.length);
    expect(ws.getCell('B1').value).to.equal('b');
  });

  it('closes the file when reading fails', async () => {
    const filename = './spec/out/unfinished-row.test.csv';
    fs.writeFileSync(filename, 'a,"b"c\n');
    const original = fs.createReadStream;
    let stream;
    fs.createReadStream = (...args) => {
      stream = original.apply(fs, args);
      return stream;
    };
    try {
      await readError(new ExcelJS.Workbook().csv.readFile(filename));
    } finally {
      fs.createReadStream = original;
    }
    if (!stream.closed) {
      await new Promise(resolve => stream.once('close', resolve));
    }
    expect(stream.destroyed).to.equal(true);
  });
});
