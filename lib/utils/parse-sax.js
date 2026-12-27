const {SaxesParser} = require('saxes');
const {PassThrough} = require('readable-stream');
const {bufferToString} = require('./browser-buffer-decode');

const SPREADSHEET_ML_NAMESPACE = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const XMLNS_ATTRIBUTE_PREFIX = 'xmlns:';

/**
 * Some OOXML writers (OpenXML SDK, ClosedXML, ...) prefix every SpreadsheetML element (`x:row`,
 * `x:sheetData`). The readers match unprefixed names, so those elements are renamed to their local
 * name. Elements of other namespaces (docProps `dc:`/`cp:`, which their xforms match by prefix) and
 * attributes (`r:id`) keep the name as written.
 *
 * Prefixes are resolved from the `xmlns:*` declarations seen so far in the same XML part. saxes is
 * not put in namespace mode because it would turn attribute values into objects. Each returned tag
 * is a copy: saxes reuses the open tag object to match closing tags, so renaming it breaks the parser.
 */
function createSpreadsheetNameNormalizer() {
  const namespaceByPrefix = new Map();
  let hasSpreadsheetPrefix = false;
  const unprefixSpreadsheetName = tag => {
    if (!hasSpreadsheetPrefix) {
      return tag;
    }
    const separatorIndex = tag.name.indexOf(':');
    if (separatorIndex === -1) {
      return tag;
    }
    const prefix = tag.name.slice(0, separatorIndex);
    if (namespaceByPrefix.get(prefix) !== SPREADSHEET_ML_NAMESPACE) {
      return tag;
    }
    return {...tag, name: tag.name.slice(separatorIndex + 1)};
  };
  const registerNamespaceDeclarations = tag => {
    // Runs for every element of every part, so it avoids allocating: Object.entries here
    // made parsing measurably slower. saxes creates `attributes` without a prototype.
    // eslint-disable-next-line guard-for-in, no-restricted-syntax
    for (const attributeName in tag.attributes) {
      if (attributeName.startsWith(XMLNS_ATTRIBUTE_PREFIX)) {
        const uri = tag.attributes[attributeName];
        namespaceByPrefix.set(attributeName.slice(XMLNS_ATTRIBUTE_PREFIX.length), uri);
        hasSpreadsheetPrefix = hasSpreadsheetPrefix || uri === SPREADSHEET_ML_NAMESPACE;
      }
    }
  };
  return {
    openTag: tag => {
      registerNamespaceDeclarations(tag);
      return unprefixSpreadsheetName(tag);
    },
    closeTag: unprefixSpreadsheetName,
  };
}

module.exports = async function* (iterable) {
  // TODO: Remove once node v8 is deprecated
  // Detect and upgrade old streams
  if (iterable.pipe && !iterable[Symbol.asyncIterator]) {
    iterable = iterable.pipe(new PassThrough());
  }
  const saxesParser = new SaxesParser();
  const normalizer = createSpreadsheetNameNormalizer();
  let error;
  saxesParser.on('error', err => {
    error = err;
  });
  let events = [];
  saxesParser.on('opentag', value => events.push({eventType: 'opentag', value: normalizer.openTag(value)}));
  saxesParser.on('text', value => events.push({eventType: 'text', value}));
  saxesParser.on('closetag', value => events.push({eventType: 'closetag', value: normalizer.closeTag(value)}));
  for await (const chunk of iterable) {
    saxesParser.write(bufferToString(chunk));
    // saxesParser.write and saxesParser.on() are synchronous,
    // so we can only reach the below line once all events have been emitted
    if (error) throw error;
    // As a performance optimization, we gather all events instead of passing
    // them one by one, which would cause each event to go through the event queue
    yield events;
    events = [];
  }
};
