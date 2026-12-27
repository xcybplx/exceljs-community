# Changelog

Releases of `exceljs-community`, which continues `exceljs` from where it stopped
at 4.4.0. Upstream's own history is archived in
[docs/history-upstream.md](docs/history-upstream.md).

This file says what changed. [FORK.md](FORK.md) says why, and credits the people
who reported and diagnosed each problem upstream.

Every release is a drop-in replacement for `exceljs@4.4.0` unless an entry says
otherwise in as many words.

## 5.4.0 - 2026-12-27

Drop-in replacement for `exceljs@4.4.0` and for every 5.x release before it,
with one runtime exception: reading a CSV row larger than about 4 MiB can now fail
unless the limit is raised. See Security below. The declared type of
`Column.values` also changed. See Fixed below.

### Security

- **`fast-csv` 4.3.6 → 5.1.3, for CVE-2026-154347** (#12). Version 4 parsed an
  unfinished row again from its start on every chunk, so a CSV with an unclosed
  quote or no line break cost quadratic CPU time and unbounded memory. The time
  is now linear, and `workbook.csv.read` and `readFile` fail once more than
  8 MiB is held while waiting for a row to end, which leaves room for rows of
  about 4 MiB. `parserOptions.maxBufferedBytes` changes that limit, and `0`
  removes it. The size of the file does not matter. `fast-csv` 6.2.3 has the
  same code but refuses odd-numbered Node releases, which this package allows.
- **The browser bundles are built with `pbkdf2` 3.1.7**, which fixes
  GHSA-477h-4r7f-fvrx, and with browserify 17. They are also slightly smaller.

### Changed

- **CSV output no longer quotes a field only because it contains `|`.**
  `fast-csv` 4 did so by mistake. The parsed value is the same.
- `workbook.csv.readFile` closes the file when reading fails.
- Releases are published from GitHub Actions with a provenance statement, which
  links the npm package to the commit and workflow that built it.

### Fixed

- **Files whose SpreadsheetML elements carry a namespace prefix now stream
  correctly.** A file written as `<x:row>`, `<x:worksheet>` and so on was read
  with zero rows and no error, or threw when `workbook.xml` was prefixed. A sheet
  target such as `/xl/worksheets/sheet1.xml` also lost the sheet name. `Workbook.xlsx.load`
  threw on a prefixed `workbook.xml`. Elements in the SpreadsheetML namespace are
  now read as unprefixed, and both target forms resolve, in `WorkbookReader` and
  in `Workbook.xlsx.load`.
- **`Workbook.xlsx.load` no longer throws on absolute targets for tables and
  notes.** A worksheet that pointed at `/xl/tables/table1.xml` or
  `/xl/comments1.xml` instead of the `../` form failed to load.
- **`Column.values` is typed as an array again.** Every release so far declared
  it as a single `CellValue`, so `column.values = [1, 2, 3]` did not compile
  even though it works. It is `ReadonlyArray<CellValue>`, as in
  `exceljs@4.4.0`. Reported in
  [#11](https://github.com/xcybplx/exceljs-community/issues/11).

## 5.3.0 - 2026-12-06

Drop-in replacement for `exceljs@4.4.0` and for every 5.x release before it.
Nothing existing changed; one method and one option were added.

### Added

- **The streaming `WorkbookWriter` can tell a producer to wait.**
  `row.commit()` never waited, so writing to a slow destination buffered the
  whole sheet in memory. `await row.commitAsync()` commits the row the same way
  and resolves once the writer can take more data, so memory stays bounded
  however slow the destination is. Each ZIP entry is now a real stream that
  honours backpressure, in place of a buffer that grew without limit.
- **The export can be cancelled, and stops on failure.** A `signal` option
  takes an `AbortSignal`. When it fires, when the destination fails or closes
  before the workbook is complete, or when the ZIP fails, a pending
  `commitAsync()` and `workbook.commit()` reject with the reason, and every
  later commit throws it. See
  [docs/api.md](docs/api.md#backpressure-and-cancellation). Reported in
  [#7](https://github.com/xcybplx/exceljs-community/issues/7).

## 5.2.3 - 2026-11-16

Drop-in replacement for `exceljs@4.4.0` and for every 5.x release before it.
No API changed.

### Fixed

- **Text containing U+FFFE or U+FFFF no longer makes the written file
  unreadable.** XML 1.0 allows neither character, but they were written
  unchanged, so this library failed to load its own file with
  `disallowed character` and LibreOffice showed the cell as empty. They are now
  removed on writing, the same way the control characters XML forbids already
  were. This covers every string written through the shared XML encoder (cell
  values, sheet names, notes, document properties and so on), with `Workbook`
  and with the streaming `WorkbookWriter`.
- **A pivot table whose header names or values contain `&`, `<` or `"` no
  longer comes out corrupt.** The pivot table parts were built from templates
  that inserted those strings without encoding them, so a single `&` made
  `pivotCacheDefinition1.xml` and `pivotTable1.xml` malformed XML. They are now
  encoded.

## 5.2.2 - 2026-11-10

Drop-in replacement for `exceljs@4.4.0` and for every 5.x release before it.
No API changed.

### Fixed

- **A worksheet with both a table and a note no longer comes out corrupt.**
  Excel reported "We found a problem with some content" and repaired the sheet
  down to nothing. The writer put `<legacyDrawing>`, the anchor for the VML
  shapes behind notes, after `<tableParts>` and `<extLst>`, but the worksheet
  schema is a sequence that wants it directly after `<drawing>`. It is now
  written in that position. Only the order of elements in the written XML
  changed; reading was not affected. The streaming `WorksheetWriter` cannot
  write tables and is unchanged.

## 5.2.1 - 2026-10-19

Drop-in replacement for `exceljs@4.4.0` and for every 5.x release before it.
No API changed.

### Fixed

- **The browser bundles no longer contain a direct `eval`.** It came from
  `vm-browserify`, which browserify bundled because `asn1.js` (reached through
  `crypto-browserify`) asks for `vm` to give one constructor a name, inside a
  `try/catch` with its own fallback. This library never reaches those ASN.1
  paths. Bundlers such as rolldown warned about it on every consumer build
  ("Use of direct eval function is strongly discouraged"), and security
  scanners flagged it. `vm` is now left out of the bundle, so `asn1.js` takes
  its fallback, and both minified bundles are about 1.7 KB smaller.
- **Patched the production dependency tree for `brace-expansion`.** `archiver`
  reaches it through `readdir-glob` and `minimatch`; the lockfile now resolves
  `brace-expansion@5.0.12`, which includes the fixes for GHSA-q2hr-2g5m-vwhr,
  GHSA-qhr7-859c-m2p7 and GHSA-6j4f-fj2g-mc7p. The declared ranges already
  allowed it, so installs that resolve fresh were not affected.

### Project

- CI now runs `spec/dist` after building the bundles, and it fails if any of
  them contains a direct `eval`.

## 5.2.0 - 2026-09-17

Drop-in replacement for `exceljs@4.4.0` and for every 5.x release before it.
Nothing existing changed; one property was added.

### Added

- **`quotePrefix` marks a cell as text.** Setting `cell.quotePrefix = true`
  (or `quotePrefix` in a style object, or on a row or column) writes the OOXML
  `quotePrefix="1"` attribute on the cell's `cellXfs` entry. Excel then never
  reads the value as a formula, and shows nothing extra: unlike prefixing the
  value with `'` yourself, neither the stored value nor the display changes.
  The flag is read back from a file, so a read-write round trip preserves it,
  and styles carrying it deduplicate the same way every other style does.

  This exists for exported text you did not write yourself. A value beginning
  with `=`, `+`, `-`, `@`, a tab or a carriage return is the classic formula
  injection vector. This library already wrote such a value as a string rather
  than a formula, so the `.xlsx` was never the problem; the distinction was lost
  once a sheet reached CSV or another tool's re-export, and `quotePrefix` is
  what carries it across.

  There was no way to reach the attribute from the API before, in this fork or
  upstream. See [docs/api.md](docs/api.md#quote-prefix).

## 5.1.1 - 2026-08-16

Security-only release. This remains a drop-in replacement for `exceljs@4.4.0`
and 5.1.0.

### Fixed

- **Patched the development dependency tree for `braces`.** The build tooling
  now resolves `braces@3.0.3`, which includes the fix for GHSA-grv7-fg5c-xmjg.

### Project

- Removed the duplicate asset-size workflow after its third-party action stopped
  running on the supported GitHub Actions runtime. The maintained test workflow
  continues to build the browser bundle and enforce its size budget.

## 5.1.0 - 2026-08-12

Drop-in replacement for `exceljs@4.4.0` and for 5.0.0. The three names below were
already in `index.d.ts`; what changes is whether they survive to runtime.

### Added

- **`PaperSize` is now a real export.** It was an ambient `const enum`, which
  TypeScript erases, so it existed only inside a compilation, and not even
  there for anyone building with `isolatedModules`, where reading it is an
  error (TS2748). That covers esbuild, Vite and Angular. The values now live in
  `lib/doc/enums.js` and reach both the Node and browser entries the same way
  every other enum does, so `PaperSize.A4` works wherever `ValueType.Number`
  does.

  If you compile without `isolatedModules`, note that the value is no longer
  inlined at the use site; it is read from the module at runtime.

### Fixed

- **`Anchor` is declared as an interface, not a class.** The package has never
  exported it as a value, so `new Anchor(...)` type-checked and then threw. The
  constructor signature was wrong as well. The type is unchanged for the only
  thing anyone does with it: reading `image.range.tl` and `.br`.

- **`config` is gone from `index.d.ts`.** Upstream removed promise dependency
  injection when it moved to native promises and left the declaration and the
  documentation behind. `ExcelJS.config.setValue('promise', …)` has been
  `undefined` since 4.0. The `Config` section of `docs/api.md` and its Chinese
  translation went with it.

### Project

- `spec/end-to-end/module-exports.spec.js` now holds `index.d.ts` to the same
  standard as `index.mjs`: the names it declares as values must be exactly the
  keys of the CommonJS entry. The classification comes from the TypeScript
  compiler rather than a pattern over the file, because the difference between
  a namespace of interfaces and a namespace of functions is not visible in the
  text.

- README documents three things that bite consumers and cannot be fixed from
  here: test runners that resolve Node conditions and so miss the browser
  bundle, Angular's `allowedCommonJsDependencies` still naming `exceljs`, and
  the fact that `ModelContainer` and `stream` do not exist in the browser
  bundle although `index.d.ts` declares them. All three came out of a
  production migration off `exceljs@4.4.0`.

## 5.0.0 - 2026-08-10

**This release requires Node 22.12 or newer.** That is the whole of the breaking
change: no API was added, removed or altered, and if you are on a supported Node
this remains a drop-in replacement for `exceljs@4.4.0`. The major number is here
because raising a floor excludes people, and that deserves to be visible in the
version rather than buried in a note.

### Removed

- **Support for Node below 22.12.** The previous floor, `>=8.3.0`, was fiction:
  the dependency tree already needed 14.14 through `tmp`, and `excel.js` threw on
  anything below 10.

  The real number now comes from `archiver@8`, which is ESM-only. The streaming
  writer is CommonJS and reaches it through `require(esm)`, which Node gained in
  22.12 and backported to 20.19. Node 18 reached end-of-life in April 2025 and
  Node 20 in April 2026, so CI now tests 22 and 24 rather than 18, 20, 22 and 24.

### Changed

- **`archiver` 5.3.2 → 8.0.0.** Besides going ESM-only, archiver replaced its
  callable `archiver('zip', options)` factory with one exported class per format,
  so the writer constructs a `ZipArchive` directly. Every other call into it,
  `append`, `file`, `pipe`, `finalize`, is unchanged, and so is every ExcelJS
  API built on top of it.

- **`unzipper` 0.10.14 → 0.12.5.** Swaps the unmaintained `fstream` for
  `fs-extra` and `big-integer` for `node-int64`. The reader still calls
  `unzip.Parse({forceStream: true})` exactly as before.

  This removes the last `glob@7` and `inflight` from the production tree, the
  deprecation upstream #2715 is about. `npm ls inflight glob --omit=dev` now
  returns empty, and the production tree falls from 114 packages to 93.

- **`saxes` 5.0.1 → 6.0.0.** saxes 6's only breaking change is dropping Node 10;
  the parser API is untouched. It is one of the few production dependencies that
  reaches the browser bundle, so it was measured: 30 bytes raw, 6 gzip.

- **`tmp` and `chai-xml` ranges** raised to what the tree already resolved.

### Fixed

- **`StreamBuf.pipe()` did not return its destination**, breaking a contract
  `Readable.pipe` has always had. Nothing depended on the return value until
  `archiver@8` began routing appended sources through
  `source.pipe(new PassThrough())`, received `undefined`, and correctly refused
  the entry as not a stream. A unit test now covers it.

### Notes

- **`fast-csv` stays on 4 and `readable-stream` stays on 3.** Both are held back
  by browserify, and `CONTRIBUTING.md` records why in detail. In short:
  `@fast-csv/format` 5 uses class fields, which browserify's acorn 7 cannot
  parse and no newer browserify fixes; and `readable-stream` 4 strands the
  `overrides` that make `browserify-sign` and `hash-base` share our copy, which
  measured 294,072 bytes gzip against 263,892. Both unblock by replacing the
  bundler.

- The browser bundle is 263,892 bytes gzip, against 263,898 in 4.6.1 and 256,110
  for `exceljs@4.4.0`.

## 4.6.1 - 2026-08-09

Not a security release. No API changes: the browser bundle gets smaller, the
build becomes reproducible, and one thing this fork had been shipping without
saying so is written down.

### Fixed

- **The browser bundle was 19 KB gzip heavier than `exceljs@4.4.0`**, even
  though this fork had *removed* a dependency in 4.5.0.

  `browserify-sign` and `hash-base` both published releases that moved their
  own `readable-stream` dependency from `^3` back to `^2`: `browserify-sign`
  in 4.2.3, `hash-base` in 3.1.1. On the 3.x line they deduplicated against the
  `readable-stream` this package already depends on. On 2.x they each pull a
  private copy, so the bundle carried four complete implementations of Node's
  streams instead of two: about 103 KB of source.

  An `overrides` block pins both to their last release on the 3.x line.
  `browserify-sign@4.2.2` is also the release that fixed GHSA-x9w5-v3q2-3rhw,
  so the pin gives up no security fix, and it resolves the same
  `elliptic@6.6.1` that the newer releases do.

  `dist/exceljs.min.js` goes from 275,420 to 263,898 bytes gzip.
  `exceljs@4.4.0`, for reference, is 256,110.

### Changed

- **`package-lock.json` is now committed and CI installs with `npm ci`.**

  It had been suppressed twice over, both inherited from upstream: `.npmrc`
  carried `package-lock=false`, and `.gitignore` listed the file. Because
  `dist/` is generated at publish time and has never been in the repository,
  the browser bundle was resolved from caret ranges on whatever day the release
  happened: two releases built from identical source could ship different
  bundles, which is exactly how the regression above arrived unnoticed.

  npm does not publish lockfiles, so nothing changes for anyone installing this
  package.

### Added

- **A size budget for the browser bundles**, enforced in CI by
  `npm run test:size`. A bundle that grows passes every functional test in this
  repository; this is the only check that would have caught the regression
  above.

### Disclosed

- **This package contains pivot table support that `exceljs@4.4.0` never
  shipped.** No code changed in this release; what changed is that it is now
  stated.

  The fork's base is upstream's `master`, not the `4.4.0` tag. That brings six
  files (`lib/doc/pivot-table.js`, `lib/xlsx/xform/book/workbook-pivot-cache-xform.js`
  and four under `lib/xlsx/xform/pivot-table/`) which are wired into `Workbook`.
  This is upstream's own code, merged after 4.4.0 and never released, so it has
  been through no upstream release and no upstream issue cycle.

  The 4.4.0 public API is unchanged and every existing call still behaves the
  same way, so "drop-in replacement" holds. Two consequences are worth knowing
  anyway: `Workbook#toJSON()` now emits a `pivotTables` key that 4.4.0 did not,
  which matters if you round-trip the model through JSON; and this code is the
  bulk of the browser bundle's remaining 7.8 KB gzip difference from 4.4.0.

## 4.6.0 - 2026-08-09

### Added

- **Named imports.** `import {Workbook, ValueType} from 'exceljs-community'`
  now works, in Node and in every bundler, alongside the default import and
  `require`.

  It did not before, and the way it failed was the problem. `index.d.ts` has
  always declared `Workbook` and 105 other named exports, so TypeScript accepted
  the import. The package delivered none of them: the CommonJS entry assembles
  its exports at runtime with `Object.assign`, which Node's static analyser
  cannot read, so `await import('exceljs-community')` yielded a namespace of
  exactly `default` and `module.exports`. Type-checking passed, the build
  produced `undefined`, and nothing in between said a word.

  The fix is an ES module entry that states its exports rather than leaving them
  to be inferred, reached through a new `exports` map. `index.d.ts` also gains
  the default export it never declared, and `ModelContainer`, which the package
  has always exported and the declarations never mentioned.

### Compatibility

An `exports` map restricts a package to the paths it lists, so the documented
ways in were mapped deliberately and each has a test: `require` and `import` of
the package, deep paths under `lib/` with and without the `.js` extension, and
`dist/es5`, which `docs/api.md` documents for older Node versions.

If you reach for a path inside this package that is not covered, that is a bug
here, please report it.

`index.ts` is gone from the package. It re-exported the ES5 build for a
TypeScript entry point that nothing resolved to: types come from `index.d.ts`
and code from the entries above, so it shipped in every tarball unused.

### Internal

- The lint backlog is cleared: 0 errors, from 35 before the repository was
  tidied. Mostly module paths that named a `.js` extension the resolver adds
  anyway, or omitted a `.json` one it does not.

## 4.5.1 - 2026-08-09

**Not a security release, and nothing in the library changed.** This exists to
correct the 4.5.0 notes, which ship inside the package.

### Documentation

- Corrected what `exceljs#1328` is. The 4.5.0 entry called it a report that had
  been open since 2020. It is a pull request, merged in 2020, which fixed a
  different fault and left behind the regression test that catches this one.
  That test passed on Linux (the platform upstream CI ran) and failed on macOS
  and Windows for six years without being seen.

### Internal

- `got`, used by a single end-to-end test, moved from 9 to 11.8.5, clearing
  [GHSA-pfrx-2q88-qq97](https://github.com/advisories/GHSA-pfrx-2q88-qq97). It
  is a devDependency: nothing that depends on this package installs it, and no
  published code changes because of it. Calling this a security fix for users
  would be untrue. It also retired a workaround the test had carried since got 9.

## 4.5.0 - 2026-08-09

The first release under the new name. The API, the module shape and the
supported Node versions are unchanged from `exceljs@4.4.0`; switching should be
a matter of changing the dependency name.

### Fixed

- **The streaming reader no longer drops entries from the archive.**
  `WorkbookReader` returned unresolved `{sharedString: N}` references instead of
  cell values when a workbook stored its worksheet before `sharedStrings.xml`,
  a layout several spreadsheet applications produce. Affects any code reading
  through `ExcelJS.stream.xlsx.WorkbookReader`.

  The cause was not in the reader but in the stream iterator, which paused the
  stream around each `yield`. Sources that keep working while paused emitted
  `end` regardless, and whatever had not been delivered was lost silently. The
  failure was timing-dependent, which is why it appeared on macOS and Windows
  far more often than on Linux.

  The regression test that catches it has been in the repository since 2020,
  added by [exceljs#1328](https://github.com/exceljs/exceljs/pull/1328). It
  passed on Linux, which is what upstream CI ran, and had been failing on macOS
  and Windows ever since. Two further reader failures in the same area turned
  out to share this cause and are fixed with it.

### Changed

- **Renamed to `exceljs-community`.** The upstream git history, the MIT licence
  and the original author's attribution are preserved. Repository metadata,
  issue tracker and homepage point at the new home.

- **`uuid` is no longer a dependency.** The library asked it for one thing, a
  version 4 value for a conditional formatting attribute, which it now
  generates itself, preferring `crypto.randomUUID`. Generated values keep the
  same shape, so written files are unchanged. `npm audit --omit=dev` is clean
  and the production dependency count drops from eight to seven.

### Documentation

- The 205 KB README was split: the API reference now lives in
  [docs/api.md](docs/api.md) and the upstream changelog in
  [docs/history-upstream.md](docs/history-upstream.md). The README covers what
  this project is and what is promised of it, including the maintenance
  commitment.

- Added [SECURITY.md](SECURITY.md) with a private reporting route, and
  [CONTRIBUTING.md](CONTRIBUTING.md).

### Internal

- `grunt build` now fails when minification fails. It used to log the error,
  exit 0 and leave the previous `dist/*.min.js` in place, and `package.json`
  points browser consumers at that file, so a stale bundle could have been
  published without anyone noticing.

- Continuous integration runs on Node 18, 20, 22 and 24 across Linux, macOS and
  Windows. The `exceljs#1328` failure only ever reproduced off Linux, so the
  matrix keeps all three.
