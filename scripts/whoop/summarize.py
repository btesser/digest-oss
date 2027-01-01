"""Convert Totem MCP responses into one WHOOP measurement per journal day and key."""
from collections import defaultdict
from datetime import datetime, time, timedelta
import json
import math
from zoneinfo import ZoneInfo

import os
ZONE = ZoneInfo(os.environ["NEXT_PUBLIC_DIGEST_TIMEZONE"])
SPORTS = set("walking weightlifting weightlifting_msk dance running water-skiing spin powerlifting swimming bouldering cycling rowing yoga hiking pilates crossfit elliptical tennis boxing basketball".split())


def local(stamp):
    return datetime.fromisoformat(stamp.replace("Z", "+00:00")).astimezone(ZONE)


def asleep(r):
    s = r["score"]["stage_summary"]
    return sum(s["total_" + key + "_time_milli"] for key in ("light_sleep", "slow_wave_sleep", "rem_sleep"))


def summarize(bulk, daily, trends):
    groups = defaultdict(list)
    for item in bulk:
        if item["r"].get("score_state") == "SCORED":
            groups[item["key"]].append(item["r"])
    rows = {}
    def put(stamp, key, value, unit, scale=1):
        if value is None:
            return
        if type(value) not in (int, float) or not math.isfinite(value):
            raise ValueError("Invalid measurement")
        value = round(value * scale, 6)
        if value < 0 or (unit == "%" and value > 100):
            raise ValueError("Unexpected measurement")
        rows[stamp[:10], key] = [stamp, key, value, unit]

    nights, naps, cycle_dates = {}, defaultdict(int), {}
    for r in groups["activity/sleep"]:
        day = local(r["end"]).date().isoformat()
        if r["nap"]:
            naps[day] += asleep(r)
        elif asleep(r) > 0:
            cycle_dates[r["cycle_id"]] = day
            if day not in nights or asleep(r) > asleep(nights[day]):
                nights[day] = r
    for day, ms in naps.items():
        put(day, "nap_minutes", ms, "min", 1/60000)
    recoveries = {r["sleep_id"]: r["score"] for r in groups["recovery"]}
    info = {local(d["sleep"]["ended_at"]): d["sleep"] for d in daily if (d.get("sleep") or {}).get("ended_at")}
    for day, r in nights.items():
        wake = local(r["end"])
        stamp = wake.isoformat(timespec="milliseconds")
        s = r["score"]
        stage = s["stage_summary"]
        put(stamp, "sleep_start", round(local(r["start"]).timestamp()*1000), "epoch_ms")
        put(stamp, "sleep_asleep", asleep(r), "ms")
        put(stamp, "sleep_duration", asleep(r), "hr", 1/3600000)
        for key in ("performance", "efficiency", "consistency"):
            put(stamp, "sleep_"+key, s.get("sleep_"+key+"_percentage"), "%")
        put(stamp, "respiratory_rate", s.get("respiratory_rate"), "breaths/min")
        for key, label in [("in_bed","time_in_bed"),("no_data","sleep_untracked"),("awake","sleep_awake"),
                           ("light_sleep","sleep_light"),("slow_wave_sleep","sleep_deep"),("rem_sleep","sleep_rem")]:
            put(stamp, label, stage.get("total_"+key+"_time_milli"), "min", 1/60000)
        put(stamp, "restorative_sleep", stage["total_slow_wave_sleep_time_milli"]+stage["total_rem_sleep_time_milli"], "min", 1/60000)
        put(stamp, "sleep_cycles", stage.get("sleep_cycle_count"), "count")
        put(stamp, "sleep_disturbances", stage.get("disturbance_count"), "count")
        needed = s.get("sleep_needed") or {}
        for k, label in [("baseline","baseline"),("need_from_sleep_debt","debt_need"),
                         ("need_from_recent_strain","strain_need"),("need_from_recent_nap","nap_credit")]:
            put(stamp, "sleep_"+label, needed.get(k+"_milli"), "min", (-1 if label=="nap_credit" else 1)/60000)
        hr = info.get(wake, {}).get("sleep_hr") or {}
        for key in ("avg","min"):
            put(stamp, "sleep_hr_"+key, hr.get(key+"_bpm"), "bpm")
        rec = recoveries.get(r["id"], {})
        for orig, key, unit in [("recovery_score","recovery","%"),("resting_heart_rate","resting_heart_rate","bpm"),
                                ("hrv_rmssd_milli","hrv","ms"),("spo2_percentage","spo2","%"),
                                ("skin_temp_celsius","skin_temperature","°C")]:
            put(stamp, key, rec.get(orig), unit)

    for r in groups["cycle"]:
        day = cycle_dates.get(r["id"], local(r["start"]).date().isoformat())
        if day in nights and nights[day]["cycle_id"] != r["id"]:
            continue
        s = r["score"]
        if not s.get("max_heart_rate") and not s.get("kilojoule"):
            continue  # Empty scored cycle without sensor data.
        put(day, "strain", s.get("strain"), "score")
        put(day, "energy_burned", s.get("kilojoule"), "kcal", 1/4.184)
        put(day, "average_hr", s.get("average_heart_rate"), "bpm")
        put(day, "max_hr", s.get("max_heart_rate"), "bpm")
        put(day, "whoop_steps", r.get("step_count"), "steps")

    intervals = defaultdict(list)
    for r in groups["activity/workout"]:
        if r["sport_name"] not in SPORTS or not r.get("end"):
            continue
        start, end = local(r["start"]).timestamp(), local(r["end"]).timestamp()
        if not 0 < end-start <= 86400:
            continue
        while start < end:
            day = datetime.fromtimestamp(start, ZONE).date()
            stop = min(end, datetime.combine(day+timedelta(days=1),time(),ZONE).timestamp())
            intervals[day.isoformat()].append((start, stop))
            start = stop
    for day, spans in intervals.items():
        seconds = previous = 0
        for start, stop in sorted(spans):
            seconds += max(0,stop-max(previous,start))
            previous = max(previous,stop)
        put(day, "workout_minutes", seconds, "min", 1/60)

    for t in trends:
        metric = t["metric"]
        dates = defaultdict(list)
        for p in t.get("points") or []:
            try:
                day = datetime.strptime(p["date"], "%a, %b %d, %Y").date().isoformat()
            except (ValueError, TypeError):
                continue  # Never expand weekly totals or estimates into daily readings.
            if p["value"] is not None:
                dates[day].append(p["value"])
        for day, values in dates.items():
            if metric == "BODY_COMPOSITION":
                if len(values)==2 and abs(sum(values)-100)<0.2:
                    put(day, "whoop_body_fat", values[1], "%")
            elif metric == "HOURS_V_NEED":
                if len(values)==2 and t["unit"]=="hr":
                    put(day, "sleep_need", values[0], "min", 1/60000)
            elif len(values)==1:
                v = values[0]
                if metric=="VO2_MAX" and t["unit"]=="mL/kg/min":
                    put(day, "vo2_max", v, "mL/kg/min")
                elif metric=="WEIGHT" and t["unit"] in ("lb","kg"):
                    put(day, "whoop_weight", v, "kg", 0.45359237 if t["unit"]=="lb" else 1)
                elif metric=="HOURS_V_NEEDED_PERCENT":
                    put(day, "sleep_need_met", v, "%")
                elif metric=="STEPS":
                    put(day, "whoop_steps", v, "steps")
                elif t["unit"]=="hr" and metric in {"SLEEP_DEBT_POST","STRESS","STRESS_DURING_SLEEP","STRESS_DURING_NON_STRAIN","HR_ZONES_1_3","HR_ZONES_4_5","STRENGTH_ACTIVITY_TIME"}:
                    put(day, "sleep_debt" if metric=="SLEEP_DEBT_POST" else metric.lower(), v, "min", 1/60000)
    return list(rows.values())
