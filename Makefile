
EXTENSION_NAME := rumdl
VERSION := $(shell node -p "require('./package.json').version")
PACKAGE_FILE := $(EXTENSION_NAME)-$(VERSION).vsix
DIST_DIR := dist
# Platform-specific VSIX targets published to the marketplaces.
VSIX_TARGETS := win32-x64 darwin-x64 darwin-arm64 linux-x64 linux-arm64 alpine-x64 alpine-arm64
# Extra args forwarded to vership (CI passes --skip-checks; check runs separately).
VERSHIP_ARGS ?=
# Overridable so the publish retry/aggregation logic can be exercised against a
# stub instead of a real registry.
NPX ?= npx

.PHONY: help
help:
	@echo "Build & test:"
	@echo "  build               - Compile and bundle (webpack)"
	@echo "  check               - Release gate: lint + compile tests (headless)"
	@echo "  test                - Full suite: format check, lint, compile tests, vscode-test"
	@echo "  fmt                 - Format and auto-fix"
	@echo "Release (vership):"
	@echo "  release-patch       - Prepare patch version and changelog"
	@echo "  release-minor       - Prepare minor version and changelog"
	@echo "  release-major       - Prepare major version and changelog"
	@echo "  changelog           - Preview the unreleased changelog"
	@echo "Bundled rumdl:"
	@echo "  set-rumdl-version RUMDL_VERSION=x.y.z - pin the bundled rumdl version"
	@echo "  schema              - Download current rumdl + sync the settings schema"
	@echo "Packaging & publishing (CI):"
	@echo "  package-target TARGET=<t> - build one platform VSIX into $(DIST_DIR)/"
	@echo "  package-all         - build every platform VSIX"
	@echo "  publish-marketplace - publish $(DIST_DIR)/*.vsix to the VS Code Marketplace"
	@echo "  publish-ovsx        - publish $(DIST_DIR)/*.vsix to Open VSX"
	@echo "  github-release      - create the GitHub release with $(DIST_DIR)/*.vsix"
	@echo "Local:"
	@echo "  package / install / setup / dev / clean / verify / status"

# ---------------------------------------------------------------------------
# Build & test
# ---------------------------------------------------------------------------
.PHONY: install-ci
install-ci:
	npm ci

.PHONY: audit
audit:
	node scripts/audit-dependencies.mjs

# Catches version mismatches such as @types/vscode newer than engines.vscode.
.PHONY: validate-package
validate-package:
	$(NPX) vsce ls > /dev/null
	@echo "Extension package validation passed"

.PHONY: build
build:
	npm run compile

.PHONY: build-prod
build-prod:
	npm run package

# Headless release gate (no display required).
.PHONY: check
check:
	node --test scripts/refresh-release-pr.test.mjs
	npm run lint
	npm run compile-tests

.PHONY: test
test:
	node --test scripts/refresh-release-pr.test.mjs
	npm run format:check
	npm run lint
	npm run compile-tests
	npm test

.PHONY: lint
lint:
	npm run lint

.PHONY: fmt
fmt:
	npm run fmt

# ---------------------------------------------------------------------------
# Release orchestration (vership: prepare version and changelog)
# ---------------------------------------------------------------------------
.PHONY: release-patch
release-patch:
	vership bump patch --prepare $(VERSHIP_ARGS)

.PHONY: release-minor
release-minor:
	vership bump minor --prepare $(VERSHIP_ARGS)

.PHONY: release-major
release-major:
	vership bump major --prepare $(VERSHIP_ARGS)

.PHONY: changelog
changelog:
	vership changelog

# ---------------------------------------------------------------------------
# Bundled rumdl binary
# ---------------------------------------------------------------------------
.PHONY: set-rumdl-version
set-rumdl-version:
	@test -n "$(RUMDL_VERSION)" || { echo "Usage: make set-rumdl-version RUMDL_VERSION=x.y.z"; exit 1; }
	node -e "const f='scripts/download-rumdl.js';const fs=require('fs');fs.writeFileSync(f, fs.readFileSync(f,'utf8').replace(/const RUMDL_VERSION = '[0-9.]*'/, \"const RUMDL_VERSION = '$(RUMDL_VERSION)'\"));"
	@echo "Bundled rumdl pinned to $(RUMDL_VERSION)"

.PHONY: schema
schema:
	npm run clean-rumdl
	npm run download-rumdl-current
	npm run sync-schema

# ---------------------------------------------------------------------------
# Packaging (per-platform VSIX -> $(DIST_DIR)/)
# ---------------------------------------------------------------------------
.PHONY: package-target
package-target:
	@test -n "$(TARGET)" || { echo "Usage: make package-target TARGET=<code-target>"; exit 1; }
	mkdir -p $(DIST_DIR)
	npm run clean-rumdl
	npm run download-rumdl-target -- $(TARGET)
	npx @vscode/vsce package --target $(TARGET) --out $(DIST_DIR)/$(EXTENSION_NAME)-$(VERSION)-$(TARGET).vsix

.PHONY: package-all
package-all:
	@for t in $(VSIX_TARGETS); do $(MAKE) --no-print-directory package-target TARGET=$$t; done

# ---------------------------------------------------------------------------
# Publishing
# ---------------------------------------------------------------------------
# Publishing every VSIX through a single registry invocation makes one transient
# error fatal for the platforms that call had not reached yet: v0.0.299 published
# alpine-arm64, alpine-x64 and darwin-arm64, then hit a request timeout on
# darwin-x64 and abandoned the remaining platforms, leaving the release published
# for some platforms and missing for others.
#
# Publish each package on its own so a failure is contained, retry it, and carry
# on to the rest either way. The step still fails when anything did not land, and
# names every platform that did not, so a partial publish is visible instead of
# being implied by whichever package happened to come first.
#
# --skip-duplicate makes re-running the job the correct recovery from a partial
# publish: each registry decides for itself whether the version is already there
# and skips only that package. Whether a package landed stays a fact the registry
# reports, so a re-run converges without any failure being written off as a
# duplicate.
PUBLISH_RETRIES := 3
PUBLISH_RETRY_DELAY := 15

# $(1) human-readable registry name, $(2) shell command taking "$$vsix"
define publish_each
	@set -u; \
	pkgs="$$(echo $(DIST_DIR)/*.vsix)"; \
	case "$$pkgs" in *'*'*) echo "no VSIX packages in $(DIST_DIR)/" >&2; exit 1;; esac; \
	failed=""; published=0; \
	for vsix in $$pkgs; do \
	  ok=0; \
	  attempt=1; \
	  while [ "$$attempt" -le $(PUBLISH_RETRIES) ]; do \
	    echo "==> $(1): publishing $$(basename $$vsix) (attempt $$attempt/$(PUBLISH_RETRIES))"; \
	    if $(2); then ok=1; break; fi; \
	    if [ "$$attempt" -lt $(PUBLISH_RETRIES) ]; then \
	      echo "    failed; retrying in $(PUBLISH_RETRY_DELAY)s" >&2; \
	      sleep $(PUBLISH_RETRY_DELAY); \
	    fi; \
	    attempt=$$((attempt + 1)); \
	  done; \
	  if [ "$$ok" = 1 ]; then published=$$((published + 1)); \
	  else failed="$$failed $$(basename $$vsix)"; fi; \
	done; \
	if [ -n "$$failed" ]; then \
	  echo "ERROR: $(1): published $$published package(s); FAILED:$$failed" >&2; \
	  exit 1; \
	fi; \
	echo "$(1): published $$published package(s)."
endef

.PHONY: publish-marketplace
publish-marketplace:
	@test -n "$(VSCE_PAT)" || { echo "VSCE_PAT not set"; exit 1; }
	$(call publish_each,VS Code Marketplace,$(NPX) @vscode/vsce publish --packagePath "$$vsix" --skip-duplicate --pat "$(VSCE_PAT)")

.PHONY: publish-ovsx
publish-ovsx:
	@test -n "$(OVSX_TOKEN)" || { echo "OVSX_TOKEN not set"; exit 1; }
	$(call publish_each,Open VSX,$(NPX) ovsx publish --packagePath "$$vsix" --skip-duplicate -p "$(OVSX_TOKEN)")

# Builds release notes from the latest CHANGELOG.md section + a static install block.
# Rerunnable like the registry targets: when an earlier attempt already created
# the release, the packages are re-uploaded to it instead of failing.
.PHONY: github-release
github-release:
	@mkdir -p $(DIST_DIR)
	@awk '/^## \[/{n++; if (n==2) exit} n==1' CHANGELOG.md > $(DIST_DIR)/RELEASE_NOTES.md
	@printf '\n## Installation\n\n- **VS Code**: [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=rvben.rumdl)\n- **Cursor/VSCodium**: [Open VSX Registry](https://open-vsx.org/extension/rvben/rumdl)\n- **Manual**: download the platform-specific .vsix below (~5 MB each, vs ~25 MB for a universal package)\n' >> $(DIST_DIR)/RELEASE_NOTES.md
	@if gh release view v$(VERSION) >/dev/null 2>&1; then \
	  echo "Release v$(VERSION) already exists; uploading packages to it"; \
	  gh release upload v$(VERSION) $(DIST_DIR)/*.vsix --clobber; \
	else \
	  gh release create v$(VERSION) $(DIST_DIR)/*.vsix --title v$(VERSION) --notes-file $(DIST_DIR)/RELEASE_NOTES.md; \
	fi

# ---------------------------------------------------------------------------
# Local packaging / install
# ---------------------------------------------------------------------------
.PHONY: package
package: clean build-prod
	npm run vsce:package
	@echo "Package created: $(PACKAGE_FILE)"

.PHONY: install
install: package
	code --install-extension $(PACKAGE_FILE)

# ---------------------------------------------------------------------------
# Utilities
# ---------------------------------------------------------------------------
.PHONY: clean
clean:
	rm -rf out/ node_modules/.cache/ $(DIST_DIR)/
	rm -f *.vsix

.PHONY: verify
verify:
	npm run verify-rumdl

.PHONY: download-rumdl
download-rumdl:
	npm run download-rumdl

# Only the binary for the machine running this. Enough for the test suite,
# which drives rumdl locally; packaging still needs every platform.
.PHONY: download-rumdl-current
download-rumdl-current:
	npm run download-rumdl-current

.PHONY: status
status:
	@echo "Name:    $(EXTENSION_NAME)"
	@echo "Version: $(VERSION)"
	@echo "Package: $(PACKAGE_FILE)"
	@if [ -d "bundled-tools" ]; then \
		ls -la bundled-tools/ | grep -c rumdl- | xargs echo "rumdl binaries:"; \
		if [ -f "bundled-tools/version.json" ]; then \
			echo "rumdl version: $$(node -p "require('./bundled-tools/version.json').version")"; \
		fi \
	else \
		echo "rumdl binaries: not downloaded"; \
	fi

.PHONY: dev
dev:
	npm run watch

.PHONY: setup
setup:
	npm install
	npm run download-rumdl
