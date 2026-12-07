"""Ask questions about a dataset in plain language, answered by Claude with data tools."""
from __future__ import annotations

import json
import os

import anthropic
import pandas as pd

from . import analytics as A
from . import service
from .parsing import records
from .schemas import AnalysisConfig

MODEL = os.environ.get("CLAUDE_MODEL", "claude-opus-5-5")
MAX_STEPS = 8

SYSTEM = """You are a port operations analyst for Maldives Ports Limited (MPL), working inside its \
statistics dashboard. The data is port operations data: vessel calls, arrival/berthing/departure \
times (ATA/ATB/ATD), berths, TEU and container throughput, cargo tonnage by commodity, import/export, \
crane moves and hours, yard dwell, and revenue by service. Answer in port terms: vessel calls, \
turnaround time, waiting time at anchorage, berth occupancy, TEU/tonnes handled, crane productivity \
(moves per crane hour), dwell days, revenue per TEU or per tonne. Use the tools to compute exact \
figures; never invent numbers. Keep answers short: lead with the answer, then at most a few bullet \
points or a small markdown table. Mention which ports, filters or periods the figures cover when it \
matters. If the data cannot answer the question, say so and name the column that would be needed."""

TOOLS = [
    {
        "name": "aggregate",
        "description": "Group rows and aggregate a numeric column. Use for totals, averages, rankings and trends.",
        "input_schema": {
            "type": "object",
            "properties": {
                "measure": {"type": "string", "description": "Numeric column to aggregate"},
                "agg": {"type": "string", "enum": ["sum", "mean", "count", "min", "max", "median"]},
                "group_by": {"type": "array", "items": {"type": "string"},
                             "description": "Category columns to group by (may be empty)"},
                "period": {"type": "string", "enum": ["none", "day", "week", "month", "quarter", "year"],
                           "description": "Also group by time period of the date column"},
                "filters": {"type": "object", "additionalProperties": {"type": "array", "items": {"type": "string"}},
                            "description": "Column -> allowed values"},
                "sort": {"type": "string", "enum": ["value_desc", "value_asc", "group"]},
                "limit": {"type": "integer", "minimum": 1, "maximum": 200},
            },
            "required": ["measure", "agg"],
        },
    },
    {
        "name": "get_rows",
        "description": "Return raw rows, optionally filtered and sorted. Use to inspect examples or extremes.",
        "input_schema": {
            "type": "object",
            "properties": {
                "columns": {"type": "array", "items": {"type": "string"}},
                "filters": {"type": "object", "additionalProperties": {"type": "array", "items": {"type": "string"}}},
                "sort_by": {"type": "string"},
                "descending": {"type": "boolean"},
                "limit": {"type": "integer", "minimum": 1, "maximum": 100},
            },
        },
    },
]


def _filter(df: pd.DataFrame, filters: dict | None) -> pd.DataFrame:
    for col, vals in (filters or {}).items():
        if col not in df.columns:
            raise ValueError(f"Unknown column '{col}'")
        df = df[df[col].astype("string").isin([str(v) for v in vals])]
    return df


def run_tool(name: str, args: dict, df: pd.DataFrame, cfg: AnalysisConfig, types: dict) -> str:
    if name == "aggregate":
        m = args["measure"]
        if types.get(m) != "number":
            raise ValueError(f"'{m}' is not a numeric column")
        d = _filter(df, args.get("filters"))
        keys = list(args.get("group_by") or [])
        for k in keys:
            if k not in d.columns:
                raise ValueError(f"Unknown column '{k}'")
        period = args.get("period", "none")
        if period != "none":
            if not cfg.date_col:
                raise ValueError("The dataset has no date column")
            d = d.assign(period=d[cfg.date_col].dt.to_period(A.FREQ[period]).astype(str))
            keys.append("period")
        agg = args["agg"]
        if keys:
            out = d.groupby(keys)[m].agg(agg).reset_index(name="value")
        else:
            out = pd.DataFrame([{"value": d[m].agg(agg)}])
        sort = args.get("sort", "group" if period != "none" else "value_desc")
        if sort != "group":
            out = out.sort_values("value", ascending=sort == "value_asc")
        limit = args.get("limit", 50)
        return json.dumps({"rows_matched": int(len(d)), "groups": int(len(out)),
                           "result": records(out.head(limit))}, default=str)
    if name == "get_rows":
        d = _filter(df, args.get("filters"))
        if args.get("sort_by") in d.columns:
            d = d.sort_values(args["sort_by"], ascending=not args.get("descending", True))
        cols = [c for c in (args.get("columns") or []) if c in d.columns] or list(d.columns)
        return json.dumps({"rows_matched": int(len(d)), "rows": records(d[cols].head(args.get("limit", 20)))},
                          default=str)
    raise ValueError(f"Unknown tool {name}")


def _brief(df: pd.DataFrame, types: dict, cfg: AnalysisConfig) -> str:
    lines = [f"Rows: {len(df)}"]
    for c, t in types.items():
        if c not in df.columns:
            continue
        s = df[c]
        if t == "number":
            lines.append(f"- {c} (number): min {s.min():,.2f}, max {s.max():,.2f}, sum {s.sum():,.2f}")
        elif t == "date":
            lines.append(f"- {c} (date): {s.min()} to {s.max()}")
        elif t == "category":
            vals = s.dropna().astype(str).value_counts().head(15).index.tolist()
            lines.append(f"- {c} (category, {s.nunique()} values): {', '.join(vals)}")
        else:
            lines.append(f"- {c} (text)")
    lines.append(f"Dashboard view: measure={cfg.measure}, agg={cfg.agg}, period={cfg.period}, "
                 f"date column={cfg.date_col}, filters={cfg.filters or 'none'}")
    return "\n".join(lines)


def ask(ds_id: str, question: str, cfg: AnalysisConfig, history: list[dict]) -> dict:
    _, rows, types, _ = service.prepare(ds_id, cfg)
    client = anthropic.Anthropic()
    msgs: list = []
    for h in history[-6:]:  # earlier plain-text turns, for follow-up questions
        if h.get("role") in ("user", "assistant") and isinstance(h.get("content"), str):
            msgs.append({"role": h["role"], "content": h["content"]})
    msgs.append({"role": "user", "content": question})
    system = [{"type": "text", "text": SYSTEM},
              {"type": "text", "text": "Dataset:\n" + _brief(rows, types, cfg)}]
    trace = []
    for _ in range(MAX_STEPS):
        resp = client.beta.messages.create(
            model=MODEL,
            max_tokens=16000,
            system=system,
            tools=TOOLS,
            messages=msgs,
            output_config={"effort": "medium"},
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
        )
        if resp.stop_reason == "refusal":
            return {"answer": "Claude declined to answer this question.", "trace": trace}
        msgs.append({"role": "assistant", "content": resp.content})
        if resp.stop_reason == "pause_turn":
            continue
        calls = [b for b in resp.content if b.type == "tool_use"]
        if resp.stop_reason != "tool_use" or not calls:
            text = "\n".join(b.text for b in resp.content if b.type == "text").strip()
            if resp.stop_reason == "max_tokens":
                text += "\n\n(The answer was cut off.)"
            return {"answer": text or "No answer was returned.", "trace": trace}
        results = []
        for call in calls:
            try:
                out, err = run_tool(call.name, dict(call.input), rows, cfg, types), False
            except Exception as e:  # noqa: BLE001 - reported back to the model
                out, err = f"Error: {e}", True
            trace.append({"tool": call.name, "input": call.input, "error": err})
            results.append({"type": "tool_result", "tool_use_id": call.id, "content": out, "is_error": err})
        msgs.append({"role": "user", "content": results})
    return {"answer": "Stopped after too many steps; try a more specific question.", "trace": trace}
