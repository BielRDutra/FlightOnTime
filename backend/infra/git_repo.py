"""Operações git mínimas usadas para obter o APK publicado em ``origin/main``."""

from __future__ import annotations

import os
import subprocess
from contextlib import contextmanager
from pathlib import Path
from typing import IO, Iterator, List, Optional

REMOTE_BRANCH = "origin/main"


class GitRepo:
    def __init__(self, work_dir: Path):
        self._work_dir = str(work_dir)

    def fetch_main(self) -> bool:
        return self._run(["fetch", "origin", "main", "--quiet"], timeout=12, env=self._non_interactive_env()) == 0

    def blob_exists(self, filename: str) -> bool:
        return self._run(["cat-file", "-e", f"{REMOTE_BRANCH}:{filename}"], timeout=5) == 0

    def blob_size(self, filename: str) -> Optional[int]:
        """Tamanho do arquivo em ``origin/main`` ou ``None`` se não existir."""
        try:
            result = subprocess.run(
                ["git", "cat-file", "-s", f"{REMOTE_BRANCH}:{filename}"],
                cwd=self._work_dir, capture_output=True, text=True, timeout=5,
            )
        except (OSError, subprocess.SubprocessError):
            return None
        output = result.stdout.strip()
        return int(output) if result.returncode == 0 and output.isdigit() else None

    def is_clean(self) -> bool:
        result = subprocess.run(
            ["git", "status", "--porcelain"],
            cwd=self._work_dir, capture_output=True, text=True, timeout=5,
        )
        return result.returncode == 0 and not result.stdout.strip()

    def fast_forward_main(self) -> None:
        self._run(["merge", "--ff-only", REMOTE_BRANCH, "--quiet"], timeout=8)

    @contextmanager
    def open_blob(self, filename: str) -> Iterator[IO[bytes]]:
        """Lê o conteúdo de um arquivo em ``origin/main`` como stream."""
        process = subprocess.Popen(
            ["git", "cat-file", "blob", f"{REMOTE_BRANCH}:{filename}"],
            cwd=self._work_dir, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
        )
        try:
            assert process.stdout is not None
            yield process.stdout
            process.wait(timeout=10)
        finally:
            if process.poll() is None:
                process.kill()

    def _run(self, args: List[str], timeout: float, env: Optional[dict] = None) -> int:
        result = subprocess.run(
            ["git", *args], cwd=self._work_dir, env=env, capture_output=True, text=True, timeout=timeout,
        )
        return result.returncode

    @staticmethod
    def _non_interactive_env() -> dict:
        env = os.environ.copy()
        env["GIT_TERMINAL_PROMPT"] = "0"
        env.setdefault("GIT_SSH_COMMAND", "ssh -o BatchMode=yes -o ConnectTimeout=8")
        return env
