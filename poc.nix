{
  pkgs,
  crate2nix,
  rustBuildToolchain,
  noteYjsBundle,
  cargoWorkspaceLib,
  serverCheck,
}:
let
  tracingFlags = [
    "--cfg"
    "tracing_unstable"
  ];
  tools = import (crate2nix + "/tools.nix") { inherit pkgs; };
  generated = tools.generatedCargoNix {
    name = "boluo";
    src = ./.;
    cargo = rustBuildToolchain;
    manifestsOnly = true;
  };
  cargoNix = pkgs.runCommand "boluo-cargo-nix" { disallowedReferences = [ generated ]; } ''
    mkdir -p "$out"
    # The generated command-line comment references the entire vendored source closure.
    sed '2{/^#   "generate"/d;}' ${generated}/crate/Cargo-generated.nix > "$out/default.nix"
  '';
  project = pkgs.callPackage cargoNix {
    crate2nixConfigFile = null;
    extraTargetFlags.tracing_unstable = true;
    crate2nixConfig = {
      localCratesSrc = path: ./. + path;
      baseConfig = "0.16";
      cargoProfile = "dev";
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
          preRun = serverCheck.preCheck;
          postRun = serverCheck.postCheck;
        };
      };
    };
  };
in
{
  poc-cargo-nix = cargoNix;
  poc-bridge = project.workspaceMembers.bridge.checks.tests;
  poc-server = project.workspaceMembers.server.checks.tests;
}
