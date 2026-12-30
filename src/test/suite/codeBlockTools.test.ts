import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import * as sinon from 'sinon';
import * as vscode from 'vscode';
import { RumdlLanguageClient } from '../../client';
import type { StatusBarManager } from '../../statusBar';
import { CommandManager } from '../../commands';
import { Logger } from '../../utils';
import { CodeBlockToolPermissions, supportsToolPermissions } from '../../codeBlockTools';

suite('Code block tool permissions', () => {
  const local = (name: string, index: number) => ({
    uri: vscode.Uri.file(path.resolve(__dirname, name)),
    name,
    index,
  });
  const a = local('my folder', 0);
  const b = local('another', 1);
  const remote = { ...local('virtual', 2), uri: vscode.Uri.parse('memfs:/virtual') };
  const clean = ['server', '--stdio'];
  const flag = '--allow-code-block-tools';
  let permissions: CodeBlockToolPermissions;
  let trusted: boolean;
  let folders: vscode.WorkspaceFolder[];
  let pick: sinon.SinonStub;
  let confirm: sinon.SinonStub;
  const sandbox = sinon.createSandbox();

  setup(() => {
    trusted = true;
    folders = [a, b, remote];
    sandbox.stub(vscode.workspace, 'isTrusted').get(() => trusted);
    sandbox.stub(vscode.workspace, 'workspaceFolders').get(() => folders);
    pick = sandbox.stub(vscode.window, 'showQuickPick');
    confirm = sandbox.stub(vscode.window, 'showWarningMessage');
    sandbox.stub(vscode.window, 'showInformationMessage');
    permissions = new CodeBlockToolPermissions();
  });

  teardown(() => sandbox.restore());

  test('the extension offers a command and no setting to grant permission', () => {
    const manifest = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, '../../../package.json'), 'utf8')
    );
    assert.ok(
      manifest.contributes.commands.some(
        (entry: vscode.Command) => entry.command === 'rumdl.manageCodeBlockTools'
      )
    );
    assert.ok(!('rumdl.allowCodeBlockTools' in manifest.contributes.configuration.properties));
  });

  test('requires a server that takes a folder argument', () => {
    assert.ok(!supportsToolPermissions('Options:\n  --stdio'));
    assert.ok(!supportsToolPermissions('  --allow-code-block-tools\n    Allow for every document'));
    assert.ok(supportsToolPermissions('Options:\n      --allow-code-block-tools <ROOT>\r\n'));
  });

  test('restart reports success only if the selected server actually started', async () => {
    const log = sandbox.stub(Logger, 'info');
    const running = sandbox.stub().returns(false);
    const command = new CommandManager({
      restart: sandbox.stub().resolves(),
      isRunning: running,
    } as unknown as RumdlLanguageClient);
    await command['restartServer']();
    assert.ok(!log.calledWithMatch('restarted successfully'));
    running.returns(true);
    await command['restartServer']();
    assert.ok(log.calledWithMatch('restarted successfully'));
  });

  test('no permission without both workspace trust and explicit modal confirmation', async () => {
    assert.deepStrictEqual(permissions.takeServerArguments(), clean);
    trusted = false;
    assert.ok(!(await permissions.manage()));
    assert.ok(pick.notCalled);
    trusted = true;
    pick.callsFake(items => items.slice(0, 1));
    confirm.resolves(undefined);
    assert.ok(!(await permissions.manage()));
    assert.strictEqual(confirm.firstCall.args[1].modal, true);
    assert.ok(confirm.firstCall.args[1].detail.includes(a.uri.fsPath));
    assert.deepStrictEqual(permissions.takeServerArguments(), clean);
    pick.resolves(undefined);
    assert.ok(!(await permissions.manage()));
    assert.ok(confirm.calledOnce);
  });

  test('only selected local folders are passed as separate arguments and can be revoked', async () => {
    pick.callsFake(items => items);
    confirm.resolves('Allow');
    const both = await permissions.manage();
    assert.ok(both);
    assert.strictEqual(pick.firstCall.args[0].length, 2);
    assert.deepStrictEqual(permissions.takeServerArguments(both), [
      ...clean,
      flag,
      a.uri.fsPath,
      flag,
      b.uri.fsPath,
    ]);
    assert.deepStrictEqual(new CodeBlockToolPermissions().takeServerArguments(), clean);
    pick.callsFake(items => items.slice(1));
    const second = await permissions.manage();
    assert.ok(second);
    assert.ok(confirm.calledTwice);
    assert.deepStrictEqual(permissions.takeServerArguments(second), [...clean, flag, b.uri.fsPath]);
    pick.resolves([]);
    const revoked = await permissions.manage();
    assert.ok(revoked);
    assert.deepStrictEqual(permissions.takeServerArguments(revoked), clean);
  });

  test('a subsequent restart cannot silently approve changed tool settings', async () => {
    pick.callsFake(items => items.slice(0, 1));
    confirm.resolves('Allow');
    const grant = await permissions.manage();
    assert.ok(grant);
    assert.deepStrictEqual(permissions.takeServerArguments(grant), [...clean, flag, a.uri.fsPath]);
    assert.deepStrictEqual(permissions.takeServerArguments(grant), clean);
    assert.deepStrictEqual(permissions.takeServerArguments(), clean);
  });

  test('an in-flight restart cannot consume a later command’s approval', async () => {
    pick.callsFake(items => items.slice(0, 1));
    confirm.resolves('Allow');
    const client = new RumdlLanguageClient({} as StatusBarManager);
    const starts: string[][] = [];
    let release!: () => void;
    const probe = new Promise<void>(resolve => (release = resolve));
    let signal!: () => void;
    const probing = new Promise<void>(resolve => (signal = resolve));
    const start = sandbox.stub(client, 'start').callsFake(async approval => {
      signal();
      await probe;
      starts.push(permissions.takeServerArguments(approval));
    });
    const earlier = client.restart();
    await probing;
    const grant = await permissions.manage();
    assert.ok(grant);
    const approved = client.restart(grant);
    await Promise.resolve();
    assert.ok(start.calledOnce);
    release();
    await Promise.all([earlier, approved]);
    await client.restart();
    assert.deepStrictEqual(starts, [clean, [...clean, flag, a.uri.fsPath], clean]);
  });

  test('a failed or superseded start cannot discard another approval', async () => {
    pick.callsFake(items => items.slice(1, 2));
    confirm.resolves('Allow');
    const first = await permissions.manage();
    const latest = await permissions.manage();
    permissions.discardStart(first);
    assert.deepStrictEqual(permissions.takeServerArguments(first), clean);
    assert.deepStrictEqual(permissions.takeServerArguments(latest), [...clean, flag, b.uri.fsPath]);
  });

  test('workspace changes invalidate pending confirmations and previous approvals', async () => {
    pick.callsFake(items => items.slice(0, 1));
    confirm.callsFake(() => {
      permissions.clear();
      return 'Allow';
    });
    assert.ok(!(await permissions.manage()));
    assert.deepStrictEqual(permissions.takeServerArguments(), clean);
    confirm.resolves('Allow');
    const grant = await permissions.manage();
    trusted = false;
    assert.deepStrictEqual(permissions.takeServerArguments(grant), clean);
    trusted = true;
    const removed = await permissions.manage();
    folders = [b];
    assert.deepStrictEqual(permissions.takeServerArguments(removed), clean);
    folders = [a, b];
    const changed = await permissions.manage();
    permissions.clear();
    assert.deepStrictEqual(permissions.takeServerArguments(changed), clean);
  });
});
