use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

fn main() {
    println!("cargo:rerun-if-env-changed=BRIDGE_INTERPRETER_BUNDLE");

    let out_dir = PathBuf::from(env::var("OUT_DIR").expect("OUT_DIR not set"));
    let dest = out_dir.join("interpreter.js");

    if let Ok(path) = env::var("BRIDGE_INTERPRETER_BUNDLE") {
        let src = PathBuf::from(&path);
        println!("cargo:rerun-if-changed={}", src.display());
        write_bundle(&src, &dest);
        return;
    }

    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").expect("CARGO_MANIFEST_DIR"));
    let generated = manifest_dir.join(".generated/interpreter.js");
    println!("cargo:rerun-if-changed={}", generated.display());

    let repo_root = manifest_dir.parent().and_then(Path::parent);
    let entry = repo_root.map(|root| root.join("packages/interpreter/src/bridge-bundle.ts"));

    if let (Some(root), Some(entry_path)) = (repo_root, entry.as_ref())
        && entry_path.exists()
    {
        println!(
            "cargo:rerun-if-changed={}",
            root.join("packages/interpreter/src").display()
        );
        println!(
            "cargo:rerun-if-changed={}",
            root.join("packages/components/src").display()
        );
        if try_run_esbuild(root, entry_path, &dest) {
            return;
        }
    }

    if generated.exists() {
        write_bundle(&generated, &dest);
        return;
    }

    panic!(
        "bridge interpreter bundle not found. Set BRIDGE_INTERPRETER_BUNDLE or run \
         `npm run build:bridge-interpreter` from the repository root."
    );
}

fn write_bundle(src: &Path, dest: &Path) {
    let bytes = fs::read(src).unwrap_or_else(|err| {
        panic!("failed to read interpreter bundle {}: {err}", src.display())
    });
    let _ = fs::remove_file(dest);
    fs::write(dest, bytes).unwrap_or_else(|err| {
        panic!(
            "failed to write interpreter bundle to {}: {err}",
            dest.display()
        )
    });
}

fn try_run_esbuild(repo_root: &Path, entry: &Path, dest: &Path) -> bool {
    let local_bin = repo_root.join("node_modules/.bin/esbuild");
    let program = if local_bin.exists() {
        local_bin.as_os_str().to_os_string()
    } else {
        std::ffi::OsString::from("esbuild")
    };

    let status = Command::new(program)
        .current_dir(repo_root)
        .arg(entry)
        .arg("--bundle")
        .arg("--format=iife")
        .arg("--global-name=BoluoInterpreter")
        .arg("--target=es2022")
        .arg(format!("--outfile={}", dest.display()))
        .status();

    matches!(status, Ok(s) if s.success())
}
