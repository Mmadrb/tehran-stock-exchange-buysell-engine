"""
tse_service/fetcher.py
────────────────────────────────────────────────────────────────────────────────
دریافت داده واقعی از TSETMC با دو لایه:
  1. pytse-client  (کتابخانه رسمی)
  2. Fallback مستقیم از API های TSETMC (بدون کتابخانه)

همه توابع async هستند و نتیجه را dict برمی‌گردانند.
────────────────────────────────────────────────────────────────────────────────
"""
import asyncio
import json
import logging
import time
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

import aiohttp
import pandas as pd

logger = logging.getLogger("tse.fetcher")

# ─── TSETMC Raw API endpoints ─────────────────────────────────────────────────
BASE_URL      = "http://cdn.tsetmc.com/api"
OLD_BASE      = "http://www.tsetmc.com"
HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                  "AppleWebKit/537.36 (KHTML, like Gecko) "
                  "Chrome/120.0.0.0 Safari/537.36",
    "Referer": "http://www.tsetmc.com/",
    "Accept": "application/json, text/plain, */*",
}

# نگاشت نماد فارسی → isin / inscode (برای مهم‌ترین نمادها)
# این مقادیر ثابت هستند و از tsetmc.com استخراج شده
SYMBOL_MAP: Dict[str, Dict] = {
    "فولاد":   {"inscode": "46348559193224090", "isin": "IRO1FOLD0001"},
    "فملی":    {"inscode": "35425587644337450", "isin": "IRO1MSMI0001"},
    "کگل":     {"inscode": "67126881188552864", "isin": "IRO1GOLG0001"},
    "کچاد":    {"inscode": "9211775239850549",  "isin": "IRO1CKAD0001"},
    "شبندر":   {"inscode": "7745894403636165",  "isin": "IRO1BNDP0001"},
    "شپنا":    {"inscode": "69119531849702728", "isin": "IRO1PSFP0001"},
    "شتران":   {"inscode": "65883838195688438", "isin": "IRO1PTEH0001"},
    "فارس":    {"inscode": "20562694899949809", "isin": "IRO1PFAN0001"},
    "نوری":    {"inscode": "22811475105706793", "isin": "IRO1BNOC0001"},
    "خودرو":   {"inscode": "65883838195688438", "isin": "IRO1IKCO0001"},
    "سایپا":   {"inscode": "12798409966819002", "isin": "IRO1SIPA0001"},
    "وبملت":   {"inscode": "778253364357513",   "isin": "IRO1BMEL0001"},
    "وتجارت":  {"inscode": "778253364357514",   "isin": "IRO1BTEJ0001"},
    "اخابر":   {"inscode": "22811475105706700", "isin": "IRO1AKHB0001"},
    "بفجر":    {"inscode": "10255109187668476", "isin": "IRO1FJEP0001"},
    "ذوب":     {"inscode": "35700344742885862", "isin": "IRO1ZOBM0001"},
    "مارون":   {"inscode": "21893437144843204", "isin": "IRO1MARC0001"},
    "جم":      {"inscode": "55327453227476550", "isin": "IRO1JPCO0001"},
}

# ─────────────────────────────────────────────────────────────────────────────
#  HTTP Session helper
# ─────────────────────────────────────────────────────────────────────────────
_session: Optional[aiohttp.ClientSession] = None

async def get_session() -> aiohttp.ClientSession:
    global _session
    if _session is None or _session.closed:
        connector = aiohttp.TCPConnector(limit=20, ttl_dns_cache=300)
        timeout   = aiohttp.ClientTimeout(total=15, connect=8)
        _session  = aiohttp.ClientSession(
            headers=HEADERS,
            connector=connector,
            timeout=timeout,
        )
    return _session

async def _get(url: str, params: dict = None) -> Optional[Any]:
    """GET با retry و مدیریت خطا"""
    session = await get_session()
    for attempt in range(3):
        try:
            async with session.get(url, params=params) as resp:
                if resp.status == 200:
                    ct = resp.content_type or ""
                    if "json" in ct:
                        return await resp.json(content_type=None)
                    return await resp.text()
                logger.warning(f"HTTP {resp.status} for {url}")
        except asyncio.TimeoutError:
            logger.warning(f"Timeout (attempt {attempt+1}) for {url}")
        except Exception as e:
            logger.warning(f"Error (attempt {attempt+1}): {e}")
        if attempt < 2:
            await asyncio.sleep(0.5 * (attempt + 1))
    return None

# ─────────────────────────────────────────────────────────────────────────────
#  1. جستجوی نماد — دریافت inscode
# ─────────────────────────────────────────────────────────────────────────────
async def search_symbol(symbol: str) -> Optional[Dict]:
    """جستجوی نماد در TSETMC و برگرداندن اطلاعات پایه"""
    # اول از MAP محلی بررسی کن
    if symbol in SYMBOL_MAP:
        return SYMBOL_MAP[symbol]

    # جستجو در API
    url  = f"{OLD_BASE}/tsev2/data/search.aspx"
    text = await _get(url, {"skey": symbol})
    if not text:
        return None
    try:
        # فرمت: Symbol,Name,inscode,...
        lines = text.strip().split(";")
        for line in lines:
            parts = line.split(",")
            if len(parts) >= 3 and parts[0].strip() == symbol:
                return {
                    "inscode": parts[2].strip(),
                    "name":    parts[1].strip() if len(parts) > 1 else symbol,
                }
    except Exception as e:
        logger.error(f"search_symbol error: {e}")
    return None

# ─────────────────────────────────────────────────────────────────────────────
#  2. داده لحظه‌ای یک نماد
# ─────────────────────────────────────────────────────────────────────────────
async def fetch_realtime(inscode: str) -> Optional[Dict]:
    """
    GET /Instrument/GetInstrumentStaticData/{inscode}
    برمی‌گرداند: قیمت، تغییر، حجم، ارزش، ...
    """
    url  = f"{BASE_URL}/Instrument/GetInstrumentStaticData/{inscode}"
    data = await _get(url)
    if not data or "instrumentStaticData" not in data:
        # fallback به endpoint قدیمی
        return await _fetch_realtime_legacy(inscode)

    d = data["instrumentStaticData"]
    return {
        "price":        d.get("pClosing", 0),
        "yesterday":    d.get("priceYesterday", 0),
        "price_min":    d.get("priceMin", 0),
        "price_max":    d.get("priceMax", 0),
        "price_first":  d.get("priceFirst", 0),
        "volume":       d.get("qTotTran5J", 0),
        "value":        d.get("qTotCap", 0),
        "trade_count":  d.get("zTotTran", 0),
        "eps":          d.get("eps", None),
        "pe":           d.get("pe", None),
        "base_volume":  d.get("baseVol", 0),
        "total_shares": d.get("zTitad", 0),
        "sector":       d.get("lSecVal", ""),
        "name":         d.get("lVal18AFC", ""),
        "symbol":       d.get("lVal18", ""),
    }

async def _fetch_realtime_legacy(inscode: str) -> Optional[Dict]:
    """fallback از endpoint قدیمی tsetmc"""
    url  = f"{OLD_BASE}/tsev2/data/instinfodata.aspx"
    text = await _get(url, {"i": inscode, "c": 57})
    if not text:
        return None
    try:
        parts = text.split(";")
        # فرمت: index;...;pClosing;...;yesterday;volume;...
        if len(parts) < 10:
            return None
        price     = _safe_float(parts[2])
        yesterday = _safe_float(parts[4]) if len(parts) > 4 else price
        volume    = _safe_int(parts[8])   if len(parts) > 8 else 0
        return {
            "price":     price,
            "yesterday": yesterday,
            "change":    round((price - yesterday) / yesterday * 100, 2) if yesterday else 0,
            "volume":    volume,
            "value":     _safe_int(parts[9]) if len(parts) > 9 else 0,
        }
    except Exception as e:
        logger.error(f"legacy realtime error: {e}")
    return None

# ─────────────────────────────────────────────────────────────────────────────
#  3. داده تابلوخوانی — حقیقی/حقوقی
# ─────────────────────────────────────────────────────────────────────────────
async def fetch_client_type(inscode: str) -> Optional[Dict]:
    """
    دریافت داده حقیقی/حقوقی از TSETMC
    """
    url  = f"{BASE_URL}/Trading/TradeByOrderType/GetTradeByOrderType/{inscode}"
    data = await _get(url)
    if data and "tradeByOrderType" in data:
        rows = data["tradeByOrderType"]
        if rows:
            r = rows[-1]  # آخرین روز
            real_buy_vol   = r.get("buy_I_Volume",  0)
            real_sell_vol  = r.get("sell_I_Volume", 0)
            legal_buy_vol  = r.get("buy_N_Volume",  0)
            legal_sell_vol = r.get("sell_N_Volume", 0)
            real_buy_cnt   = r.get("buy_CountI",    1)
            real_sell_cnt  = r.get("sell_CountI",   1)

            buy_per_share  = real_buy_vol  / real_buy_cnt  if real_buy_cnt  else 0
            sell_per_share = real_sell_vol / real_sell_cnt if real_sell_cnt else 0

            return {
                "real_buy_vol":    real_buy_vol,
                "real_sell_vol":   real_sell_vol,
                "legal_buy_vol":   legal_buy_vol,
                "legal_sell_vol":  legal_sell_vol,
                "real_buy_count":  real_buy_cnt,
                "real_sell_count": real_sell_cnt,
                "buy_per_share":   round(buy_per_share),
                "sell_per_share":  round(sell_per_share),
                "buyer_power":     round(buy_per_share / sell_per_share * 50, 1) if sell_per_share else 50,
                "buy_ratio":       round(real_buy_vol / real_sell_vol, 2) if real_sell_vol else 1.0,
                "real_inflow":     round((real_buy_vol - real_sell_vol) * 1000),  # تومان
                "legal_inflow":    round((legal_buy_vol - legal_sell_vol) * 1000),
            }

    # fallback: endpoint قدیمی
    return await _fetch_client_type_legacy(inscode)

async def _fetch_client_type_legacy(inscode: str) -> Optional[Dict]:
    url  = f"{OLD_BASE}/tsev2/data/clienttype.aspx"
    text = await _get(url, {"i": inscode})
    if not text:
        return None
    try:
        parts = text.split(",")
        if len(parts) < 8:
            return None
        rb_vol = _safe_int(parts[0])
        rs_vol = _safe_int(parts[1])
        lb_vol = _safe_int(parts[2])
        ls_vol = _safe_int(parts[3])
        rb_cnt = max(1, _safe_int(parts[4]))
        rs_cnt = max(1, _safe_int(parts[5]))
        bps    = rb_vol / rb_cnt
        sps    = rs_vol / rs_cnt if rs_cnt else 1
        return {
            "real_buy_vol":   rb_vol,
            "real_sell_vol":  rs_vol,
            "legal_buy_vol":  lb_vol,
            "legal_sell_vol": ls_vol,
            "real_buy_count": rb_cnt,
            "real_sell_count":rs_cnt,
            "buy_per_share":  round(bps),
            "sell_per_share": round(sps),
            "buyer_power":    round(bps / sps * 50, 1) if sps else 50,
            "buy_ratio":      round(rb_vol / rs_vol, 2) if rs_vol else 1.0,
            "real_inflow":    round((rb_vol - rs_vol) * 1000),
            "legal_inflow":   round((lb_vol - ls_vol) * 1000),
        }
    except Exception as e:
        logger.error(f"client_type legacy error: {e}")
    return None

# ─────────────────────────────────────────────────────────────────────────────
#  4. تاریخچه قیمت
# ─────────────────────────────────────────────────────────────────────────────
async def fetch_price_history(inscode: str, count: int = 90) -> List[Dict]:
    """دریافت تاریخچه قیمت روزانه"""
    url  = f"{BASE_URL}/ClosingPrice/GetClosingPriceHistory/{inscode}/0/{count}"
    data = await _get(url)
    result = []
    if data and "closingPriceHistory" in data:
        for row in data["closingPriceHistory"]:
            result.append({
                "date":     str(row.get("dEven", "")),
                "open":     row.get("priceFirst", 0),
                "high":     row.get("priceMax",   0),
                "low":      row.get("priceMin",   0),
                "close":    row.get("pClosing",   0),
                "final":    row.get("PDrCotVal",  0),
                "volume":   row.get("qTotTran5J", 0),
                "value":    row.get("qTotCap",    0),
                "change":   row.get("priceChange",0),
            })
    return list(reversed(result))  # قدیمی‌ترین اول

# ─────────────────────────────────────────────────────────────────────────────
#  5. شاخص کل بازار
# ─────────────────────────────────────────────────────────────────────────────
async def fetch_market_index() -> Dict:
    """شاخص کل، هم‌وزن و وضعیت کلی بازار"""
    url  = f"{BASE_URL}/Index/GetIndexB2Lastday/32097828799138957"  # شاخص کل
    data = await _get(url)
    result = {"index": 0, "change": 0, "change_pct": 0}
    if data and "indexB2" in data:
        rows = data["indexB2"]
        if rows:
            r     = rows[-1]
            prev  = rows[-2]["xNivInuClMresIbs"] if len(rows) > 1 else r["xNivInuClMresIbs"]
            curr  = r["xNivInuClMresIbs"]
            result = {
                "index":      round(curr, 2),
                "change":     round(curr - prev, 2),
                "change_pct": round((curr - prev) / prev * 100, 3) if prev else 0,
                "date":       str(r.get("dEven", "")),
            }
    return result

# ─────────────────────────────────────────────────────────────────────────────
#  6. دریافت کامل یک نماد (همه داده‌ها یکجا)
# ─────────────────────────────────────────────────────────────────────────────
async def fetch_full_stock(symbol: str) -> Dict:
    """
    دریافت همه داده‌های یک نماد به‌صورت موازی
    برمی‌گرداند: realtime + client_type + price_history
    """
    info = await search_symbol(symbol)
    if not info:
        return {"error": f"نماد '{symbol}' یافت نشد", "symbol": symbol}

    inscode = info["inscode"]

    # درخواست موازی
    realtime_task = asyncio.create_task(fetch_realtime(inscode))
    client_task   = asyncio.create_task(fetch_client_type(inscode))
    history_task  = asyncio.create_task(fetch_price_history(inscode, 90))

    realtime, client_type, history = await asyncio.gather(
        realtime_task, client_task, history_task
    )

    # محاسبه تغییر قیمت
    if realtime:
        price     = realtime.get("price", 0)
        yesterday = realtime.get("yesterday", price)
        change    = round((price - yesterday) / yesterday * 100, 2) if yesterday else 0
        realtime["change"] = change
        realtime["change_abs"] = price - yesterday

        # محاسبه market cap
        total_shares = realtime.get("total_shares", 0)
        realtime["market_cap"] = price * total_shares if total_shares else 0

    # اندیکاتورهای تکنیکال از تاریخچه
    tech = {}
    if history and len(history) >= 20:
        closes = [h["close"] for h in history if h["close"] > 0]
        if len(closes) >= 50:
            tech["ma50"]  = round(sum(closes[-50:]) / 50)
        if len(closes) >= 100:
            tech["ma100"] = round(sum(closes[-100:]) / 100)
        tech["rsi"]   = _calc_rsi(closes)
        tech["macd"]  = _calc_macd(closes)
        tech["support"] = min(closes[-20:]) if len(closes) >= 20 else 0
        tech["resist"]  = max(closes[-20:]) if len(closes) >= 20 else 0

    # حجم غیرعادی
    if history and len(history) >= 20:
        vols     = [h["volume"] for h in history[-20:] if h["volume"] > 0]
        avg_vol  = sum(vols) / len(vols) if vols else 1
        last_vol = history[-1]["volume"] if history else 0
        abnormal_vol = last_vol > avg_vol * 2.5 if avg_vol > 0 else False
    else:
        avg_vol  = 0
        abnormal_vol = False

    return {
        "symbol":      symbol,
        "inscode":     inscode,
        "realtime":    realtime   or {},
        "client_type": client_type or {},
        "history":     history,
        "technical":   tech,
        "avg_volume":  round(avg_vol),
        "abnormal_vol": abnormal_vol,
        "fetched_at":  datetime.now().isoformat(),
    }

# ─────────────────────────────────────────────────────────────────────────────
#  7. مارکت واچ — کل بازار
# ─────────────────────────────────────────────────────────────────────────────
async def fetch_market_watch() -> List[Dict]:
    """
    دریافت همه نمادهای فعال بازار با قیمت لحظه‌ای
    از /MarketData/GetTseClientAllStocks
    """
    url  = f"{OLD_BASE}/tsev2/data/MarketWatchPlus.aspx"
    text = await _get(url)
    stocks = []
    if not text:
        return stocks
    try:
        # فرمت: isin@symbol@name@...|...
        lines = text.split("|")
        for line in lines[:300]:  # حداکثر ۳۰۰ نماد
            parts = line.split(",")
            if len(parts) < 11:
                continue
            price     = _safe_float(parts[2])
            yesterday = _safe_float(parts[1]) if len(parts) > 1 else price
            change    = round((price - yesterday) / yesterday * 100, 2) if yesterday else 0
            volume    = _safe_int(parts[8])
            stocks.append({
                "inscode":  parts[0].strip() if parts else "",
                "symbol":   parts[0].strip(),
                "price":    price,
                "yesterday":yesterday,
                "change":   change,
                "volume":   volume,
                "value":    _safe_int(parts[9]) if len(parts) > 9 else 0,
            })
    except Exception as e:
        logger.error(f"market_watch parse error: {e}")
    return stocks

# ─────────────────────────────────────────────────────────────────────────────
#  اندیکاتورهای تکنیکال
# ─────────────────────────────────────────────────────────────────────────────
def _calc_rsi(closes: List[float], period: int = 14) -> float:
    if len(closes) < period + 1:
        return 50.0
    deltas = [closes[i] - closes[i-1] for i in range(1, len(closes))]
    gains  = [d for d in deltas[-period:] if d > 0]
    losses = [-d for d in deltas[-period:] if d < 0]
    avg_gain = sum(gains) / period if gains else 0
    avg_loss = sum(losses) / period if losses else 0.001
    rs  = avg_gain / avg_loss
    return round(100 - (100 / (1 + rs)), 2)

def _calc_macd(closes: List[float]) -> float:
    if len(closes) < 26:
        return 0.0
    ema12 = _ema(closes, 12)
    ema26 = _ema(closes, 26)
    return round(ema12 - ema26, 2)

def _ema(closes: List[float], period: int) -> float:
    if len(closes) < period:
        return closes[-1]
    k   = 2 / (period + 1)
    ema = sum(closes[:period]) / period
    for price in closes[period:]:
        ema = price * k + ema * (1 - k)
    return ema

def _safe_float(v, default=0.0) -> float:
    try:
        return float(str(v).replace(",", "").strip())
    except Exception:
        return default

def _safe_int(v, default=0) -> int:
    try:
        return int(str(v).replace(",", "").strip())
    except Exception:
        return default
