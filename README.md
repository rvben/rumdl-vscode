# rumdl - Markdown Linter for VS Code

[![Visual Studio Marketplace Version](https://vsmarketplacebadges.dev/version/rvben.rumdl.svg)](https://marketplace.visualstudio.com/items?itemName=rvben.rumdl)
[![Visual Studio Marketplace Downloads](https://vsmarketplacebadges.dev/downloads-short/rvben.rumdl.svg)](https://marketplace.visualstudio.com/items?itemName=rvben.rumdl)
[![Visual Studio Marketplace Rating](https://vsmarketplacebadges.dev/rating/rvben.rumdl.svg)](https://marketplace.visualstudio.com/items?itemName=rvben.rumdl)
[![Open VSX Version](https://img.shields.io/open-vsx/v/rvben/rumdl)](https://open-vsx.org/extension/rvben/rumdl)

A lightning-fast Markdown linter for VS Code powered by [rumdl](https://github.com/rvben/rumdl), a Rust-based linter with 97.2% markdownlint compatibility and 5x performance improvement.

## Features

✅ **Real-time linting** with 50+ rules and precise column highlighting  
✅ **One-click auto-fixes** for common issues  
✅ **5x faster** than markdownlint  
✅ **Markdownlint compatibility**  
✅ **Zero configuration** required  
✅ **Workspace-wide linting** support  
✅ **Custom rule configuration**  
✅ **Status bar integration**  
✅ **Precise error positioning** with improved column highlighting (rumdl 0.0.81+)  
✅ **Bundled rumdl binary** - no separate installation required  
✅ **Cross-platform support** with optimized binaries for all platforms  

## Installation

Requires VS Code 1.91 or later (or a compatible editor).

### From VS Code
1. **Install the extension** from the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=rvben.rumdl)
2. **That's it!** rumdl is bundled with the extension - no additional setup required

### From Cursor / VSCodium / Other VS Code Forks
1. **Install the extension** from [Open VSX Registry](https://open-vsx.org/extension/rvben/rumdl)
2. **That's it!** The extension works the same in all VS Code-compatible editors

The extension includes optimized rumdl binaries for all supported platforms:
- Windows (x64)
- macOS (Intel & Apple Silicon)
- Linux (x64 & ARM64)

### Manual Installation (Optional)

If you prefer to use your own rumdl installation:

1. Install rumdl using one of these methods:
   ```bash
   # Using Cargo (Rust)
   cargo install rumdl

   # Using pip (Python)
   pip install rumdl

   # Download binary from GitHub releases
   # See: https://github.com/rvben/rumdl/releases
   ```

2. Configure the path in VS Code settings:
   ```json
   {
     "rumdl.server.path": "/path/to/your/rumdl"
   }
   ```

## Quick Start

1. **Install the extension** from the VS Code Marketplace
2. **Install rumdl** (if not already installed):
   ```bash
   # Using cargo
   cargo install rumdl

   # Using homebrew (macOS)
   brew install rumdl

   # Using npm
   npm install -g rumdl
   ```
3. **Open a Markdown file** - linting starts automatically!

## Screenshots

### Real-time Diagnostics
![Real-time linting with error highlighting](https://via.placeholder.com/800x400/1e1e1e/ffffff?text=Real-time+Diagnostics)

### Quick Fixes
![One-click auto-fixes for common issues](https://via.placeholder.com/800x400/1e1e1e/ffffff?text=Quick+Fixes)

### Status Bar Integration
![Status bar showing server status and rule count](https://via.placeholder.com/800x400/1e1e1e/ffffff?text=Status+Bar)

## Commands

Access these commands via the Command Palette (`Cmd/Ctrl + Shift + P`):

- **`rumdl: Fix All`** - Apply all available auto-fixes to the current document
- **`rumdl: Restart Server`** - Restart the rumdl language server
- **`rumdl: Manage code block tools for this session…`** - Select which
  workspace folders may run external tools
- **`rumdl: Show Client Logs`** - View extension logs in the output panel
- **`rumdl: Show Server Logs`** - View server logs in the output panel
- **`rumdl: Check Extension Status`** - Display extension status and configuration
- **`rumdl: Test Configuration Discovery`** - Debug configuration file discovery and test rumdl settings

## External Code Block Tools

Trusting a workspace lets rumdl start the language server. External commands
for fenced code stay off until you approve them separately. To enable them,
review the project configuration and the tools it selects, then run
**rumdl: Manage code block tools for this session…** from the Command Palette.
Select the local workspace folders you trust and confirm **Allow**. The server
restarts. Even a linter can read or change files with your permissions.

Approval covers only the tool settings the server discovers at startup in each
selected folder. To use external tools configured only through
`rumdl.configPath`, move their settings into the trusted folder's
`.rumdl.toml` and approve that folder again.

A nested folder with different tool settings needs its own approval.
Add it to the workspace and select it explicitly. To revoke access, run the
command again and clear the selection. Restarting the server, changing workspace
folders or server settings, and reloading the window discard approvals.

The selected rumdl binary must list `--allow-code-block-tools <ROOT>` in
`rumdl server --help`, which rumdl 0.5.0 and later do. Older versions can run
tools by default, so the extension never starts them. If the copy it finds in
your project or on your system is too old, it uses its bundled binary and shows
a message. If `rumdl.server.path` points to an older version, the server stays
stopped: update that copy or clear the setting, then run
**rumdl: Restart Server**.

## Quieting or Turning Off Diagnostics

Reading Markdown from a project that doesn't follow rumdl's rules? Quiet rumdl's
diagnostics or turn them off for one file or the whole workspace, without
changing any files:

- **`rumdl: Set diagnostics mode for this file…`** - Also opened by clicking the
  rumdl status bar item
- **`rumdl: Set diagnostics mode for this workspace…`**
- **`rumdl: Reset diagnostics mode`** - Clear every file and workspace choice

Each offers these modes:

- **On** - Diagnostics, quick fixes and fixes as usual.
- **Quiet** - Diagnostics are shown as hints: no squiggles and no entries in the
  Problems panel, only a faint marker in the editor. Quick fixes stay available
  for the issue under the cursor, but rumdl never changes the file on its own:
  no formatting and no fix-on-save (by any of the options under
  [Fix on Save](#fix-on-save)), and the Fix All commands skip it.
- **Off** - No diagnostics or quick fixes either. Completions, link navigation
  and symbols keep working.
- **Automatic** - Clear the choice: the workspace choice applies, then
  `rumdl.diagnostics.withoutProjectConfig` (below), then On.

Choices are kept in VS Code's storage for this workspace: they last after a
restart, but never write to the project or affect other windows. A file choice
takes precedence over the workspace choice, so you can turn a single file back
on in a workspace that is off.

### Projects Without a rumdl Config

To keep rumdl out of the way in projects that never chose it, set a mode for
files that no project config applies to:

```json
{ "rumdl.diagnostics.withoutProjectConfig": "quiet" }
```

It applies when rumdl lints a file with no config file at all, or with only your
user-level config (such as `~/.config/rumdl/rumdl.toml`). A file under a
`.rumdl.toml`, `rumdl.toml`, `.config/rumdl.toml`, a `pyproject.toml` with a
`[tool.rumdl]` section, a markdownlint config, or the file named by
`rumdl.configPath` keeps its diagnostics. The rumdl server reports which config
it lints each file with, so this always matches the config rumdl actually uses,
and adding or removing a config file takes effect at once. The default, `on`,
changes nothing. A file or workspace choice takes precedence, and the status bar
tooltip says when this setting is why a file is quiet or off.

This needs the rumdl server bundled with the extension, or a rumdl server of
version 0.4.2 or later.

### Key Bindings and `when` Clauses

To bind a mode to a key, pass it as the argument:

```json
{ "key": "ctrl+alt+m", "command": "rumdl.setFileMode", "args": "off" }
```

The `rumdl.diagnosticsMode` context key (`on`, `quiet` or `off`) is available
in `when` clauses.

## Fix on Save

There are two ways to automatically fix Markdown issues when saving files:

### Option 1: `editor.codeActionsOnSave` (Recommended)

This is the standard VS Code mechanism, used by ESLint, Ruff, and other linters. It gives you fine-grained control:

```json
{
  "editor.codeActionsOnSave": {
    "source.fixAll.rumdl": "explicit"
  }
}
```

Use `"explicit"` to only fix on manual save (Cmd+S / Ctrl+S), or `"always"` to also fix on auto-save.

### Option 2: `rumdl.fixOnSave`

A simpler toggle that applies all fixes via the LSP server before saving:

```json
{
  "rumdl.fixOnSave": true
}
```

### Option 3: `editor.formatOnSave`

Uses VS Code's formatting infrastructure to apply rumdl fixes as formatting edits:

```json
{
  "[markdown]": {
    "editor.formatOnSave": true
  }
}
```

## Configuration

The extension uses VS Code's standard configuration system. Open Settings (Cmd/Ctrl + `,`) and search for "rumdl" to configure:

| Setting | Description | Default |
|---------|-------------|---------|
| `rumdl.enable` | Enable/disable the extension | `true` |
| `rumdl.fixOnSave` | Automatically fix all auto-fixable problems on save. For more control, use `editor.codeActionsOnSave` with `source.fixAll.rumdl` instead. | `false` |
| `rumdl.lint.run` | When to re-run linting (`onType`, `onSave`). Set to `onSave` to stop diagnostics from updating on every keystroke. | `"onType"` |
| `rumdl.configPath` | Path to rumdl configuration file (relative to workspace root or absolute). If not specified, rumdl will auto-discover configuration files in the workspace. | `undefined` |
| `rumdl.rules.enable` | Array of rule IDs to enable. Empty array enables all rules. | `[]` |
| `rumdl.rules.disable` | Array of rule IDs to disable | `[]` |
| `rumdl.server.path` | Path to rumdl binary. Leave empty (recommended) to use auto-detection (checks workspace `.venv`, then `node_modules`, then system PATH, then bundled binary). If the copy found is older than 0.5.0, the bundled binary is used. Set to `"rumdl"` to explicitly use system PATH (useful with version managers like Nix, mise, or asdf). Relative paths are resolved against the first workspace folder, a leading `~` expands to the home directory, and absolute paths are preserved. | `undefined` |
| `rumdl.server.logLevel` | Server log level (`error`, `warn`, `info`, `debug`, `trace`) | `"info"` |
| `rumdl.trace.server` | Trace LSP messages (`off`, `messages`, `verbose`) | `"off"` |
| `rumdl.diagnostics.deduplicate` | Remove duplicate diagnostics (useful if multiple markdown linters are active) | `true` |
| `rumdl.diagnostics.withoutProjectConfig` | Diagnostics mode (`on`, `quiet`, `off`) for files no rumdl or markdownlint project config applies to. See [Projects Without a rumdl Config](#projects-without-a-rumdl-config). | `"on"` |
| `rumdl.linkCompletions.enable` | Provide file path and heading anchor completions inside markdown link targets | `true` |
| `rumdl.linkCompletions.contentRoots` | Root directories used to resolve absolute link completions (paths starting with `/`). Relative entries resolve against each workspace folder. When empty, workspace folders are used. | `[]` |
| `rumdl.linkNavigation.enable` | Provide hover preview, go-to-definition, find-references, and rename for markdown links. Disable to avoid conflicts with other markdown extensions. | `true` |
| `rumdl.symbols.enable` | Provide document and workspace symbols for markdown headings; VS Code's built-in Markdown support already provides these, so enabling this only duplicates every heading. | `false` |

### Project Configuration

Create a `.rumdl.toml` file in your project root for project-specific settings:

```toml
# Global rule and file selection
[global]
enable = ["MD001", "MD003", "MD022"]
disable = ["MD013", "MD033"]
include = ["**/*.md", "**/*.markdown"]
exclude = ["node_modules", "target"]
respect-gitignore = true

# Rule-specific configuration
[MD013]
line-length = 120
code-blocks = false

[MD003]
style = "atx"
```

## Supported File Types

rumdl activates by a document's **language**, not its file extension. It
attaches to any document whose language is one of the following (VS Code assigns
most of these based on the file's name or extension; another extension assigns
`python-markdown`):

| Language ID | Files |
|-------------|-------|
| `markdown` | `.md`, `.markdown`, `.mdown`, `.mkd` |
| `mdx` | `.mdx` |
| `prompt` | `*.prompt.md` |
| `instructions` | `*.instructions.md` |
| `chatagent` | `*.agent.md` |
| `skill` | `SKILL.md` |
| `python-markdown` | Pages of Zensical and MkDocs projects, when [Zensical Studio](https://open-vsx.org/extension/zensical/zensical-studio) is installed |

The `prompt`, `instructions`, `chatagent`, and `skill` languages are VS Code's
chat customization files and require a recent VS Code version; where they aren't
available, those files open as `markdown` or plain text. rumdl processes all
supported types as Markdown. See [Fix on Save](#fix-on-save) to apply fixes
automatically.

rumdl lints the pages of Zensical and MkDocs sites (Markdown files under the
site's `docs_dir`) with its MkDocs flavor, so admonitions, tabs and other MkDocs
syntax are linted correctly without configuration. See
[MkDocs and Zensical sites](https://rumdl.dev/flavors/#mkdocs-and-zensical-sites)
for how rumdl finds the site. To choose the flavor yourself, for example for
Markdown outside the docs directory or to opt out with `"standard"`, set it in
your rumdl config:

```toml
# .rumdl.toml
[global]
flavor = "mkdocs"
```

## Performance

rumdl is built for speed:

| Tool | Time (1000 files) | Relative Speed |
|------|-------------------|----------------|
| rumdl | 0.8s | **5x faster** |
| markdownlint | 4.2s | baseline |

## Rule Compatibility

rumdl supports 97.2% of markdownlint rules:

- ✅ **50+ rules** fully implemented
- ✅ **Auto-fixes** for 40+ rules
- ✅ **Custom configuration** support
- ✅ **Same rule IDs** as markdownlint

See the [full rule list](https://github.com/rvben/rumdl#rules) for details.

## Troubleshooting

### rumdl not found

If you see "rumdl executable not found":

1. **Install rumdl**: Follow the [installation guide](https://github.com/rvben/rumdl#installation)
2. **Check PATH**: Ensure rumdl is in your system PATH
3. **Set custom path**: Configure `rumdl.server.path` in settings

### Server not starting

If the server fails to start:

1. **Check logs**: Use "rumdl: Show client logs" command
2. **Verify installation**: Run `rumdl --version` in terminal
3. **Restart server**: Use "rumdl: Restart Server" command
4. **Check configuration**: Ensure `.rumdl.toml` is valid

### Performance issues

If linting feels slow:

1. **Check file size**: Very large files (>1MB) may be slower
2. **Exclude patterns**: Add exclusions for generated files
3. **Reduce rules**: Disable unused rules in configuration

## Development

### Building from Source

```bash
# Clone the repository
git clone https://github.com/rvben/rumdl-vscode.git
cd rumdl-vscode

# Install dependencies
npm install

# Build the extension
npm run compile

# Run in development mode
npm run watch
```

### Dependency security

The language client requires VS Code 1.91 or later. The scoped npm overrides
replace glob 13 with the patched direct glob dependency and minimatch 10 with
minimatch 11.0.4 or later. Upstream tools still request the vulnerable majors
([glob advisory](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4),
[minimatch advisory](https://github.com/advisories/GHSA-g3hv-75wg-m249)).
The language client is pinned while `patch-package` removes its two obsolete
`makeRe()` checks; minimatch 11 performs matching without compiling a regular
expression. Installation and webpack builds fail if that patch cannot be applied.
Keep `npm audit` enabled; remove these overrides once upstream dependencies use
the patched versions themselves.

### Testing

```bash
# Run linting
npm run lint
```

## Contributing

We welcome contributions! Please check the repository for contribution guidelines.

### Reporting Issues

When reporting issues, please include:

1. **VS Code version**
2. **Extension version**
3. **rumdl version** (`rumdl --version`)
4. **Debug information** (use "rumdl: Print debug information")
5. **Sample Markdown file** that reproduces the issue

## License

This extension is licensed under the [MIT License](LICENSE).

## Related Projects

- [rumdl](https://github.com/rvben/rumdl) - The core Rust-based linter
- [markdownlint](https://github.com/DavidAnson/markdownlint) - The original JavaScript linter
- [markdownlint-cli2](https://github.com/DavidAnson/markdownlint-cli2) - Command-line interface

## Changelog

See [CHANGELOG.md](CHANGELOG.md) for release history.

---

**Enjoy lightning-fast Markdown linting with rumdl!** ⚡
