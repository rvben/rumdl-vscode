import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import {
  ALL_SUPPORTED_LANGUAGE_IDS,
  MARKDOWN_DIALECT_LANGUAGE_IDS,
  PROMPT_FILE_LANGUAGE_IDS,
} from '../../utils';

/**
 * Guards against drift between the language IDs rumdl attaches to in code and the
 * `onLanguage:*` activation events declared in package.json. If they diverge, the
 * extension can fail to activate for a language it claims to support (or declare
 * an activation event for a language it never handles).
 */
suite('Activation events match supported languages', () => {
  // Tests run from out/test/suite/, so the repo root is three levels up.
  const repoRoot = path.resolve(__dirname, '../../..');
  const packageJson = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8')) as {
    activationEvents: string[];
    capabilities: {
      untrustedWorkspaces: { supported: string; description: string };
    };
    contributes: {
      menus: {
        'editor/context': Array<{ command: string; when?: string }>;
        commandPalette: Array<{ command: string; when?: string }>;
      };
      keybindings: Array<{ command: string; when?: string }>;
    };
  };

  /**
   * The language IDs an `editorLangId =~ /^(a|b|c)$/` clause matches, sorted. An
   * exact list catches a missing ID that a substring check would not: the
   * `markdown` alternative is a substring of `python-markdown`.
   */
  const editorLanguageIds = (when: string): string[] => {
    const match = /editorLangId =~ \/\^\(([^)]*)\)\$\//.exec(when);
    assert.ok(match, `condition has no editorLangId =~ /^(...)$/ clause: ${when}`);
    return match[1].split('|').sort();
  };

  const onLanguageIds = packageJson.activationEvents
    .filter(event => event.startsWith('onLanguage:'))
    .map(event => event.slice('onLanguage:'.length));

  test('onLanguage:* events exactly match ALL_SUPPORTED_LANGUAGE_IDS', () => {
    assert.deepStrictEqual(
      [...onLanguageIds].sort(),
      [...ALL_SUPPORTED_LANGUAGE_IDS].sort(),
      'package.json activationEvents onLanguage:* entries must match ALL_SUPPORTED_LANGUAGE_IDS'
    );
  });

  test('every MARKDOWN_DIALECT_LANGUAGE_IDS key has an onLanguage:* event', () => {
    for (const languageId of Object.keys(MARKDOWN_DIALECT_LANGUAGE_IDS)) {
      assert.ok(
        onLanguageIds.includes(languageId),
        `package.json is missing "onLanguage:${languageId}" for MARKDOWN_DIALECT_LANGUAGE_IDS.${languageId}`
      );
    }
  });

  test('every PROMPT_FILE_LANGUAGE_IDS key has an onLanguage:* event', () => {
    for (const languageId of Object.keys(PROMPT_FILE_LANGUAGE_IDS)) {
      assert.ok(
        onLanguageIds.includes(languageId),
        `package.json is missing "onLanguage:${languageId}" for PROMPT_FILE_LANGUAGE_IDS.${languageId}`
      );
    }
  });

  test('fix-all menus use the real setting context and every supported language', () => {
    const fixAllMenus = [
      ...packageJson.contributes.menus['editor/context'],
      ...packageJson.contributes.menus.commandPalette,
    ].filter(item => item.command === 'rumdl.fixAll');

    assert.ok(fixAllMenus.length > 0, 'rumdl.fixAll must be exposed in VS Code menus');
    for (const item of fixAllMenus) {
      const when = item.when ?? '';
      assert.match(when, /config\.rumdl\.enable/, 'menu must follow the rumdl.enable setting');
      assert.doesNotMatch(when, /rumdl\.enabled/, 'menu must not use an unset context key');
      assert.match(when, /isWorkspaceTrusted/, 'menu must be hidden in untrusted workspaces');
      assert.deepStrictEqual(
        editorLanguageIds(when),
        [...ALL_SUPPORTED_LANGUAGE_IDS].sort(),
        `menu condition must list exactly the supported language IDs: ${when}`
      );
    }
  });

  test('fix-all keybinding is active in every supported language', () => {
    const fixAllKeybindings = packageJson.contributes.keybindings.filter(
      item => item.command === 'rumdl.fixAll'
    );

    assert.ok(fixAllKeybindings.length > 0, 'rumdl.fixAll must have a keybinding');
    for (const item of fixAllKeybindings) {
      const when = item.when ?? '';
      assert.match(
        when,
        /config\.rumdl\.enable/,
        'keybinding must follow the rumdl.enable setting'
      );
      assert.match(when, /isWorkspaceTrusted/, 'keybinding must be off in untrusted workspaces');
      assert.deepStrictEqual(
        editorLanguageIds(when),
        [...ALL_SUPPORTED_LANGUAGE_IDS].sort(),
        `keybinding condition must list exactly the supported language IDs: ${when}`
      );
    }
  });

  test('untrusted-workspace declaration accurately promises disabled linting', () => {
    const trust = packageJson.capabilities.untrustedWorkspaces;
    assert.strictEqual(trust.supported, 'limited');
    assert.match(trust.description, /diagnostics are disabled/i);
  });
});
