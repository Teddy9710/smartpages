/*
 * SmartPages browser smoke test.
 *
 * This intentionally uses the Playwright library directly instead of the test
 * runner so it can run against an unpacked MV3 extension with one command.
 * The package is kept optional for normal extension builds; set NODE_PATH to a
 * Playwright installation before running this script.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { unzipSync } = require('fflate');

const fixtureOrigin = 'https://smartpages.test';
const fixtureButton = 'Publish report';
const documentTitle = 'SmartPages smoke guide';
const screenshotMarker = '[截图1]';
const modelMarkdown = `# ${documentTitle}\n\n1. Select **${fixtureButton}**.\n\n${screenshotMarker}`;
const timeout = 15000;

function loadPlaywright() {
  try {
    return require('playwright');
  } catch (error) {
    throw new Error(
      'Playwright is required for browser smoke tests. Install it with "npm install --save-dev playwright" or set NODE_PATH to an existing Playwright installation.',
      { cause: error }
    );
  }
}

async function checkPopupAndSettings(page, extensionOrigin) {
  await page.goto(`${extensionOrigin}/popup/popup.html`);
  await page.locator('#btn-start').waitFor({ state: 'visible' });
  await page.locator('#btn-settings').waitFor({ state: 'visible' });
  assert.equal(await page.locator('#btn-start-gif').count(), 1, 'GIF recorder control is missing from popup.');

  await page.goto(`${extensionOrigin}/settings/settings.html`);
  await page.locator('#api-key').waitFor({ state: 'visible' });
  await page.locator('#btn-test').click();
  await page.locator('#test-result').filter({ hasText: /Please enter an API Key first|请先输入API Key/ }).waitFor({ state: 'visible' });
  await page.locator('#btn-save').click();
  await page.locator('#test-result').filter({ hasText: /^(Please enter an API Key|请输入API Key)$/ }).waitFor({ state: 'visible' });
}

async function checkRecordingAndExport(context, popup, extensionOrigin) {
  const modelRequests = [];
  await context.route(`${fixtureOrigin}/workflow`, route => route.fulfill({
    contentType: 'text/html; charset=utf-8',
    body: `<!doctype html><title>SmartPages recording fixture</title><button type="button">${fixtureButton}</button>`
  }));
  await context.route(`${fixtureOrigin}/v1/chat/completions`, route => {
    modelRequests.push(route.request().postDataJSON());
    return route.fulfill({ json: { choices: [{ message: { content: modelMarkdown } }] } });
  });

  await popup.goto(`${extensionOrigin}/popup/popup.html`);
  await popup.evaluate(baseUrl => chrome.storage.local.set({
    apiKey: 'smoke-test-key',
    baseUrl,
    modelName: 'smoke-test-model',
    apiFormat: 'openai',
    smartDescription: false,
    outputFormat: 'markdown'
  }), `${fixtureOrigin}/v1`);

  const fixture = await context.newPage();
  await fixture.goto(`${fixtureOrigin}/workflow`);
  await fixture.bringToFront();
  // A popup hosted in a Playwright tab cannot grant activeTab or target its
  // underlying page like the toolbar popup. Use the same recording message.
  const started = await popup.evaluate(async url => {
    const [tab] = await chrome.tabs.query({ url });
    return chrome.runtime.sendMessage({ type: 'START_RECORDING', tabId: tab.id });
  }, fixture.url());
  assert.equal(started?.success, true, started?.error || 'Could not start recording.');
  await fixture.getByRole('button', { name: fixtureButton, exact: true }).click();
  const captured = await popup.evaluate(async timeout => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const { session } = await chrome.runtime.sendMessage({ type: 'GET_RECORDING_STATE' });
      if (session?.steps.some(step => step.type === 'click' && step.screenshot)) return true;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    return false;
  }, timeout);
  assert.ok(captured, 'The recorder did not capture the fixture click and screenshot.');

  await popup.locator('#btn-stop').click();
  await popup.locator('#btn-open-editor').waitFor({ state: 'visible' });
  // Opening the side panel must wake the stopped worker and load the recording from disk.
  const devtools = await context.newCDPSession(popup);
  await devtools.send('ServiceWorker.enable');
  await devtools.send('ServiceWorker.stopAllWorkers');
  await devtools.detach();

  const sidePanel = await context.newPage();
  await sidePanel.goto(`${extensionOrigin}/sidepanel/sidepanel.html`);
  await sidePanel.locator('#recorded-steps-list').filter({ hasText: fixtureButton }).waitFor({ state: 'visible' });
  const [markdownDownload] = await Promise.all([
    sidePanel.waitForEvent('download'),
    sidePanel.locator('#btn-generate').click()
  ]);
  await sidePanel.locator('#markdown-preview').getByRole('heading', { name: documentTitle }).waitFor();
  assert.equal(modelRequests.length, 1, 'Generation must send one model request.');
  assert.equal(modelRequests[0].model, 'smoke-test-model');
  const prompt = modelRequests[0].messages[0].content;
  assert.ok(prompt.includes(fixtureButton), 'The model prompt omitted the recorded click.');
  const screenshotReferences = prompt.match(/^- 截图：.*$/gm);
  assert.deepEqual(screenshotReferences, [`- 截图：${screenshotMarker}`], 'The model prompt must reference the captured screenshot.');
  await sidePanel.locator('#markdown-preview img[src^="data:image/"]').waitFor();

  const downloadedMarkdown = await fs.readFile(await markdownDownload.path(), 'utf8');
  assert.ok(downloadedMarkdown.includes(documentTitle), 'The downloaded Markdown did not contain the model output.');

  const encoderSource = await fs.readFile(path.join(__dirname, '../gif-recording/gif-encoder.js'), 'utf8');
  const { SmartGifEncoder } = vm.runInNewContext(`${encoderSource}\n globalThis`);
  const encoder = new SmartGifEncoder(2, 2, 12);
  encoder.addFrame(new Uint8ClampedArray([255, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255]));
  encoder.addFrame(new Uint8ClampedArray([0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255, 255]));
  const animation = Buffer.from(encoder.finish());
  await sidePanel.evaluate(async bytes => {
    await smartPagesLocalMedia.set(LATEST_RECORDED_GIF_KEY, new Blob([Uint8Array.from(bytes)], { type: 'image/gif' }));
    const preview = document.getElementById('markdown-preview');
    preview.focus();
    const range = document.createRange();
    range.setStartAfter(preview.querySelector('h1'));
    range.collapse(true);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }, Array.from(animation));
  await sidePanel.locator('#btn-insert-gif').click();
  await sidePanel.locator('#btn-insert-recent-gif').click();
  const previewGif = sidePanel.locator('#markdown-preview h1 + img[src^="data:image/gif"]');
  await previewGif.waitFor();
  assert.equal(await previewGif.getAttribute('src'), `data:image/gif;base64,${animation.toString('base64')}`);

  await sidePanel.locator('#btn-more-tools').click();
  const [archiveDownload] = await Promise.all([
    sidePanel.waitForEvent('download'),
    sidePanel.locator('#btn-download').click()
  ]);
  const files = unzipSync(await fs.readFile(await archiveDownload.path()));
  const markdownEntry = Object.keys(files).find(name => name.endsWith('.md'));
  const screenshotEntry = Object.keys(files).find(name => /_assets\/.*\.(png|jpe?g|webp)$/.test(name));
  const gifEntry = Object.keys(files).find(name => name.endsWith('.gif'));
  assert.ok(markdownEntry && screenshotEntry, 'Export must contain Markdown and the captured screenshot.');
  assert.ok(gifEntry, 'Export must also contain the inserted GIF.');
  assert.deepEqual(Buffer.from(files[gifEntry]), animation, 'Export must preserve the GIF bytes.');
  const exportedMarkdown = Buffer.from(files[markdownEntry]).toString('utf8');
  assert.ok(exportedMarkdown.includes(documentTitle) && exportedMarkdown.includes(`(${screenshotEntry})`),
    'Exported Markdown must contain the model output and link to the archived screenshot.');
  assert.ok(exportedMarkdown.includes(`(${gifEntry})`), 'Exported Markdown must link to the animation.');

  await sidePanel.locator('#btn-more-tools').click();
  await sidePanel.locator('#btn-configure-html-export').click();
  const [htmlDownload] = await Promise.all([
    sidePanel.waitForEvent('download'),
    sidePanel.locator('#btn-export-html').click()
  ]);
  const exportedHtml = await fs.readFile(await htmlDownload.path(), 'utf8');
  assert.ok(exportedHtml.includes(`src="data:image/gif;base64,${animation.toString('base64')}"`),
    'Self-contained HTML must preserve the GIF.');

  await sidePanel.locator('#btn-edit').click();
  const editor = sidePanel.locator('#markdown-editor');
  await editor.evaluate(element => element.setSelectionRange(element.value.length, element.value.length));
  await sidePanel.locator('#btn-insert-gif').click();
  await sidePanel.locator('#insert-gif-file').setInputFiles({ name: 'demo.gif', mimeType: 'image/gif', buffer: animation });
  await sidePanel.locator('#insert-gif-dialog').waitFor({ state: 'hidden' });
  assert.equal((await editor.inputValue()).match(/data:image\/gif;base64,/g)?.length, 2, 'The source editor must insert a selected GIF file.');

  await sidePanel.close();
  const reopened = await context.newPage();
  await reopened.goto(`${extensionOrigin}/sidepanel/sidepanel.html`);
  await reopened.locator('#markdown-preview img[src^="data:image/gif"]').nth(1).waitFor();
  await reopened.locator('#markdown-preview').getByRole('heading', { name: documentTitle }).waitFor();

  await fixture.bringToFront();
  const newRecording = await popup.evaluate(async url => {
    const [tab] = await chrome.tabs.query({ url });
    const start = await chrome.runtime.sendMessage({ type: 'START_RECORDING', tabId: tab.id });
    if (!start?.success) return start;
    return chrome.runtime.sendMessage({ type: 'STOP_RECORDING' });
  }, fixture.url());
  assert.equal(newRecording?.success, true, newRecording?.error || 'Could not finish a new recording.');
  await reopened.reload();
  await reopened.locator('#btn-generate').waitFor({ state: 'visible' });
}

async function main() {
  const { chromium } = loadPlaywright();
  const projectRoot = path.resolve(__dirname, '..');
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'smartpages-browser-'));
  const extensionPath = path.join(scratch, 'extension');
  let context;
  try {
    await fs.cp(path.join(projectRoot, 'dist'), extensionPath, { recursive: true });
    // captureVisibleTab needs activeTab from a toolbar action or <all_urls>.
    // The test uses the latter in its disposable copy and blocks real web requests.
    const manifestPath = path.join(extensionPath, 'manifest.json');
    const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
    manifest.host_permissions = ['<all_urls>'];
    await fs.writeFile(manifestPath, JSON.stringify(manifest));

    const executablePath = process.env.SMARTPAGES_CHROME_PATH;
    context = await chromium.launchPersistentContext(path.join(scratch, 'profile'), {
      ...(executablePath ? { executablePath } : { channel: 'chromium' }),
      headless: true,
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
        '--no-sandbox'
      ]
    });
    context.setDefaultTimeout(timeout);
    await context.route(/^https?:/, route => route.abort());
    const errors = [];
    context.on('weberror', webError => errors.push(webError.error().message));
    const serviceWorker = context.serviceWorkers()[0]
      || await context.waitForEvent('serviceworker');
    const extensionId = new URL(serviceWorker.url()).host;
    assert.ok(extensionId, 'Could not determine the unpacked extension ID.');
    const extensionOrigin = `chrome-extension://${extensionId}`;
    const page = await context.newPage();
    await checkPopupAndSettings(page, extensionOrigin);
    await checkRecordingAndExport(context, page, extensionOrigin);
    assert.deepEqual(errors, [], 'Unexpected browser page errors.');
    console.log('Browser smoke test passed: popup, settings, MV3 worker, recording, generation, GIF insertion, and Markdown/HTML export.');
  } finally {
    try {
      await context?.close();
    } finally {
      await fs.rm(scratch, { recursive: true, force: true, maxRetries: 3 });
    }
  }
}

main().catch(error => {
  console.error(error.stack || error.message || error);
  process.exitCode = 1;
});

