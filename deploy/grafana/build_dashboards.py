"""Builds the Grafana dashboards in this folder (english-vocab-*.json).

Run:  python deploy/grafana/build_dashboards.py
The JSON files are what is loaded into Grafana Cloud (folder "English Vocab"). Edit this script rather
than the JSON, then re-import (Grafana > Dashboards > New > Import, or ask Claude via the Grafana MCP).
"""
import json
from pathlib import Path

PROM = {"type": "prometheus", "uid": "grafanacloud-prom"}
LOKI = {"type": "loki", "uid": "grafanacloud-logs"}
OUT = Path(__file__).parent


class Board:
    def __init__(self, uid, title, description, time="now-24h"):
        self.uid, self.title, self.description, self.time = uid, title, description, time
        self.panels, self.x, self.y, self.row_h = [], 0, 0, 0
        self.templating = []

    def _place(self, w, h):
        if self.x + w > 24:
            self.x, self.y = 0, self.y + self.row_h
            self.row_h = 0
        pos = {"x": self.x, "y": self.y, "w": w, "h": h}
        self.x += w
        self.row_h = max(self.row_h, h)
        return pos

    def row(self, title):
        if self.x:
            self.x, self.y = 0, self.y + self.row_h
        self.panels.append({"type": "row", "title": title, "collapsed": False, "panels": [],
                            "gridPos": {"x": 0, "y": self.y, "w": 24, "h": 1}, "id": len(self.panels) + 1})
        self.y += 1
        self.row_h = 0

    def add(self, kind, title, targets, w=12, h=8, unit=None, desc=None, options=None, field=None, ds=PROM):
        defaults = {"unit": unit} if unit else {}
        defaults.update(field or {})
        panel = {
            "id": len(self.panels) + 1, "type": kind, "title": title, "datasource": ds,
            "gridPos": self._place(w, h),
            "targets": [dict(t, refId=chr(65 + i), datasource=ds) for i, t in enumerate(targets)],
            "fieldConfig": {"defaults": defaults, "overrides": []},
            "options": options or {},
        }
        if desc:
            panel["description"] = desc
        self.panels.append(panel)

    def json(self):
        return {
            "uid": self.uid, "title": self.title, "description": self.description,
            "tags": ["english-vocab"], "timezone": "browser", "schemaVersion": 39,
            "time": {"from": self.time, "to": "now"}, "refresh": "1m",
            "templating": {"list": self.templating}, "annotations": {"list": []},
            "panels": self.panels, "editable": True,
        }


def q(expr, legend=None, instant=False, fmt=None):
    t = {"expr": expr, "legendFormat": legend or "__auto", "range": not instant, "instant": instant}
    if fmt:
        t["format"] = fmt
    return t


def stat(b, title, expr, unit=None, w=4, h=4, desc=None, thresholds=None, decimals=None):
    field = {"color": {"mode": "thresholds"}}
    if thresholds:
        field["thresholds"] = {"mode": "absolute", "steps": thresholds}
    if decimals is not None:
        field["decimals"] = decimals
    b.add("stat", title, [q(expr, instant=True)], w=w, h=h, unit=unit, desc=desc, field=field,
          options={"reduceOptions": {"calcs": ["lastNotNull"]}, "colorMode": "value", "graphMode": "none", "textMode": "value"})


def ts(b, title, targets, unit=None, w=12, h=8, desc=None, stack=False, bars=False):
    custom = {"fillOpacity": 25 if (stack or bars) else 10, "lineWidth": 1, "showPoints": "never"}
    if stack:
        custom["stacking"] = {"mode": "normal"}
    if bars:
        custom["drawStyle"] = "bars"
    b.add("timeseries", title, targets, w=w, h=h, unit=unit, desc=desc, field={"custom": custom},
          options={"legend": {"displayMode": "list", "placement": "bottom"}, "tooltip": {"mode": "multi"}})


def bars(b, title, expr, legend, unit=None, w=12, h=8, desc=None, decimals=None):
    field = {"color": {"mode": "palette-classic"}}
    if decimals is not None:
        field["decimals"] = decimals
    b.add("bargauge", title, [q(expr, legend, instant=True)], w=w, h=h, unit=unit, desc=desc, field=field,
          options={"orientation": "horizontal", "displayMode": "gradient", "showUnfilled": True,
                   "reduceOptions": {"calcs": ["lastNotNull"]}, "valueMode": "color"})


GREEN, ORANGE, RED = "green", "orange", "red"

# --- Product --------------------------------------------------------------------------------------
p = Board("ev-product", "English Vocab · Product", "Users, learning activity and progress (refreshed every minute by the API).", "now-7d")
p.row("Users")
stat(p, "Users", "ev_users")
stat(p, "Active today", 'ev_users_active{window="1d"}', desc="Answered at least one question today")
stat(p, "Active (7 days)", 'ev_users_active{window="7d"}')
stat(p, "Active (30 days)", 'ev_users_active{window="30d"}')
stat(p, "New users (7 days)", 'ev_users_registered{window="7d"}')
stat(p, "Open sessions", "sum(ev_sessions_active) or vector(0)")
ts(p, "Active users", [q('ev_users_active{window="1d"}', "today"), q('ev_users_active{window="7d"}', "7 days"), q('ev_users_active{window="30d"}', "30 days")])
ts(p, "Account events per hour", [q("sum by (event) (increase(ev_auth_events_total[1h]))", "{{event}}")], bars=True, stack=True)
p.row("Learning activity")
stat(p, "Answers today", 'ev_answers_today{result="all"}')
stat(p, "Accuracy today", 'ev_answers_today{result="correct"} / clamp_min(ev_answers_today{result="all"}, 1)', unit="percentunit", decimals=0)
stat(p, "Answers (range)", "sum(increase(ev_answers_total[$__range])) or vector(0)", decimals=0)
stat(p, "Sessions finished (range)", 'sum(increase(ev_learning_sessions_total{event="ended"}[$__range])) or vector(0)', decimals=0)
stat(p, "Lifebuoys used", 'sum(increase(ev_answers_total{hinted="true"}[$__range])) / clamp_min(sum(increase(ev_answers_total[$__range])), 1)', unit="percentunit", decimals=0, desc="Share of answers given with a hint")
stat(p, "Answer revealed", 'sum(increase(ev_answers_total{result="revealed"}[$__range])) / clamp_min(sum(increase(ev_answers_total[$__range])), 1)', unit="percentunit", decimals=0, desc='Share of "Show answer"')
ts(p, "Answers per hour by mode", [q("sum by (mode) (increase(ev_answers_total[1h]))", "{{mode}}")], bars=True, stack=True)
bars(p, "Accuracy by mode (range)", 'sum by (mode) (increase(ev_answers_total{result="correct"}[$__range])) / clamp_min(sum by (mode) (increase(ev_answers_total[$__range])), 1)', "{{mode}}", unit="percentunit", decimals=0)
ts(p, "Sessions per hour", [q("sum by (mode, event) (increase(ev_learning_sessions_total[1h]))", "{{mode}} {{event}}")], bars=True)
bars(p, "Answers by phase (range)", "sum by (phase) (increase(ev_answers_total[$__range]))", "{{phase}}", decimals=0)
p.row("Progress and dictionary")
bars(p, "Words by stage (all users)", "sum by (stage) (ev_word_progress)", "stage {{stage}}", desc="0 = new, 1–3 = in review, 4 = mastered", decimals=0)
ts(p, "Reviews due", [q("ev_reviews_due", "due now")])
bars(p, "Hardest words (30 days)", "sort_desc(ev_hard_word_error_ratio)", "{{word}}", unit="percentunit", desc="Share of wrong answers, words with at least 5 answers", decimals=0)
stat(p, "Words in dictionary", 'ev_words{banned="false"}', w=6)
stat(p, "Banned words", 'ev_words{banned="true"}', w=6)
stat(p, "Word reports", "ev_word_reports", w=6)
stat(p, "Stats updated", "time() - ev_stats_last_success_timestamp_seconds", unit="s", w=6, thresholds=[{"color": GREEN, "value": None}, {"color": ORANGE, "value": 180}, {"color": RED, "value": 600}])
# Tuck the last two stats under the two beside "Hardest words" (the simple placer would start a new row).
p.panels[-2]["gridPos"] = {"x": 12, "y": p.panels[-3]["gridPos"]["y"] + 4, "w": 6, "h": 4}
p.panels[-1]["gridPos"] = {"x": 18, "y": p.panels[-3]["gridPos"]["y"] + 4, "w": 6, "h": 4}

# --- API ------------------------------------------------------------------------------------------
a = Board("ev-api", "English Vocab · API", "GraphQL traffic, errors, latency and the Node.js process. Health checks ({ hello }) are left out.", "now-6h")
API = 'operation!="hello"'
a.row("Traffic")
stat(a, "Requests / min", f"sum(rate(ev_graphql_requests_total{{{API}}}[5m])) * 60", decimals=1)
stat(a, "Server errors", f'sum(rate(ev_graphql_requests_total{{{API},outcome="server_error"}}[5m])) / clamp_min(sum(rate(ev_graphql_requests_total{{{API}}}[5m])), 1e-9)', unit="percentunit", decimals=2, thresholds=[{"color": GREEN, "value": None}, {"color": ORANGE, "value": 0.01}, {"color": RED, "value": 0.05}])
stat(a, "p95 latency", f"histogram_quantile(0.95, sum by (le) (rate(ev_graphql_request_duration_seconds_bucket{{{API}}}[5m])))", unit="s", thresholds=[{"color": GREEN, "value": None}, {"color": ORANGE, "value": 0.5}, {"color": RED, "value": 2}])
stat(a, "Rate-limited (range)", f'sum(increase(ev_graphql_requests_total{{outcome="rate_limited"}}[$__range])) or vector(0)', decimals=0)
stat(a, "Uptime", 'time() - process_start_time_seconds{job="english-vocab/backend"}', unit="s")
a.add("stat", "Version", [q("ev_app_info", "{{version}}", instant=True)], w=4, h=4,
      options={"reduceOptions": {"calcs": ["lastNotNull"]}, "textMode": "name", "colorMode": "none", "graphMode": "none"})
ts(a, "Requests / min by operation", [q(f"sum by (operation) (rate(ev_graphql_requests_total{{{API}}}[5m])) * 60", "{{operation}}")], stack=True)
ts(a, "Outcomes / min", [q(f"sum by (outcome) (rate(ev_graphql_requests_total{{{API}}}[5m])) * 60", "{{outcome}}")], stack=True)
a.row("Latency")
ts(a, "Latency (all operations)", [q(f"histogram_quantile({p}, sum by (le) (rate(ev_graphql_request_duration_seconds_bucket{{{API}}}[5m])))", f"p{int(p * 100)}") for p in (0.5, 0.95, 0.99)], unit="s")
ts(a, "p95 latency by operation", [q(f"histogram_quantile(0.95, sum by (le, operation) (rate(ev_graphql_request_duration_seconds_bucket{{{API}}}[5m])))", "{{operation}}")], unit="s")
ts(a, "Errors / min by operation", [q(f'sum by (operation, outcome) (rate(ev_graphql_requests_total{{outcome!="ok"}}[5m])) * 60', "{{operation}} {{outcome}}")], w=24)
a.row("Node.js process")
ts(a, "Memory", [q('process_resident_memory_bytes{job="english-vocab/backend"}', "resident"), q('nodejs_heap_size_used_bytes{job="english-vocab/backend"}', "heap used"), q('nodejs_heap_size_total_bytes{job="english-vocab/backend"}', "heap total")], unit="bytes", w=8)
ts(a, "CPU", [q('rate(process_cpu_seconds_total{job="english-vocab/backend"}[5m])', "cpu")], unit="percentunit", w=8)
ts(a, "Event loop lag", [q('nodejs_eventloop_lag_p99_seconds{job="english-vocab/backend"}', "p99"), q('nodejs_eventloop_lag_mean_seconds{job="english-vocab/backend"}', "mean")], unit="s", w=8)

# --- Infrastructure -------------------------------------------------------------------------------
i = Board("ev-infra", "English Vocab · Infrastructure", "The server (zoe200), containers, MySQL and backups.", "now-24h")
i.row("Server")
stat(i, "CPU", '1 - avg(rate(node_cpu_seconds_total{mode="idle"}[5m]))', unit="percentunit", decimals=0, thresholds=[{"color": GREEN, "value": None}, {"color": ORANGE, "value": 0.7}, {"color": RED, "value": 0.9}])
stat(i, "Memory used", "1 - node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes", unit="percentunit", decimals=0, thresholds=[{"color": GREEN, "value": None}, {"color": ORANGE, "value": 0.8}, {"color": RED, "value": 0.9}])
stat(i, "Disk used", 'max(1 - node_filesystem_avail_bytes{mountpoint="/"} / node_filesystem_size_bytes{mountpoint="/"})', unit="percentunit", decimals=0, thresholds=[{"color": GREEN, "value": None}, {"color": ORANGE, "value": 0.75}, {"color": RED, "value": 0.85}])
stat(i, "Disk free", 'max(node_filesystem_avail_bytes{mountpoint="/"})', unit="bytes")
stat(i, "Last backup", "time() - ev_backup_last_success_timestamp_seconds", unit="s", thresholds=[{"color": GREEN, "value": None}, {"color": ORANGE, "value": 90000}, {"color": RED, "value": 100800}])
stat(i, "Backup size", "ev_backup_size_bytes", unit="bytes")
ts(i, "CPU and load", [q('1 - avg(rate(node_cpu_seconds_total{mode="idle"}[5m]))', "cpu used"), q("node_load1", "load 1m")], w=8)
ts(i, "Memory", [q("node_memory_MemTotal_bytes - node_memory_MemAvailable_bytes", "used"), q("node_memory_MemTotal_bytes", "total")], unit="bytes", w=8)
ts(i, "Network", [q("sum(rate(node_network_receive_bytes_total[5m]))", "in"), q("sum(rate(node_network_transmit_bytes_total[5m]))", "out")], unit="Bps", w=8)
i.row("Containers")
ts(i, "Memory by container", [q("sum by (service) (container_memory_working_set_bytes)", "{{service}}")], unit="bytes", w=8, stack=True)
ts(i, "CPU by container", [q("sum by (service) (rate(container_cpu_usage_seconds_total[5m]))", "{{service}}")], unit="percentunit", w=8, stack=True)
ts(i, "Container (re)starts", [q("sum by (service) (changes(container_start_time_seconds[10m]))", "{{service}}")], w=8, bars=True)
i.row("MySQL")
stat(i, "MySQL up", "max(mysql_up)", thresholds=[{"color": RED, "value": None}, {"color": GREEN, "value": 1}])
stat(i, "Connections", "max(mysql_global_status_threads_connected)")
stat(i, "Queries / s", "sum(rate(mysql_global_status_questions[5m]))", decimals=1)
stat(i, "Slow queries (range)", "sum(increase(mysql_global_status_slow_queries[$__range])) or vector(0)", decimals=0)
stat(i, "Buffer pool used", "max(mysql_global_status_innodb_buffer_pool_pages_data / mysql_global_status_innodb_buffer_pool_pages_total)", unit="percentunit", decimals=0)
stat(i, "Database size", "sum(ev_db_table_bytes)", unit="bytes")
ts(i, "Queries / s", [q("sum(rate(mysql_global_status_questions[5m]))", "queries"), q("sum(rate(mysql_global_status_slow_queries[5m]))", "slow")])
bars(i, "Table sizes", "sort_desc(ev_db_table_bytes)", "{{table}}", unit="bytes")

# --- Logs -----------------------------------------------------------------------------------------
l = Board("ev-logs", "English Vocab · Logs", "Logs of the API, MySQL, the tunnel and the collector. Filter by service, level or text.", "now-6h")
l.templating = [
    {"type": "query", "name": "service", "label": "Service", "datasource": LOKI, "multi": True, "includeAll": True,
     "query": {"label": "service", "stream": '{app="english-vocab"}', "type": 1}, "refresh": 2,
     "current": {"text": "All", "value": "$__all"}},
    {"type": "custom", "name": "level", "label": "Level", "multi": True, "includeAll": True,
     "query": "error,warn,info,debug", "current": {"text": "All", "value": "$__all"}},
    {"type": "textbox", "name": "search", "label": "Contains", "query": "", "current": {"text": "", "value": ""}},
]
SEL = '{app="english-vocab", service=~"$service"}'
l.add("timeseries", "Log lines by level", [{"expr": f'sum by (level) (count_over_time({SEL} |~ "(?i)$search" [$__auto]))', "legendFormat": "{{level}}", "queryType": "range"}],
      w=16, h=7, ds=LOKI, field={"custom": {"drawStyle": "bars", "fillOpacity": 60, "stacking": {"mode": "normal"}}},
      options={"legend": {"displayMode": "list", "placement": "bottom"}})
l.add("stat", "Errors (range)", [{"expr": f'sum(count_over_time({{app="english-vocab", level="error"}} [$__range])) or vector(0)', "queryType": "instant"}],
      w=8, h=7, ds=LOKI, field={"color": {"mode": "thresholds"}, "thresholds": {"mode": "absolute", "steps": [{"color": GREEN, "value": None}, {"color": RED, "value": 1}]}},
      options={"reduceOptions": {"calcs": ["lastNotNull"]}, "colorMode": "value", "graphMode": "none"})
l.add("logs", "Logs", [{"expr": f'{{app="english-vocab", service=~"$service", level=~"$level"}} |~ "(?i)$search"', "queryType": "range"}],
      w=24, h=18, ds=LOKI, options={"showTime": True, "wrapLogMessage": True, "sortOrder": "Descending", "enableLogDetails": True, "prettifyLogMessage": False})
l.add("logs", "Unlabelled lines (startup, migrations)", [{"expr": f'{{app="english-vocab", service=~"$service", level=""}} |~ "(?i)$search"', "queryType": "range"}],
      w=24, h=10, ds=LOKI, options={"showTime": True, "wrapLogMessage": True, "sortOrder": "Descending"})

for board in (p, a, i, l):
    path = OUT / f"{board.uid.replace('ev-', 'english-vocab-')}.json"
    path.write_text(json.dumps(board.json(), indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(path.name, len(board.panels), "panels")
