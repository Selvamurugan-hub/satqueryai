"""Time 10 POST /api/analyze calls against a running backend and verify < 15s SLA."""

import argparse
import json
import os
import statistics
import sys
import time
import urllib.request


def api(base: str, method: str, path: str, body=None, token: str | None = None):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {"Content-Type": "application/json"} if body is not None else {}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(f"{base}{path}", data=data, headers=headers, method=method)
    t0 = time.perf_counter()
    with urllib.request.urlopen(req, timeout=30) as resp:
        raw = resp.read().decode("utf-8")
    return time.perf_counter() - t0, json.loads(raw)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    parser.add_argument("--username", default="analyst1")
    parser.add_argument("--password", default=os.getenv("DEMO_ANALYST_PASSWORD", "analyst-demo-pass"))
    parser.add_argument("--runs", type=int, default=10)
    args = parser.parse_args()

    _, login = api(args.base_url, "POST", "/api/auth/login", {"username": args.username, "password": args.password})
    token = login["access_token"]

    _, sample = api(args.base_url, "POST", "/api/samples/load/urban_expansion", token=token)
    payload = {
        "query": sample["sample_query"],
        "primary_image_id": sample["primary_image"]["id"],
        "secondary_image_id": sample["secondary_image"]["id"],
    }

    latencies = []
    for i in range(args.runs):
        dt, _ = api(args.base_url, "POST", "/api/analyze", payload, token=token)
        latencies.append(dt)
        print(f"Run {i + 1:2d}/{args.runs}: {dt:.3f}s")

    avg_s = statistics.mean(latencies)
    sorted_l = sorted(latencies)
    p95_idx = min(len(sorted_l) - 1, max(0, int(len(sorted_l) * 0.95) - 1))
    p95_s = sorted_l[p95_idx]
    max_s = max(latencies)

    print(f"\nAvg: {avg_s:.3f}s | P95: {p95_s:.3f}s | Max: {max_s:.3f}s (SLA < 15.0s)")
    return 1 if max_s >= 15.0 else 0


if __name__ == "__main__":
    sys.exit(main())
