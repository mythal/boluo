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
  project = tools.appliedCargoNix {
    name = "boluo";
    src = ./.;
    cargo = rustBuildToolchain;
    manifestsOnly = true;
    extraTargetFlags.tracing_unstable = true;
    crate2nixConfig = {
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
  poc-bridge = project.workspaceMembers.bridge.checks.tests;
  poc-server = project.workspaceMembers.server.checks.tests;
}
