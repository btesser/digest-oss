"""Read the local Totem container. Keep credentials there and pass only summaries to Digest."""
import datetime as dt
import json
import os
from pathlib import Path
import subprocess
from summarize import ZONE, summarize

os.chdir(Path(__file__).resolve().parent)


def read(name, args):
    cmd = ["docker","exec","-i",os.environ["DIGEST_TOTEM_CONTAINER"],"node","--input-type=module","-",*args]
    with open(name+".mjs") as source:
        p = subprocess.run(cmd,stdin=source,capture_output=True,text=True,timeout=360)
    if p.returncode:
        # Avoid logging raw WHOOP responses, tokens, or identifiers.
        if "429" in p.stderr:
            raise RuntimeError("WHOOP rate limited "+name)
        raise RuntimeError("Totem MCP request failed: "+name)
    return [json.loads(line) for line in p.stdout.splitlines()]


def recent(today):
    start=dt.datetime.combine(today-dt.timedelta(days=14),dt.time(),ZONE)
    bulk=read("bulk",[start.isoformat()])
    if not bulk:
        raise RuntimeError("No recent WHOOP history")
    days=[str(today-dt.timedelta(days=i)) for i in range(7)]
    trends=read("trends",[str(today)+":month",str(today)+":week",days[-1]+":week"])
    sleep=read("daily",days)
    # Clip to fully fetched dates. Older dated trends (including VO2) are independent.
    cutoff=str(today-dt.timedelta(days=12))
    rows=[r for r in summarize(bulk,sleep,trends) if r[0][:10]>=cutoff]
    extra=summarize([],[],trends)
    rows.extend(r for r in extra if r[0][:10]<cutoff)
    if not any(r[1]=="strain" for r in rows):
        raise RuntimeError("No scored WHOOP cycles")
    return rows


if __name__ == "__main__":
    rows = recent(dt.datetime.now(ZONE).date())
    print(json.dumps({"measurements": [
        dict(source="totem_whoop", source_id=("night:" if "T" in stamp else "day:")+stamp[:10],
             date=stamp, metric=key, value=value, unit=unit)
        for stamp, key, value, unit in rows
    ]}))
