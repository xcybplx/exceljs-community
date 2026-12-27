'use strict';

// Runs spec/browser against the built bundle in a real Chromium.
//
// This replaces grunt-contrib-jasmine, which downloads jasmine-core at run time
// through pacote and so kept an old puppeteer and a vulnerable node-tar in the
// development tree, with no release of its own that drops them.
//
// Set PUPPETEER_EXECUTABLE_PATH to use a browser that is already installed.

const fs = require('fs');
const path = require('path');
// eslint-disable-next-line import/no-extraneous-dependencies
const puppeteer = require('puppeteer');

const BUNDLE = path.resolve('dist/exceljs.js');
const SPEC = path.resolve('build/web/exceljs.spec.js');
const TIMEOUT = 60000;

/* eslint-disable no-console */
/* global window, jasmineRequire */
function setUpJasmine() {
  const jasmine = jasmineRequire.core(jasmineRequire);
  const env = jasmine.getEnv();
  Object.assign(window, {jasmine}, jasmineRequire.interface(jasmine, env));

  const specs = [];
  window.jasmineResult = new Promise(resolve => {
    env.addReporter({
      specDone: ({fullName, status, failedExpectations}) =>
        specs.push({fullName, status, failures: failedExpectations.map(f => f.message)}),
      jasmineDone: ({overallStatus, failedExpectations}) =>
        resolve({specs, overallStatus, failures: failedExpectations.map(f => f.message)}),
    });
  });
}

async function run() {
  const missing = [BUNDLE, SPEC].filter(file => !fs.existsSync(file));
  if (missing.length) {
    throw new Error(`Missing ${missing.join(', ')} -- run \`npm run build\` first`);
  }

  const browser = await puppeteer.launch({args: ['--no-sandbox']});
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(TIMEOUT);
    page.on('console', message => console.log(`[browser] ${message.text()}`));
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(String(error)));

    await page.addScriptTag({path: require.resolve('jasmine-core/lib/jasmine-core/jasmine.js')});
    await page.evaluate(setUpJasmine);
    await page.addScriptTag({path: BUNDLE});
    await page.addScriptTag({path: SPEC});

    let timer;
    const timeout = new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error(`No result after ${TIMEOUT} ms`)), TIMEOUT);
    });
    const finished = page.evaluate(() => {
      window.jasmine.getEnv().execute();
      return window.jasmineResult;
    });
    const result = await Promise.race([finished, timeout]).finally(() => clearTimeout(timer));

    result.specs.forEach(spec => {
      console.log(`${spec.status.padEnd(8)}${spec.fullName}`);
      spec.failures.forEach(failure => console.log(`        ${failure}`));
    });
    [...result.failures, ...pageErrors].forEach(failure => console.log(failure));
    console.log(`${result.specs.length} specs, ${result.overallStatus}`);

    // jasmine reports "incomplete" rather than "passed" when no spec was found.
    return result.overallStatus === 'passed' && pageErrors.length === 0;
  } finally {
    await browser.close();
  }
}

run().then(
  passed => {
    process.exitCode = passed ? 0 : 1;
  },
  error => {
    console.error(error);
    process.exitCode = 1;
  }
);
