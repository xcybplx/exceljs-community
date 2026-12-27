# Changes from upstream exceljs 4.4.0

Every change to library behaviour is recorded here, with the upstream issue or
pull request that reported or diagnosed it. Fixes are implemented independently;
this file exists so credit for the diagnosis is not lost, and so the reasoning
behind each change can be found later.

## Unreleased

### Fixed

#### Namespace-prefixed SpreadsheetML streamed as empty or threw

Some writers declare the SpreadsheetML namespace on a prefix and use it on every
element: `<x:worksheet>`, `<x:row>`, `<x:c>`. Several ERP and reporting exports
write files like this, and so do the OpenXML SDK and ClosedXML. No upstream issue
or pull request matched it when this entry was written. It was found while importing
a real export, so there is no earlier report to credit.

The readers matched unprefixed element names and exact relationship targets. With a
prefixed `workbook.xml` the workbook model was never built, so reading threw, both
in `WorkbookReader` and in `Workbook.xlsx.load`. With an absolute target such as
`/xl/worksheets/sheet1.xml` the sheet name was lost. With a prefixed worksheet the rows were dropped, and the
read finished with zero rows and no error.

`lib/utils/parse-sax.js` now renames elements in the SpreadsheetML namespace to
their local name. It resolves each prefix from the `xmlns:*` declarations seen so
far in the same part. Other namespaces keep their names: the docProps xforms match
`dc:` and `cp:` by prefix. Attributes keep theirs too. saxes stays out of namespace
mode, because that turns attribute values into objects. Renamed tags are copies,
because saxes reuses the open tag object to match the closing tag.
`lib/stream/xlsx/workbook-reader.js` matches a relationship target with or without a
leading `/` or `xl/`.

`spec/integration/issues/prefixed-spreadsheetml-namespace.spec.js` covers prefixed
and unprefixed elements against relative and absolute targets, through the streaming
reader, plus one `Workbook.xlsx.load` case. Four cases fail before this change. The
unprefixed, relative case is the control.

#### Absolute targets for tables and notes threw on load

Found while reviewing the change above. `Workbook.xlsx.load` indexes tables, comments
and VML drawings by the relative target Excel writes, such as `../tables/table1.xml`.
A worksheet relationship with the equivalent `/xl/tables/table1.xml` missed the lookup,
and reading threw `Cannot read properties of undefined`. The target is now converted to
the relative form first, in `lib/xlsx/xform/sheet/worksheet-xform.js`.

`spec/integration/issues/absolute-worksheet-relationship-targets.spec.js` covers a table
and a note.

#### `Column.values` was typed as a single value

@vz-tl reported it in
[#11](https://github.com/xcybplx/exceljs-community/issues/11) and traced it to
[exceljs/exceljs#2571](https://github.com/exceljs/exceljs/pull/2571), which
upstream merged after 4.4.0 and this fork inherited. The getter in
`lib/doc/column.js` always returns an array and the setter calls `forEach` on
what it is given, so a single value was never right in either direction. The
4.4.0 declaration, `ReadonlyArray<CellValue>`, is restored. It accepts both
mutable and readonly arrays on assignment.

## 5.3.0

### Added

#### The streaming writer gave a producer no signal to wait

@SwenHoffmann reported it in
[#7](https://github.com/xcybplx/exceljs-community/issues/7), with a
reproduction and an implementation sketch drawn from a `WorkbookWriter`
subclass in their application. Upstream has had the memory side
of the problem open since 2019 as
[exceljs/exceljs#734](https://github.com/exceljs/exceljs/issues/734).

Each worksheet wrote into a `StreamBuf`, whose `write()` always returns `true`
and which pushed its batches into the archiver without waiting, so `row.commit()`
could not slow down even in principle. Each ZIP entry is now an `EntryStream`
(`lib/stream/xlsx/entry-stream.js`), a `PassThrough` that keeps the 64 KB
batching and honours backpressure. `row.commitAsync()` waits for `drain` on the
entry the archiver is reading; a later entry is not read until those before it
end, so waiting on it would never finish, and it resolves at once instead.

The writer also gained one place where the export stops: the caller's
`AbortSignal`, a zip error, or the destination failing or closing early. A
consequence worth knowing: an error on the destination used to surface as an
unhandled `error` event that took the process down; it now rejects
`workbook.commit()` instead.

## 5.2.3

### Fixed

#### U+FFFE and U+FFFF made the written XML malformed

@dennev reported and fixed it in
[#5](https://github.com/xcybplx/exceljs-community/pull/5), after reporting the
same defect upstream as
[exceljs/exceljs#3112](https://github.com/exceljs/exceljs/issues/3112) with the
fix in [exceljs/exceljs#3113](https://github.com/exceljs/exceljs/pull/3113).

`xmlEncode` in `lib/utils/utils.js` already dropped the C0 control characters
and DEL that XML 1.0 forbids; the two noncharacters at the top of the Basic
Multilingual Plane were missing from that list. They can also arrive without the
caller's help, because reading decodes `_xFFFF_` in a shared string to U+FFFF.
Lone surrogates were checked as well and need no handling: Node's UTF-8
encoder turns them into U+FFFD before the XML reaches the archive.

#### Pivot table names and values were written without XML encoding

Found while reviewing #5, whose description notes that the pivot table xforms
bypass `xmlEncode`. `cache-field.js`, `pivot-cache-records-xform.js` and
`pivot-table-xform.js` build XML from template strings and interpolated header
names and cell values as they were. They now go through `xmlEncode`.

## 5.2.2

### Fixed

#### Notes in a sheet with a table made the file unreadable in Excel

Reported upstream in
[exceljs/exceljs#1369](https://github.com/exceljs/exceljs/issues/1369).
@rheidari diagnosed it there and fixed it in
[exceljs/exceljs#2079](https://github.com/exceljs/exceljs/pull/2079), which has
been open since 2022. @KRKnet ported that fix to this fork in
[#4](https://github.com/xcybplx/exceljs-community/pull/4) and added the
regression test the upstream pull request lacked.

`CT_Worksheet` is a sequence, and `<legacyDrawing>` must come directly after
`<drawing>`, before `<picture>`, `<tableParts>` and `<extLst>`. The writer
appended it after everything else. With notes alone that order was still valid,
because nothing else came after `<drawing>`; a table, a background image or an
extension list made the sheet invalid. The `worksheet-xform.js` change
is the upstream one, unchanged.

The streaming `WorksheetWriter` writes `<picture>` before `<legacyDrawing>` when a
sheet has both a background image and notes. That is the same class of problem
and is left for a separate change.

## 5.2.0

### Added

#### quotePrefix, the attribute that says a cell is text

Asked for by an application exporting supplier and contractor names from an
external system into twelve XLSX reports, where the name is whatever the source
system holds.

A value beginning with `=`, `+`, `-`, `@`, a tab or a carriage return is the
classic formula injection vector. This library was never the weak point: a
string goes out as `t="s"`, not as a formula, so the `.xlsx` itself is inert.
The distinction is carried by the cell type alone, though, and the cell type is
the first thing lost when a sheet is saved as CSV or re-exported by another
tool. What survives that trip is `quotePrefix`, the OOXML flag Excel writes for
itself when you type a leading apostrophe.

Neither this fork nor upstream could set it. It is not a cell property but an
attribute on the cell's entry in `cellXfs`, inside `styles.xml`, so nothing in
the public API reached it. The alternative everyone ends up with is prefixing
the value with `'`, which is not the same thing: it changes the value the
consumer reads back, and the apostrophe is visible in some readers.

It is implemented where the rest of the style model lives, which makes most of
the work disappear. `StyleXform` renders and parses the attribute;
`StylesXform.addStyleModel` and `getStyleModel` carry it in both directions. The
style cache keys on the rendered XML of the `<xf>` element, so deduplication and
the read-write round trip both fall out of that, with no separate bookkeeping to
get wrong. `Cell`, `Row` and `Column` expose it the way they expose `protection`,
including inheritance from a row or column, and `Column.isDefault` counts it, so
a column carrying nothing but the flag is still written out.

`<dxf>` does not take the attribute in the OOXML schema, so conditional
formatting styles do not gain it.

## 5.1.0

### Fixed

#### index.d.ts promised three exports the runtime never had

Found by an application migrating a production frontend from `exceljs@4.4.0`,
not by anything here.

The CommonJS entry has nine keys. `index.d.ts` declared twelve names as values:
`Anchor`, `config` and `PaperSize` on top of them. So `import {Anchor}` passed
type-checking and arrived `undefined`, and `ExcelJS.config.setValue('promise',
…)` , which `docs/api.md` still gave as a worked example, had been `undefined`
since upstream moved to native promises in 4.0 and left its own documentation
behind.

This is the 4.6.0 mismatch running the other way. Then the types declared named
exports the package did not deliver; here the types declare values the runtime
does not have. Both times the two halves were individually defensible and no
test could see between them, because `spec/typescript/exceljs.spec.ts` imports
by path, which skips the `exports` map, as its own comment says, and touches
only `Workbook` and `ValueType`, both of which exist.

`Anchor` becomes an interface. It is not something a consumer constructs; the
library hands it out through `ImageRange`. The declared constructor was wrong
anyway: `lib/doc/anchor.js` takes `(worksheet, address, offset)`, not a model
object. Nothing that worked can break, because nothing that called `new
Anchor()` ever worked.

`config` is deleted, along with the `Config` section of `docs/api.md` and of the
Chinese translation. Documenting a function that does not exist is worse than
not documenting it.

`PaperSize` goes the other way: the declaration stays and the runtime catches
up. It was an ambient `const enum`, which is not merely absent at runtime; it
is unreadable to any consumer compiling with `isolatedModules`, where the
compiler answers with TS2748 rather than a value. That is every consumer on
esbuild, Vite or Angular. Reproduced on TypeScript 3.9.10 here and on 6.0.3 in
the migrating application, so it is not an artefact of an old compiler. Twelve
values moved into `lib/doc/enums.js`, from where the Node and browser entries
pick them up like every other enum.

The two halves of that last change belong together: `const enum` inlines at the
use site and `declare enum` reads from the module, so demoting the declaration
without adding the runtime would have replaced a compile error with an
undefined.

#### The types were the one artefact nothing checked

`spec/end-to-end/module-exports.spec.js` covered `index.mjs` against the
CommonJS entry from 4.6.0 onwards, and covered `index.d.ts` against nothing. It
now asserts that the names `index.d.ts` declares as values are exactly the keys
of the CommonJS entry, which puts all three artefacts on one list.

The names are classified by the TypeScript compiler (`getExportsOfModule`
filtered on `SymbolFlags.Value`) rather than by a pattern over the file, and
the difference is not cosmetic. `namespace stream` holds classes and is a value;
`namespace config` held a function and was one too; the hundred `interface`
declarations around them are not. A regexp sees three namespaces. The migrating
application's own grep, written to find exactly this, missed `PaperSize` because
`export const enum` puts the words in an order the pattern did not expect.

A `const enum` counts as a value in that check on purpose, so adding one fails
the build rather than shipping another declaration nobody can use.

The check needs the compiler's JavaScript API, and that is not something to
assume stays available: `typescript@7` ships ESM-only with no `main`, so
`require('typescript')` returns `{version, versionMajorMinor}` and nothing else.
The devDependency here is far below that, and the end-to-end job resolves it
from the lockfile, so the check is unaffected, but it says which version
stopped it working rather than failing on `undefined` three lines later. Anyone
carrying `typescript: "^6"` gets 7 from a plain `npm install`, and every tool
that loads the compiler API through `require` stops with it.

What the check does not cover is the browser bundle, which has never carried
`ModelContainer` or `stream`: the streaming reader and writer need Node
streams and a Node zip library. One `index.d.ts` describes both entries, so it
declares them either way. README says so now; a set comparison would be the
wrong instrument, because the two entries are deliberately different.

### Documented

#### Two things that break consumers and cannot be fixed from here

Both surfaced during the same migration.

A test runner that resolves Node conditions (Vitest and Jest do, even with
`environment: 'jsdom'`) takes the `require` entry rather than the `browser`
one, reaches the streaming writer and lands on `archiver@8`, which has been
ESM-only since 5.0.0 and sits inside a CommonJS package. The file dies while
importing, so the runner reports no tests rather than a failure. Aliasing the
package to `dist/exceljs.min.js` is not a workaround but the same file the
bundler would have chosen. `test.server.deps.inline: ['archiver']`, which the
error message recommends, does not help; verified on Vitest 4.1.10.

Angular's `allowedCommonJsDependencies` matches package names, and this package
has a different name from `exceljs`. A stale entry costs nothing visible, as
the build succeeds and CI stays green, while the warning the entry existed to
silence comes back. The list filters diagnostics and touches nothing else, so
the cost is not a slower bundle; it is that a warning someone once chose to
silence is now noise again, and the next CommonJS dependency to arrive does so
unannounced.

## 5.0.0

### Fixed

#### StreamBuf.pipe() never returned its destination

Not an upstream report, but found while upgrading `archiver`, and present in
`exceljs` since the class was written.

`Readable.pipe` returns its destination so callers can chain or wrap the result.
`lib/utils/stream-buf.js` returned nothing. No consumer inside ExcelJS ever used
the return value, so the defect stayed invisible: the streaming writer calls
`this.zip.pipe(this.stream)` and discards it.

`archiver@8` made it visible. Its `normalizeInputSource` wraps every appended
source in a `PassThrough` (`return source.pipe(new PassThrough())`) and the
`undefined` it got back failed the library's own stream check, so every
`append()` of a `StreamBuf` was rejected with "input source must be valid Stream
or Buffer instance". Every streaming write failed.

`pipe()` now returns the destination. The unit test covering it was confirmed
red against the old behaviour before being kept.

### Changed

#### Node 22.12 is the new floor, and archiver 8 is the reason

The declared floor had been `>=8.3.0`, which was never true: `tmp` required
14.14 and `excel.js` threw below 10. Replacing fiction with an accurate number
was overdue on its own; `archiver@8` forced a specific one.

archiver 8 ships as ESM only. The streaming writer is CommonJS and reaches it
through `require(esm)`, a capability Node gained in 22.12 and backported to
20.19. Nothing supported is left below that line: Node 18 went end-of-life in
April 2025, Node 20 in April 2026.

archiver 8 also replaced its callable factory with one class per format, so
`archiver('zip', options)` became `new ZipArchive(options)`. That is confined to
one line of `lib/stream/xlsx/workbook-writer.js`; no ExcelJS API changed.

#### unzipper 0.12 removes the last deprecated transitive dependencies

Upstream [#2715](https://github.com/exceljs/exceljs/issues/2715) is about
`inflight` and `glob@7` sitting in the production tree, a memory leak and a
deprecation rather than a vulnerability, which is why 4.5.0 deferred it.

unzipper 0.12 replaced the unmaintained `fstream` with `fs-extra`, and `fstream`
was the whole chain: `fstream` → `rimraf@2` → `glob@7` → `inflight`. With
`archiver@8` having already dropped its own copy, both are now gone entirely and
the production tree falls from 114 packages to 93.

## 4.6.0

### Added

#### Named exports, and the mismatch that hid the lack of them

`index.d.ts` declared `Workbook` and 105 other named exports; the package
delivered none. The CommonJS entry builds its export object at runtime with
`Object.assign`, so `cjs-module-lexer` (the static analyser Node uses to offer
named exports from CommonJS) found nothing, and an ES module importing the
package received a namespace of `default` and `module.exports` alone.

Every layer was individually defensible and the combination was not: the types
promised, the runtime did not deliver, and no test could see the gap because the
suite loads files by path and never resolves the package by name.

`index.mjs` now states the exports outright. `package.json` gained an `exports`
map so that entry is used for `import` while `require` keeps reaching
`excel.js`, and `index.d.ts` gained the default export it had never declared
plus `ModelContainer`, exported since long before this fork and never described.

Verified against a packed tarball rather than the working tree: the same import
statement type-checks under `module: node16` and runs. Before, those two were
mutually exclusive.

`spec/end-to-end/module-exports.spec.js` covers the four ways in and asserts
that the hand-written list in `index.mjs` matches the CommonJS entry exactly, so
it cannot drift unnoticed.

## 4.5.1

No change to library behaviour. Corrects the description of `exceljs#1328` in
the 4.5.0 notes, and moves the `got` devDependency to 11.8.5, a test-only
dependency that never reaches anyone installing this package.

## 4.5.0

### Fixed

#### Streaming reader dropped archive entries

Caught by the regression test added in
[exceljs#1328](https://github.com/exceljs/exceljs/pull/1328) (merged 2020). That
pull request fixed a different fault and left the test behind; the test then
passed on Linux, which is what upstream CI ran, and failed on macOS and Windows
for the next six years without anyone seeing it.

`WorkbookReader` returned unresolved `{sharedString: N}` references instead of
cell values when a workbook stored its worksheet before `sharedStrings.xml`,
the layout produced by several spreadsheet applications.

Root cause was not in the reader but in `lib/utils/iterate-stream.js`, which
paused the stream around each `yield`. Sources like unzipper's entry stream keep
working while paused and emit `end` once their input is exhausted, so any entry
not yet delivered was dropped silently. The reader's own workaround, writing
the early worksheet to a temp file, was itself the delay that triggered the
loss, so the mechanism meant to fix the ordering caused the bug.

The failure is timing-dependent, which is why it reproduced on macOS and Windows
but not on Linux, where the write usually won the race. A 5 ms delay in the
consumer was enough to reproduce it anywhere.

Fix: do not pause the stream around the yield. Verified with the existing
`spec/integration/issues/issue-1328-xlsx-worksheet-reader-date.spec.js`, red
before and green after. Two further integration failures in the same area
disappeared with it. Peak heap over a 200,000-row read was unchanged
(82 MB before, 80 MB after).

### Changed

#### uuid is no longer a dependency

The library asked `uuid` for one thing: a version 4 value for the `x14Id`
attribute of a conditional formatting extension, requested with no arguments.
That identifier has to be unique inside a workbook; it is not a security token.

`uuid@8` carries GHSA-w5hq-g745-h8pq, which cannot be reached from here, as it
requires a caller-supplied buffer, but it surfaced in every consumer audit.
Upgrading was not available either: from 11.1.1 onwards `uuid` ships ES2021
syntax that the browser build cannot process, and 12.0.0 drops CommonJS.

`lib/utils/uuid.js` now generates the value directly, preferring
`crypto.randomUUID` and otherwise assembling it from 16 random bytes per
RFC 4122. Generated identifiers keep the same shape, so files are unchanged.
`npm audit --omit=dev` is clean and the production dependency count drops from
eight to seven.

### Project

- Renamed the package to `exceljs-community` and pointed repository metadata at
  the new home. Upstream history, MIT licence and original author attribution
  are preserved.
- Split the 205 KB README: the API reference moved to `docs/api.md`, the upstream
  changelog to `docs/history-upstream.md`. The new README covers what the project
  is and what is promised of it.
- `grunt build` now fails when minification fails. `grunt-terser` logged the
  error and carried on, leaving the previous `dist/*.min.js` in place and the
  build green, and `package.json` points browser consumers at that file. The
  gruntfile drives `terser` itself now, on version 5.

## Not planned for 4.5.0

- **`minimatch` (upstream exceljs#3024).** The npm advisory covers
  `minimatch <=3.1.3`; the production dependency tree resolves `3.1.5` and
  `5.1.9`, which are not affected. The report originated from `pnpm audit`,
  which applies a wider range. Nothing to fix in the code.
- **`archiver` 5 → 7 (upstream exceljs#2715).** `inflight@1.0.6` is present in
  the production tree, but npm assigns it no advisory: it is a memory leak and
  a maintenance burden, not a vulnerability. Deferred to 4.6.0, where it will be
  described as such.
