import * as fs from 'fs/promises';
import * as path from 'path';
import * as vscode from 'vscode';
import {
  activateExtension,
  closeAllEditors,
  expect,
  getLanguageClient,
  getStatusBar,
  sleep,
  waitForLanguageServer,
} from '../helper';
import { DiagnosticsMode } from '../../diagnosticsMode';

/** The workspace of this run: no rumdl or markdownlint config applies to it. */
const FIXTURE = path.resolve(__dirname, '../../../src/testFixtureNoConfig');

/** Trailing spaces (MD009), reported under every config these tests use. */
const CONTENT = '# Title\n\nTrailing spaces   \n';

async function setWithoutProjectConfig(mode: DiagnosticsMode | undefined): Promise<void> {
  await vscode.workspace
    .getConfiguration('rumdl')
    .update('diagnostics.withoutProjectConfig', mode, vscode.ConfigurationTarget.Workspace);
}

async function waitFor(condition: () => boolean, timeout = 10000): Promise<boolean> {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (condition()) {
      return true;
    }
    await sleep(100);
  }
  return condition();
}

function md009(uri: vscode.Uri): vscode.Diagnostic[] {
  return vscode.languages.getDiagnostics(uri).filter(diagnostic => {
    const code = diagnostic.code;
    return (typeof code === 'object' && code !== null ? code.value : code) === 'MD009';
  });
}

const isHint = (diagnostic: vscode.Diagnostic) =>
  diagnostic.severity === vscode.DiagnosticSeverity.Hint;

/** MD009 is reported, and every report is a hint (`quiet`) or none is (`on`). */
function shownAs(uri: vscode.Uri, mode: 'on' | 'quiet'): boolean {
  const found = md009(uri);
  return found.length > 0 && (mode === 'quiet' ? found.every(isHint) : !found.some(isHint));
}

async function open(uri: vscode.Uri): Promise<vscode.TextDocument> {
  const document = await vscode.workspace.openTextDocument(uri);
  await vscode.window.showTextDocument(document);
  return document;
}

/** Whether the running server reports each document's config sources. */
function serverReportsConfigSources(): boolean {
  const experimental = getLanguageClient()?.getClient()?.initializeResult?.capabilities
    .experimental as { rumdl?: { configInfo?: unknown } } | undefined;
  return experimental?.rumdl?.configInfo === true;
}

suite('Without Project Config Integration Tests', () => {
  /** Files and directories a test created in the fixture, removed after it. */
  let created: string[] = [];
  /** Set in suiteSetup: the setting can only act with a server that reports config sources. */
  let supported = false;

  /** A Markdown file new to the test, so no earlier answer for it is kept. */
  async function newFile(relative: string): Promise<vscode.Uri> {
    const file = path.join(FIXTURE, relative);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, CONTENT);
    created.push(path.join(FIXTURE, relative.split('/')[0]));
    return vscode.Uri.file(file);
  }

  suiteSetup(async function () {
    this.timeout(30000);
    await activateExtension();
    await waitForLanguageServer(15000);
    supported = serverReportsConfigSources();
    if (!supported) {
      console.warn(
        'The rumdl server does not report config sources: only the older-server test runs'
      );
    }
  });

  teardown(async () => {
    await setWithoutProjectConfig(undefined);
    await vscode.commands.executeCommand('rumdl.resetDiagnosticsMode');
    await closeAllEditors();
    for (const entry of created) {
      await fs.rm(entry, { recursive: true, force: true });
    }
    created = [];
  });

  test('a file follows the setting, and a choice for the file beats it', async function () {
    if (!supported) {
      this.skip();
    }
    this.timeout(60000);
    const file = await newFile(`follows-${process.pid}.md`);
    await open(file);
    const statusBar = getStatusBar();

    // Control: the default, `on`, shows the file as usual.
    expect(await waitFor(() => shownAs(file, 'on'))).to.equal(true, 'on by default');

    await setWithoutProjectConfig('quiet');
    expect(await waitFor(() => shownAs(file, 'quiet'))).to.equal(true, 'quiet');
    expect(await waitFor(() => statusBar?.text === '$(bell-slash-dot) rumdl')).to.equal(true);

    await setWithoutProjectConfig('off');
    expect(await waitFor(() => md009(file).length === 0)).to.equal(true, 'off');

    await vscode.commands.executeCommand('rumdl.setFileMode', 'on');
    expect(await waitFor(() => shownAs(file, 'on'))).to.equal(true, 'file choice');
  });

  test('a file opened under the setting is never shown as usual first', async function () {
    if (!supported) {
      this.skip();
    }
    this.timeout(30000);
    await setWithoutProjectConfig('quiet');
    const file = await newFile(`first-open-${process.pid}.md`);
    let seenAsUsual = false;
    const listener = vscode.languages.onDidChangeDiagnostics(event => {
      if (event.uris.some(uri => uri.toString() === file.toString())) {
        seenAsUsual ||= md009(file).some(diagnostic => !isHint(diagnostic));
      }
    });
    try {
      await open(file);
      expect(await waitFor(() => shownAs(file, 'quiet'))).to.equal(true);
      await sleep(500);
      expect(seenAsUsual, 'a report shown above hint level').to.equal(false);
    } finally {
      listener.dispose();
    }
  });

  test('a project config added while the file is open brings its diagnostics back', async function () {
    if (!supported) {
      this.skip();
    }
    this.timeout(60000);
    await setWithoutProjectConfig('off');
    const dir = `configured-${process.pid}`;
    const file = await newFile(`${dir}/notes.md`);
    await open(file);
    const statusBar = getStatusBar();
    expect(await waitFor(() => statusBar?.text === '$(bell-slash) rumdl')).to.equal(true, 'off');
    expect(md009(file), 'off before the config exists').to.deep.equal([]);

    await fs.writeFile(path.join(FIXTURE, dir, '.rumdl.toml'), '[global]\n');
    expect(await waitFor(() => shownAs(file, 'on'), 20000)).to.equal(true, 'configured');
  });

  test('a server that does not report config sources keeps diagnostics on', async function () {
    if (supported) {
      this.skip();
    }
    this.timeout(30000);
    await setWithoutProjectConfig('off');
    const file = await newFile(`older-server-${process.pid}.md`);
    await open(file);
    expect(await waitFor(() => shownAs(file, 'on'))).to.equal(true, 'on despite the setting');
  });
});
