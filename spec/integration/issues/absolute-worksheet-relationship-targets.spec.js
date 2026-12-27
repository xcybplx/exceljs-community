const JSZip = require('jszip');

const ExcelJS = verquire('exceljs');

// The OpenXML SDK and other writers use absolute relationship targets, such as
// "/xl/tables/table1.xml", where Excel writes "../tables/table1.xml". Loading
// a worksheet with a table or a note written that way threw.

async function withAbsoluteTargets(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const relsPath = 'xl/worksheets/_rels/sheet1.xml.rels';
  const rels = await zip.file(relsPath).async('string');
  expect(rels).to.contain('Target="../');
  zip.file(relsPath, rels.replace(/Target="\.\.\//g, 'Target="/xl/'));
  return zip.generateAsync({type: 'nodebuffer'});
}

async function roundTrip(workbook) {
  const buffer = await withAbsoluteTargets(await workbook.xlsx.writeBuffer());
  const loaded = new ExcelJS.Workbook();
  await loaded.xlsx.load(buffer);
  return loaded.getWorksheet('Data');
}

describe('github issues: absolute worksheet relationship targets', () => {
  it('loads a table', async () => {
    const workbook = new ExcelJS.Workbook();
    workbook.addWorksheet('Data').addTable({
      name: 'Prices',
      ref: 'A1',
      headerRow: true,
      columns: [{name: 'Code'}, {name: 'Price'}],
      rows: [['R01', 10]],
    });

    const worksheet = await roundTrip(workbook);

    expect(worksheet.getTable('Prices').table.tableRef).to.equal('A1:B2');
    expect(worksheet.getCell('B2').value).to.equal(10);
  });

  it('loads a note with its VML settings', async () => {
    const workbook = new ExcelJS.Workbook();
    const cell = workbook.addWorksheet('Data').getCell('A1');
    cell.value = 'R01';
    // A note with a single unstyled text is read back as a plain string,
    // which would drop the settings this test looks at.
    cell.note = {
      texts: [{font: {bold: true}, text: 'Check this'}],
      margins: {insetmode: 'custom', inset: [0.25, 0.25, 0.35, 0.35]},
      editAs: 'twoCells',
    };

    const {note} = (await roundTrip(workbook)).getCell('A1');

    expect(note.texts[0].text).to.equal('Check this');
    expect(note.margins.inset).to.deep.equal([0.25, 0.25, 0.35, 0.35]);
  });
});
