import asyncio
import json
from pathlib import Path
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
import MetaTrader5 as mt5

app = FastAPI()
BASE_DIR = Path(__file__).resolve().parent
app.mount("/static", StaticFiles(directory=str(BASE_DIR / "static")), name="static")

MT5_PATH = r"C:\Program Files\Tickmill MT5 Terminal\terminal64.exe"

MT5_LOGIN = None
MT5_PASSWORD = None
MT5_SERVER = None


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
def get_symbols():
    if not ensure_mt5():
        return {"symbols": []}

    symbols = mt5.symbols_get()
    if not symbols:
        return {"symbols": []}

    mw = [s.name for s in symbols if s.visible]
    result = mw if len(mw) > 0 else [s.name for s in symbols[:100]]
    return {"symbols": result}


@app.get("/api/history")
def get_history(symbol: str = "XAUUSD", tf: str = "M5", count: int = 500):
    if not ensure_mt5():
        return {"candles": [], "error": f"MT5 init error: {mt5.last_error()}"}

    mt5.symbol_select(symbol, True)
    rates = mt5.copy_rates_from_pos(symbol, timeframe_from_str(tf), 0, count)
    if rates is None:
        return {"candles": [], "error": str(mt5.last_error())}

    candles = [
        {
            "time": int(r["time"]),
            "open": float(r["open"]),
            "high": float(r["high"]),
            "low": float(r["low"]),
            "close": float(r["close"]),
        }
        for r in rates
    ]
    return {"candles": candles}


@app.websocket("/ws/{symbol}/{tf}")
async def websocket_endpoint(websocket: WebSocket, symbol: str, tf: str):
    await websocket.accept()
    tf_const = timeframe_from_str(tf)
    last_sent_key = None

    try:
        while True:
            try:
                if ensure_mt5():
                    mt5.symbol_select(symbol, True)
                    tick = mt5.symbol_info_tick(symbol)
                    rates = mt5.copy_rates_from_pos(symbol, tf_const, 0, 2)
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
                                "bid": float(tick.bid),
                                "ask": float(tick.ask),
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
                print(f"WS loop warning ({symbol} {tf}): {exc}", flush=True)

            await asyncio.sleep(0.15)
    except WebSocketDisconnect:
        pass


connect_mt5()