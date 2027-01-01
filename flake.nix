# Reference:
# - https://crane.dev/index.html
# - https://nixos.org/manual/nixpkgs/unstable/#sec-pkgs-dockerTools
# - https://github.com/NixOS/nixpkgs/blob/nixos-unstable/pkgs/build-support/docker/examples.nix
{
  description = "A chat tool made for play RPG";
  inputs = {
    nixpkgs = {
      url = "github:NixOS/nixpkgs/nixos-unstable";
    };
    flake-parts.url = "github:hercules-ci/flake-parts";
    crate2nix = {
      url = "github:nix-community/crate2nix/416d230c54a6b0c96c8f2d00179c320a946fe8a2";
      flake = false;
    };
    crane = {
      url = "github:ipetkov/crane";
    };
    rust-overlay = {
      url = "github:oxalica/rust-overlay";
      inputs.nixpkgs.follows = "nixpkgs";
    };
  };

  outputs =
    inputs@{
      self,
      flake-parts,
      crane,
      ...
    }:
    flake-parts.lib.mkFlake { inherit inputs; } {
      imports = [
      ];

      systems = [
        "x86_64-linux"
        "aarch64-linux"
        "aarch64-darwin"
        "x86_64-darwin"
      ];
      perSystem =
        {
          config,
          self',
          inputs',
          pkgs,
          system,
          ...
        }:
        let
          inherit (pkgs) lib stdenv;
          version = "0.0.0";
          unfilteredRoot = ./.;

          npmWorkspaceLib = import ./packages/nix-workspaces/npm.nix {
            inherit pkgs;
            root = unfilteredRoot;
            rootDependencyNames = [ "turbo" ];
            extraSourceFiles = [ (unfilteredRoot + "/turbo.json") ];
          };

          cargoWorkspaceLib = import ./packages/nix-workspaces/cargo.nix {
            inherit pkgs;
            root = unfilteredRoot;
            extraSourceFiles =
              target:
              lib.optionals (target == "server") [
                ./apps/db/schema.sql
                ./.sqlx
                ./.config/nextest.toml
                ./scripts/setup-test-db.sh
                ./packages/grid-map/test-vectors/v2-steps.json
              ];
          };

          mkStaticSpaImage = import ./packages/nix-static-spa-image { inherit pkgs; };

          frontendBuildArgs =
            { target }:
            let
              src = npmWorkspaceLib.sourceFor target;
              npmDeps = npmWorkspaceLib.mkNpmDepsFor target {
                pname = "boluo-${target}-npm-deps";
                inherit version;
              };
              versionInput = "${src}:${npmDeps}";
              frontendVersion = builtins.substring 0 40 (builtins.hashString "sha256" versionInput);
            in
            {
              pname = "boluo-${target}";
              inherit src npmDeps version;
              npmConfigHook = pkgs.importNpmLock.npmConfigHook;
              TURBO_TELEMETRY_DISABLED = 1;
              NEXT_TELEMETRY_DISABLED = 1;
              APP_VERSION = frontendVersion;
              npmBuildScript = "build:${target}";
              passthru = {
                inherit frontendVersion;
              };
            };

          mkFrontendRelease =
            {
              includeStorybook ? false,
            }:
            pkgs.runCommand "boluo-frontend-release${lib.optionalString includeStorybook "-staging"}" { } ''
              mkdir -p \
                $out/.frontend-versions \
                $out/apps/legacy/dist \
                $out/apps/spa/out

              cp -r ${self'.packages.legacy}/. $out/apps/legacy/dist/
              cp -r ${self'.packages.spa}/. $out/apps/spa/out/
              cp -r ${self'.packages.siteBuild.worker}/. $out/

              printf '%s\n' '${self'.packages.legacy.frontendVersion}' > $out/.frontend-versions/legacy
              printf '%s\n' '${self'.packages.spa.frontendVersion}' > $out/.frontend-versions/spa
              printf '%s\n' '${self'.packages.siteBuild.frontendVersion}' > $out/.frontend-versions/site

              ${lib.optionalString includeStorybook ''
                mkdir -p $out/apps/storybook/storybook-static
                cp -r ${self'.packages.storybook}/. $out/apps/storybook/storybook-static/
                printf '%s\n' '${self'.packages.storybook.frontendVersion}' > $out/.frontend-versions/storybook
              ''}
            '';

          rustBuildToolchain = pkgs.rust-bin.selectLatestNightlyWith (toolchain: toolchain.minimal);

          rustToolchain = pkgs.rust-bin.selectLatestNightlyWith (
            toolchain:
            toolchain.default.override {
              extensions = [ "rust-src" ];
            }
          );

          rustfmtToolchain = pkgs.rust-bin.selectLatestNightlyWith (
            toolchain:
            toolchain.minimal.override {
              extensions = [ "rustfmt" ];
            }
          );

          pulumiToolchain = pkgs.pulumi.withPackages (pulumiPackages: [ pulumiPackages.pulumi-nodejs ]);

          craneLib = (crane.mkLib pkgs).overrideToolchain rustBuildToolchain;

          crate2nixChecks = import ./poc.nix {
            inherit
              pkgs
              rustBuildToolchain
              noteYjsBundle
              serverCheck
              cargoWorkspaceLib
              ;
            inherit (inputs) crate2nix;
          };

          imageLabel = {
            "org.opencontainers.image.url" = "https://github.com/mythal/boluo";
            "org.opencontainers.image.version" = version;
            "org.opencontainers.image.vendor" = "Mythal";
            "org.opencontainers.image.licenses" = "AGPL-3.0";
          };

          mkPushImage =
            { imageName, imageArchive }:
            pkgs.writeShellScriptBin "push-${imageName}-image" ''
              set -euo pipefail

              TMPDIR="''${TMPDIR:-/tmp}"
              REGISTRY_TEMP_DIR="$(${pkgs.coreutils}/bin/mktemp -d "$TMPDIR/boluo-skopeo.XXXXXX")"
              trap '${pkgs.coreutils}/bin/rm -rf "$REGISTRY_TEMP_DIR"' EXIT

              export XDG_CONFIG_HOME="$REGISTRY_TEMP_DIR/config"
              export XDG_RUNTIME_DIR="$REGISTRY_TEMP_DIR/runtime"
              ${pkgs.coreutils}/bin/mkdir -p "$XDG_CONFIG_HOME/containers" "$XDG_RUNTIME_DIR"
              ${pkgs.coreutils}/bin/chmod 700 "$XDG_RUNTIME_DIR"
              ${pkgs.coreutils}/bin/printf '%s\n' \
                'unqualified-search-registries = []' \
                'short-name-mode = "disabled"' \
                > "$XDG_CONFIG_HOME/containers/registries.conf"

              AUTH_FILE="$XDG_CONFIG_HOME/containers/auth.json"
              ${pkgs.skopeo}/bin/skopeo login --authfile "$AUTH_FILE" ghcr.io -u "$GITHUB_ACTOR" -p "$GITHUB_TOKEN"
              : "''${GITHUB_SHA:?GITHUB_SHA must be set}"
              IMAGE_TAG="$(${pkgs.python3}/bin/python3 ${./scripts/image-tag.py})"
              IMAGE_DESTINATION="ghcr.io/mythal/boluo/${imageName}"
              echo "Pushing ${imageName} image with tag: $IMAGE_TAG"
              ${pkgs.skopeo}/bin/skopeo copy --dest-authfile "$AUTH_FILE" docker-archive:"${imageArchive}" "docker://$IMAGE_DESTINATION:$IMAGE_TAG"
              ${pkgs.skopeo}/bin/skopeo copy --dest-authfile "$AUTH_FILE" docker-archive:"${imageArchive}" "docker://$IMAGE_DESTINATION:v''${GITHUB_SHA}"
            '';

          commonArgs = target: {
            src = cargoWorkspaceLib.sourceFor target;
            inherit version;
            strictDeps = true;

            buildInputs = [ ];
            nativeBuildInputs = [
              pkgs.clang
            ]
            ++ lib.optionals stdenv.hostPlatform.isLinux [ pkgs.wild ];
          };

          dependencyCache = target: {
            RUSTC_WRAPPER = "${pkgs.sccache}/bin/sccache";
            SCCACHE_DIR = "/tmp/sccache/${target}";
            SCCACHE_CACHE_SIZE = "2G";
            SCCACHE_CACHE_ZSTD_LEVEL = "6";
            # sccache updates timestamps on hits, which requires ownership even for writable files.
            preConfigure = ''
              if [[ -f /tmp/sccache/.read-only ]]; then
                export SCCACHE_LOCAL_RW_MODE=READ_ONLY
              elif [[ -d "$SCCACHE_DIR" && ! -O "$SCCACHE_DIR" ]]; then
                owned=$(mktemp -d "$SCCACHE_DIR.XXXXXXXX")
                cp -R --preserve=timestamps "$SCCACHE_DIR/." "$owned/"
                rm -rf "$SCCACHE_DIR"
                mv "$owned" "$SCCACHE_DIR"
              fi
            '';
            postInstall = "${pkgs.sccache}/bin/sccache --show-stats";
          };

          bridgeCommonArgs = commonArgs "bridge";
          serverCommonArgs = (commonArgs "server") // {
            RUSTFLAGS = "--cfg tracing_unstable";
          };

          bridgeReleaseArtifacts = craneLib.buildDepsOnly (
            bridgeCommonArgs
            // dependencyCache "bridge"
            // {
              pname = "bridge";
              cargoExtraArgs = "--locked --package=bridge";
              cargoCheckCommand = "true";
              doCheck = false;
              SQLX_OFFLINE = "true";
            }
          );

          testProfile = {
            CARGO_PROFILE = "";
            postPatch = ''
              mkdir -p .cargo
              printf '\n[profile.test.package."*"]\ndebug = 0\n' >> .cargo/config.toml
            '';
          };

          bridgeTestArtifacts = craneLib.buildDepsOnly (
            bridgeCommonArgs
            // testProfile
            // dependencyCache "bridge"
            // {
              pname = "bridge-tests";
              cargoExtraArgs = "--locked --package=bridge";
              cargoCheckCommand = "true";
              cargoBuildCommand = "true";
              cargoTestCommand = "cargo nextest run";
              cargoTestExtraArgs = "--no-run";
              SQLX_OFFLINE = "true";
              nativeBuildInputs = bridgeCommonArgs.nativeBuildInputs ++ [ pkgs.cargo-nextest ];
            }
          );

          bridgeCheck = craneLib.cargoNextest (
            bridgeCommonArgs
            // testProfile
            // {
              pname = "bridge";
              cargoArtifacts = bridgeTestArtifacts;
              cargoExtraArgs = "--locked --package=bridge";
              SQLX_OFFLINE = "true";
              nativeBuildInputs = bridgeCommonArgs.nativeBuildInputs ++ [ pkgs.cargo-nextest ];
            }
          );

          serverReleaseArtifacts = craneLib.buildDepsOnly (
            serverCommonArgs
            // dependencyCache "server"
            // {
              pname = "server";
              cargoExtraArgs = "--locked --package=server";
              cargoCheckCommand = "true";
              doCheck = false;
            }
          );

          serverTestArtifacts = craneLib.buildDepsOnly (
            serverCommonArgs
            // testProfile
            // dependencyCache "server"
            // {
              pname = "server-tests";
              cargoExtraArgs = "--locked --package=server";
              cargoCheckCommand = "true";
              cargoBuildCommand = "true";
              cargoTestCommand = "cargo nextest run";
              cargoTestExtraArgs = "--no-run";
              nativeBuildInputs = serverCommonArgs.nativeBuildInputs ++ [ pkgs.cargo-nextest ];
            }
          );

          noteYjsBundle = pkgs.stdenvNoCC.mkDerivation {
            pname = "boluo-note-yjs-bundle";
            inherit version;
            src = lib.fileset.toSource {
              root = ./packages/note-yjs;
              fileset = lib.fileset.unions [
                ./packages/note-yjs/package.json
                ./packages/note-yjs/src
              ];
            };
            npmDeps = npmWorkspaceLib.mkRuntimeNpmDepsFor "@boluo/note-yjs" {
              pname = "boluo-note-yjs-npm-deps";
              inherit version;
            };
            nativeBuildInputs = [
              pkgs.nodejs
              pkgs.importNpmLock.npmConfigHook
              pkgs.esbuild
            ];
            buildPhase = ''
              runHook preBuild
              esbuild src/index.ts \
                --bundle \
                --minify \
                --format=iife \
                --global-name=NoteYjs \
                --platform=neutral \
                --main-fields=module,main \
                --outfile=note_yjs.bundle.js
              runHook postBuild
            '';
            installPhase = ''
              runHook preInstall
              install -Dm644 note_yjs.bundle.js "$out"
              runHook postInstall
            '';
          };

          serverCheck = craneLib.cargoNextest (
            serverCommonArgs
            // testProfile
            // {
              pname = "server";
              cargoArtifacts = serverTestArtifacts;
              cargoExtraArgs = "--locked --package=server";
              cargoNextestExtraArgs = "--retries 2";
              NOTE_YJS_BUNDLE_PATH = noteYjsBundle;
              SQLX_OFFLINE = "true";
              nativeBuildInputs = serverCommonArgs.nativeBuildInputs ++ [
                pkgs.postgresql
                pkgs.cargo-nextest
              ];
              preCheck = ''
                export PGDATA=$(mktemp -d)
                initdb --no-locale --encoding=UTF8 --username=postgres --auth=trust --pgdata="$PGDATA" > /dev/null
                pg_ctl start -D "$PGDATA" -l "$PGDATA/server.log" \
                  -o "-k $PGDATA -h ''' -c fsync=off -c synchronous_commit=off -c full_page_writes=off -c max_connections=200"
                export DATABASE_URL="postgresql:///postgres?host=$PGDATA&user=postgres"
              '';
              postCheck = ''
                pg_ctl stop -D "$PGDATA" --mode=immediate --wait > /dev/null 2>&1 || true
              '';
            }
          );
        in
        {
          _module.args.pkgs = import inputs.nixpkgs {
            inherit system;
            overlays = [
              inputs.rust-overlay.overlays.default
            ];
            config = { };
          };

          packages = {
            inherit (crate2nixChecks) poc-cargo-nix poc-bridge poc-server;
            note-yjs-bundle = noteYjsBundle;

            server = craneLib.buildPackage (
              serverCommonArgs
              // {
                pname = "server";

                cargoArtifacts = serverReleaseArtifacts;
                cargoExtraArgs = "--locked --package=server";
                NOTE_YJS_BUNDLE_PATH = noteYjsBundle;
                doCheck = false;
                nativeBuildInputs = serverCommonArgs.nativeBuildInputs ++ [
                  pkgs.postgresql
                ];
                preBuild = ''
                  export PGDATA=$(mktemp -d)
                  initdb --no-locale --encoding=UTF8 --username=postgres
                  pg_ctl start -o "-k $PGDATA -h '''"
                  createdb -h "$PGDATA" -U postgres boluo_test
                  psql -h "$PGDATA" -U postgres -d boluo_test -v ON_ERROR_STOP=1 -f ${./apps/db/schema.sql}
                  export DATABASE_URL="postgresql:///boluo_test?host=$PGDATA&user=postgres"
                '';
                postInstall = ''
                  pg_ctl stop -D "$PGDATA"
                '';
              }
            );

            # CI prebuilds and exports these closures into its local Nix binary cache.
            server-build-cache = pkgs.linkFarmFromDrvs "boluo-server-build-cache" [
              rustBuildToolchain
              serverReleaseArtifacts
            ];

            check-build-cache = pkgs.linkFarmFromDrvs "boluo-check-build-cache" [
              rustBuildToolchain
              serverTestArtifacts
              bridgeTestArtifacts
            ];

            # The bridge stores state in SQLite and verifies its queries against
            # the committed `crates/bridge/.sqlx` cache, so it needs no database at
            # build time.
            bridge = craneLib.buildPackage (
              bridgeCommonArgs
              // {
                pname = "bridge";

                cargoArtifacts = bridgeReleaseArtifacts;
                cargoExtraArgs = "--locked --package=bridge";
                doCheck = false;
                SQLX_OFFLINE = "true";
              }
            );

            base-image = pkgs.dockerTools.buildImage {
              name = "boluo-base";
              tag = "latest";
              copyToRoot = pkgs.buildEnv {
                name = "boluo-base-root";
                paths = with pkgs; [
                  busybox
                  bashInteractive
                  pgcli
                  dockerTools.caCertificates
                  dockerTools.fakeNss
                ];
              };
              config = {
                Env = [
                  "PATH=/bin:/usr/bin"
                ];
                Cmd = [ "/bin/bash" ];
                Labels = imageLabel;
              };
            };

            server-image = pkgs.dockerTools.buildImage {
              name = "boluo-server";
              tag = "latest";
              fromImage = self'.packages.base-image;
              copyToRoot = pkgs.buildEnv {
                name = "boluo-server-root";
                paths = with pkgs; [
                  self'.packages.server
                ];
              };
              config = {
                Cmd = [
                  "/bin/server"
                  "serve"
                ];
                Labels = imageLabel;
              };
            };

            legacy = pkgs.buildNpmPackage (
              frontendBuildArgs { target = "legacy"; }
              // {
                installPhase = ''
                  mkdir -p $out
                  cp -r apps/legacy/dist/* $out/
                '';
              }
            );

            siteBuild = pkgs.buildNpmPackage (
              frontendBuildArgs { target = "site"; }
              // {
                outputs = [
                  "out"
                  "worker"
                ];
                postBuild = ''
                  (cd apps/site && ../../node_modules/.bin/opennextjs-cloudflare build --skipNextBuild)
                '';
                installPhase = ''
                  mkdir -p $out $worker/apps/site/.open-next
                  cp -r apps/site/.next/standalone/* $out/
                  cp -r apps/site/.next/static $out/apps/site/.next/static
                  cp -r apps/site/.open-next/. $worker/apps/site/.open-next/
                '';
              }
            );

            site-worker = self'.packages.siteBuild.worker;

            legacy-image = mkStaticSpaImage {
              name = "boluo-legacy";
              webRoot = self'.packages.legacy;
              labels = imageLabel;
            };

            site =
              let
                raw = self'.packages.siteBuild;
              in
              pkgs.runCommand "boluo-site" { } ''
                mkdir -p $out/bin
                cp -r ${raw}/* $out/
                echo '#!/bin/sh' > $out/bin/boluo-site
                echo 'exec ${pkgs.nodejs}/bin/node "$(dirname "$0")/../apps/site/server.js"' >> $out/bin/boluo-site
                chmod +x $out/bin/boluo-site
              '';

            site-image = pkgs.dockerTools.buildImage {
              name = "boluo-site";
              tag = "latest";
              fromImage = self'.packages.base-image;
              copyToRoot =
                with pkgs;
                buildEnv {
                  name = "boluo-site-root";
                  paths = [
                    curl
                    nodejs
                  ];
                };
              runAsRoot = ''
                cp -r ${self'.packages.site} /app
              '';
              config = {
                Env = [
                  "NEXT_TELEMETRY_DISABLED=1"
                  "NODE_ENV=production"
                ];
                Cmd = [
                  "node"
                  "/app/apps/site/server.js"
                ];
                Labels = imageLabel;
              };
            };

            spa = pkgs.buildNpmPackage (
              frontendBuildArgs { target = "spa"; }
              // {
                installPhase = ''
                  mkdir -p $out
                  cp -r apps/spa/out/* $out/
                '';
              }
            );

            storybook = pkgs.buildNpmPackage (
              frontendBuildArgs { target = "boluo-storybook"; }
              // {
                pname = "boluo-storybook";
                npmBuildScript = "build:storybook";
                preBuild = ''
                  # The npm configuration hook only patches the root node_modules.
                  if [ -d apps/storybook/node_modules ]; then
                    patchShebangs --build apps/storybook/node_modules
                  fi
                '';
                installPhase = ''
                  mkdir -p $out
                  cp -r apps/storybook/storybook-static/* $out/
                '';
              }
            );

            frontend-release = mkFrontendRelease { };

            frontend-release-staging = mkFrontendRelease {
              includeStorybook = true;
            };

            spa-image = mkStaticSpaImage {
              name = "boluo-spa";
              webRoot = self'.packages.spa;
              labels = imageLabel;
            };

            push-server-image = mkPushImage {
              imageName = "server";
              imageArchive = self'.packages.server-image;
            };

            push-site-image = mkPushImage {
              imageName = "site";
              imageArchive = self'.packages.site-image;
            };

            preview-cloudflare = pkgs.writeShellScriptBin "preview-cloudflare" ''
              set -euo pipefail

              : "''${PULUMI_BACKEND_URL:?PULUMI_BACKEND_URL must be set}"

              preview_dir="$(${pkgs.coreutils}/bin/mktemp -d)"
              trap '${pkgs.coreutils}/bin/rm -rf "$preview_dir"' EXIT

              ${pulumiToolchain}/bin/pulumi login "$PULUMI_BACKEND_URL"
              ${pulumiToolchain}/bin/pulumi --cwd infra/cloudflare preview --stack main --refresh --run-program --diff --json --non-interactive \
                | ${pkgs.coreutils}/bin/tee "$preview_dir/preview.json"

              changes="$(${pkgs.jq}/bin/jq \
                '.changeSummary | [.create, .update, .delete, .replace, .import, .refresh, .discard] | map(. // 0) | add' \
                "$preview_dir/preview.json")"
              if [[ "$changes" -gt 0 ]]; then
                has_changes=true
              else
                has_changes=false
              fi

              if [[ -n "''${GITHUB_OUTPUT:-}" ]]; then
                echo "has_changes=$has_changes" >> "$GITHUB_OUTPUT"
              fi
            '';

            apply-cloudflare = pkgs.writeShellScriptBin "apply-cloudflare" ''
              set -euo pipefail

              : "''${PULUMI_BACKEND_URL:?PULUMI_BACKEND_URL must be set}"

              ${pulumiToolchain}/bin/pulumi login "$PULUMI_BACKEND_URL"
              ${pulumiToolchain}/bin/pulumi --cwd infra/cloudflare up --stack main --refresh --run-program --yes --non-interactive
            '';

            deploy-server-staging = pkgs.writeShellScriptBin "deploy-server-staging" ''
              set -euo pipefail
              : "''${APP_VERSION:?APP_VERSION must be set}"
              ${pkgs.flyctl}/bin/flyctl deploy --config ${crates/server/fly.toml} --image "ghcr.io/mythal/boluo/server:v''${APP_VERSION}" --env "APP_VERSION=''${APP_VERSION}" --remote-only
            '';

            deploy-server-production = pkgs.writeShellScriptBin "deploy-server-production" ''
              set -euo pipefail
              : "''${APP_VERSION:?APP_VERSION must be set}"
              ${pkgs.flyctl}/bin/flyctl deploy --config ${crates/server/production/fly.toml} --image "ghcr.io/mythal/boluo/server:v''${APP_VERSION}" --env "APP_VERSION=''${APP_VERSION}" --remote-only
            '';

            deploy-site-staging = pkgs.writeShellScriptBin "deploy-site-staging" ''
              set -euo pipefail
              : "''${APP_VERSION:?APP_VERSION must be set}"
              ${pkgs.flyctl}/bin/flyctl deploy --config ${apps/site/fly.toml} --image "ghcr.io/mythal/boluo/site:v''${APP_VERSION}" --env "APP_VERSION=''${APP_VERSION}" --remote-only
            '';

          };

          checks = {
            server = serverCheck;
            bridge = bridgeCheck;
            legacy = self'.packages.legacy;
            site = self'.packages.site;
            spa = self'.packages.spa;
          };
          devShells.default = pkgs.mkShell {
            buildInputs =
              with pkgs;
              [
                rustToolchain
                rust-analyzer
                nil
                nixd
                nodejs
                clang
                pgformatter
                gnumake
                nixfmt
                sqlx-cli
                ast-grep
                flyctl
                cargo-nextest
                postgresql
                pulumiToolchain
                python3
                gh
              ]
              ++ lib.optionals stdenv.hostPlatform.isLinux [ pkgs.wild ];
            shellHook = ''
              export PATH="node_modules/.bin:$PATH"
            '';
          };
          devShells.format = pkgs.mkShell {
            packages = [ rustfmtToolchain ];
          };
          devShells.deployment = pkgs.mkShell {
            packages = with pkgs; [
              flyctl
              python3
            ];
          };
        };
    };
}
