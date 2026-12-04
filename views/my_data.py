"""My data: edit or delete purchases, pantry checks and foods; export and import CSVs (in memory)."""

import io
import time
from pathlib import Path

import pandas as pd
import streamlit as st

from pantry import read_import
from services import personal, session
from services.personal import queue_toast, require_user, toast_pending
from ui.components import (
    empty_state,
    fit_height,
    fmt_date,
    kpi_row,
    plain_label,
    quantity,
    rupees,
    section,
    table,
)
from ui.kitchen import page_title, t

TEMPLATE_DIR = Path(__file__).resolve().parent.parent / "data" / "templates"
TEMPLATES = {"purchases": TEMPLATE_DIR / "purchases_template.csv",
             "pantry checks": TEMPLATE_DIR / "pantry_checks_template.csv"}
VISIBLE_ROWS = 10  # editors show at most this many whole rows and scroll for the rest
CONFIRM = "fg_confirm"  # which delete dialog is open; kept in session state so a full rerun does not close it
UNDO = "fg_undo"  # the rows of the last delete, for the Undo bar
UNDO_SECONDS = 10  # the bar goes after this long, or on the next action, whichever comes first
UNDO_TICK = 2  # seconds between the bar's own checks of its age

page_title("nav_my_data", "my_data_purpose")
db, uid = require_user()
toast_pending()


def remember_for_undo(kind: str, rows: pd.DataFrame) -> None:
    """Keep deleted rows (kind "purchases" or "checks") so the Undo bar can put them back."""
    records = rows.drop(columns="id").assign(date=rows["date"].dt.strftime("%Y-%m-%d")).astype(object)
    st.session_state[UNDO] = {"kind": kind, "rows": records.where(records.notna(), None).to_dict("records"),
                              "uid": uid, "at": time.time(), "shown": False}


undo = st.session_state.get(UNDO)
if undo and undo["shown"] and not st.session_state.get("fg-undo-button"):
    st.session_state.pop(UNDO)  # a new action since the delete: the chance to undo has passed
elif undo:
    undo["shown"] = True


@st.fragment(run_every=UNDO_TICK)
def undo_bar() -> None:
    """"Deleted 3 purchases · Undo" for UNDO_SECONDS after a delete. Ticks on its own, without rerunning the page."""
    undo = st.session_state.get(UNDO)
    if not undo or undo["uid"] != uid or time.time() - undo["at"] > UNDO_SECONDS:
        st.session_state.pop(UNDO, None)
        return
    with st.container(horizontal=True, key="fg-undo"):
        st.markdown(t(f"deleted_{undo['kind']}", n=len(undo["rows"])))
        if st.button(t("undo"), key="fg-undo-button", icon=":material/undo:"):
            restored = db.restore(uid, undo["kind"], undo["rows"])
            st.session_state.pop(UNDO, None)
            queue_toast(t("restored", n=restored))
            st.rerun()


undo_bar()
buys, checks, foods = personal.purchases(uid), personal.checks(uid), personal.foods(uid)

def analyse_mine() -> None:
    st.session_state.update(source="personal", app_mode="insights", app_mode_chosen=True)


if buys.empty and checks.empty:  # new account: one friendly line and the next step instead of zero counts
    empty_state(t("start_title"), t("start_body"), page="views/bought.py", page_label=t("log_purchase"))
else:
    kpi_row([(t("purchases"), f"{len(buys):,}"), (t("pantry_checks"), f"{len(checks):,}"),
             (t("foods"), f"{len(foods):,}")])
    st.button(t("analyse_mine"), on_click=analyse_mine, icon=":material/query_stats:")


def counted(n: int, kind: str) -> str:
    """"1 purchase", "3 pantry checks": `kind` is the plural name of the table."""
    return f"{n:,} {kind[:-1] if n == 1 else kind}"


def editable_table(frame: pd.DataFrame, kind: str, editable: list[str], config: dict, order: list[str]) -> None:
    if frame.empty:
        st.write(t("no_entries"))
        return
    view = frame.sort_values(["date", "id"], ascending=False).reset_index(drop=True)
    if "category" in view:
        view["category"] = view["category"].fillna("Not set")
    view.insert(0, "Select", False)
    disabled = [c for c in view.columns if c not in editable + ["Select"]]
    edited = st.data_editor(view, hide_index=True, width="stretch", num_rows="fixed", key=f"edit_{kind}",
                            disabled=disabled, column_order=["Select", *order],  # food and key number first
                            column_config={"id": None, "Select": st.column_config.CheckboxColumn("Select", width="small"),
                                           **config}, height=fit_height(len(view), VISIBLE_ROWS))
    selected = edited.loc[edited["Select"], "id"].astype(int).tolist()
    changed = edited.drop(columns="Select").compare(view.drop(columns="Select")).index
    with st.container(horizontal=True):
        # Only offered once something is edited: a disabled "Save 0 changes" was nearly invisible and said nothing.
        if len(changed) and st.button(t("save_changes", n=len(changed)), type="primary", key=f"save_{kind}"):
            try:
                for index in changed:
                    row = edited.loc[index]
                    if kind == "purchases":
                        db.update_purchase(uid, int(row["id"]), date=row["date"], quantity=row["quantity"],
                                           unit=row["unit"], total_price=None if pd.isna(row["total_price"]) else row["total_price"])
                    else:
                        db.update_check(uid, int(row["id"]), date=row["date"], remaining=row["remaining"],
                                        wasted=row["wasted"])
                queue_toast(f"Saved {len(changed)} change{'' if len(changed) == 1 else 's'}.")
                st.rerun()
            except ValueError as error:
                st.error(str(error))
        if st.button(t("delete_selected", n=len(selected)), disabled=not selected, key=f"delete_{kind}"):
            store_kind = "purchases" if kind == "purchases" else "checks"
            # at once: the Undo bar replaces an "Are you sure?" step; a double tap finds the rows gone
            gone = db.delete_rows(uid, store_kind, selected)
            if gone:
                remember_for_undo(store_kind, frame[frame["id"].isin(gone)])
            personal.saved_quietly()
            st.rerun()


purchases_tab, checks_tab, foods_tab, files_tab = st.tabs([t("purchases"), t("pantry_checks"), t("foods"), t("files")])
date_column = st.column_config.DateColumn("Date", format="D MMM YYYY")

with purchases_tab:
    editable_table(buys, "purchases", ["date", "quantity", "unit", "total_price"], {
        "date": date_column, "food": "Food", "category": "Category", "quantity": quantity("Quantity", min_value=0),
        "unit": "Unit", "total_price": rupees("Paid", min_value=0), "shelf_life_days": None},
        order=["food", "total_price", "quantity", "unit", "date"])

with checks_tab:
    editable_table(checks, "pantry checks", ["date", "remaining", "wasted"], {
        "date": date_column, "food": "Food", "category": None, "unit": "Unit", "remaining": quantity("Left", min_value=0),
        "wasted": quantity("Thrown away", min_value=0), "shelf_life_days": None},
        order=["food", "remaining", "wasted", "unit", "date"])

with foods_tab:
    if foods.empty:
        st.write(t("no_entries"))
    else:
        edited = st.data_editor(foods, hide_index=True, width="stretch", num_rows="fixed", key="edit_foods",
                                height=fit_height(len(foods), VISIBLE_ROWS), disabled=["id"], column_config={
                                    "id": None, "name": "Food", "category": "Category", "unit": "Default unit",
                                    "shelf_life_days": st.column_config.NumberColumn("Shelf life (days)", min_value=1, step=1)})
        changed = edited.compare(foods).index
        if len(changed) and st.button(t("save_changes", n=len(changed)), type="primary", key="save_foods"):
            for index in changed:
                row = edited.loc[index]
                db.update_food(uid, int(row["id"]), name=row["name"], category=row["category"], unit=row["unit"],
                               shelf_life_days=None if pd.isna(row["shelf_life_days"]) else int(row["shelf_life_days"]))
            queue_toast(f"Saved {len(changed)} food change{'' if len(changed) == 1 else 's'}.")
            st.rerun()

with files_tab:
    left, right = st.columns(2, gap="large")
    with left:
        section("Export", "Your data as CSV, in the same columns the importer reads.")
        export_buys = buys.drop(columns="id").assign(date=buys["date"].dt.strftime("%Y-%m-%d"))
        export_checks = checks[["date", "food", "remaining", "wasted"]].assign(
            date=checks["date"].dt.strftime("%Y-%m-%d"))
        st.download_button("Download purchases", export_buys.to_csv(index=False), "forage_purchases.csv",
                           "text/csv", disabled=buys.empty)
        st.download_button("Download pantry checks", export_checks.to_csv(index=False), "forage_pantry_checks.csv",
                           "text/csv", disabled=checks.empty)
        for name, path in TEMPLATES.items():
            st.download_button(f"Blank {name} template", path.read_bytes(), path.name, "text/csv")
    with right:
        section("Import", "Purchases or pantry checks. Rows already in your data are skipped.")
        uploaded = st.file_uploader("CSV file", type="csv")
        if uploaded is not None:
            try:
                raw = pd.read_csv(io.BytesIO(uploaded.getvalue()))  # in memory: nothing is written to disk
            except Exception as error:
                st.error(f"The file could not be read as CSV: {error}")
                raw = None
            if raw is not None:
                kind, rows, report = read_import(raw)
                if kind is None:
                    st.error("Not recognised: a purchases file needs date, food and quantity columns; a pantry-check "
                             "file needs date, food and remaining.")
                else:
                    removed = report["duplicates"] + report["missing_date_or_food"] + report["invalid_numbers"]
                    st.write(f"Recognised as **{kind}**: {len(rows):,} valid rows, {removed:,} removed "
                             f"({report['duplicates']} duplicates, {report['missing_date_or_food']} missing date or "
                             f"food, {report['invalid_numbers']} impossible numbers); {report['names_unified']} food "
                             "names unified for case and spacing.")
                    table(rows.head(8), max_rows=8)
                    if st.button(f"Import {len(rows):,} rows", type="primary", disabled=rows.empty):
                        with st.spinner("Importing..."):
                            added, skipped = (db.import_checks if kind == "checks" else db.import_purchases)(uid, rows)
                        queue_toast(f"Imported {counted(added, kind)}; skipped {skipped:,} already present.")
                        st.rerun()


def close_confirm() -> None:
    st.session_state.pop(CONFIRM, None)


@st.dialog(t("delete_account"), on_dismiss=close_confirm)
def confirm_delete_account(person) -> None:
    st.write(t("deletes_for_good"))
    st.text(t("your_account", email=person.email, name=person.name))  # a Google name is user text: no markdown
    st.markdown("\n".join([f"- {t('purchases')}: {len(buys):,}", f"- {t('pantry_checks')}: {len(checks):,}",
                           f"- {t('foods')}: {len(foods):,}", f"- {t('your_settings')}"]))
    typed = st.text_input(t("type_email", email=plain_label(person.email)), key="confirm_account")
    with st.container(horizontal=True):
        if st.button(t("delete_account_now"), type="primary"):
            if typed.strip().lower() != person.email.lower():
                st.error(t("type_mismatch"))
                return
            db.delete_user(uid)
            personal.saved_quietly()
            close_confirm()
            st.session_state[session.ACCOUNT_DELETED] = True
            st.rerun()
        if st.button(t("cancel")):
            close_confirm()
            st.rerun()


@st.dialog(t("delete_data"), on_dismiss=close_confirm)
def confirm_delete_all(kind: str) -> None:
    """Every purchase or every pantry check of this user, after the count is typed; Undo afterwards."""
    rows, label = (buys, "purchases") if kind == "purchases" else (checks, "pantry_checks")
    st.write(t("this_deletes"))
    st.markdown("- " + t("delete_all_what", what=t(label), n=f"{len(rows):,}", start=fmt_date(rows["date"].min()),
                           end=fmt_date(rows["date"].max())))
    st.caption(t("undo_note", seconds=UNDO_SECONDS))
    typed = st.text_input(t("type_count", n=len(rows)), key=f"confirm_{kind}")
    with st.container(horizontal=True):
        if st.button(t(f"delete_all_{kind}"), type="primary", key=f"do_delete_{kind}"):
            if typed.strip().replace(",", "") != str(len(rows)):
                st.error(t("type_mismatch"))
                return
            (db.delete_all_purchases if kind == "purchases" else db.delete_all_checks)(uid)
            remember_for_undo(kind, rows)
            personal.saved_quietly()
            close_confirm()
            st.rerun()
        if st.button(t("cancel"), key=f"cancel_{kind}"):
            close_confirm()
            st.rerun()


person = session.identity()
can_delete = person is not None and not person.local  # demo / single-user mode: one account shared by everyone
with st.expander(t("delete_data")):
    if not can_delete:
        st.caption(t("demo_unavailable"))
    else:
        with st.container(horizontal=True):
            st.button(t("delete_all_purchases"), key="open_delete_purchases", disabled=buys.empty,
                      on_click=st.session_state.update, kwargs={CONFIRM: "purchases"})
            st.button(t("delete_all_checks"), key="open_delete_checks", disabled=checks.empty,
                      on_click=st.session_state.update, kwargs={CONFIRM: "checks"})
            st.button(t("delete_account"), key="open_delete_account", on_click=st.session_state.update,
                      kwargs={CONFIRM: "account"})
if can_delete and st.session_state.get(CONFIRM) == "account":
    confirm_delete_account(person)
elif can_delete and st.session_state.get(CONFIRM) in ("purchases", "checks"):
    confirm_delete_all(st.session_state[CONFIRM])
