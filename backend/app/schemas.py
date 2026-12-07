"""Request and settings models shared by the API and the analytics code."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

Agg = Literal["sum", "mean", "count", "min", "max", "median"]
Period = Literal["day", "week", "month", "quarter", "year"]


class Cleaning(BaseModel):
    types: dict[str, Literal["date", "number", "category", "text"]] = {}
    drop_duplicates: bool = False
    missing: Literal["keep", "zero", "prev", "drop"] = "keep"


class Target(BaseModel):
    mode: Literal["none", "yoy", "flat", "column"] = "none"
    growth: float = 0.1
    value: float = 0.0
    column: str | None = None


class AnalysisConfig(BaseModel):
    date_col: str | None = None
    measure: str
    agg: Agg = "sum"
    period: Period = "month"
    horizon: int = Field(6, ge=1, le=60)
    model: Literal["auto", "holt_winters", "holt", "linear"] = "auto"
    segment_col: str | None = None
    filters: dict[str, list[str]] = {}
    exclude_outliers: bool = False
    target: Target = Target()
    cleaning: Cleaning = Cleaning()
    category_cols: list[str] | None = None  # filled in by the server


class Scenario(BaseModel):
    name: str = "Scenario"
    volume_change: float = 0.0
    driver_change: float = 0.0
    cost_change: float = 0.0
    extra_spend: float = 0.0


class WhatIfRequest(BaseModel):
    config: AnalysisConfig
    driver_col: str | None = None
    cost_col: str | None = None
    elasticity: float | None = None
    scenarios: list[Scenario] = []


class CombineRequest(BaseModel):
    left: str
    right: str
    mode: Literal["append", "join"] = "append"
    key: str | None = None
    how: Literal["left", "inner", "outer"] = "left"
    name: str | None = None


class SavedItem(BaseModel):
    name: str
    payload: dict


class AlertRule(BaseModel):
    name: str
    metric: Literal["last_value", "change", "yoy", "attainment", "forecast_change"]
    op: Literal["<", ">"]
    threshold: float


class AskRequest(BaseModel):
    question: str = Field(min_length=1, max_length=4000)
    config: AnalysisConfig
    history: list[dict] = []


class Target_(BaseModel):
    mode: Literal["new", "existing"]
    table: str = Field(min_length=1, max_length=120)
    display_name: str | None = None


class SheetChoice(BaseModel):
    index: int
    target: Target_
    key_columns: list[str] = []
    remove_missing: bool = False
    skip: bool = False
    port: str | None = None   # the port or terminal a one-port sheet is for


class CommitRequest(BaseModel):
    sheets: list[SheetChoice]


class PortRequest(BaseModel):
    filters: dict[str, list[str]] = {}
    period: Period = "month"
    roles: dict[str, str | list[str] | None] = {}
    berths: int | None = Field(None, ge=1, le=200)
    cleaning: Cleaning = Cleaning()
