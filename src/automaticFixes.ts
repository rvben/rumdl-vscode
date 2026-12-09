import * as vscode from 'vscode';
import type { Middleware } from 'vscode-languageclient/node';

/** What the gate needs to know about a document's diagnostics mode. */
export interface FixGateModes {
  /** Diagnostics are off: no code actions at all. */
  isOff(uri: vscode.Uri): boolean;
  /** rumdl may change the document on its own (diagnostics on). */
  allowsAutomaticFixes(uri: vscode.Uri): boolean;
  /** Resolves once everything the document's mode depends on is known. */
  settle(uri: vscode.Uri): Promise<void>;
}

type FixGateMiddleware = Required<
  Pick<
    Middleware,
    | 'provideCodeActions'
    | 'willSaveWaitUntil'
    | 'provideDocumentFormattingEdits'
    | 'provideDocumentRangeFormattingEdits'
    | 'provideDocumentRangesFormattingEdits'
  >
>;

/** Whether a code action fixes the whole document (`source.fixAll` and below). */
function isFixAllAction(action: vscode.Command | vscode.CodeAction): boolean {
  const kind = 'kind' in action ? action.kind : undefined;
  return kind instanceof vscode.CodeActionKind && vscode.CodeActionKind.SourceFixAll.contains(kind);
}

/**
 * Whether VS Code asked for these actions to apply them itself. Only
 * `editor.codeActionsOnSave` requests actions automatically for chosen kinds;
 * the lightbulb asks automatically for every kind, and a request the user made
 * (Quick Fix, the hover, the Source Action menu) is invoked.
 */
function appliesWithoutChoice(context: vscode.CodeActionContext): boolean {
  return (
    context.triggerKind === vscode.CodeActionTriggerKind.Automatic && context.only !== undefined
  );
}

/**
 * Middleware that keeps rumdl from changing a document on its own unless its
 * diagnostics are on: no code actions applied on save (`source.fixAll` or quick
 * fixes through `editor.codeActionsOnSave`), no `source.fixAll` at all (so the
 * Fix All commands leave it alone), no server-side fix-on-save, and no
 * formatting, which applies the same fixes (`editor.formatOnSave` and Format
 * Document leave it alone too). Quiet keeps the quick fixes the user picks; off
 * drops every code action.
 *
 * The mode can change while the server works on a request, so it is checked
 * again when the answer arrives.
 */
export function createFixGateMiddleware(modes: FixGateModes): FixGateMiddleware {
  const keepActions = (
    uri: vscode.Uri,
    context: vscode.CodeActionContext,
    actions: (vscode.Command | vscode.CodeAction)[] | null | undefined
  ) => {
    if (modes.isOff(uri)) {
      return [];
    }
    if (modes.allowsAutomaticFixes(uri)) {
      return actions;
    }
    return appliesWithoutChoice(context) ? [] : actions?.filter(action => !isFixAllAction(action));
  };

  const gateEdits = async (
    uri: vscode.Uri,
    request: () => vscode.ProviderResult<vscode.TextEdit[]>
  ): Promise<vscode.TextEdit[] | null | undefined> => {
    await modes.settle(uri);
    if (!modes.allowsAutomaticFixes(uri)) {
      return [];
    }
    const edits = await request();
    // The setting or the server's configuration may have changed meanwhile.
    await modes.settle(uri);
    return modes.allowsAutomaticFixes(uri) ? edits : [];
  };

  return {
    provideCodeActions: async (document, range, context, token, next) => {
      await modes.settle(document.uri);
      if (isEmptyRequest(modes, document.uri, context)) {
        return [];
      }
      const actions = await next(document, range, context, token);
      // The setting or the server's configuration may have changed meanwhile.
      await modes.settle(document.uri);
      return keepActions(document.uri, context, actions);
    },
    willSaveWaitUntil: async (event, next) =>
      (await gateEdits(event.document.uri, () => next(event))) ?? [],
    provideDocumentFormattingEdits: (document, options, token, next) =>
      gateEdits(document.uri, () => next(document, options, token)),
    provideDocumentRangeFormattingEdits: (document, range, options, token, next) =>
      gateEdits(document.uri, () => next(document, range, options, token)),
    provideDocumentRangesFormattingEdits: (document, ranges, options, token, next) =>
      gateEdits(document.uri, () => next(document, ranges, options, token)),
  };
}

/** Whether the mode already rules out every action, so the server need not be asked. */
function isEmptyRequest(
  modes: FixGateModes,
  uri: vscode.Uri,
  context: vscode.CodeActionContext
): boolean {
  return modes.isOff(uri) || (!modes.allowsAutomaticFixes(uri) && appliesWithoutChoice(context));
}
