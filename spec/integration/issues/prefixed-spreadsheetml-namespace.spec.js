const {PassThrough} = require('stream');
const JSZip = require('jszip');

const ExcelJS = verquire('exceljs');

// Some OOXML writers (OpenXML SDK, ClosedXML and the generator behind some
// ERP exports) declare the SpreadsheetML namespace on a prefix and use that
// prefix on every element: <x:worksheet>, <x:row>, <x:c>. They also write
// absolute relationship targets such as "/xl/worksheets/sheet1.xml". The
// streaming reader matches unprefixed element names and exact relationship
// targets. With a prefixed workbook.xml the workbook model is never built, so
// reading throws. With an absolute target the sheet name is lost, and the
// rows of a prefixed worksheet are dropped without an error.
//
// Each case below is one combination of the two differences. The control
// case uses the layout the reader already supports and must keep passing.

const MAIN_NAMESPACE =
  'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const RELATIONSHIPS_NAMESPACE =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE_RELATIONSHIPS_NAMESPACE =
  'http://schemas.openxmlformats.org/package/2006/relationships';
const WORKSHEET_RELATIONSHIP_TYPE = `${RELATIONSHIPS_NAMESPACE}/worksheet`;
const SHEET_NAME = 'Data';
const ROWS = [
  ['Code', 'Value'],
  ['R01', 'First'],
  ['R02', 'Second'],
];

/**
 * Returns an element name with the given prefix, or the bare name when there is no prefix.
 * @param {string | undefined} prefix
 * @param {string} localName
 * @returns {string}
 */
function qualifiedName(prefix, localName) {
  return prefix ? `${prefix}:${localName}` : localName;
}

/**
 * Returns the namespace declaration for the element prefix, or the default namespace when there is no prefix.
 * @param {string | undefined} prefix
 * @param {string} namespaceUri
 * @returns {string}
 */
function namespaceDeclaration(prefix, namespaceUri) {
  return prefix
    ? `xmlns:${prefix}="${namespaceUri}"`
    : `xmlns="${namespaceUri}"`;
}

/**
 * Builds the worksheet part with inline strings, one cell per value.
 * @param {string | undefined} prefix
 * @returns {string}
 */
function buildWorksheetXml(prefix) {
  const element = name => qualifiedName(prefix, name);
  const rowsXml = ROWS.map((cells, rowIndex) => {
    const rowNumber = rowIndex + 1;
    const cellsXml = cells
      .map((text, columnIndex) => {
        const reference = `${String.fromCharCode(
          65 + columnIndex
        )}${rowNumber}`;
        return `<${element('c')} r="${reference}" t="inlineStr"><${element(
          'is'
        )}><${element('t')}>${text}</${element('t')}></${element(
          'is'
        )}></${element('c')}>`;
      })
      .join('');
    return `<${element('row')} r="${rowNumber}">${cellsXml}</${element(
      'row'
    )}>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><${element(
    'worksheet'
  )} ${namespaceDeclaration(
    prefix,
    MAIN_NAMESPACE
  )} xmlns:r="${RELATIONSHIPS_NAMESPACE}"><${element(
    'sheetData'
  )}>${rowsXml}</${element('sheetData')}></${element('worksheet')}>`;
}

/**
 * Builds the workbook part that names the single sheet and points at it by relationship id.
 * @param {string | undefined} prefix
 * @returns {string}
 */
function buildWorkbookXml(prefix) {
  const element = name => qualifiedName(prefix, name);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><${element(
    'workbook'
  )} ${namespaceDeclaration(
    prefix,
    MAIN_NAMESPACE
  )} xmlns:r="${RELATIONSHIPS_NAMESPACE}"><${element('sheets')}><${element(
    'sheet'
  )} name="${SHEET_NAME}" sheetId="1" r:id="rId1"/></${element(
    'sheets'
  )}></${element('workbook')}>`;
}

/**
 * Builds the workbook relationships, with the sheet target written either relative to xl/ or absolute.
 * @param {boolean} hasAbsoluteTarget
 * @returns {string}
 */
function buildWorkbookRelationshipsXml(hasAbsoluteTarget) {
  const target = hasAbsoluteTarget
    ? '/xl/worksheets/sheet1.xml'
    : 'worksheets/sheet1.xml';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${PACKAGE_RELATIONSHIPS_NAMESPACE}"><Relationship Id="rId1" Type="${WORKSHEET_RELATIONSHIP_TYPE}" Target="${target}"/></Relationships>`;
}

/**
 * Packs the workbook parts into an .xlsx buffer.
 * @param {{prefix: string | undefined, hasAbsoluteTarget: boolean}} options
 * @returns {Promise<Buffer>}
 */
async function buildWorkbookBuffer(options) {
  const zip = new JSZip();
  zip.file('xl/workbook.xml', buildWorkbookXml(options.prefix));
  zip.file(
    'xl/_rels/workbook.xml.rels',
    buildWorkbookRelationshipsXml(options.hasAbsoluteTarget)
  );
  zip.file('xl/worksheets/sheet1.xml', buildWorksheetXml(options.prefix));
  return zip.generateAsync({type: 'nodebuffer'});
}

/**
 * Streams the buffer through the workbook reader and collects each sheet name with its row values.
 * @param {Buffer} buffer
 * @returns {Promise<{name: string, rows: unknown[][]}[]>}
 */
async function readSheets(buffer) {
  const stream = new PassThrough();
  stream.end(buffer);
  const reader = new ExcelJS.stream.xlsx.WorkbookReader(stream, {
    sharedStrings: 'cache',
    hyperlinks: 'ignore',
    styles: 'ignore',
    worksheets: 'emit',
  });
  const sheets = [];
  // eslint-disable-next-line no-await-in-loop
  for await (const worksheet of reader) {
    const rows = [];
    // eslint-disable-next-line no-await-in-loop
    for await (const row of worksheet) {
      rows.push(row.values.slice(1));
    }
    sheets.push({name: worksheet.name, rows});
  }
  return sheets;
}

describe('github issues: streaming reader and namespace-prefixed SpreadsheetML', () => {
  const cases = [
    {
      description: 'control: unprefixed elements and relative sheet target',
      prefix: undefined,
      hasAbsoluteTarget: false,
    },
    {
      description: 'prefixed elements with relative sheet target',
      prefix: 'x',
      hasAbsoluteTarget: false,
    },
    {
      description: 'unprefixed elements with absolute sheet target',
      prefix: undefined,
      hasAbsoluteTarget: true,
    },
    {
      description:
        'prefixed elements with absolute sheet target (OneStop-style export)',
      prefix: 'x',
      hasAbsoluteTarget: true,
    },
  ];

  cases.forEach(({description, prefix, hasAbsoluteTarget}) => {
    it(`streams the rows and the sheet name: ${description}`, async function() {
      this.timeout(30000);

      const buffer = await buildWorkbookBuffer({prefix, hasAbsoluteTarget});
      const actualSheets = await readSheets(buffer);

      expect(actualSheets).to.deep.equal([{name: SHEET_NAME, rows: ROWS}]);
    });
  });

  it('loads the same prefixed file with Workbook.xlsx.load', async function() {
    this.timeout(30000);

    const buffer = await buildWorkbookBuffer({
      prefix: 'x',
      hasAbsoluteTarget: true,
    });
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);

    const actualSheets = workbook.worksheets.map(worksheet => ({
      name: worksheet.name,
      rows: worksheet
        .getSheetValues()
        .slice(1)
        .map(values => values.slice(1)),
    }));
    expect(actualSheets).to.deep.equal([{name: SHEET_NAME, rows: ROWS}]);
  });
});
