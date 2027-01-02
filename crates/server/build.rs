use std::path::{Path, PathBuf};
use std::process::Command;

fn main() {
    let workspace_dir = Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .and_then(Path::parent)
        .expect("server package must be nested in the workspace");
    build_note_yjs_bundle(workspace_dir);
    let env_local = workspace_dir.join(".env.local");
    let env_file = workspace_dir.join(".env");
    let migrations_dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("migrations");

    dotenvy::from_path(&env_local).ok();
    dotenvy::from_path(&env_file).ok();

    if env_local.exists() {
        println!("cargo:rerun-if-changed={}", env_local.display());
    }
    println!("cargo:rerun-if-changed={}", env_file.display());
    println!("cargo:rerun-if-env-changed=DATABASE_URL");
    println!("cargo:rerun-if-env-changed=SQLX_OFFLINE");
    println!("cargo:rerun-if-changed={}", migrations_dir.display());

    if let Ok(url) = std::env::var("DATABASE_URL") {
        println!("cargo::rustc-env=DATABASE_URL={url}");
    }
}

fn build_note_yjs_bundle(workspace_dir: &Path) {
    println!("cargo:rerun-if-env-changed=NOTE_YJS_BUNDLE_PATH");
    if let Ok(path) = std::env::var("NOTE_YJS_BUNDLE_PATH") {
        assert!(
            !path.is_empty(),
            "NOTE_YJS_BUNDLE_PATH must not be empty when set"
        );
        println!("cargo:rerun-if-changed={path}");
        println!("cargo::rustc-env=NOTE_YJS_BUNDLE_PATH={path}");
        return;
    }

    let entry = workspace_dir.join("packages/note-yjs/src/index.ts");
    let manifest = workspace_dir.join("packages/note-yjs/package.json");
    let lockfile = workspace_dir.join("package-lock.json");
    for path in [&entry, &manifest, &lockfile] {
        println!("cargo:rerun-if-changed={}", path.display());
    }

    let out_dir = PathBuf::from(std::env::var_os("OUT_DIR").expect("OUT_DIR must be set"));
    let output = out_dir.join("note_yjs.bundle.js");
    let local_esbuild = workspace_dir.join("node_modules/.bin/esbuild");
    let esbuild = if local_esbuild.exists() {
        local_esbuild
    } else {
        PathBuf::from("esbuild")
    };

    let status = Command::new(&esbuild)
        .current_dir(workspace_dir)
        .env("NODE_PATH", workspace_dir.join("node_modules"))
        .arg(&entry)
        .args([
            "--bundle",
            "--minify",
            "--format=iife",
            "--global-name=NoteYjs",
            "--platform=neutral",
            "--main-fields=module,main",
        ])
        .arg(format!("--outfile={}", output.display()))
        .status()
        .unwrap_or_else(|error| {
            panic!(
                "failed to run esbuild ({}) to build note_yjs.bundle.js: {error}; \
                 run `npm install` or set NOTE_YJS_BUNDLE_PATH",
                esbuild.display()
            )
        });
    assert!(
        status.success(),
        "esbuild failed with status {status} while building {}",
        output.display()
    );
    println!("cargo::rustc-env=NOTE_YJS_BUNDLE_PATH={}", output.display());
}
