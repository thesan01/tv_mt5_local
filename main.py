import asyncio
import json
import re
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from fastapi import Body, FastAPI, WebSocket, WebSocketDisconnect
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
import MetaTrader5 as mt5

app = FastAPI()
BASE_DIR = Path(__file__).resolve().parent
DRAWINGS_DIR = BASE_DIR / "drawings"
DRAWINGS_DIR.mkdir(parents=True, exist_ok=True)
WATCHLIST_FILE = DRAWINGS_DIR / "watchlist.json"

app.mount("/static", StaticFiles(directory=str(BASE_DIR / "static")), name="static")

MT5_PATH = r"C:\Program Files\Tickmill MT5 Terminal\terminal64.exe"

MT5_LOGIN = None
MT5_PASSWORD = None
MT5_SERVER = None

HISTORY_CACHE: dict[tuple[str, str, int, int], tuple[float, list[dict[str, Any]]]] = {}
HISTORY_CACHE_TTL = 5.0


def safe_symbol_filename(symbol: str) -> str:
    clean = re.sub(r"[^A-Za-z0-9._-]+", "_", str(symbol or "DEFAULT").strip())
    return (clean or "DEFAULT") + ".json"


def connect_mt5() -> bool:
    if MT5_LOGIN and MT5_PASSWORD and MT5_SERVER:
        ok = mt5.initialize(
            path=MT5_PATH,
            login=int(MT5_LOGIN),
            password=MT5_PASSWORD,
            server=MT5_SERVER,
        )
    else:
        ok = mt5.initialize(path=MT5_PATH)

    if not ok:
        print("Loi ket noi MT5:", mt5.last_error(), flush=True)
        return False

    time.sleep(0.5)
    acc = mt5.account_info()
    if acc:
        print(
            f"Dang lay du lieu tu Broker: {acc.company} | Server: {acc.server} | Login: {acc.login}",
            flush=True,
        )
    return True


def ensure_mt5() -> bool:
    acc = mt5.account_info()
    if acc is None:
        return connect_mt5()
    return True


def timeframe_from_str(tf: str):
    mapping = {
        "M1": mt5.TIMEFRAME_M1,
        "M5": mt5.TIMEFRAME_M5,
        "M15": mt5.TIMEFRAME_M15,
        "H1": mt5.TIMEFRAME_H1,
        "H4": mt5.TIMEFRAME_H4,
        "D1": mt5.TIMEFRAME_D1,
    }
    return mapping.get(tf.upper(), mt5.TIMEFRAME_M5)


def expected_bars_for_days(tf: str, days: int) -> int:
    # Tính khoảng số nến ước lượng (trừ bớt cuối tuần ~70% thời gian giao dịch)
    tf_upper = tf.upper()
    bars_per_day = {
        "M1": 1440,
        "M5": 288,
        "M15": 96,
        "H1": 24,
        "H4": 6,
        "D1": 1,
    }.get(tf_upper, 288)
    rough = int(bars_per_day * max(1, days) * 0.65)
    return max(100, min(rough, 30000))


def fetch_history_sync(
    symbol: str, tf: str, days: int = 14, count: int = 14400
) -> list[dict[str, Any]]:
    sym = str(symbol or "XAUUSD").upper().strip()
    tf_upper = str(tf or "M5").upper().strip()
    safe_days = max(1, min(int(days or 14), 90))
    safe_count = max(50, min(int(count or 14400), 50000))
    cache_key = (sym, tf_upper, safe_days, safe_count)
    now = time.monotonic()

    cached = HISTORY_CACHE.get(cache_key)
    if cached and (now - cached[0]) <= HISTORY_CACHE_TTL and len(cached[1]) > 0:
        return cached[1]

    if not ensure_mt5():
        return cached[1] if cached else []

    sym_info = mt5.symbol_info(sym)
    was_visible = bool(sym_info and sym_info.visible)
    mt5.symbol_select(sym, True)
    if not was_visible:
        time.sleep(0.5)

    tf_const = timeframe_from_str(tf_upper)
    min_desired = min(expected_bars_for_days(tf_upper, safe_days), safe_count)
    best_rates = None
    best_len = 0

    for _ in range(8):
        end_dt = datetime.now(timezone.utc) + timedelta(days=1)
        start_dt = datetime.now(timezone.utc) - timedelta(days=safe_days)
        rates = mt5.copy_rates_range(sym, tf_const, start_dt, end_dt)

        if rates is None or len(rates) < min_desired:
            pos_count = max(min_desired, min(safe_count, 10000))
            rates_pos = mt5.copy_rates_from_pos(sym, tf_const, 0, pos_count)
            if rates_pos is not None and (rates is None or len(rates_pos) > len(rates)):
                rates = rates_pos

        cur_len = len(rates) if rates is not None else 0
        if cur_len > best_len:
            best_len = cur_len
            best_rates = rates

        if best_len >= min_desired and best_len > 0:
            break

        time.sleep(0.4)

    if best_rates is None or best_len == 0:
        return cached[1] if cached else []

    candles = [
        {
            "time": int(r["time"]),
            "open": float(r["open"]),
            "high": float(r["high"]),
            "low": float(r["low"]),
            "close": float(r["close"]),
        }
        for r in best_rates
    ]
    candles.sort(key=lambda x: x["time"])

    # Nếu trước đó có cache nhiều nến hơn hẳn và lần này bị ít hơn bất thường thì giữ bản nhiều nến hơn
    if cached and len(cached[1]) > len(candles) * 1.5 and (now - cached[0]) <= 30.0:
        return cached[1]

    HISTORY_CACHE[cache_key] = (now, candles)
    return candles


@app.on_event("startup")
def on_startup():
    connect_mt5()


@app.get("/")
async def get_ui():
    html_file = BASE_DIR / "static" / "index.html"
    if not html_file.exists():
        return HTMLResponse(
            f"<h3>Khong tim thay index.html tai: {html_file}</h3>",
            status_code=404,
        )
    return HTMLResponse(html_file.read_text(encoding="utf-8"))


@app.get("/api/symbols")
async def get_symbols():
    def _load_syms():
        if not ensure_mt5():
            return []
        symbols = mt5.symbols_get()
        if not symbols:
            return []
        mw = [s.name for s in symbols if s.visible]
        return mw if len(mw) > 0 else [s.name for s in symbols[:100]]

    return await asyncio.to_thread(_load_syms)


@app.get("/api/history")
async def get_history(
    symbol: str = "XAUUSD", tf: str = "M5", days: int = 14, count: int = 14400
):
    return await asyncio.to_thread(fetch_history_sync, symbol, tf, days, count)


@app.get("/api/drawings/{symbol}")
def read_drawings(symbol: str):
    target_file = DRAWINGS_DIR / safe_symbol_filename(symbol)
    if not target_file.exists():
        return {"lines": [], "boxes": [], "data": None}
    try:
        data = json.loads(target_file.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            return {
                "lines": data.get("lines") if isinstance(data.get("lines"), list) else [],
                "boxes": data.get("boxes") if isinstance(data.get("boxes"), list) else [],
                "data": data.get("data", data),
            }
        if isinstance(data, list):
            return {"lines": data, "boxes": [], "data": data}
    except Exception:
        pass
    return {"lines": [], "boxes": [], "data": None}


@app.api_route("/api/drawings/{symbol}", methods=["POST", "PUT"])
def save_drawings(symbol: str, payload: Any = Body(default={})):
    target_file = DRAWINGS_DIR / safe_symbol_filename(symbol)
    if isinstance(payload, dict):
        data = dict(payload)
        if "lines" not in data or not isinstance(data["lines"], list):
            data["lines"] = []
        if "boxes" not in data or not isinstance(data["boxes"], list):
            data["boxes"] = []
    else:
        data = {"lines": payload if isinstance(payload, list) else [], "boxes": [], "data": payload}
    target_file.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    return {"ok": True, "file": target_file.name, "data": data}


@app.delete("/api/drawings/{symbol}")
def delete_drawings(symbol: str):
    target_file = DRAWINGS_DIR / safe_symbol_filename(symbol)
    if target_file.exists():
        target_file.unlink()
    return {"ok": True}


@app.get("/api/watchlist")
def read_watchlist():
    if not WATCHLIST_FILE.exists():
        return {"symbols": []}
    try:
        data = json.loads(WATCHLIST_FILE.read_text(encoding="utf-8"))
        if isinstance(data, list):
            return {"symbols": [str(s).strip() for s in data if str(s).strip()]}
        if isinstance(data, dict) and isinstance(data.get("symbols"), list):
            return {"symbols": [str(s).strip() for s in data["symbols"] if str(s).strip()]}
    except Exception:
        pass
    return {"symbols": []}


@app.put("/api/watchlist")
def write_watchlist(payload: dict = Body(default={})):
    raw = payload.get("symbols") if isinstance(payload, dict) else []
    clean = []
    if isinstance(raw, list):
        for s in raw:
            item = str(s or "").strip()
            if item and item not in clean:
                clean.append(item)
    WATCHLIST_FILE.write_text(json.dumps(clean, ensure_ascii=False, indent=2), encoding="utf-8")
    return {"ok": True, "symbols": clean}


@app.websocket("/ws/{symbol}/{tf}")
async def websocket_endpoint(websocket: WebSocket, symbol: str, tf: str):
    await websocket.accept()
    sym = str(symbol or "XAUUSD").strip()
    tf_const = timeframe_from_str(tf)
    last_sent_key = None
    last_mt5_check = 0.0
    mt5_ready = False

    def poll_mt5():
        mt5.symbol_select(sym, True)
        tick = mt5.symbol_info_tick(sym)
        rates = mt5.copy_rates_from_pos(sym, tf_const, 0, 2)
        return tick, rates

    try:
        while True:
            try:
                now = asyncio.get_running_loop().time()
                if not mt5_ready or (now - last_mt5_check) >= 3.0:
                    last_mt5_check = now
                    mt5_ready = await asyncio.to_thread(ensure_mt5)

                if mt5_ready:
                    tick, rates = await asyncio.to_thread(poll_mt5)
                    if tick and rates is not None and len(rates) > 0:
                        r = rates[-1]
                        current_key = (
                            tick.time_msc,
                            round(float(tick.bid), 5),
                            round(float(tick.ask), 5),
                            int(r["time"]),
                            round(float(r["close"]), 5),
                        )
                        if current_key != last_sent_key:
                            last_sent_key = current_key
                            payload = {
                                "symbol": sym,
                                "price": float(tick.bid),
                                "bid": float(tick.bid),
                                "ask": float(tick.ask),
                                "time": int(tick.time),
                                "candle": {
                                    "time": int(r["time"]),
                                    "open": float(r["open"]),
                                    "high": float(r["high"]),
                                    "low": float(r["low"]),
                                    "close": float(r["close"]),
                                },
                            }
                            await websocket.send_text(json.dumps(payload))
            except WebSocketDisconnect:
                raise
            except Exception as exc:
                mt5_ready = False
                print(f"WS loop warning ({sym} {tf}): {exc}", flush=True)

            await asyncio.sleep(0.25)
    except WebSocketDisconnect:
        pass