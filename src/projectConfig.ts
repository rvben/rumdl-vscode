import * as vscode from 'vscode';
import type { StaticFeature, LanguageClient } from 'vscode-languageclient/node';
import {
  AutomaticMode,
  AutomaticModeSource,
  DiagnosticsMode,
  isDiagnosticsMode,
} from './diagnosticsMode';
import { Logger } from './utils';

/** The rumdl server request that names where a document's configuration came from. */
export const CONFIG_INFO_REQUEST = 'rumdl/configInfo';

/** The rumdl server notification that the answer may have changed for any document. */
export const CONFIG_CHANGED_NOTIFICATION = 'rumdl/configChanged';

/** What kind of configuration file the server lints a document under. */
export type ConfigKind = 'explicit' | 'project' | 'markdownlint' | 'user' | 'none' | 'unknown';

/** The server's answer to {@link CONFIG_INFO_REQUEST}. */
export interface ConfigInfo {
  kind: ConfigKind;
  path?: string;
}

const CONFIG_KINDS: readonly ConfigKind[] = [
  'explicit',
  'project',
  'markdownlint',
  'user',
  'none',
  'unknown',
];

function isConfigInfo(value: unknown): value is ConfigInfo {
  return (
    typeof value === 'object' &&
    value !== null &&
    CONFIG_KINDS.includes((value as { kind?: unknown }).kind as ConfigKind)
  );
}

/**
 * Whether a project chose how this document is linted.
 *
 * Only `user` (a user-level config alone) and `none` (no config file) say no.
 * Anything else counts as configured, so diagnostics stay as they are: a
 * config the server cannot read (`unknown`), and no answer at all (an older
 * server, or a failed request).
 */
export function hasProjectConfig(info: ConfigInfo | undefined): boolean {
  return info === undefined || (info.kind !== 'user' && info.kind !== 'none');
}

/** Why the automatic mode applies to a document, for tooltips and pickers. */
export function describeMissingProjectConfig(info: ConfigInfo): string {
  return info.kind === 'user'
    ? 'only your user-level rumdl config applies to this file'
    : 'no rumdl or markdownlint config applies to this file';
}

/** The `rumdl.diagnostics.withoutProjectConfig` setting for a document. */
export function withoutProjectConfigSetting(uri: vscode.Uri): DiagnosticsMode {
  const value = vscode.workspace
    .getConfiguration('rumdl', uri)
    .get<unknown>('diagnostics.withoutProjectConfig', 'on');
  return isDiagnosticsMode(value) ? value : 'on';
}

/** Asks a running server for a document's config info; `undefined` when it cannot answer. */
export type ConfigInfoQuery = (uri: vscode.Uri) => Promise<ConfigInfo | undefined>;

/**
 * The client side of the server's configuration report: the experimental
 * capability that asks to be told when configuration changes, and the cache's
 * connection to the server, made as soon as the server answers `initialize`
 * so it is in place before any document is linted.
 */
export class ConfigInfoFeature implements StaticFeature {
  private supported = false;
  private changeListener: vscode.Disposable | undefined;

  constructor(
    private readonly client: LanguageClient,
    private readonly cache: ProjectConfigCache
  ) {}

  public getState(): { kind: 'static' } {
    return { kind: 'static' };
  }

  public fillClientCapabilities(capabilities: { experimental?: unknown }): void {
    const experimental =
      typeof capabilities.experimental === 'object' && capabilities.experimental !== null
        ? (capabilities.experimental as Record<string, unknown>)
        : {};
    capabilities.experimental = { ...experimental, rumdl: { configChanged: true } };
    // Called as the client starts the server, before anything is linted.
    this.cache.connect(this.query);
  }

  public initialize(capabilities: { experimental?: unknown }): void {
    const rumdl = (capabilities.experimental as { rumdl?: { configInfo?: unknown } } | undefined)
      ?.rumdl;
    this.supported = rumdl?.configInfo === true;
    if (!this.supported) {
      Logger.info('The rumdl server does not report config sources; diagnostics are not adjusted');
    } else {
      this.changeListener?.dispose();
      this.changeListener = this.client.onNotification(CONFIG_CHANGED_NOTIFICATION, () => {
        void this.cache.refresh();
      });
    }
    this.cache.ready(this.query, this.supported);
  }

  public clear(): void {
    this.supported = false;
    this.changeListener?.dispose();
    this.changeListener = undefined;
    // A restart starts the next client before this one is cleaned up; only
    // detach the cache if it still asks this one.
    this.cache.detach(this.query);
  }

  private readonly query: ConfigInfoQuery = async uri => {
    if (!this.supported) {
      return undefined;
    }
    try {
      const info: unknown = await this.client.sendRequest(CONFIG_INFO_REQUEST, {
        textDocument: { uri: this.client.code2ProtocolConverter.asUri(uri) },
      });
      if (isConfigInfo(info)) {
        Logger.debug(`${CONFIG_INFO_REQUEST} for ${uri}: ${JSON.stringify(info)}`);
        return info;
      }
      Logger.warn(`Unexpected ${CONFIG_INFO_REQUEST} answer for ${uri}: ${JSON.stringify(info)}`);
    } catch (error) {
      Logger.warn(`${CONFIG_INFO_REQUEST} failed for ${uri}: ${String(error)}`);
    }
    return undefined;
  };
}

/** How long a starting server has to say whether it can answer; after that it counts as unable. */
const CONNECT_TIMEOUT_MS = 10000;

/**
 * The longest {@link ProjectConfigCache.settle} waits. A document whose answer
 * has not come by then keeps its diagnostics, as one without an answer does,
 * so a server that does not answer never holds up saving or formatting.
 */
const SETTLE_TIMEOUT_MS = 5000;

/** A promise and the function that resolves it. */
interface Signal {
  readonly promise: Promise<void>;
  readonly fire: () => void;
}

function signal(): Signal {
  let fire!: () => void;
  const promise = new Promise<void>(resolve => (fire = resolve));
  return { promise, fire };
}

/** A lookup in flight; replaced or removed when its answer must not be stored. */
interface Lookup {
  /** Fires once the answer is stored, or the lookup is replaced or dropped. */
  readonly done: Signal;
  /** Dropped because its document closed: nobody needs an answer any more. */
  closed: boolean;
}

/** A server that is starting, and the timer after which it counts as unable to answer. */
interface Connection {
  readonly query: ConfigInfoQuery;
  readonly ready: Signal;
  readonly timer: NodeJS.Timeout;
}

/**
 * The server's config info for open documents, and the automatic diagnostics
 * mode it gives them under `rumdl.diagnostics.withoutProjectConfig`. Answers
 * are kept so the mode resolves synchronously; each is asked for once per
 * document and server, and asked again when the server says configuration
 * changed.
 *
 * Until a document's answer arrives it counts as configured; callers that act
 * on the mode await {@link ProjectConfigCache.settle} first.
 */
export class ProjectConfigCache implements AutomaticModeSource, vscode.Disposable {
  private readonly known = new Map<string, ConfigInfo | undefined>();
  /** The one lookup per document whose answer will be stored. */
  private readonly inflight = new Map<string, Lookup>();
  private readonly changeEmitter = new vscode.EventEmitter<void>();
  private readonly closeWatcher: vscode.Disposable;
  private readonly settingWatcher: vscode.Disposable;
  /** Fires on the next change of the setting, so waiters look again. */
  private settingChanged = signal();
  private query: ConfigInfoQuery | undefined;
  /** A server that is starting: lookups wait until it says whether it answers. */
  private connecting: Connection | undefined;
  /** The server started last; an older one that finishes starting later is not used. */
  private newest: ConfigInfoQuery | undefined;
  private disposed = false;

  /** Fires when the automatic mode of any document may have changed. */
  public readonly onDidChange = this.changeEmitter.event;

  constructor() {
    this.closeWatcher = vscode.workspace.onDidCloseTextDocument(document => {
      const key = document.uri.toString();
      this.known.delete(key);
      const lookup = this.inflight.get(key);
      if (lookup) {
        this.inflight.delete(key);
        lookup.closed = true;
        lookup.done.fire();
      }
    });
    this.settingWatcher = vscode.workspace.onDidChangeConfiguration(event => {
      if (event.affectsConfiguration('rumdl.diagnostics.withoutProjectConfig')) {
        const changed = this.settingChanged;
        this.settingChanged = signal();
        changed.fire();
        this.changeEmitter.fire();
      }
    });
  }

  /** The setting's mode for a document no project config applies to, once that is known. */
  public modeFor(uri: vscode.Uri): AutomaticMode | undefined {
    const info = this.get(uri);
    if (!info || hasProjectConfig(info)) {
      return undefined;
    }
    const mode = withoutProjectConfigSetting(uri);
    return mode === 'on' ? undefined : { mode, reason: describeMissingProjectConfig(info) };
  }

  /**
   * A server that may answer through `query` is starting. Lookups made before
   * it is ready or detached wait for that, so a document the server lints as
   * it starts is not settled without asking it.
   */
  public connect(query: ConfigInfoQuery): void {
    this.newest = query;
    this.endConnecting();
    const timer = setTimeout(() => {
      if (this.connecting?.query === query) {
        Logger.warn('The rumdl server did not finish starting; config sources are not used');
        this.endConnecting();
      }
    }, CONNECT_TIMEOUT_MS);
    this.connecting = { query, ready: signal(), timer };
  }

  /**
   * A server finished starting: use it if it answers config info and no
   * newer server has started since, or use none.
   */
  public ready(query: ConfigInfoQuery, answers: boolean): void {
    if (query !== this.newest) {
      Logger.debug('Ignoring a rumdl server that a newer one replaced while it started');
      return;
    }
    this.endConnecting();
    this.use(answers ? query : undefined);
  }

  /** Use a server that has started, or none. */
  public attach(query: ConfigInfoQuery | undefined): void {
    this.endConnecting();
    this.use(query);
  }

  /** A server stopped: stop asking it, leaving a server that replaced it alone. */
  public detach(query: ConfigInfoQuery): void {
    if (this.connecting?.query === query) {
      this.endConnecting();
    }
    if (this.newest === query) {
      this.newest = undefined;
    }
    if (this.query === query) {
      this.use(undefined);
    }
  }

  /** The answer for a document, `undefined` while it is not known. */
  public get(uri: vscode.Uri): ConfigInfo | undefined {
    return this.known.get(uri.toString());
  }

  /**
   * Resolves once the document's answer is current: asked for unless it is
   * known or cannot matter (the setting is `on`), and asked again while a
   * lookup it was waiting for was replaced (the server or its configuration
   * changed). Gives up after {@link SETTLE_TIMEOUT_MS}.
   */
  public async settle(uri: vscode.Uri): Promise<void> {
    const key = uri.toString();
    let timer: NodeJS.Timeout | undefined;
    let timedOut = false;
    const deadline = new Promise<void>(resolve => {
      timer = setTimeout(() => {
        timedOut = true;
        resolve();
      }, SETTLE_TIMEOUT_MS);
    });
    try {
      while (!timedOut && !this.disposed && withoutProjectConfigSetting(uri) !== 'on') {
        const wake = (promise: Promise<void>) =>
          Promise.race([promise, deadline, this.settingChanged.promise]);
        if (!this.query && this.connecting) {
          await wake(this.connecting.ready.promise);
          continue;
        }
        const query = this.query;
        if (!query) {
          return;
        }
        const lookup = this.inflight.get(key);
        if (lookup) {
          await wake(lookup.done.promise);
          if (lookup.closed) {
            return;
          }
          continue;
        }
        if (this.known.has(key)) {
          return;
        }
        this.lookUp(uri, query);
      }
      if (timedOut) {
        Logger.warn(`No config sources for ${uri} in time; its diagnostics stay on`);
        // An answer still being asked for is no longer current: until the
        // new one comes, the document has none, like any unanswered one.
        if (this.inflight.has(key)) {
          this.store(key, undefined);
        }
      }
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * The server's configuration changed: ask again for every document known
   * or being asked about. Old answers stay in use until the new ones arrive,
   * so nothing flickers, but {@link settle} waits for the new ones.
   */
  public async refresh(): Promise<void> {
    const query = this.query;
    if (!query) {
      return;
    }
    const keys = new Set([...this.known.keys(), ...this.inflight.keys()]);
    await Promise.all([...keys].map(key => this.lookUp(vscode.Uri.parse(key), query).done.promise));
  }

  public dispose(): void {
    this.disposed = true;
    this.endConnecting();
    this.dropAll();
    this.settingChanged.fire();
    this.closeWatcher.dispose();
    this.settingWatcher.dispose();
    this.changeEmitter.dispose();
  }

  /** Stop waiting for a starting server. */
  private endConnecting(): void {
    if (this.connecting) {
      clearTimeout(this.connecting.timer);
      this.connecting.ready.fire();
      this.connecting = undefined;
    }
  }

  /** Ask `query` from now on: every answer and lookup from before is dropped. */
  private use(query: ConfigInfoQuery | undefined): void {
    const hadUnconfigured = this.dropAll();
    this.query = query;
    if (hadUnconfigured) {
      this.changeEmitter.fire();
    }
  }

  /**
   * Ask for one document's answer, replacing any lookup in flight for it.
   * The answer is stored only if this is still the document's lookup then.
   */
  private lookUp(uri: vscode.Uri, query: ConfigInfoQuery): Lookup {
    const key = uri.toString();
    const lookup: Lookup = { done: signal(), closed: false };
    // Whoever waits on a replaced lookup moves on to its replacement.
    this.inflight.get(key)?.done.fire();
    this.inflight.set(key, lookup);
    void query(uri)
      .then(info => {
        if (this.inflight.get(key) === lookup) {
          this.inflight.delete(key);
          this.store(key, info);
        }
      })
      .finally(lookup.done.fire);
    return lookup;
  }

  private store(key: string, info: ConfigInfo | undefined): void {
    const before = this.known.get(key);
    this.known.set(key, info);
    // Only an answer without a project config can change the mode or its reason.
    const matters = !hasProjectConfig(before) || !hasProjectConfig(info);
    if (matters && before?.kind !== info?.kind) {
      this.changeEmitter.fire();
    }
  }

  /** Forget every answer and lookup; whether any answer lacked a project config. */
  private dropAll(): boolean {
    const lookups = [...this.inflight.values()];
    this.inflight.clear();
    lookups.forEach(lookup => lookup.done.fire());
    const hadUnconfigured = [...this.known.values()].some(info => !hasProjectConfig(info));
    this.known.clear();
    return hadUnconfigured;
  }
}
