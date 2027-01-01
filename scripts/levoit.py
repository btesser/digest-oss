"""Read one purifier from the connected VeSync account, without changing device state."""
import asyncio
import json
from pathlib import Path
import os
import sys
import time

from pyvesync import VeSync


async def read():
    email, password = json.load(sys.stdin)
    session = Path(sys.argv[1])
    async with VeSync(email, password, time_zone=os.environ.get("TZ","UTC")) as api:
        cached = session.exists() and await api.load_credentials_from_file(session)
        if not cached and not await api.login():
            raise RuntimeError("VeSync sign-in failed")
        if not await api.get_devices():
            raise RuntimeError("Cannot list devices")
        devices = api.devices.air_purifiers
        if len(devices) != 1:
            raise RuntimeError("Expected one purifier")
        unit = list(devices)[0]
        await unit.update()
        await api.save_credentials(session)
        state = unit.state
        if state.connection_status != "online" or state.device_status not in ("on", "running", "off", "standby"):
            raise RuntimeError("No current reading")
        result = dict(ms=time.time_ns() // 1000000, source="levoit", purifier_power=100 if unit.is_on else 0)
        if unit.is_on and type(getattr(state, "pm25", None)) in (int, float):
            result["pm25"] = state.pm25
        if type(getattr(state, "filter_life", None)) in (int, float):
            result["filter_life"] = state.filter_life
        print(json.dumps({"readings": [result]}))


if __name__ == "__main__":
    asyncio.run(read())
