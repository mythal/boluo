#!/usr/bin/env python3
"""Export Nix store closures into a local file:// binary cache."""

import shutil
import subprocess
import sys
from pathlib import Path


def main() -> int:
    if len(sys.argv) < 3:
        print(f"Usage: {sys.argv[0]} <cache-dir> <store-path>...", file=sys.stderr)
        return 2

    cache_dir = Path(sys.argv[1]).resolve()
    roots = [str(Path(arg).resolve()) for arg in sys.argv[2:] if Path(arg).exists()]
    if not roots:
        print("No existing store paths to export; skipping.", file=sys.stderr)
        return 0

    if cache_dir.exists():
        try:
            shutil.rmtree(cache_dir)
        except PermissionError:
            subprocess.check_call(["sudo", "rm", "-rf", str(cache_dir)])
    cache_dir.mkdir(parents=True, exist_ok=True)

    subprocess.check_call(
        [
            "nix",
            "copy",
            "--quiet",
            "--no-check-sigs",
            "--to",
            f"file://{cache_dir}?compression=none",
            *roots,
        ]
    )

    total_bytes = sum(p.stat().st_size for p in cache_dir.rglob("*") if p.is_file())
    print(f"Exported Nix binary cache size: {total_bytes / (1024 * 1024):.1f} MiB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
