"""
api.py
────────────────────────────────────────────────────────────────────────────────
FastAPI application
CORS باز است تا داشبورد React بتواند از localhost وصل شود

Endpoints:
  GET  /                        → health check
  GET  /api/stock/{symbol}      → داده کامل یک نماد
  GET  /api/stocks              → داده چندین نماد به‌صورت موازی
  GET  /api/market              → شاخص کل + وضعیت بازار
  GET  /api/search?q=           → جستجوی نماد
  GET  /api/history/{symbol}    → تاریخچه قیمت
  GET  /api/screener            → فیلتر برتر/پول‌هوشمند/انباشت
  POST /api/cache/clear         → پاک‌کردن کش
  GET  /api/cache/stats         → وضعیت کش
────────────────────────────────────────────────────────────────────────────────
"""
import asyncio
import logging
from typing import List, Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from tse_service.fetcher import (
    fetch_full_stock,
    fetch_market_index,
    fetch_price_history,
    search_symbol,
    SYMBOL_MAP,
)
from tse_service.scorer import score_stock
from tse_service.cache import cache, TTL_FULL, TTL_INDEX, TTL_HISTORY

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s — %(message)s",
)
logger = logging.getLogger("tse.api")

# نمادهای پیش‌فرض داشبورد
DEFAULT_SYMBOLS = [
    "فولاد","فملی","کگل","کچاد","شبندر","شپنا","شتران","فارس",
    "نوری","مارون","جم","بفجر","خودرو","سایپا","وبملت","وتجارت",
    "اخابر","ذوب","پارسان","شفن",
]


def create_app() -> FastAPI:
    app = FastAPI(
        title="TSE Mini Service",
        description="داده‌های واقعی بورس تهران برای داشبورد AI Stock Analyzer",
        version="1.0.0",
        docs_url="/docs",
        redoc_url="/redoc",
    )

    # ── CORS — اجازه به همه origin ها (برای توسعه) ──
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # ────────────────────────────────────────────────
    #  Health check
    # ────────────────────────────────────────────────
    @app.get("/")
    async def root():
        return {
            "status": "online",
            "service": "TSE Mini Service",
            "version": "1.0.0",
            "endpoints": {
                "single_stock":  "/api/stock/{symbol}",
                "multi_stocks":  "/api/stocks?symbols=فولاد,فملی,شبندر",
                "market":        "/api/market",
                "search":        "/api/search?q=فولاد",
                "history":       "/api/history/{symbol}?days=90",
                "screener":      "/api/screener",
                "cache_stats":   "/api/cache/stats",
                "docs":          "/docs",
            },
        }

    # ────────────────────────────────────────────────
    #  داده کامل یک نماد
    # ────────────────────────────────────────────────
    @app.get("/api/stock/{symbol}")
    async def get_stock(symbol: str):
        """
        دریافت داده کامل یک نماد شامل:
        قیمت، تابلوخوانی، تاریخچه، تکنیکال، امتیاز، سیگنال
        """
        symbol = symbol.strip()
        cache_key = f"stock:{symbol}"
        cached = cache.get(cache_key)
        if cached:
            cached["from_cache"] = True
            return cached

        logger.info(f"Fetching {symbol} from TSETMC...")
        raw = await fetch_full_stock(symbol)

        if "error" in raw:
            raise HTTPException(status_code=404, detail=raw["error"])

        result = score_stock(raw)
        cache.set(cache_key, result, TTL_FULL)
        result["from_cache"] = False
        return result

    # ────────────────────────────────────────────────
    #  داده چند نماد به‌صورت موازی
    # ────────────────────────────────────────────────
    @app.get("/api/stocks")
    async def get_stocks(
        symbols: str = Query(
            default=",".join(DEFAULT_SYMBOLS),
            description="لیست نمادها با ویرگول جدا شده"
        )
    ):
        """
        دریافت موازی داده چند نماد
        مثال: /api/stocks?symbols=فولاد,فملی,شبندر
        """
        sym_list = [s.strip() for s in symbols.split(",") if s.strip()][:50]

        async def fetch_one(sym: str):
            key = f"stock:{sym}"
            cached = cache.get(key)
            if cached:
                return cached
            try:
                raw    = await fetch_full_stock(sym)
                if "error" in raw:
                    return {"symbol": sym, "error": raw["error"]}
                result = score_stock(raw)
                cache.set(key, result, TTL_FULL)
                return result
            except Exception as e:
                logger.error(f"Error fetching {sym}: {e}")
                return {"symbol": sym, "error": str(e)}

        tasks   = [fetch_one(s) for s in sym_list]
        results = await asyncio.gather(*tasks)

        # جداسازی موفق و ناموفق
        ok    = [r for r in results if "error" not in r]
        errs  = [r for r in results if "error" in r]

        return {
            "count":   len(ok),
            "stocks":  sorted(ok, key=lambda x: x.get("scores", {}).get("total", 0), reverse=True),
            "errors":  errs,
        }

    # ────────────────────────────────────────────────
    #  وضعیت کل بازار
    # ────────────────────────────────────────────────
    @app.get("/api/market")
    async def get_market():
        """شاخص کل، هم‌وزن و آمار کلی بازار"""
        cache_key = "market:index"
        cached = cache.get(cache_key)
        if cached:
            return cached

        index = await fetch_market_index()
        result = {
            "index":      index,
            "macro": {
                "m2_growth":      26.0,
                "cpi":            28.6,
                "usd_irr":        62500,
                "gold_mithqal":   88_400_000,
            },
        }
        cache.set(cache_key, result, TTL_INDEX)
        return result

    # ────────────────────────────────────────────────
    #  جستجوی نماد
    # ────────────────────────────────────────────────
    @app.get("/api/search")
    async def search(q: str = Query(..., min_length=1, description="نماد یا بخشی از نام")):
        """جستجو در نمادهای TSETMC"""
        q = q.strip()

        # جستجو در MAP محلی اول
        local_results = [
            {"symbol": sym, **info}
            for sym, info in SYMBOL_MAP.items()
            if q in sym or q in info.get("name", "")
        ]

        # جستجوی آنلاین
        online = await search_symbol(q)
        if online and not any(r.get("inscode") == online.get("inscode") for r in local_results):
            local_results.append({"symbol": q, **online})

        return {"results": local_results, "query": q}

    # ────────────────────────────────────────────────
    #  تاریخچه قیمت
    # ────────────────────────────────────────────────
    @app.get("/api/history/{symbol}")
    async def get_history(symbol: str, days: int = Query(default=90, le=365, ge=5)):
        """تاریخچه OHLCV یک نماد"""
        symbol    = symbol.strip()
        cache_key = f"history:{symbol}:{days}"
        cached    = cache.get(cache_key)
        if cached:
            return {"symbol": symbol, "history": cached, "from_cache": True}

        info = await search_symbol(symbol)
        if not info:
            raise HTTPException(status_code=404, detail=f"نماد '{symbol}' یافت نشد")

        history = await fetch_price_history(info["inscode"], days)
        cache.set(cache_key, history, TTL_HISTORY)
        return {"symbol": symbol, "history": history, "from_cache": False}

    # ────────────────────────────────────────────────
    #  Stock Screener
    # ────────────────────────────────────────────────
    @app.get("/api/screener")
    async def screener(
        mode: str = Query(default="top", description="top | smart_money | accumulation | manipulation"),
        limit: int = Query(default=10, le=30)
    ):
        """
        فیلتر خودکار بازار:
        - top:          برترین نمادها بر اساس امتیاز کل
        - smart_money:  بیشترین ورود پول هوشمند
        - accumulation: نمادهای در فاز انباشت
        - manipulation: نمادهای مشکوک به دستکاری
        """
        # دریافت همه نمادها
        cache_key = "screener:all"
        all_stocks = cache.get(cache_key)
        if not all_stocks:
            tasks      = [fetch_one_scored(sym) for sym in DEFAULT_SYMBOLS]
            all_stocks = await asyncio.gather(*tasks)
            all_stocks = [s for s in all_stocks if s and "error" not in s]
            cache.set(cache_key, all_stocks, 60)

        if mode == "top":
            result = sorted(all_stocks, key=lambda x: x.get("scores", {}).get("total", 0), reverse=True)
        elif mode == "smart_money":
            result = sorted(
                [s for s in all_stocks if s.get("smart_money", {}).get("smart_money")],
                key=lambda x: x.get("orderflow", {}).get("real_inflow", 0), reverse=True
            )
        elif mode == "accumulation":
            result = [s for s in all_stocks if s.get("smart_money", {}).get("phase") == "ACCUMULATION"]
            result.sort(key=lambda x: x.get("scores", {}).get("total", 0), reverse=True)
        elif mode == "manipulation":
            result = [
                s for s in all_stocks
                if s.get("manipulation", {}).get("manip_score", 0) > 0
            ]
            result.sort(key=lambda x: x.get("manipulation", {}).get("manip_score", 0), reverse=True)
        else:
            raise HTTPException(status_code=400, detail=f"mode نامعتبر: {mode}")

        return {
            "mode":   mode,
            "count":  len(result[:limit]),
            "stocks": result[:limit],
        }

    # ────────────────────────────────────────────────
    #  Cache management
    # ────────────────────────────────────────────────
    @app.post("/api/cache/clear")
    async def clear_cache():
        cache.clear()
        return {"status": "cleared"}

    @app.get("/api/cache/stats")
    async def cache_stats():
        return cache.stats()

    return app


# helper برای screener
async def fetch_one_scored(symbol: str):
    key = f"stock:{symbol}"
    c   = cache.get(key)
    if c:
        return c
    try:
        raw    = await fetch_full_stock(symbol)
        if "error" in raw:
            return None
        result = score_stock(raw)
        cache.set(key, result, TTL_FULL)
        return result
    except Exception:
        return None
