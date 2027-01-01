"""Send synthetic input the moment each prompt appears. Never print captured output."""
import errno
import json
import os
from pathlib import Path
import pty
import secrets
import select
import subprocess
import tempfile
import time


def run(home, args, replies):
    master, slave = pty.openpty()
    env = dict(os.environ, DIGEST_HOME=str(home))
    child = subprocess.Popen(
        ["node", "scripts/launch.mjs", *args],
        env=env, stdin=slave, stdout=slave, stderr=slave,
    )
    os.close(slave)
    deadline = time.monotonic() + 12
    transcript = b""
    try:
        while time.monotonic() < deadline:
            if not select.select([master], [], [], 0.25)[0]:
                if child.poll() is not None:
                    break
                continue
            try:
                data = os.read(master, 4096)
            except OSError as error:
                if error.errno == errno.EIO:
                    break
                raise
            if not data:
                break
            transcript += data
            if replies and replies[0][0] in transcript:
                _, value = replies.pop(0)
                os.write(master, value + b"\n")
        assert not replies, "Missing prompt"
        assert child.wait(timeout=2) == 0, "Connection command failed"
        return transcript
    finally:
        if child.poll() is None:
            child.kill()
            child.wait()
        os.close(master)


with tempfile.TemporaryDirectory() as directory:
    home = Path(directory)
    settings = home / "settings.json"
    settings.write_text(json.dumps(dict(
        password=secrets.token_urlsafe(32), zone="UTC", connections={}, port=4310, version=1,
    )))
    settings.chmod(0o600)
    value = secrets.token_hex(24).encode()
    direct = run(home, ["connect", "ai"], [(b"key (hidden)", value)])
    assert value not in direct, "Hidden input was echoed"
    assert json.loads(settings.read_text())["connections"]["ai"] == value.decode()
    run(home, ["disconnect", "ai"], [])
    menu = run(home, ["connect"], [(b"Choose a number", b"4"), (b"Personal API token (hidden)", value)])
    assert value not in menu, "Menu echoed hidden input"
    assert (home / "throne.token").read_bytes() == value
    run(home, ["disconnect", "throne"], [])
    assert not (home / "throne.token").exists()
    assert not json.loads(settings.read_text())["connections"]
    print("Terminal prompts and disconnect passed.")
