# Contributing

Bug reports without a fix are welcome. A failing test that demonstrates a problem
is a genuinely useful contribution: it can be picked up by someone else.

## The one firm rule

**Every fix ships with a regression test** that fails before the change and
passes after it. This library writes binary files that other software has to
open; "works on my machine" is not evidence that it does.

## Getting set up

```shell
npm install
npm run build
```

Node 22.12 or newer. The floor is not arbitrary: archiver 8 is ESM-only and the
streaming writer reaches it from CommonJS through `require(esm)`, which Node
gained in 22.12. The build (grunt + browserify + Babel) is known to work on
Node 26.

## Running the tests

Run the suites individually rather than `npm test`, as the combined script stops at
the first failure and tells you nothing about the rest:

```shell
npm run test:unit          # 888 tests
npm run test:integration   # 195 tests
npm run test:end-to-end    # 12 tests
npm run test:typescript    # 3 tests
```

**Everything passes on a clean checkout.** If something fails for you, it is
either your change or your environment. It is not a known defect being lived
with. Earlier versions of this file listed four inherited failures in the
streaming reader and the TypeScript suite; all of them were fixed in 4.5.0 and
the list was stale, not accurate.

Also run `npm run build && npm run test:size` if you touch anything that reaches
the browser bundle. Functional tests pass at any bundle size, so they cannot
catch a size regression; see the section below for which dependencies that
applies to.

Browser tests (`test:jasmine`, `test:browser`) need Chromium via Puppeteer, whose
install script npm 11 does not run by default. They are not required for most
contributions.

## Dependencies that cannot move yet

One production dependency is deliberately held back, by browserify rather than
by anything in this package. Please don't "helpfully" bump it.

**`readable-stream` stays on 3.** This one is not syntax but deduplication. The
`overrides` block pins `browserify-sign` and `hash-base` to their last releases
on the readable-stream 3.x line precisely so they share our copy. Moving our own
dependency to 4 leaves them behind and the bundle then carries three stream
implementations instead of two: measured at 294,072 bytes gzip against 263,892,
which would undo the 4.6.1 reduction and then some. Forcing the whole tree onto
4 with an override is not a way out either -- it removes 76 packages and takes
browserify itself with it, so the build stops running at all.

It unblocks by replacing browserify. Until then the size budget in
`scripts/check-bundle-size.js` is what stops it from landing by accident.

browserify also parses with acorn 7, which understands ES2020 and no more.
Dependencies that ship newer syntax, as `fast-csv` 5 does, work because
`gruntfile.js` has Babel lower that syntax first, whatever `.browserslistrc`
says. If a dependency update fails the build with `Unexpected token`, the
missing transform belongs in `SYNTAX_BEYOND_ES2020` there.

## Pull requests

- Describe what breaks, and how the test demonstrates it.
- Don't change the package version; that happens at release time.
- If you are porting a fix reported elsewhere, say where. Diagnoses get credited.
- All contributions are released under the project's MIT licence.

## Releasing

For maintainers. Once the version bump is on `master` with CI green, publish a
GitHub release with the tag `vX.Y.Z` on that commit.
`.github/workflows/publish.yml` builds the package and publishes it to npm with
provenance. There is no npm token: npmjs.com lists that workflow file as the
package's trusted publisher. A version published by hand has no provenance and
cannot be replaced.
