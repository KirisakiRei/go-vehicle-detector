"""Compile detector_worker Python modules to native Cython .so extensions for production."""

from __future__ import annotations

import shutil
import sys
from pathlib import Path

from Cython.Build import cythonize
from setuptools import Extension, setup


def main() -> None:
    site_pkg = Path(sys.argv[1]).resolve()
    pkg_dir = site_pkg / "detector_worker"
    if not pkg_dir.is_dir():
        raise FileNotFoundError(f"installed package not found: {pkg_dir}")

    extensions: list[Extension] = []
    compiled_sources: list[Path] = []
    for py_file in sorted(pkg_dir.rglob("*.py")):
        # Keep __init__.py package markers and thin CLI entrypoint intact.
        if py_file.name in {"__init__.py", "main.py"}:
            continue
        rel = py_file.relative_to(site_pkg).with_suffix("")
        mod_name = ".".join(rel.parts)
        extensions.append(Extension(mod_name, [str(py_file)]))
        compiled_sources.append(py_file)

    setup(
        script_args=["build_ext", "--inplace"],
        ext_modules=cythonize(
            extensions,
            compiler_directives={"language_level": "3", "annotation_typing": False},
            quiet=True,
        ),
        package_dir={"": str(site_pkg)},
    )

    for src in compiled_sources:
        src.unlink(missing_ok=True)
        src.with_suffix(".c").unlink(missing_ok=True)

    for cache_dir in pkg_dir.rglob("__pycache__"):
        shutil.rmtree(cache_dir, ignore_errors=True)

    print(f"Compiled {len(compiled_sources)} modules to native extensions in {pkg_dir}")


if __name__ == "__main__":
    main()
