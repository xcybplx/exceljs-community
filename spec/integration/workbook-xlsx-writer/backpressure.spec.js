const {randomBytes} = require('crypto');
const {Writable, PassThrough} = require('stream');

const ExcelJS = verquire('exceljs');

// A destination that holds its first write open until release() is called.
function blockedDestination() {
  const destination = {chunks: []};
  destination.blocked = new Promise(resolve => {
    destination.stream = new Writable({
      highWaterMark: 1,
      write(chunk, encoding, callback) {
        destination.chunks.push(chunk);
        if (destination.release) {
          callback();
        } else {
          destination.release = callback;
          resolve();
        }
      },
    });
  });
  return destination;
}

function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function rejection(promise) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected the promise to reject');
}

const ROW = 'x'.repeat(100);

describe('WorkbookWriter backpressure (#7)', () => {
  it('stops a producer awaiting commitAsync while the destination is blocked', async () => {
    const destination = blockedDestination();
    const writer = new ExcelJS.stream.xlsx.WorkbookWriter({
      stream: destination.stream,
      zip: {highWaterMark: 16384},
    });
    const sheet = writer.addWorksheet('Rows');
    await destination.blocked;

    const total = 20000;
    let produced = 0;
    const producer = (async () => {
      for (let i = 0; i < total; i++) {
        produced++;
        // random text, as compressible rows would pile up in the zip's buffers
        await sheet.addRow([i, randomBytes(80).toString('hex')]).commitAsync(); // eslint-disable-line no-await-in-loop
      }
    })();
    await wait(100);
    const whileBlocked = produced;
    expect(whileBlocked).to.be.below(total / 4);

    destination.release();
    await producer;
    await writer.commit();

    const workbook = await new ExcelJS.Workbook().xlsx.load(
      Buffer.concat(destination.chunks)
    );
    const worksheet = workbook.getWorksheet('Rows');
    expect(worksheet.rowCount).to.equal(total);
    expect(worksheet.getRow(total).getCell(1).value).to.equal(total - 1);
  });

  it('does not wait on a worksheet the zip has not reached', async () => {
    const destination = new PassThrough();
    const chunks = [];
    destination.on('data', chunk => chunks.push(chunk));
    const writer = new ExcelJS.stream.xlsx.WorkbookWriter({
      stream: destination,
    });
    const first = writer.addWorksheet('First');
    const second = writer.addWorksheet('Second');

    for (let i = 0; i < 3000; i++) {
      await first.addRow([i, ROW]).commitAsync(); // eslint-disable-line no-await-in-loop
      await second.addRow([i, ROW]).commitAsync(); // eslint-disable-line no-await-in-loop
    }
    await writer.commit();

    const workbook = await new ExcelJS.Workbook().xlsx.load(
      Buffer.concat(chunks)
    );
    expect(workbook.getWorksheet('First').rowCount).to.equal(3000);
    expect(workbook.getWorksheet('Second').rowCount).to.equal(3000);
  });

  describe('aborts', () => {
    async function blockedProducer(options) {
      const destination = blockedDestination();
      const writer = new ExcelJS.stream.xlsx.WorkbookWriter({
        stream: destination.stream,
        zip: {highWaterMark: 16384},
        ...options,
      });
      const sheet = writer.addWorksheet('Rows');
      await destination.blocked;
      const producer = (async () => {
        for (let i = 0; ; i++) {
          await sheet.addRow([i, ROW]).commitAsync(); // eslint-disable-line no-await-in-loop
        }
      })();
      await wait(50);
      return {destination, writer, sheet, producer};
    }

    it('when the signal fires', async () => {
      const controller = new AbortController();
      const {writer, sheet, producer} = await blockedProducer({
        signal: controller.signal,
      });
      const reason = new Error('cancelled');
      controller.abort(reason);

      expect(await rejection(producer)).to.equal(reason);
      expect(await rejection(writer.commit())).to.equal(reason);
      expect(() => sheet.addRow([1]).commit()).to.throw('cancelled');
      expect(() => sheet.commit()).to.throw('cancelled');
    });

    it('when the signal has already fired', async () => {
      const reason = new Error('too late');
      const writer = new ExcelJS.stream.xlsx.WorkbookWriter({
        stream: new PassThrough(),
        signal: AbortSignal.abort(reason),
      });
      const sheet = writer.addWorksheet('Rows');

      expect(await rejection(sheet.addRow([1]).commitAsync())).to.equal(reason);
      expect(await rejection(writer.commit())).to.equal(reason);
    });

    it('when the destination fails', async () => {
      const {destination, writer, producer} = await blockedProducer();
      const error = new Error('disk full');
      destination.stream.destroy(error);

      expect(await rejection(producer)).to.equal(error);
      expect(await rejection(writer.commit())).to.equal(error);
    });

    it('when the destination closes early', async () => {
      const {destination, writer, producer} = await blockedProducer();
      destination.stream.destroy();

      expect((await rejection(producer)).code).to.equal(
        'ERR_STREAM_PREMATURE_CLOSE'
      );
      expect((await rejection(writer.commit())).code).to.equal(
        'ERR_STREAM_PREMATURE_CLOSE'
      );
    });
  });
});
