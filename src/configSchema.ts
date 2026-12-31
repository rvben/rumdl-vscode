/**
 * Auto-generated from rumdl JSON schema
 * DO NOT EDIT MANUALLY - Run 'npm run sync-schema' to regenerate
 *
 * Generated: 2026-12-31T13:00:23.258Z
 */

export interface GlobalConfig {
  /** Rules to enable exclusively. Omit this setting to use the default rules.
An explicitly empty list selects an empty base rule set. */
  enable?: any[];
  /** Disabled rules */
  disable?: any[];
  /** Files to exclude. Glob patterns, relative to the project root; a
leading `~/` expands to the home directory and absolute paths are
matched as written. */
  exclude?: string[];
  /** Files to include. Glob patterns, relative to the project root; a
leading `~/` expands to the home directory and absolute paths are
matched as written. */
  include?: string[];
  /** Respect .gitignore, .ignore and git exclude files when scanning
directories. .markdownlintignore applies regardless, and explicitly
named files bypass both. */
  'respect-gitignore'?: boolean;
  /** Global line length setting (used by MD013 and other rules if not overridden) */
  'line-length'?: string;
  /** Output format for linting results, in any case. One of `text`, `full`, `concise`, `grouped`, `json`, `json-lines`, `jsonlines`, `github`, `gitlab`, `pylint`, `azure`, `sarif`, `junit`. */
  'output-format'?: string;
  /** Rules allowed to apply automatic fixes. An empty list allows all otherwise eligible fixes.
A nonempty list limits fixes to the listed rules. Other enabled rules still report violations. */
  fixable?: any[];
  /** Rules whose fixes are blocked even when listed in fixable. An empty list blocks no fixes.
These rules still report violations when enabled. */
  unfixable?: any[];
  /** Markdown flavor/dialect to use (mkdocs, gfm, commonmark, etc.)
When set, adjusts parsing and validation rules for that specific Markdown variant */
  flavor?: string;
  /** How `$...$` inline math is recognized where a rule must keep a math span unbroken
(for example MD013 reflow): `any-pair-of-dollar-signs`, `pandoc` or `arithmatex`.
When unset, every flavor uses `any-pair-of-dollar-signs`, the long-standing behavior. */
  'dollar-math'?: any;
  /** \[DEPRECATED\] Whether to enforce exclude patterns for explicitly passed paths.
This option is deprecated as of v0.0.156 and has no effect.
Exclude patterns are now always respected, even for explicitly provided files.
This prevents duplication between rumdl config and tool configs like pre-commit. */
  'force-exclude'?: boolean;
  /** Directory to store cache files (default: .rumdl_cache).
A leading `~/` expands to the home directory; a relative path resolves
against the project root. A project's configuration can only name a
directory inside the project; user configuration can name any.
Can also be set via --cache-dir CLI flag or RUMDL_CACHE_DIR environment variable */
  'cache-dir'?: string | null;
  /** Whether caching is enabled (default: true)
Can also be disabled via --no-cache CLI flag */
  cache?: boolean;
  /** Additional rules to enable on top of the base set (additive).
The keyword "ALL" enables every rule, opt-in rules included. */
  'extend-enable'?: any[];
  /** Additional rules to disable on top of the base set (additive).
The keyword "ALL" disables every rule. */
  'extend-disable'?: any[];
  /** Whether to read settings from `.editorconfig` files (default: false).
When enabled, the `.editorconfig` properties that map onto rumdl
settings fill in anything no rumdl config sets, resolved per file so
section globs and nested `.editorconfig` files apply as written. */
  editorconfig?: boolean;
}

export const GLOBAL_PROPERTIES = [
  'enable',
  'disable',
  'exclude',
  'include',
  'respect-gitignore',
  'line-length',
  'output-format',
  'fixable',
  'unfixable',
  'flavor',
  'dollar-math',
  'force-exclude',
  'cache-dir',
  'cache',
  'extend-enable',
  'extend-disable',
  'editorconfig',
];

export const RULE_NAMES = [
  'MD001',
  'MD003',
  'MD004',
  'MD005',
  'MD007',
  'MD009',
  'MD010',
  'MD011',
  'MD012',
  'MD013',
  'MD014',
  'MD018',
  'MD019',
  'MD020',
  'MD021',
  'MD022',
  'MD023',
  'MD024',
  'MD025',
  'MD026',
  'MD027',
  'MD028',
  'MD029',
  'MD030',
  'MD031',
  'MD032',
  'MD033',
  'MD034',
  'MD035',
  'MD036',
  'MD037',
  'MD038',
  'MD039',
  'MD040',
  'MD041',
  'MD042',
  'MD043',
  'MD044',
  'MD045',
  'MD046',
  'MD047',
  'MD048',
  'MD049',
  'MD050',
  'MD051',
  'MD052',
  'MD053',
  'MD054',
  'MD055',
  'MD056',
  'MD057',
  'MD058',
  'MD059',
  'MD060',
  'MD061',
  'MD062',
  'MD063',
  'MD064',
  'MD065',
  'MD066',
  'MD067',
  'MD068',
  'MD069',
  'MD070',
  'MD071',
  'MD072',
  'MD073',
  'MD074',
  'MD075',
  'MD076',
  'MD077',
  'MD078',
  'MD079',
  'MD080',
  'MD081',
  'MD082',
  'MD083',
  'MD084',
  'MD085',
  'MD086',
  'MD087',
  'MD088',
  'MD089',
  'MD090',
  'MD091',
  'MD092',
  'MD093',
  'MD094',
  'MD095',
  'MD096',
  'MD097',
  'MD098',
  'MD099',
  'MD100',
  'MD101',
  'MD102',
];

// Maps a rule's canonical kebab-case name or extra alias (lowercased) to its
// MD### code. The CLI accepts any of these as a TOML section name in place
// of the code, e.g. [line-length] / [rules.line-length] / [tool.rumdl.line-length]
// are all equivalent to [MD013] / [rules.MD013] / [tool.rumdl.MD013].
export const RULE_ALIASES: Record<string, string> = {
  'heading-increment': 'MD001',
  'heading-style': 'MD003',
  'ul-style': 'MD004',
  'list-indent': 'MD005',
  'ul-indent': 'MD007',
  'no-trailing-spaces': 'MD009',
  'no-hard-tabs': 'MD010',
  'no-reversed-links': 'MD011',
  'no-multiple-blanks': 'MD012',
  'line-length': 'MD013',
  'commands-show-output': 'MD014',
  'no-missing-space-atx': 'MD018',
  'no-multiple-space-atx': 'MD019',
  'no-missing-space-closed-atx': 'MD020',
  'no-multiple-space-closed-atx': 'MD021',
  'blanks-around-headings': 'MD022',
  'heading-start-left': 'MD023',
  'no-duplicate-heading': 'MD024',
  'single-title': 'MD025',
  'single-h1': 'MD025',
  'no-trailing-punctuation': 'MD026',
  'no-multiple-space-blockquote': 'MD027',
  'no-blanks-blockquote': 'MD028',
  'ol-prefix': 'MD029',
  'list-marker-space': 'MD030',
  'blanks-around-fences': 'MD031',
  'blanks-around-lists': 'MD032',
  'no-inline-html': 'MD033',
  'no-bare-urls': 'MD034',
  'hr-style': 'MD035',
  'no-emphasis-as-heading': 'MD036',
  'no-space-in-emphasis': 'MD037',
  'no-space-in-code': 'MD038',
  'no-space-in-links': 'MD039',
  'fenced-code-language': 'MD040',
  'first-line-heading': 'MD041',
  'first-line-h1': 'MD041',
  'no-empty-links': 'MD042',
  'required-headings': 'MD043',
  'proper-names': 'MD044',
  'no-alt-text': 'MD045',
  'code-block-style': 'MD046',
  'single-trailing-newline': 'MD047',
  'code-fence-style': 'MD048',
  'emphasis-style': 'MD049',
  'strong-style': 'MD050',
  'link-fragments': 'MD051',
  'reference-links-images': 'MD052',
  'link-image-reference-definitions': 'MD053',
  'link-image-style': 'MD054',
  'table-pipe-style': 'MD055',
  'table-column-count': 'MD056',
  'existing-relative-links': 'MD057',
  'blanks-around-tables': 'MD058',
  'descriptive-link-text': 'MD059',
  'table-format': 'MD060',
  'table-cell-alignment': 'MD060',
  'table-column-style': 'MD060',
  'forbidden-terms': 'MD061',
  'link-destination-whitespace': 'MD062',
  'no-space-in-link-destination': 'MD062',
  'heading-capitalization': 'MD063',
  'no-multiple-consecutive-spaces': 'MD064',
  'blanks-around-horizontal-rules': 'MD065',
  'footnote-validation': 'MD066',
  'footnote-definition-order': 'MD067',
  'empty-footnote-definition': 'MD068',
  'no-duplicate-list-markers': 'MD069',
  'nested-code-fence': 'MD070',
  'blank-line-after-frontmatter': 'MD071',
  'frontmatter-key-sort': 'MD072',
  'toc-validation': 'MD073',
  'mkdocs-nav': 'MD074',
  'orphaned-table-rows': 'MD075',
  'list-item-spacing': 'MD076',
  'list-continuation-indent': 'MD077',
  'missing-chunk-labels': 'MD078',
  'chunk-label-spaces': 'MD079',
  'heading-anchor-collision': 'MD080',
  'no-excessive-emphasis': 'MD081',
  'no-empty-sections': 'MD082',
  mojibake: 'MD083',
  'invisible-characters': 'MD084',
  'paragraph-continuation-indent': 'MD085',
  'no-unclosed-comments': 'MD086',
  'unused-disable-comment': 'MD087',
  'quotes-dashes': 'MD088',
  'cjk-spacing': 'MD089',
  'no-hr-before-heading': 'MD090',
  'no-markdown-in-html': 'MD091',
  'merge-conflict': 'MD092',
  'no-formatting-in-headings': 'MD093',
  'invalid-encoding': 'MD094',
  'link-confusables': 'MD095',
  'table-sort': 'MD096',
  'no-formatting-in-table-headers': 'MD097',
  'blanket-disable': 'MD098',
  'literal-unicode': 'MD099',
  'unnecessary-escape': 'MD100',
  'closing-fence-indent': 'MD101',
  'link-boundaries': 'MD102',
};
