"""Plotly chart builders shared by every page, drawn with the FORAGE template (ui.theme).

Rules: one y-axis per chart; axis titles carry units; hover on every mark;
ONE accent colour for the series, bar or point that carries the finding and
neutral shades for everything else (DESIGN.md, section 9); values labelled directly where it helps; titles that
state the finding (rendered as text above the chart so they wrap on a phone);
standard heights (ui.theme.HEIGHTS). Number formats are d3 formats (",.2f").
"""

from __future__ import annotations

from html import escape
from itertools import pairwise

import numpy as np
import pandas as pd
import plotly.graph_objects as go
import streamlit as st

from ui.theme import HEIGHTS, colors, plotly_template

CONFIG = {"displayModeBar": False, "responsive": True, "scrollZoom": False}


def tip(field: str, title: str, fmt: str | None = ".2f") -> dict:
    """Hover entry: quantitative with a number format, or text when fmt is None."""
    return {"field": field, "title": title, "fmt": fmt}


def _tip_spec(entry) -> dict:
    """Accept tip() dicts and Altair-style "Field:N" / "Field" strings."""
    if isinstance(entry, dict):
        return entry
    field, _, kind = str(entry).partition(":")
    return {"field": field, "title": field.replace("_", " "), "fmt": None if kind in ("N", "O", "") else ",.2f"}


def _hover(specs: list[dict], first_index: int = 0) -> str:
    """Hover lines for customdata columns starting at `first_index`."""
    lines = []
    for i, spec in enumerate(specs, start=first_index):
        fmt = f":{spec['fmt']}" if spec.get("fmt") else ""
        lines.append(f"{escape(spec['title'])}: %{{customdata[{i}]{fmt}}}")
    return "<br>".join(lines)


def _heading(title: str | None, subtitle: str | None) -> None:
    if title or subtitle:
        html = (f'<p class="fs-chart-title">{escape(title)}</p>' if title else "") + \
               (f'<p class="fs-chart-sub">{escape(subtitle)}</p>' if subtitle else "")
        st.html(html)


def _show(fig: go.Figure, height: int, title: str | None = None, subtitle: str | None = None) -> None:
    _heading(title, subtitle)
    fig.update_layout(template=plotly_template(), height=height, paper_bgcolor="rgba(0,0,0,0)",
                      plot_bgcolor="rgba(0,0,0,0)")
    st.plotly_chart(fig, config=CONFIG, theme=None, width="stretch")


def bar(data: pd.DataFrame, category: str, value: str, *, value_title: str, category_title: str | None = None,
        slot: int = 0, height: int | None = None, value_format: str = ",.2f", sort: str | list = "-x",
        horizontal: bool = True, extra_tooltip: list | None = None, highlight: list | str | None = "top",
        labels: bool | None = None, title: str | None = None, subtitle: str | None = None) -> None:
    """Bar chart in one accent colour for the highlighted bars and grey for the rest.

    highlight: "top" (largest value), "all" (all accent), None (none: all neutral) or a list of categories.
    Bars carry their value as a direct label when there are at most 15 of them.
    """
    palette = colors()
    data = data.copy()
    data[category] = data[category].astype(str)
    if highlight == "top":
        chosen = [data.loc[data[value].idxmax(), category]] if not data.empty else []
    elif highlight in (None, "all"):
        chosen = list(data[category]) if highlight == "all" else []
    else:
        chosen = [str(c) for c in highlight]
    if isinstance(sort, str) and sort.lstrip("-") in ("x", "y"):
        order = data.sort_values(value, ascending=not sort.startswith("-"))[category].tolist()
    elif isinstance(sort, str):
        order = sorted(data[category].unique(), reverse=sort == "descending")
    else:
        order = [str(c) for c in sort]
    data = data.set_index(category).loc[[c for c in order if c in set(data[category])]].reset_index()
    bar_colors = [palette["accent"] if c in chosen else palette["context"] for c in data[category]]
    show_labels = labels if labels is not None else len(data) <= 15
    extras = [_tip_spec(e) for e in (extra_tooltip or [])]
    custom = data[[e["field"] for e in extras]].to_numpy() if extras else None
    name = escape(category_title or category.replace("_", " "))
    values = data[value]
    span = (values.max() - min(values.min(), 0)) if len(values) else 1
    pad = (span or 1) * (0.16 if show_labels else 0.04)
    value_range = [min(values.min(), 0) - (pad if values.min() < 0 else 0), max(values.max(), 0) + pad] if len(values) else None
    common = {"marker": {"color": bar_colors, "line": {"width": 0}}, "customdata": custom, "cliponaxis": False,
                  "texttemplate": f"%{{{'x' if horizontal else 'y'}:{value_format}}}" if show_labels else None,
                  "textposition": "outside", "textfont": {"color": palette["muted"], "size": 11}}
    if horizontal:
        hover = f"<b>%{{y}}</b><br>{escape(value_title)}: %{{x:{value_format}}}"
        fig = go.Figure(go.Bar(x=values, y=data[category], orientation="h", **common,
                               hovertemplate=hover + ("<br>" + _hover(extras) if extras else "") + "<extra></extra>"))
        fig.update_yaxes(categoryorder="array", categoryarray=list(reversed(data[category].tolist())), title=None,
                         showgrid=False, ticksuffix="  ")
        fig.update_xaxes(title=value_title, range=value_range, showgrid=True, gridcolor=palette["grid"], showline=False,
                         tickformat=value_format.replace("+", ""))
        height = height or max(HEIGHTS["small"], 26 * len(data) + 60)
    else:
        hover = f"<b>{name}: %{{x}}</b><br>{escape(value_title)}: %{{y:{value_format}}}"
        fig = go.Figure(go.Bar(x=data[category], y=values, **common,
                               hovertemplate=hover + ("<br>" + _hover(extras) if extras else "") + "<extra></extra>"))
        fig.update_xaxes(type="category", categoryorder="array", categoryarray=data[category].tolist(),
                         title=category_title)
        fig.update_yaxes(title=value_title, range=value_range, tickformat=value_format.replace("+", ""))
        height = height or HEIGHTS["medium"]
    fig.update_layout(showlegend=False, bargap=0.3)
    _show(fig, height, title, subtitle)


def _x_kind(x_type: str) -> str:
    return {"T": "date", "O": "category", "Q": "linear"}.get(x_type, "-")


def line(data: pd.DataFrame, x: str, y: str, *, y_title: str, x_title: str | None = None,
         series: str | None = None, order: list[str] | None = None, slot: int = 0, height: int | None = None,
         y_format: str = ",.2f", x_type: str = "T", dashed: list[str] | None = None,
         zero: bool = False, x_format: str | None = None, highlight: str | None = None, mark_at=None,
         title: str | None = None, subtitle: str | None = None, label_last: bool = False) -> None:
    """Line chart. With `series`, `highlight` (default: the first in `order`) is drawn in the accent
    colour and the others in grey; dashed series also differ in stroke, so colour is never the only cue.

    No area fill and, by default, no forced zero: the line uses the chart's height instead of hugging its top
    (bars keep their zero). With a title or subtitle the y-axis title is left off, since the heading already
    says what is measured; `y_title` still labels the hover. `mark_at` is the x value of the highlighted point
    (default: the latest), so a title about a peak can mark the peak."""
    palette = colors()
    x_hover = f"%{{x|{x_format}}}" if x_format and x_type == "T" else "%{x}"
    fig = go.Figure()
    if series:
        domain = order or sorted(data[series].unique())
        focus = highlight or domain[0]
        for name in domain:
            part = data[data[series] == name].sort_values(x)
            fig.add_trace(go.Scatter(
                x=part[x], y=part[y], name=str(name), mode="lines",
                line={"color": palette["accent"] if name == focus else palette["context"], "width": 2.2 if name == focus else 1.8,
                          "dash": "dash" if name in (dashed or []) else "solid"},
                hovertemplate=f"{escape(str(name))}: %{{y:{y_format}}}<extra></extra>"))
        fig.update_layout(showlegend=True, hovermode="x unified")
    else:
        part = data.sort_values(x)
        fig.add_trace(go.Scatter(x=part[x], y=part[y], mode="lines+markers", line={"color": palette["context"], "width": 2.4},
                                 marker={"size": 5, "color": palette["context"]},
                                 hovertemplate=f"<b>{x_hover}</b><br>{escape(y_title)}: %{{y:{y_format}}}<extra></extra>"))
        fig.update_layout(showlegend=False, hovermode="closest")
        if not part.empty:  # mark_at is the one highlight, else the latest value
            marked = part[part[x] == mark_at] if mark_at is not None else part.iloc[0:0]
            last = marked.iloc[0] if not marked.empty else part.iloc[-1]
            if label_last:
                fig.add_annotation(x=last[x], y=last[y], text=f"<b>{_fmt(last[y], y_format)}</b>", showarrow=False,
                                   xanchor="left", xshift=8, font={"color": palette["text"], "size": 12})
            fig.add_trace(go.Scatter(x=[last[x]], y=[last[y]], mode="markers", hoverinfo="skip",
                                     marker={"size": 10, "color": palette["accent"], "line": {"width": 2, "color": palette["card"]}}))
    fig.update_xaxes(title=x_title, type=_x_kind(x_type), tickformat=x_format if x_type == "T" else None)
    if x_type == "T" and not data.empty:
        start, end = pd.to_datetime(data[x]).min(), pd.to_datetime(data[x]).max()
        pad = (end - start) * 0.03
        fig.update_xaxes(range=[start - pad, end + pad])
    fig.update_yaxes(title=None if (title or subtitle) else y_title, rangemode="tozero" if zero else "normal", tickformat=y_format.replace("+", ""))
    if label_last and not series:
        fig.update_layout(margin={"r": 56})
    _show(fig, height or HEIGHTS["medium"], title, subtitle)


def _fmt(value: float, d3: str) -> str:
    """The few d3 number formats used here, in Python (for direct labels)."""
    # shortcut: d3 and Plotly group in threes, so a ₹ axis, hover or label past ₹1,00,000 reads ₹126,765, not
    # ₹1,26,765; every ₹ chart value is below a lakh today (largest ₹78,443). Past that, pass ticktext/customdata.
    spec = d3.replace("~", "")
    try:
        return format(value, spec)
    except ValueError:
        return f"{value:,.2f}"


def histogram(data: pd.DataFrame, value: str, *, value_title: str, bins: int = 30, slot: int = 0,
              height: int | None = None, title: str | None = None, subtitle: str | None = None,
              weight: str | None = None, count_title: str = "Records") -> None:
    """Histogram of raw values, or of pre-counted values when `weight` names the count column."""
    palette = colors()
    trace = go.Histogram(x=data[value], y=data[weight] if weight else None, histfunc="sum" if weight else "count",
                         nbinsx=bins, marker={"color": palette["context"], "line": {"width": 1, "color": palette["bg"]}},
                         hovertemplate=f"{escape(value_title)}: %{{x}}<br>{escape(count_title)}: %{{y:,}}<extra></extra>")
    fig = go.Figure(trace)
    fig.update_xaxes(title=value_title)
    fig.update_yaxes(title=count_title)
    fig.update_layout(showlegend=False, bargap=0.04)
    _show(fig, height or HEIGHTS["medium"], title, subtitle)


def scatter(data: pd.DataFrame, x: str, y: str, *, x_title: str, y_title: str, label: str,
            log_x: bool = False, height: int | None = None, tooltip: list | None = None, label_extremes: int = 3,
            title: str | None = None, subtitle: str | None = None) -> None:
    """Scatter with direct labels only on the `label_extremes` highest points, on short leader lines clear of
    the dots; hover names every point. A log x-axis gets readable day ticks (1, 3, 7, 14, 30 ...)."""
    palette = colors()
    specs = [_tip_spec(e) for e in (tooltip or [label, f"{x}:Q", f"{y}:Q"])]
    custom = data[[s["field"] for s in specs]].to_numpy()
    fig = go.Figure()
    fig.add_trace(go.Scatter(x=data[x], y=data[y], mode="markers", customdata=custom,
                             marker={"size": 11, "color": palette["context"], "opacity": 0.85,
                                     "line": {"width": 1, "color": palette["card"]}},
                             hovertemplate=_hover(specs) + "<extra></extra>"))
    top = data.nlargest(label_extremes, y).sort_values(x) if label_extremes else data.iloc[0:0]
    if not top.empty:  # the labelled extremes are the highlight
        fig.add_trace(go.Scatter(x=top[x], y=top[y], mode="markers", hoverinfo="skip",
                                 marker={"size": 11, "color": palette["accent"], "line": {"width": 1, "color": palette["card"]}}))
    for i, (px, py, name) in enumerate(zip(top[x], top[y], top[label])):
        fig.add_annotation(x=np.log10(px) if log_x else px, y=py, text=str(name), showarrow=True, arrowhead=0,
                           arrowwidth=1, arrowcolor=palette["axis"], standoff=7, ax=(-1) ** i * 34,
                           ay=-26 - 12 * (i % 2), font={"color": palette["muted"], "size": 11})
    fig.update_xaxes(title=x_title, type="log" if log_x else "linear", showgrid=True, gridcolor=palette["grid"])
    if log_x and not data.empty:
        low, high = data[x].min(), data[x].max()
        ticks = [t for t in (1, 3, 7, 14, 30, 60, 90, 180, 365, 730) if low / 1.5 <= t <= high * 1.5]
        fig.update_xaxes(tickvals=ticks, ticktext=[str(t) for t in ticks],
                         range=[np.log10(low / 1.3), np.log10(high * 1.3)])
    fig.update_yaxes(title=y_title)
    fig.update_layout(showlegend=False, margin={"r": 64, "t": 48})
    _show(fig, height or HEIGHTS["large"], title, subtitle)


def _mix(start: str, end: str, share: float) -> str:
    a = [int(start[i:i + 2], 16) for i in (1, 3, 5)]
    b = [int(end[i:i + 2], 16) for i in (1, 3, 5)]
    return "#" + "".join(f"{round(x + (y - x) * share):02x}" for x, y in zip(a, b))


HEATMAP_EDGES = (0.2, 0.5, 0.8)    # |r| below 0.2 is "none", then weak, moderate, strong
HEATMAP_SHARES = (0.0, 0.25, 0.5, 1.0)  # how far each step travels from the middle neutral to an end colour
# A smooth ramp passes through mid-tone fills where neither dark nor light text reaches 4.5:1, so the matrix is
# stepped (four shades per side) and every step is chosen to keep its number readable (tests/test_theme.py).


def _step(r: float) -> float:
    return HEATMAP_SHARES[sum(abs(r) >= edge for edge in HEATMAP_EDGES)]


def diverging_color(r: float) -> str:
    """Quiet neutral at r near 0, the accent towards +1, a stronger neutral towards -1, in four steps."""
    negative, middle, positive = colors()["diverging"]
    return middle if pd.isna(r) else _mix(middle, positive if r >= 0 else negative, _step(r))


def _colorscale(negative: str, middle: str, positive: str) -> list[list]:
    """The same steps as diverging_color, as a Plotly colour scale over r in [-1, 1] (hard edges between steps)."""
    edges = sorted({-1.0, *(-e for e in HEATMAP_EDGES), *HEATMAP_EDGES, 1.0})
    scale = []
    for low, high in pairwise(edges):
        colour = _mix(middle, positive if (low + high) / 2 >= 0 else negative, _step((low + high) / 2))
        scale += [[(low + 1) / 2, colour], [(high + 1) / 2, colour]]
    return scale


def _luminance(colour: str) -> float:
    linear = [(c / 255 / 12.92 if c / 255 <= 0.03928 else ((c / 255 + 0.055) / 1.055) ** 2.4)
              for c in (int(colour[i:i + 2], 16) for i in (1, 3, 5))]
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]


def _readable_on(fill: str, options: list[str]) -> str:
    """The option with the highest WCAG contrast against `fill` (the cell's actual colour)."""
    return max(options, key=lambda c: (max(_luminance(c), _luminance(fill)) + 0.05) / (min(_luminance(c), _luminance(fill)) + 0.05))


def short_labels(names: list[str]) -> list[str]:
    """Axis labels without their unit: 'Purchased (unit)' reads 'Purchased'. Names that would then collide keep a
    short qualifier ('Consumed (unit)', 'Consumed (share)') so every axis label stays unique."""
    bases = [name.split(" (")[0] for name in names]
    return [f"{base} ({name[len(base) + 2:-1].split(' of ')[0]})" if bases.count(base) > 1 and " (" in name else base
            for name, base in zip(names, bases)]


CELL_PX = 40  # a heatmap cell never gets narrower: below this the 2-decimal labels would overlap
HEATMAP_LABEL_PX = 104  # the row labels ("Consumed (share)") plus the plot's side margins


def correlation_heatmap(corr: pd.DataFrame, *, height: int | None = None, title: str | None = None) -> None:
    """Diverging heatmap: accent = positive, a stronger neutral = negative, the quiet middle neutral at r = 0; every
    cell is labelled in whichever text colour reads better on that cell. On a narrow screen the chart keeps a minimum
    width and scrolls sideways instead of squeezing its numbers together."""
    palette = colors()
    negative, middle, positive = palette["diverging"]
    order = list(corr.columns)
    z = corr.loc[order, order]
    labels = short_labels(order)
    text = [[("" if pd.isna(v) else f"{v:.2f}") for v in row] for row in z.to_numpy()]
    text_colors = [[_readable_on(diverging_color(v), [palette["text"], palette["text_on_strong"]]) for v in row]
                   for row in z.to_numpy()]
    fig = go.Figure(go.Heatmap(
        z=z.to_numpy(), x=labels, y=labels, zmin=-1, zmax=1, xgap=2, ygap=2,
        colorscale=_colorscale(negative, middle, positive), showscale=False,
        hovertemplate="%{y} with %{x}<br>r = %{z:.2f}<extra></extra>"))
    for i, row in enumerate(labels):
        for j, column in enumerate(labels):
            if text[i][j]:
                fig.add_annotation(x=column, y=row, text=text[i][j], showarrow=False,
                                   font={"size": 12, "color": text_colors[i][j]})
    fig.update_xaxes(showgrid=False, showline=False, tickangle=-40, automargin=True)
    fig.update_yaxes(showgrid=False, autorange="reversed", automargin=True)
    width = len(order) * CELL_PX + HEATMAP_LABEL_PX  # 8 variables: 424 px, which fits the 470 px desktop column
    st.markdown(f'<style>.st-key-fg-heatmap {{ overflow-x: auto; }} '
                f'.st-key-fg-heatmap [data-testid="stFullScreenFrame"], .st-key-fg-heatmap [data-testid="stPlotlyChart"] '
                f'{{ min-width: {width}px; }} '
                f'.fg-swipe-hint {{ display: none; color: var(--fs-muted); font-size: 0.875rem; }} '
                f'@media (max-width: 640px) {{ .fg-swipe-hint {{ display: block; }} }}</style>', unsafe_allow_html=True)
    st.markdown('<div class="fg-swipe-hint">Swipe sideways to see every column.</div>', unsafe_allow_html=True)
    with st.container(key="fg-heatmap"):
        _show(fig, height or 380, title)
