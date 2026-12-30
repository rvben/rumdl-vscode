import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as sinon from 'sinon';
import * as vscode from 'vscode';
import { BundledToolsManager } from '../../bundledTools';
import { RumdlLanguageClient } from '../../client';
import { selectServerBinary } from '../../codeBlockTools';
import { CommandManager } from '../../commands';
import { ConfigurationManager } from '../../configuration';
import { StatusBarManager } from '../../statusBar';
import * as utils from '../../utils';

/** Drives real executables, so it skips platforms that can't run a shell script. */
suite('Server binary selection', () => {
  const sandbox = sinon.createSandbox();
  let dir: string;
  let old: string;
  let current: string;
  let broken: string;
  let found: sinon.SinonStub;
  let bundled: sinon.SinonStub;

  /** Answers `--version` and `server --help` the way a rumdl release does. */
  function fakeRumdl(name: string, version: string, option: string): string {
    const file = path.join(dir, name);
    fs.writeFileSync(
      file,
      `#!/bin/sh\nif [ "$1" = --version ]; then echo "rumdl ${version}"; else echo "      ${option}"; fi\n`,
      { mode: 0o755 }
    );
    return file;
  }

  setup(function () {
    if (process.platform === 'win32') {
      this.skip();
    }
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rumdl-binary-'));
    old = fakeRumdl('old', '0.4.5', '--stdio');
    current = fakeRumdl('current', '0.5.0', '--allow-code-block-tools <ROOT>');
    broken = path.join(dir, 'missing');
    sandbox.stub(vscode.workspace, 'isTrusted').get(() => true);
    found = sandbox.stub(BundledToolsManager, 'getBestRumdlPath');
    bundled = sandbox.stub(BundledToolsManager, 'getBundledRumdlPath').returns(current);
  });

  teardown(() => {
    sandbox.restore();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('a compatible auto-detected copy is used, whatever is bundled', async () => {
    const own = fakeRumdl('own', '0.5.1', '--allow-code-block-tools <ROOT>');
    found.resolves(own);
    assert.deepStrictEqual(await selectServerBinary(undefined, dir), {
      path: own,
      supported: true,
    });
  });

  test('the bundled copy stands in for an old or broken auto-detected one', async () => {
    for (const candidate of [old, broken]) {
      found.resolves(candidate);
      for (const unset of [undefined, '', '  ']) {
        assert.deepStrictEqual(await selectServerBinary(unset, dir), {
          path: current,
          supported: true,
          replaced: candidate,
        });
      }
    }
  });

  test('a configured path is never replaced', async () => {
    found.resolves(old);
    assert.deepStrictEqual(await selectServerBinary(old, dir), { path: old, supported: false });
  });

  test('an old copy is refused when no compatible one is bundled', async () => {
    found.resolves(old);
    const refused = { path: old, supported: false };
    for (const candidate of [null, old, fakeRumdl('old-bundled', '0.4.5', '--stdio')]) {
      bundled.returns(candidate);
      assert.deepStrictEqual(await selectServerBinary(undefined, dir), refused);
    }
  });

  test('a first workspace folder that is not on disk does not fail the check', async () => {
    found.resolves(current);
    const virtual = path.join(dir, 'not-on-disk');
    assert.ok((await selectServerBinary(undefined, virtual)).supported);
    sandbox
      .stub(vscode.workspace, 'workspaceFolders')
      .get(() => [{ uri: vscode.Uri.file(virtual), name: 'virtual', index: 0 }]);
    assert.ok((await selectServerBinary(undefined)).supported);
  });

  suite('starting the server', () => {
    let client: RumdlLanguageClient;
    let statusBar: StatusBarManager;
    let info: sinon.SinonStub;
    let error: sinon.SinonStub;

    function configurePath(value: string | undefined): void {
      const config = ConfigurationManager.getConfiguration();
      sandbox
        .stub(ConfigurationManager, 'getConfiguration')
        .returns({ ...config, server: { ...config.server, path: value } });
    }

    setup(() => {
      info = sandbox.stub(utils, 'showInformationMessage').resolves(undefined);
      error = sandbox.stub(utils, 'showErrorMessage').resolves(undefined);
      statusBar = new StatusBarManager();
      client = new RumdlLanguageClient(statusBar);
    });

    teardown(async () => {
      await client?.stop();
      client?.dispose();
      statusBar?.dispose();
    });

    test('runs the bundled server and says so once', async function () {
      bundled.restore();
      const real = BundledToolsManager.getBundledRumdlPath();
      if (!real) {
        this.skip();
      }
      configurePath(undefined);
      found.resolves(old);

      await client.start();
      assert.ok(client.isRunning());
      await client.restart();
      assert.ok(client.isRunning());
      assert.ok(error.notCalled);
      assert.ok(info.calledOnce);
      assert.ok(info.firstCall.args[0].includes(old));

      const dialog = sandbox.stub(vscode.window, 'showInformationMessage').resolves(undefined);
      await new CommandManager(client)['checkStatus']();
      const status = dialog.firstCall.args[0];
      assert.ok(status.includes(`rumdl Path: ${real}\n`));
      assert.ok(status.includes(`Not used, older than 0.5.0 or not working: ${old}\n`));
    });

    test('stops at an old configured path and names it', async () => {
      configurePath(old);
      found.resolves(old);
      await client.start();
      assert.ok(!client.isRunning());
      assert.ok(info.notCalled);
      assert.ok(error.calledOnce);
      assert.ok(error.firstCall.args[0].includes(old));
    });
  });
});
