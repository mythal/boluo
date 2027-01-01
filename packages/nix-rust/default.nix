{
  root,
  pkgs,
  crate2nix,
  rustBuildToolchain,
  noteYjsBundle,
  cargoWorkspaceLib,
}:
let
  startPostgres = ''
    export PGDATA=$(mktemp -d)
    initdb --no-locale --encoding=UTF8 --username=postgres --auth=trust --pgdata="$PGDATA" > /dev/null
    pg_ctl start -D "$PGDATA" -l "$PGDATA/server.log" \
      -o "-k $PGDATA -h ''' -c fsync=off -c synchronous_commit=off -c full_page_writes=off -c max_connections=200"
    export DATABASE_URL="postgresql:///postgres?host=$PGDATA&user=postgres"
  '';
  stopPostgres = ''
    pg_ctl stop -D "$PGDATA" --mode=immediate --wait > /dev/null 2>&1 || true
  '';
  tracingFlags = [
    "--cfg"
    "tracing_unstable"
  ];
  tools = import (crate2nix + "/tools.nix") { inherit pkgs; };
  generated = tools.generatedCargoNix {
    name = "boluo";
    src = root;
    cargo = rustBuildToolchain;
    manifestsOnly = true;
    embedLib = false;
  };
  cargoNix = pkgs.runCommand "boluo-cargo-nix" { disallowedReferences = [ generated ]; } ''
    mkdir -p "$out"
    # The generated command-line comment references the entire vendored source closure.
    sed '2{/^#   "generate"/d;}' ${generated}/crate/Cargo-generated.nix > "$out/default.nix"
  '';
  project = pkgs.callPackage cargoNix {
    crate2nixConfigFile = null;
    crate2nixLib = tools;
    extraTargetFlags.tracing_unstable = true;
    crate2nixConfig = {
      localCratesSrc = path: root + path;
      baseConfig = "0.16";
      cargoProfile = "dev";
      cargoProfiles.dev.debug = "line-tables-only";
      cargoProfiles.test.debug = "line-tables-only";
      cargoProfiles.dev.package."*".debug = 0;
      cargoProfiles.test.package."*".debug = 0;
      dotCargoConfig = false;
      toolchain.package = _: rustBuildToolchain;
      localCrates = {
        checks.tests.enable = true;
        test.engine = "nextest";
        env.SQLX_OFFLINE = "true";
      };
      crates.tracing.extraRustcOpts = tracingFlags;
      crates.tracing-core.extraRustcOpts = tracingFlags;
      crates.tracing-subscriber.extraRustcOpts = tracingFlags;
      crates.bridge = {
        src = cargoWorkspaceLib.sourceFor "bridge";
        workspaceMember = "crates/bridge";
      };
      crates.server = {
        src = cargoWorkspaceLib.sourceFor "server";
        test.nextest.config.profile.default.retries = 2;
        workspaceMember = "crates/server";
        env.NOTE_YJS_BUNDLE_PATH = noteYjsBundle;
        extraRustcOpts = tracingFlags;
        test.run."*" = {
          inputs = [ pkgs.postgresql ];
          preRun = startPostgres;
          postRun = stopPostgres;
        };
      };
    };
  };
  release = member: member.build.override { cargoProfile = "release"; };
  inherit (project) workspaceMembers;
  # Retain transitive build dependencies (including proc macros) for partial rebuilds.
  dependencyCache =
    name: roots:
    let
      deps = builtins.genericClosure {
        startSet = map node roots;
        operator = { crate, ... }: map node (crate.dependencies ++ crate.buildDependencies);
      };
      node = crate: {
        key = crate.drvPath;
        inherit crate;
      };
      external = builtins.filter (
        { crate, ... }: !(builtins.hasAttr crate.crateName workspaceMembers)
      ) deps;
    in
    pkgs.writeText name (
      pkgs.lib.concatStringsSep "\n" ([ rustBuildToolchain ] ++ map ({ crate, ... }: crate.lib) external)
    );
in
rec {
  check-build-cache = dependencyCache "check-dependencies" [
    serverCheck.testCrate
    bridgeCheck.testCrate
  ];
  server-build-cache = dependencyCache "server-dependencies" [ server ];
  cargo-nix = cargoNix;
  bridgeCheck = workspaceMembers.bridge.checks.tests;
  serverCheck = workspaceMembers.server.checks.tests;
  bridge = release workspaceMembers.bridge;
  server = (release workspaceMembers.server).overrideAttrs (old: {
    nativeBuildInputs = old.nativeBuildInputs ++ [ pkgs.postgresql ];
    preBuild =
      (old.preBuild or "")
      + startPostgres
      + ''
        unset SQLX_OFFLINE
        psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f ${root + "/apps/db/schema.sql"}
      '';
    postInstall = (old.postInstall or "") + stopPostgres;
  });
}
