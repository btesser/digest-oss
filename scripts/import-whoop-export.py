"""Convert a WHOOP export into private daily summaries for Digest."""
import argparse
import csv
import io
import json
import os
import tempfile
from collections import defaultdict
from datetime import datetime, timedelta, time
from pathlib import Path
from zipfile import ZipFile
from zoneinfo import ZoneInfo

ZONE = ZoneInfo(os.environ.get("NEXT_PUBLIC_DIGEST_TIMEZONE","UTC"))
SPORTS = {"Walking", "Weightlifting", "Dance", "Strength Trainer", "Running", "Water Skiing",
          "Spin", "Powerlifting", "Swimming", "Bouldering", "Cycling", "Rowing", "Yoga",
          "Hiking", "Pilates", "CrossFit", "Elliptical", "Tennis", "Boxing"}


def stamp(row, column):
    return datetime.fromisoformat(row[column] + row["Cycle timezone"].removeprefix("UTC"))


def daily_minutes(rows):
    intervals = defaultdict(list)
    for row in rows:
        if row["Activity name"] not in SPORTS or not row["Workout end time"]:
            continue
        start = stamp(row, "Workout start time").timestamp()
        end = stamp(row, "Workout end time").timestamp()
        if not 0 < end - start <= 86400:
            continue
        while start < end:
            day = datetime.fromtimestamp(start, ZONE).date()
            midnight = datetime.combine(day + timedelta(days=1), time(), ZONE).timestamp()
            intervals[day.isoformat()].append((start, min(midnight, end)))
            start = midnight
    for day, pairs in intervals.items():
        seconds = stop = 0
        for start, end in sorted(pairs):
            seconds += max(0, end - max(stop, start))
            stop = max(stop, end)
        yield day, round(seconds / 60, 1)


def measurements(cycles, workouts):
    result = []

    def add(date, metric, value, unit):
        if value != "":
            result.append(dict(source="totem_whoop", date=date, metric=metric, value=str(value), unit=unit))

    for day, minutes in daily_minutes(workouts):
        add(day, "workout_minutes", minutes, "min")
    nights = {}
    for row in cycles:
        if not row["Wake onset"] or not row["Asleep duration (min)"]:
            continue
        wake = stamp(row, "Wake onset").astimezone(ZONE)
        day = wake.date().isoformat()
        if day not in nights or float(row["Asleep duration (min)"]) > float(nights[day]["Asleep duration (min)"]):
            nights[day] = row
    for day, row in nights.items():
        wake = stamp(row, "Wake onset").astimezone(ZONE).isoformat()
        for col, key, unit in [
            ("Resting heart rate (bpm)", "resting_heart_rate", "bpm"),
            ("Heart rate variability (ms)", "hrv", "ms"),
            ("Recovery score %", "recovery", "%"),
            ("Sleep performance %", "sleep_performance", "%"),
            ("Sleep efficiency %", "sleep_efficiency", "%"),
            ("Sleep consistency %", "sleep_consistency", "%"),
            ("Sleep need (min)", "sleep_need", "min"),
            ("Sleep debt (min)", "sleep_debt", "min"),
            ("Awake duration (min)", "sleep_awake", "min"),
            ("Light sleep duration (min)", "sleep_light", "min"),
            ("Deep (SWS) duration (min)", "sleep_deep", "min"),
            ("REM duration (min)", "sleep_rem", "min"),
            ("In bed duration (min)", "time_in_bed", "min"),
            ("Respiratory rate (rpm)", "respiratory_rate", "breaths/min"),
            ("Blood oxygen %", "spo2", "%"),
            ("Skin temp (celsius)", "skin_temperature", "°C"),
            ("VO2 Max (ml/kg/min)", "vo2_max", "mL/kg/min"),
        ]:
            add(wake, key, row.get(col, ""), unit)
        if row.get("Skin temp (F)") and not row.get("Skin temp (celsius)"):
            add(wake, "skin_temperature", round((float(row["Skin temp (F)"]) - 32) * 5 / 9, 2), "°C")
        if row.get("Deep (SWS) duration (min)") and row.get("REM duration (min)"):
            add(wake, "restorative_sleep", float(row["Deep (SWS) duration (min)"]) + float(row["REM duration (min)"]), "min")
        if row["Cycle end time"]:
            add(day, "strain", row["Day Strain"], "score")
            add(day, "energy_burned", row.get("Energy burned (cal)", ""), "kcal")
            add(day, "average_hr", row.get("Average HR (bpm)", ""), "bpm")
            add(day, "max_hr", row.get("Max HR (bpm)", ""), "bpm")
            add(day, "whoop_steps", row.get("Steps", ""), "steps")
        if row["Sleep onset"]:
            add(wake, "sleep_start", int(stamp(row, "Sleep onset").timestamp()*1000), "epoch_ms")
            add(wake, "sleep_asleep", int(float(row["Asleep duration (min)"])*60000), "ms")
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("zip")
    cfg = parser.parse_args()
    owner = os.environ["DIGEST_OWNER_ID"]
    folder = Path(os.environ["DIGEST_DATA_DIR"])
    if not owner or not folder.is_absolute():
        raise ValueError("Set owner and absolute data directory")
    folder.mkdir(mode=0o700, exist_ok=True, parents=True)
    with ZipFile(cfg.zip) as archive:
        def read(name):
            return csv.DictReader(io.TextIOWrapper(archive.open(name + ".csv"), encoding="utf-8-sig"))
        data = measurements(read("physiological_cycles"), read("workouts"))
    if not data:
        raise ValueError("No measurements")
    target = folder / "whoop-archive.json"
    with tempfile.NamedTemporaryFile("w", dir=folder, delete=False) as tmp:
        json.dump(dict(owner=owner, rows=data), tmp)
    if target.exists():
        if json.loads(target.read_text())["owner"] != owner:
            raise ValueError("Different archive owner")
        os.link(target, tmp.name + ".bak")
    os.replace(tmp.name, target)
    print(sum(1 for m in data if m['metric']=='workout_minutes'), "workout dates")
