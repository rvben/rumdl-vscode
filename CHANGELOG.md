# Changelog

## [0.3.0](https://github.com/rvben/rumdl-vscode/compare/v0.2.8...v0.3.0) - 2027-01-01

### Breaking Changes

- External code block tools now stay off until you approve them. In earlier versions, opening a Markdown file in a trusted workspace could run commands that the project's rumdl configuration selects. To allow them, run `rumdl: Manage code block tools for this session…` and select the folders you trust. Approval ends when the server restarts. Other diagnostics and fixes work without approval ([896573a](https://github.com/rvben/rumdl-vscode/commit/896573a585138f9a7e776f55829a3a2b16e6dc2a)).
- The extension needs rumdl 0.5.0 or later. If the copy it finds in your project or on your system is older, it uses its bundled rumdl instead and shows a message, so results can differ from that copy until you update it. If `rumdl.server.path` points to an older version, the server does not start until you update that copy or clear the setting.

### Changed

- Bundle rumdl v0.5.0 and update its configuration schema, which adds the MD073 `required-over-lines` setting. The [rumdl v0.5.0 release notes](https://github.com/rvben/rumdl/releases/tag/v0.5.0) list the rule fixes.

### Fixed

- **deps**: update js-yaml and glob, which are used only to build and test the extension, to versions without known security advisories ([6fb2220](https://github.com/rvben/rumdl-vscode/commit/6fb222095a53c68daca4ad7076eb48a6dcdcdc25)).

## [0.2.8](https://github.com/rvben/rumdl-vscode/compare/v0.2.7...v0.2.8) - 2026-12-30

### Changed

- Bundle rumdl v0.4.5 and update its configuration schema. With the new `[global]` setting `dollar-math = "pandoc"`, MD013 no longer treats amounts such as `$5 to $10` as math when it wraps text. The [rumdl v0.4.5 release notes](https://github.com/rvben/rumdl/releases/tag/v0.4.5) list the rule fixes.

### Fixed

- `"all"` now works in the `rumdl.rules.enable` and `rumdl.rules.disable` settings. It used to turn every rule off in the first and do nothing in the second.
- A rule name that does not exist in these settings is now reported in the rumdl output log, with a suggestion when a known name is close.
- **deps**: update minimatch to 11.0.28, which fixes a denial-of-service advisory ([GHSA-p9q2-3w37-w9wr](https://github.com/advisories/GHSA-p9q2-3w37-w9wr)).

## [0.2.7](https://github.com/rvben/rumdl-vscode/compare/v0.2.6...v0.2.7) - 2026-12-23

### Added

- **diagnostics-mode**: quiet or hide diagnostics for files without a project config ([7e0a3be](https://github.com/rvben/rumdl-vscode/commit/7e0a3bea530a6f04507689b76d790dfa0258d099))
- **diagnostics-mode**: add a quiet mode that shows issues as hints ([3f4a0f9](https://github.com/rvben/rumdl-vscode/commit/3f4a0f9eea88fcca5166b5bd095020844d23f551))

## [0.2.6](https://github.com/rvben/rumdl-vscode/compare/v0.2.5...v0.2.6) - 2026-12-09

### Added

- Turn rumdl diagnostics off for one file or the whole workspace with the `rumdl: Set diagnostics mode` commands or by clicking the status bar item, without changing any files. A file that is off gets no diagnostics, quick fixes, formatting or fix-on-save, and the Fix All commands skip it ([0978433](https://github.com/rvben/rumdl-vscode/commit/0978433d9fba18d48692d6e5c415cde0e1e0ac24), [8d42057](https://github.com/rvben/rumdl-vscode/commit/8d4205707647a1bc6c98e64ba465fe860a813c8d))

## [0.2.5](https://github.com/rvben/rumdl-vscode/compare/v0.2.4...v0.2.5) - 2026-12-08

### Changed

- Bundle rumdl v0.4.1 and update its configuration schema. rumdl now lints the pages of MkDocs and Zensical sites with its MkDocs flavor without configuration, and MD052 points out a reference definition that continues a paragraph.

## [0.2.4](https://github.com/rvben/rumdl-vscode/compare/v0.2.3...v0.2.4) - 2026-12-05

### Fixed

- Bundle rumdl v0.3.11 and update its configuration schema.
- **release**: refresh pending bundle updates without overwriting manual changes ([66ce1dc](https://github.com/rvben/rumdl-vscode/commit/66ce1dc1e8323165b141b1c25286d665ca2e96b9))

## [0.2.3](https://github.com/rvben/rumdl-vscode/compare/v0.2.2...v0.2.3) - 2026-12-05

### Added

- lint the python-markdown language Zensical Studio assigns ([2bd6952](https://github.com/rvben/rumdl-vscode/commit/2bd69521da046e143c6c167810cac1d9e4e122d1))

### Fixed

- **deps**: patch cross-spawn and minimatch advisories ([2e07e71](https://github.com/rvben/rumdl-vscode/commit/2e07e7153ab00c76363f9df3853721d2f59cb2fa))
- **config**: accept ALL selectors and refresh diagnostics per document ([200eea1](https://github.com/rvben/rumdl-vscode/commit/200eea14d84e9cf1d361c548cd09bdd09ebd0c5b))

## [0.2.2](https://github.com/rvben/rumdl-vscode/compare/v0.2.1...v0.2.2) - 2026-11-18

### Added

- add a setting to disable rumdl document symbols ([7629041](https://github.com/rvben/rumdl-vscode/commit/762904142ab11e521da4187c5551708a230908f2))

### Fixed

- **release**: respect protected main for extension releases ([2810e23](https://github.com/rvben/rumdl-vscode/commit/2810e234c85e4a97086b76367b0f98d7947c74ec))

## [0.2.1](https://github.com/rvben/rumdl-vscode/compare/v0.2.0...v0.2.1) - 2026-11-10

### Changed

- Bundle rumdl v0.3.3.

## [0.2.0](https://github.com/rvben/rumdl-vscode/compare/v0.1.30...v0.2.0) - 2026-11-03

### Changed

- **Compatibility:** VS Code 1.91.0 or newer is now required (previously 1.82.0). Older editors can continue using v0.1.30.

### Fixed

- Resolve transitive glob and minimatch security advisories, with regression coverage for file matching and language-server output during restarts.
- **deps**: upgrade glob to its patched major version ([46914bd](https://github.com/rvben/rumdl-vscode/commit/46914bd6a1e8c689e95adc22eca18a9e03060d69))

### Breaking Changes

- **deps**: resolve transitive glob and minimatch advisories ([2a054e7](https://github.com/rvben/rumdl-vscode/commit/2a054e798a3a048c1edb4cd38bcaf94b4e838405))

## [0.1.30](https://github.com/rvben/rumdl-vscode/compare/v0.1.29...v0.1.30) - 2026-10-28

### Fixed

- **deps**: use patched publishing and build dependencies ([961d64d](https://github.com/rvben/rumdl-vscode/commit/961d64dba4dd872f1cb7455ccf15834b5df04002))

## [0.1.29](https://github.com/rvben/rumdl-vscode/compare/v0.1.28...v0.1.29) - 2026-10-27

## [0.1.28](https://github.com/rvben/rumdl-vscode/compare/v0.1.27...v0.1.28) - 2026-10-20

### Fixed

- secure dependencies and publish the exact release commit ([b39575c](https://github.com/rvben/rumdl-vscode/commit/b39575cb06e46f0e49c6e211c551d19d97502318))

## [0.1.27](https://github.com/rvben/rumdl-vscode/compare/v0.1.26...v0.1.27) - 2026-10-17

## [0.1.26](https://github.com/rvben/rumdl-vscode/compare/v0.1.25...v0.1.26) - 2026-10-09

### Fixed

- **release**: let a rerun of the release job reuse an existing GitHub release ([8adc886](https://github.com/rvben/rumdl-vscode/commit/8adc886e28cf1af62546725bcb30d24da81d2a9e))

## [0.1.25](https://github.com/rvben/rumdl-vscode/compare/v0.1.24...v0.1.25) - 2026-09-29

## [0.1.24](https://github.com/rvben/rumdl-vscode/compare/v0.1.23...v0.1.24) - 2026-09-23

## [0.1.23](https://github.com/rvben/rumdl-vscode/compare/v0.1.22...v0.1.23) - 2026-09-23

## [0.1.22](https://github.com/rvben/rumdl-vscode/compare/v0.1.21...v0.1.22) - 2026-09-23

## [0.1.21](https://github.com/rvben/rumdl-vscode/compare/v0.1.20...v0.1.21) - 2026-09-20

## [0.1.20](https://github.com/rvben/rumdl-vscode/compare/v0.1.19...v0.1.20) - 2026-09-18

### Fixed

- **deps**: drop redundant typescript-eslint sub-package deps ([1c69854](https://github.com/rvben/rumdl-vscode/commit/1c698541acc6453347b7120d2827360eee7ab2ee))

## [0.1.19](https://github.com/rvben/rumdl-vscode/compare/v0.1.18...v0.1.19) - 2026-09-11

## [0.1.18](https://github.com/rvben/rumdl-vscode/compare/v0.1.17...v0.1.18) - 2026-09-11

## [0.1.17](https://github.com/rvben/rumdl-vscode/compare/v0.1.16...v0.1.17) - 2026-09-11

## [0.1.16](https://github.com/rvben/rumdl-vscode/compare/v0.1.15...v0.1.16) - 2026-09-10

## [0.1.15](https://github.com/rvben/rumdl-vscode/compare/v0.1.14...v0.1.15) - 2026-09-10

## [0.1.14](https://github.com/rvben/rumdl-vscode/compare/v0.1.13...v0.1.14) - 2026-09-08

## [0.1.13](https://github.com/rvben/rumdl-vscode/compare/v0.1.12...v0.1.13) - 2026-09-08

### Fixed

- **packaging**: ship only runtime assets and user documentation ([948b11f](https://github.com/rvben/rumdl-vscode/commit/948b11fec0c67d383897e2d6e675c9c52ac64f87))

## [0.1.12](https://github.com/rvben/rumdl-vscode/compare/v0.1.11...v0.1.12) - 2026-09-07

### Fixed

- **deps**: resolve runtime and development security advisories ([3ac9095](https://github.com/rvben/rumdl-vscode/commit/3ac9095f1148247ebed5c223fb53d97c71dcce4c))

## [0.1.11](https://github.com/rvben/rumdl-vscode/compare/v0.1.10...v0.1.11) - 2026-09-07

## [0.1.10](https://github.com/rvben/rumdl-vscode/compare/v0.1.9...v0.1.10) - 2026-09-06

## [0.1.9](https://github.com/rvben/rumdl-vscode/compare/v0.1.8...v0.1.9) - 2026-09-05

## [0.1.8](https://github.com/rvben/rumdl-vscode/compare/v0.1.7...v0.1.8) - 2026-09-04

## [0.1.7](https://github.com/rvben/rumdl-vscode/compare/v0.1.6...v0.1.7) - 2026-09-03

## [0.1.6](https://github.com/rvben/rumdl-vscode/compare/v0.1.5...v0.1.6) - 2026-09-02

## [0.1.5](https://github.com/rvben/rumdl-vscode/compare/v0.1.4...v0.1.5) - 2026-08-27

## [0.1.4](https://github.com/rvben/rumdl-vscode/compare/v0.1.3...v0.1.4) - 2026-08-26

## [0.1.3](https://github.com/rvben/rumdl-vscode/compare/v0.1.2...v0.1.3) - 2026-08-22

## [0.1.2](https://github.com/rvben/rumdl-vscode/compare/v0.1.1...v0.1.2) - 2026-08-22

## [0.1.1](https://github.com/rvben/rumdl-vscode/compare/v0.1.0...v0.1.1) - 2026-08-22

### Fixed

- **extension**: align fix-all and configuration behavior ([29a1773](https://github.com/rvben/rumdl-vscode/commit/29a177335b7348ed093582e3ebcbca88cd555fa9))
- **client**: harden server lifecycle and trust handling ([ce14986](https://github.com/rvben/rumdl-vscode/commit/ce149861d8c34b4548b510631006ad29055c38cc))

## [0.1.0](https://github.com/rvben/rumdl-vscode/compare/v0.0.307...v0.1.0) - 2026-08-22

### Fixed

- **lint**: keep on-save diagnostics stable for linked documents ([7606d0e](https://github.com/rvben/rumdl-vscode/commit/7606d0e6dbc034aa7cfb5d36b2e09581b2152be7))

## [0.0.307](https://github.com/rvben/rumdl-vscode/compare/v0.0.306...v0.0.307) - 2026-08-21

### Added

- **lint**: add rumdl.lint.run to control when linting re-runs ([bf89446](https://github.com/rvben/rumdl-vscode/commit/bf8944643a83ab539b1bcca25baa1566357093c8))

### Fixed

- **diagnostics**: deduplicate the diagnostics the editor receives ([02b1a0f](https://github.com/rvben/rumdl-vscode/commit/02b1a0f6af6a2f32361bb99b0a1bc6624587ed32))
- **config**: recognise section headers followed by a comment ([2c9bebe](https://github.com/rvben/rumdl-vscode/commit/2c9bebe7a7f37f5b042b2fe11caf5cc4ab4b936a))
- **config**: parse configuration files as TOML 1.0 ([ccdd445](https://github.com/rvben/rumdl-vscode/commit/ccdd445251affcf1b2d96ce24a86b2b06798850b))

## [0.0.306](https://github.com/rvben/rumdl-vscode/compare/v0.0.305...v0.0.306) - 2026-08-19

## [0.0.305](https://github.com/rvben/rumdl-vscode/compare/v0.0.304...v0.0.305) - 2026-08-18

## [0.0.304](https://github.com/rvben/rumdl-vscode/compare/v0.0.303...v0.0.304) - 2026-08-18

## [0.0.303](https://github.com/rvben/rumdl-vscode/compare/v0.0.302...v0.0.303) - 2026-08-12

## [0.0.302](https://github.com/rvben/rumdl-vscode/compare/v0.0.301...v0.0.302) - 2026-08-11

### Fixed

- **release**: publish each VSIX independently so one failure cannot strand the rest ([2147ef4](https://github.com/rvben/rumdl-vscode/commit/2147ef4f072ca6dae7bad56a48b46c76fb150cca))

## [0.0.301](https://github.com/rvben/rumdl-vscode/compare/v0.0.300...v0.0.301) - 2026-08-10

## [0.0.300](https://github.com/rvben/rumdl-vscode/compare/v0.0.299...v0.0.300) - 2026-08-05

## [0.0.299](https://github.com/rvben/rumdl-vscode/compare/v0.0.298...v0.0.299) - 2026-08-05

## [0.0.298](https://github.com/rvben/rumdl-vscode/compare/v0.0.297...v0.0.298) - 2026-08-04

## [0.0.297](https://github.com/rvben/rumdl-vscode/compare/v0.0.296...v0.0.297) - 2026-08-02

## [0.0.296](https://github.com/rvben/rumdl-vscode/compare/v0.0.295...v0.0.296) - 2026-08-01

## [0.0.295](https://github.com/rvben/rumdl-vscode/compare/v0.0.294...v0.0.295) - 2026-07-31

## [0.0.294](https://github.com/rvben/rumdl-vscode/compare/v0.0.293...v0.0.294) - 2026-07-29

## [0.0.293](https://github.com/rvben/rumdl-vscode/compare/v0.0.292...v0.0.293) - 2026-07-28

## [0.0.292](https://github.com/rvben/rumdl-vscode/compare/v0.0.291...v0.0.292) - 2026-07-28

## [0.0.291](https://github.com/rvben/rumdl-vscode/compare/v0.0.290...v0.0.291) - 2026-07-24

## [0.0.290](https://github.com/rvben/rumdl-vscode/compare/v0.0.289...v0.0.290) - 2026-07-24

## [0.0.289](https://github.com/rvben/rumdl-vscode/compare/v0.0.288...v0.0.289) - 2026-07-23

## [0.0.288](https://github.com/rvben/rumdl-vscode/compare/v0.0.287...v0.0.288) - 2026-07-22

## [0.0.287](https://github.com/rvben/rumdl-vscode/compare/v0.0.286...v0.0.287) - 2026-07-21

## [0.0.286](https://github.com/rvben/rumdl-vscode/compare/v0.0.285...v0.0.286) - 2026-07-20

## [0.0.285](https://github.com/rvben/rumdl-vscode/compare/v0.0.284...v0.0.285) - 2026-07-19

## [0.0.284](https://github.com/rvben/rumdl-vscode/compare/v0.0.283...v0.0.284) - 2026-07-18

## [0.0.283](https://github.com/rvben/rumdl-vscode/compare/v0.0.282...v0.0.283) - 2026-07-17

## [0.0.282](https://github.com/rvben/rumdl-vscode/compare/v0.0.281...v0.0.282) - 2026-07-14

## [0.0.281](https://github.com/rvben/rumdl-vscode/compare/v0.0.280...v0.0.281) - 2026-07-14

## [0.0.280](https://github.com/rvben/rumdl-vscode/compare/v0.0.279...v0.0.280) - 2026-07-13

### Fixed

- **config**: validate pyproject.toml [tool.rumdl] natively instead of lossy conversion ([84ea737](https://github.com/rvben/rumdl-vscode/commit/84ea737f5d53a0822e995f632cca5db2d9c1601f))

## [0.0.279](https://github.com/rvben/rumdl-vscode/compare/v0.0.278...v0.0.279) - 2026-07-12

## [0.0.278](https://github.com/rvben/rumdl-vscode/compare/v0.0.277...v0.0.278) - 2026-07-09

## [0.0.277](https://github.com/rvben/rumdl-vscode/compare/v0.0.276...v0.0.277) - 2026-07-09

### Added

- lint prompt-file language types by language ID ([d35e79d](https://github.com/rvben/rumdl-vscode/commit/d35e79d1eaf030c0da1d8a950d52f9014965296f))

### Fixed

- run install/version checks from the workspace cwd (#149) ([2d76db7](https://github.com/rvben/rumdl-vscode/commit/2d76db761e9c84626520972fb6acd21887d32b9e))

## [0.0.276](https://github.com/rvben/rumdl-vscode/compare/v0.0.275...v0.0.276) - 2026-06-30

## [0.0.275](https://github.com/rvben/rumdl-vscode/compare/v0.0.274...v0.0.275) - 2026-06-29

## [0.0.274](https://github.com/rvben/rumdl-vscode/compare/v0.0.273...v0.0.274) - 2026-06-28

## [0.0.273](https://github.com/rvben/rumdl-vscode/compare/v0.0.272...v0.0.273) - 2026-06-25

## [0.0.272](https://github.com/rvben/rumdl-vscode/compare/v0.0.271...v0.0.272) - 2026-06-23

## [0.0.271](https://github.com/rvben/rumdl-vscode/compare/v0.0.270...v0.0.271) - 2026-06-23

### Fixed

- **deps**: align @typescript-eslint packages to 8.61.1 to satisfy peer dep ([8fb7555](https://github.com/rvben/rumdl-vscode/commit/8fb755581c7b98f63ccb658b3ae37296e0c75280))

## [0.0.270](https://github.com/rvben/rumdl-vscode/compare/v0.0.269...v0.0.270) - 2026-06-19

## [0.0.269](https://github.com/rvben/rumdl-vscode/compare/v0.0.268...v0.0.269) - 2026-06-18

## [0.0.268](https://github.com/rvben/rumdl-vscode/compare/v0.0.267...v0.0.268) - 2026-06-16

### Fixed

- make workspace-resolved rumdl binaries executable on discovery ([1a5c2f8](https://github.com/rvben/rumdl-vscode/commit/1a5c2f8da2fbb14732057b043068ad399f4ffc4d))

## [0.0.267](https://github.com/rvben/rumdl-vscode/compare/v0.0.266...v0.0.267) - 2026-06-15

## [0.0.266](https://github.com/rvben/rumdl-vscode/compare/v0.0.265...v0.0.266) - 2026-06-13

## [0.0.265](https://github.com/rvben/rumdl-vscode/compare/v0.0.264...v0.0.265) - 2026-06-12

## [0.0.264](https://github.com/rvben/rumdl-vscode/compare/v0.0.263...v0.0.264) - 2026-06-11

## [0.0.263](https://github.com/rvben/rumdl-vscode/compare/v0.0.262...v0.0.263) - 2026-06-11

## [0.0.262](https://github.com/rvben/rumdl-vscode/compare/v0.0.261...v0.0.262) - 2026-06-11

## [0.0.261](https://github.com/rvben/rumdl-vscode/compare/v0.0.260...v0.0.261) - 2026-06-10

## [0.0.260](https://github.com/rvben/rumdl-vscode/compare/v0.0.259...v0.0.260) - 2026-06-10

## [0.0.259](https://github.com/rvben/rumdl-vscode/compare/v0.0.258...v0.0.259) - 2026-06-08

## [0.0.258](https://github.com/rvben/rumdl-vscode/compare/v0.0.257...v0.0.258) - 2026-06-06

## [0.0.257](https://github.com/rvben/rumdl-vscode/compare/v0.0.256...v0.0.257) - 2026-06-05

### Added

- **completion**: add linkCompletions.contentRoots setting ([410f649](https://github.com/rvben/rumdl-vscode/commit/410f6496ccd9b77a3d72d10ad1e08ee3caddd13a))

## [0.0.256] - 2026-06-03

### Changed
- Updated bundled rumdl to v0.2.7


## [0.0.255] - 2026-06-03

### Changed
- Updated bundled rumdl to v0.2.6


## [0.0.254] - 2026-06-02

### Changed
- Updated bundled rumdl to v0.2.5


## [0.0.253] - 2026-05-29

### Changed
- Updated bundled rumdl to v0.2.4


## [0.0.252] - 2026-05-27

### Changed
- Updated bundled rumdl to v0.2.3


## [0.0.251] - 2026-05-26

### Changed
- Updated bundled rumdl to v0.2.2


## [0.0.250] - 2026-05-26

### Changed
- Updated bundled rumdl to v0.2.1


## [0.0.249] - 2026-05-22

### Changed
- Updated bundled rumdl to v0.2.0


## [0.0.248] - 2026-05-21

### Changed
- Updated bundled rumdl to v0.1.96


## [0.0.247] - 2026-05-19

### Changed
- Updated bundled rumdl to v0.1.95


## [0.0.246] - 2026-05-18

### Changed
- Updated bundled rumdl to v0.1.94


## [0.0.245] - 2026-05-15

### Changed
- Updated bundled rumdl to v0.1.93



## [0.0.244](https://github.com/rvben/rumdl-vscode/compare/v0.0.243...v0.0.244) - 2026-05-15

### Fixed

- **config**: accept kebab-case [global] keys in .rumdl.toml ([bed49d0](https://github.com/rvben/rumdl-vscode/commit/bed49d08f356fc84222c9c18dc842b50649bf4fb))

## [0.0.243] - 2026-05-14

### Changed
- Updated bundled rumdl to v0.1.92


## [0.0.242] - 2026-05-07

### Changed
- Updated bundled rumdl to v0.1.91


## [0.0.241] - 2026-05-07

### Changed
- Updated bundled rumdl to v0.1.90


## [0.0.240] - 2026-05-06

### Changed
- Updated bundled rumdl to v0.1.89


## [0.0.239] - 2026-05-04

### Changed
- Updated bundled rumdl to v0.1.88


## [0.0.238] - 2026-05-02

### Changed
- Updated bundled rumdl to v0.1.87


## [0.0.237] - 2026-05-01

### Changed
- Updated bundled rumdl to v0.1.86


## [0.0.236] - 2026-04-30

### Changed
- Updated bundled rumdl to v0.1.85


## [0.0.235] - 2026-04-29

### Changed
- Extension-only fixes; bundled rumdl remains v0.1.84



## [0.0.234](https://github.com/rvben/rumdl-vscode/compare/v0.0.233...v0.0.234) - 2026-04-29

### Added

- **links**: add toggles for link completions and link navigation ([c4f8473](https://github.com/rvben/rumdl-vscode/commit/c4f8473c542918fe2597ba27f65f2eee8c2391e0))
- **server**: auto-detect rumdl from workspace node_modules ([86e5e48](https://github.com/rvben/rumdl-vscode/commit/86e5e48d7b2768ddbb461d5bcfd45c4d56d5bf50))

### Fixed

- **formatter**: remove redundant client-side document formatter ([f714e8a](https://github.com/rvben/rumdl-vscode/commit/f714e8af834c6219e2d7af2c5f0cec966d1421ea))

## [0.0.233] - 2026-04-28

### Changed
- Updated bundled rumdl to v0.1.84


## [0.0.232] - 2026-04-25

### Changed
- Updated bundled rumdl to v0.1.82


## [0.0.231] - 2026-04-24

### Changed
- Updated bundled rumdl to v0.1.81


## [0.0.230] - 2026-04-22

### Changed
- Updated bundled rumdl to v0.1.80


## [0.0.229] - 2026-04-22

### Changed
- Updated bundled rumdl to v0.1.79


## [0.0.228] - 2026-04-21

### Changed
- Updated bundled rumdl to v0.1.78


## [0.0.227] - 2026-04-21

### Changed
- Updated bundled rumdl to v0.1.77


## [0.0.226] - 2026-04-19

### Changed
- Updated bundled rumdl to v0.1.76


## [0.0.225] - 2026-04-19

### Changed
- Updated bundled rumdl to v0.1.75


## [0.0.224] - 2026-04-18

### Changed
- Updated bundled rumdl to v0.1.74


## [0.0.223] - 2026-04-17

### Changed
- Updated bundled rumdl to v0.1.73


## [0.0.222] - 2026-04-14

### Changed
- Updated bundled rumdl to v0.1.72


## [0.0.221] - 2026-04-13

### Changed
- Updated bundled rumdl to v0.1.71


## [0.0.220] - 2026-04-12

### Changed
- Updated bundled rumdl to v0.1.70


## [0.0.219] - 2026-04-10

### Changed
- Updated bundled rumdl to v0.1.69


## [0.0.218] - 2026-04-09

### Changed
- Extension-only fixes; bundled rumdl remains v0.1.68


## [0.0.217] - 2026-04-08

### Changed
- Updated bundled rumdl to v0.1.68


## [0.0.216] - 2026-04-04

### Changed
- Updated bundled rumdl to v0.1.67


## [0.0.215] - 2026-04-02

### Changed
- Updated bundled rumdl to v0.1.66


## [0.0.214] - 2026-04-02

### Changed
- Updated bundled rumdl to v0.1.65


## [0.0.213] - 2026-03-31

### Changed
- Updated bundled rumdl to v0.1.64


## [0.0.212] - 2026-03-31

### Changed
- Updated bundled rumdl to v0.1.63


## [0.0.211] - 2026-03-27

### Changed
- Updated bundled rumdl to v0.1.62


## [0.0.210] - 2026-03-26

### Changed
- Updated bundled rumdl to v0.1.61


## [0.0.209] - 2026-03-25

### Changed
- Updated bundled rumdl to v0.1.60


## [0.0.208] - 2026-03-24

### Changed
- Updated bundled rumdl to v0.1.59


## [0.0.207] - 2026-03-22

### Changed
- Updated bundled rumdl to v0.1.58


## [0.0.206] - 2026-03-20

### Changed
- Updated bundled rumdl to v0.1.57


## [0.0.205] - 2026-03-19

### Changed
- Updated bundled rumdl to v0.1.56


## [0.0.204] - 2026-03-19

### Changed
- Updated bundled rumdl to v0.1.55


## [0.0.203] - 2026-03-19

### Changed
- Updated bundled rumdl to v0.1.55


## [0.0.202] - 2026-03-18

### Changed
- Updated bundled rumdl to v0.1.54


## [0.0.201] - 2026-03-16

### Changed
- Updated bundled rumdl to v0.1.53


## [0.0.200] - 2026-03-16

### Changed
- Updated bundled rumdl to v0.1.52


## [0.0.199] - 2026-03-16

### Changed
- Updated bundled rumdl to v0.1.52


## [0.0.198] - 2026-03-14

### Changed
- Updated bundled rumdl to v0.1.51


## [0.0.197] - 2026-03-14

### Changed
- Updated bundled rumdl to v0.1.50


## [0.0.196] - 2026-03-14

### Changed
- Updated bundled rumdl to v0.1.49


## [0.0.195] - 2026-03-13

### Changed
- Updated bundled rumdl to v0.1.48


## [0.0.194] - 2026-03-12

### Changed
- Updated bundled rumdl to v0.1.47


## [0.0.193] - 2026-03-11

### Changed
- Updated bundled rumdl to v0.1.46


## [0.0.192] - 2026-03-10

### Changed
- Updated bundled rumdl to v0.1.45


## [0.0.191] - 2026-03-09

### Changed
- Updated bundled rumdl to v0.1.44


## [0.0.190] - 2026-03-09

### Changed
- Updated bundled rumdl to v0.1.44


## [0.0.189] - 2026-03-07

### Changed
- Updated bundled rumdl to v0.1.43


## [0.0.188] - 2026-03-05

### Changed
- Updated bundled rumdl to v0.1.42


## [0.0.187] - 2026-03-05

### Changed
- Updated bundled rumdl to v0.1.41


## [0.0.186] - 2026-03-04

### Changed
- Updated bundled rumdl to v0.1.40


## [0.0.185] - 2026-03-04

### Changed
- Updated bundled rumdl to v0.1.39


## [0.0.184] - 2026-03-04

### Changed
- Updated bundled rumdl to v0.1.38


## [0.0.183] - 2026-03-04

### Changed
- Updated bundled rumdl to v0.1.37


## [0.0.182] - 2026-03-02

### Changed
- Updated bundled rumdl to v0.1.36


## [0.0.181] - 2026-03-02

### Changed
- Updated bundled rumdl to v0.1.35


## [0.0.180] - 2026-03-01

### Changed
- Updated bundled rumdl to v0.1.34


## [0.0.179] - 2026-02-28

### Changed
- Updated bundled rumdl to v0.1.33


## [0.0.178] - 2026-02-27

### Changed
- Updated bundled rumdl to v0.1.32


## [0.0.177] - 2026-02-27

### Changed
- Updated bundled rumdl to v0.1.31


## [0.0.176] - 2026-02-27

### Changed
- Updated bundled rumdl to v0.1.31


## [0.0.175] - 2026-02-27

### Changed
- Updated bundled rumdl to v0.1.31


## [0.0.174] - 2026-02-26

### Changed
- Updated bundled rumdl to v0.1.30


## [0.0.173] - 2026-02-26

### Changed
- Updated bundled rumdl to v0.1.29


## [0.0.172] - 2026-02-24

### Changed
- Updated bundled rumdl to v0.1.28


## [0.0.171] - 2026-02-24

### Changed
- Updated bundled rumdl to v0.1.27


## [0.0.170] - 2026-02-23

### Changed
- Updated bundled rumdl to v0.1.26


## [0.0.169] - 2026-02-21

### Changed
- Updated bundled rumdl to v0.1.25


## [0.0.168] - 2026-02-20

### Changed
- Updated bundled rumdl to v0.1.24


## [0.0.167] - 2026-02-18

### Changed
- Updated bundled rumdl to v0.1.23


## [0.0.166] - 2026-02-16

### Changed
- Updated bundled rumdl to v0.1.22


## [0.0.165] - 2026-02-14

### Changed
- Updated bundled rumdl to v0.1.21


## [0.0.164] - 2026-02-13

### Changed
- Updated bundled rumdl to v0.1.20


## [0.0.163] - 2026-02-13

### Changed
- Updated bundled rumdl to v0.1.19


## [0.0.162] - 2026-02-10

### Changed
- Updated bundled rumdl to v0.1.18


## [0.0.161] - 2026-02-10

### Changed
- Updated bundled rumdl to v0.1.17


## [0.0.160] - 2026-02-09

### Changed
- Updated bundled rumdl to v0.1.16


## [0.0.159] - 2026-02-07

### Changed
- Updated bundled rumdl to v0.1.15


## [0.0.158] - 2026-02-06

### Changed
- Updated bundled rumdl to v0.1.14


## [0.0.157] - 2026-02-04

### Changed
- Updated bundled rumdl to v0.1.12


## [0.0.156] - 2026-02-03

### Changed
- Updated bundled rumdl to v0.1.11


## [0.0.155] - 2026-02-02

### Changed
- Updated bundled rumdl to v0.1.10


## [0.0.154] - 2026-02-01

### Changed
- Updated bundled rumdl to v0.1.9


## [0.0.153] - 2026-01-31

### Changed
- Updated bundled rumdl to v0.1.8


## [0.0.152] - 2026-01-30

### Changed
- Updated bundled rumdl to v0.1.7


## [0.0.151] - 2026-01-29

### Changed
- Updated bundled rumdl to v0.1.6


## [0.0.150] - 2026-01-29

### Changed
- Updated bundled rumdl to v0.1.5


## [0.0.149] - 2026-01-28

### Changed
- Updated bundled rumdl to v0.1.4


## [0.0.148] - 2026-01-28

### Changed
- Updated bundled rumdl to v0.1.3


## [0.0.147] - 2026-01-27

### Changed
- Updated bundled rumdl to v0.1.2


## [0.0.146] - 2026-01-26

### Changed
- Updated bundled rumdl to v0.1.1


## [0.0.145] - 2026-01-23

### Changed
- Updated bundled rumdl to v0.1.0


## [0.0.144] - 2026-01-22

### Changed
- Updated bundled rumdl to v0.0.224


## [0.0.143] - 2026-01-22

### Changed
- Updated bundled rumdl to v0.0.224


## [0.0.142] - 2026-01-21

### Changed
- Updated bundled rumdl to v0.0.223


## [0.0.141] - 2026-01-20

### Changed
- Updated bundled rumdl to v0.0.222


## [0.0.140] - 2026-01-18

### Changed
- Updated bundled rumdl to v0.0.221


## [0.0.139] - 2026-01-17

### Changed
- Updated bundled rumdl to v0.0.220


## [0.0.138] - 2026-01-17

### Changed
- Updated bundled rumdl to v0.0.219


## [0.0.137] - 2026-01-15

### Changed
- Updated bundled rumdl to v0.0.218


## [0.0.136] - 2026-01-14

### Changed
- Updated bundled rumdl to v0.0.217


## [0.0.135] - 2026-01-13

### Changed
- Updated bundled rumdl to v0.0.216


## [0.0.134] - 2026-01-12

### Changed
- Updated bundled rumdl to v0.0.215


## [0.0.133] - 2026-01-11

### Changed
- Updated bundled rumdl to v0.0.214


## [0.0.132] - 2026-01-10

### Changed
- Updated bundled rumdl to v0.0.213


## [0.0.131] - 2026-01-07

### Changed
- Updated bundled rumdl to v0.0.212


## [0.0.130] - 2026-01-06

### Changed
- Updated bundled rumdl to v0.0.211


## [0.0.129] - 2026-01-05

### Changed
- Updated bundled rumdl to v0.0.210


## [0.0.128] - 2026-01-05

### Changed
- Updated bundled rumdl to v0.0.209


## [0.0.127] - 2026-01-02

### Changed
- Updated bundled rumdl to v0.0.208


## [0.0.126] - 2025-12-30

### Changed
- Updated bundled rumdl to v0.0.207


## [0.0.125] - 2025-12-28

### Changed
- Updated bundled rumdl to v0.0.206


## [0.0.124] - 2025-12-27

### Changed
- Updated bundled rumdl to v0.0.205


## [0.0.123] - 2025-12-26

### Changed
- Updated bundled rumdl to v0.0.204


## [0.0.122] - 2025-12-25

### Changed
- Updated bundled rumdl to v0.0.203


## [0.0.121] - 2025-12-24

### Changed
- Updated bundled rumdl to v0.0.202


## [0.0.120] - 2025-12-24

### Changed
- Updated bundled rumdl to v0.0.201


## [0.0.119] - 2025-12-23

### Changed
- Updated bundled rumdl to v0.0.200


## [0.0.118] - 2025-12-21

### Changed
- Updated bundled rumdl to v0.0.199


## [0.0.117] - 2025-12-20

### Changed
- Updated bundled rumdl to v0.0.198


## [0.0.116] - 2025-12-19

### Changed
- Updated bundled rumdl to v0.0.197


## [0.0.115] - 2025-12-19

### Changed
- Updated bundled rumdl to v0.0.196


## [0.0.114] - 2025-12-17

### Changed
- Updated bundled rumdl to v0.0.195


## [0.0.113] - 2025-12-12

### Changed
- Updated bundled rumdl to v0.0.194


## [0.0.112] - 2025-12-10

### Changed
- Updated bundled rumdl to v0.0.193


## [0.0.111] - 2025-12-10

### Changed
- Updated bundled rumdl to v0.0.192


## [0.0.110] - 2025-12-08

### Changed
- Updated bundled rumdl to v0.0.191


## [0.0.109] - 2025-12-06

### Changed
- Updated bundled rumdl to v0.0.190


## [0.0.107] - 2025-12-03

### Changed
- Updated bundled rumdl to v0.0.188


## [0.0.106] - 2025-12-02

### Changed
- Updated bundled rumdl to v0.0.187


## [0.0.105] - 2025-12-01

### Changed
- Updated bundled rumdl to v0.0.186


## [0.0.104] - 2025-11-28

### Changed
- Updated bundled rumdl to v0.0.185


## [0.0.103] - 2025-11-25

### Changed
- Updated bundled rumdl to v0.0.182


## [0.0.102] - 2025-11-21

### Changed
- Updated bundled rumdl to v0.0.180


## [0.0.101] - 2025-11-19

### Changed
- Updated bundled rumdl to v0.0.180


## [0.0.100] - 2025-11-18

### Changed
- Updated bundled rumdl to v0.0.179


## [0.0.99] - 2025-11-17

### Changed
- Updated bundled rumdl to v0.0.178


## [0.0.98] - 2025-11-17

### Changed
- Updated bundled rumdl to v0.0.177


## [0.0.97] - 2025-11-10

### Changed
- Updated bundled rumdl to v0.0.174


## [0.0.96] - 2025-11-08

### Changed
- Updated bundled rumdl to v0.0.173


## [0.0.95] - 2025-11-06

### Changed
- Updated bundled rumdl to v0.0.172


## [0.0.94] - 2025-11-03

### Changed
- Updated bundled rumdl to v0.0.171


## [0.0.93] - 2025-11-01

### Changed
- Updated bundled rumdl to v0.0.170


## [0.0.92] - 2025-10-28

### Changed
- Updated bundled rumdl to v0.0.168


## [0.0.91] - 2025-10-25

### Changed
- Updated bundled rumdl to v0.0.167


## [0.0.90] - 2025-10-22

### Changed
- Updated bundled rumdl to v0.0.166


## [0.0.89] - 2025-10-22

### Changed
- Updated bundled rumdl to v0.0.165


## [0.0.88] - 2025-10-21

### Changed
- Updated bundled rumdl to v0.0.164


## [0.0.87] - 2025-10-20

### Changed
- Updated bundled rumdl to v0.0.163


## [0.0.86] - 2025-10-20

### Added
- New `rumdl.format.autoFixOnSave` configuration option to automatically fix markdown issues when saving files
- Proper TOML parser (`@iarna/toml`) for robust configuration validation
- Integration tests for config validation and pyproject.toml extraction
- Two-phase validation system (TOML syntax validation → semantic validation)

### Fixed
- **Issue #63**: Fixed incorrect handling of multiline indented arrays in config files by replacing fragile regex-based parsing with proper TOML parser
- Fixed pyproject.toml section conversion bug: `[tool.rumdl]` now correctly converts to `[global]` instead of `[rules]`
- Fixed pyproject.toml rule sections: `[tool.rumdl.MD013]` now correctly converts to `[rules.MD013]`
- Fixed formatting test by providing required FormattingOptions (tabSize)
- Made Logger defensive to handle uninitialized state in test environment, improving test reliability

### Changed
- Config validator now validates the actual default config generated by `rumdl init`
- Config validator now properly handles multiline arrays in both .rumdl.toml and pyproject.toml files
- Improved error messages with accurate line numbers for TOML syntax errors
- All 88 tests passing with comprehensive coverage

### Technical
- Replaced line-by-line regex parsing with structured TOML AST parsing
- Separated syntax validation from semantic validation for better error reporting
- Added `ConfigValidator.validateToml()` methods for working with parsed TOML values
- Implemented `onWillSaveTextDocument` handler for autoFixOnSave functionality

## [0.0.85] - 2025-10-16

### Changed
- Updated bundled rumdl to v0.0.162


## [0.0.84] - 2025-10-15

### Changed
- Updated bundled rumdl to v0.0.161


## [0.0.83] - 2025-10-15

### Changed
- Updated bundled rumdl to v0.0.161


## [0.0.82] - 2025-10-15

### Changed
- Updated bundled rumdl to v0.0.160


## [0.0.81] - 2025-10-14

### Changed
- Updated bundled rumdl to v0.0.159


## [0.0.80] - 2025-10-14

### Changed
- Updated bundled rumdl to v0.0.158


## [0.0.79] - 2025-10-13

### Changed
- Updated bundled rumdl to v0.0.157


## [0.0.78] - 2025-10-08

### Changed
- Updated bundled rumdl to v0.0.156


## [0.0.77] - 2025-10-08

### Changed
- Updated bundled rumdl to v0.0.155


## [0.0.76] - 2025-10-07

### Changed
- Updated bundled rumdl to v0.0.154


## [0.0.75] - 2025-10-03

### Changed
- Updated bundled rumdl to v0.0.153


## [0.0.74] - 2025-10-01

### Changed
- Updated bundled rumdl to v0.0.151


## [0.0.73] - 2025-09-30

### Changed
- Updated bundled rumdl to v0.0.148


## [0.0.72] - 2025-09-27

### Changed
- Updated bundled rumdl to v0.0.147


## [0.0.71] - 2025-09-24

### Changed
- Updated bundled rumdl to v0.0.146


## [0.0.70] - 2025-09-23

### Changed
- Updated bundled rumdl to v0.0.145


## [0.0.69] - 2025-09-22

### Changed
- Updated bundled rumdl to v0.0.144


## [0.0.68] - 2025-09-21

### Changed
- Updated bundled rumdl to v0.0.143


## [0.0.67] - 2025-09-20

### Changed
- Updated bundled rumdl to v0.0.142


## [0.0.66] - 2025-09-15

### Changed
- Updated bundled rumdl to v0.0.141


## [0.0.65] - 2025-09-12

### Changed
- Updated bundled rumdl to v0.0.140


## [0.0.64] - 2025-09-10

### Changed
- Updated bundled rumdl to v0.0.139


## [0.0.63] - 2025-09-05

### Changed
- Updated bundled rumdl to v0.0.138


## [0.0.62] - 2025-09-03

### Changed
- Updated bundled rumdl to v0.0.136


## [0.0.61] - 2025-09-03

### Changed
- Updated bundled rumdl to v0.0.135


## [0.0.60] - 2025-09-03

### Changed
- Updated bundled rumdl to v0.0.134


## [0.0.59] - 2025-08-30

### Changed
- Updated bundled rumdl to v0.0.132


## [0.0.58] - 2025-08-28

### Changed
- Updated bundled rumdl to v0.0.131


## [0.0.57] - 2025-08-27

### Changed
- Updated bundled rumdl to v0.0.130


## [0.0.56] - 2025-08-26

### Changed
- Updated bundled rumdl to v0.0.129


## [0.0.55] - 2025-08-25

### Changed
- Updated bundled rumdl to v0.0.128


## [0.0.54] - 2025-08-25

### Changed
- Updated bundled rumdl to v0.0.127


## [0.0.53] - 2025-08-23

### Changed
- Updated bundled rumdl to v0.0.126


## [0.0.52] - 2025-08-22

### Changed
- Updated bundled rumdl to v0.0.125


## [0.0.51] - 2025-08-22

### Changed
- Updated bundled rumdl to v0.0.124


## [0.0.50] - 2025-08-22

### Changed
- Updated bundled rumdl to v0.0.123


## [0.0.49] - 2025-08-19

### Changed
- Updated bundled rumdl to v0.0.122


## [0.0.48] - 2025-08-19

### Changed
- Updated bundled rumdl to v0.0.121


## [0.0.47] - 2025-08-16

### Changed
- Updated bundled rumdl to v0.0.120


## [0.0.46] - 2025-08-15

### Changed
- Updated bundled rumdl to v0.0.119


## [0.0.45] - 2025-08-14

### Changed
- Updated bundled rumdl to v0.0.118


## [0.0.44] - 2025-08-14

### Changed
- Updated bundled rumdl to v0.0.117


## [0.0.43] - 2025-08-13

### Changed
- Updated bundled rumdl to v0.0.116


## [0.0.42] - 2025-08-13

### Changed
- Updated bundled rumdl to v0.0.115


## [0.0.41] - 2025-08-12

### Changed
- Updated bundled rumdl to v0.0.114


## [0.0.40] - 2025-08-09

### Changed
- Updated bundled rumdl to v0.0.113


## [0.0.39] - 2025-08-08

### Changed
- Updated bundled rumdl to v0.0.112


## [0.0.38] - 2025-08-08

### Changed
- Updated bundled rumdl to v0.0.110


## [0.0.37] - 2025-08-08

### Changed
- Updated bundled rumdl to v0.0.109


## [0.0.36] - 2025-08-06

### Changed
- Updated bundled rumdl to v0.0.108


## [0.0.35] - 2025-08-06

### Changed
- Updated bundled rumdl to v0.0.107


## [0.0.34] - 2025-08-05

### Changed
- Updated bundled rumdl to v0.0.106


## [0.0.33] - 2025-08-05

### Changed
- Updated bundled rumdl to v0.0.105


## [0.0.32] - 2025-08-02

### Changed
- Updated bundled rumdl to v0.0.104


## [0.0.31] - 2025-08-02

### Changed
- Updated bundled rumdl to v0.0.103


## [0.0.30] - 2025-08-02

### Added
- Comprehensive JSON schema for rumdl configuration with all 27 configurable rules
- Schema provides IntelliSense support and validation for configuration files

### Fixed
- Fixed release workflow by updating Node.js version from 18 to 20
- Fixed packaging issue by adding .env to .vscodeignore
- Fixed TypeScript compilation errors with glob v11 API
- Fixed linting issues in test suite and config validator

### Changed
- Updated dependencies to latest versions:
  - Replaced deprecated `vsce` with `@vscode/vsce` v3.6.0
  - Updated `glob` from v8.1.0 to v11.0.3
  - Updated `sinon` from v20.0.0 to v21.0.0
  - Updated `mocha` from v10.x to v11.7.1
  - Updated `@types/node` from 16.x to 24.x
- Resolved all security vulnerabilities (4 fixed)

## [0.0.29] - 2025-08-01

### Changed
- Updated bundled rumdl to v0.0.103


## [0.0.28] - 2025-07-24

### Changed
- Updated bundled rumdl to v0.0.102


## [0.0.27] - 2025-07-23

### Changed
- Updated bundled rumdl to v0.0.101


## [0.0.26] - 2025-07-22

### Changed
- Updated bundled rumdl to v0.0.100


## [0.0.25] - 2025-07-22

### Changed
- Updated bundled rumdl to v0.0.99


## [0.0.24] - 2025-07-18

### Changed
- Updated bundled rumdl to v0.0.98


## [0.0.23] - 2025-07-17

### Changed
- Updated bundled rumdl to v0.0.97


## [0.0.22] - 2025-07-16

### Changed
- Updated bundled rumdl to v0.0.96


## [0.0.21] - 2025-07-15

### Changed
- Updated bundled rumdl to v0.0.95


## [0.0.20] - 2025-07-04

### Changed
- Updated bundled rumdl to v0.0.94


## [0.0.19] - 2025-07-03

### Changed
- Updated bundled rumdl to v0.0.93


## [0.0.18] - 2025-07-02

### Changed
- Updated bundled rumdl to v0.0.92


## [0.0.17] - 2025-07-02

### Changed
- Updated bundled rumdl to v0.0.91


## [0.0.16] - 2025-07-01

### Changed
- Updated bundled rumdl to v0.0.90


## [0.0.15] - 2025-07-01

### Added
- Real language server runs in tests for more realistic test coverage
- Comprehensive test suites: E2E, client, and utilities tests
- Test fixtures with sample markdown and configuration files
- Test environment detection to suppress UI dialogs during testing

### Changed
- Improved test infrastructure to wait for language server startup
- Enhanced error handling for test environment limitations
- Fixed all TypeScript linting warnings

### Fixed
- Configuration test teardown to handle nested configuration properties
- Type safety issues in config validator and diagnostics

## [0.0.14] - 2025-07-01

### Changed
- Updated bundled rumdl to v0.0.89


## [0.0.13] - 2025-06-28

### Changed
- Updated bundled rumdl to v0.0.88


## [0.0.12] - 2025-06-16

### Changed
- Updated bundled rumdl to v0.0.87


## [0.0.11] - 2025-06-14

### Changed
- Updated bundled rumdl to v0.0.86


## [0.0.10] - 2025-06-11

### Changed
- Updated bundled rumdl to v0.0.85

## [0.0.9] - 2025-06-10

### Changed
- Updated bundled rumdl to v0.0.84
