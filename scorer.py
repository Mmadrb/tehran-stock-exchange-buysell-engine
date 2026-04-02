"""
tse_service/scorer.py
────────────────────────────────────────────────────────────────────────────────
موتور امتیازدهی ۵۰۰۰ امتیازی
ورودی: داده خام از fetcher
خروجی: امتیازات + سیگنال + احتمال رشد + تشخیص دستکاری
────────────────────────────────────────────────────────────────────────────────
"""
from typing import Dict, Any, Optional
import math


# ─────────────────────────────────────────────────────────────────────────────
#  کنستانت‌های اقتصاد کلان (به‌روز شونده از منابع رسمی)
# ─────────────────────────────────────────────────────────────────────────────
MACRO = {
    "m2_growth":  26.0,
    "cpi":        28.6,
    "usd_irr":    62500,     # تومان
    "gold_mithqal": 88_400_000,  # ریال
}


# ─────────────────────────────────────────────────────────────────────────────
#  ۱. امتیاز تکنیکال (حداکثر ۱۵۰۰)
# ─────────────────────────────────────────────────────────────────────────────
def score_technical(tech: Dict, price: float) -> Dict:
    score = 0
    details = {}

    rsi   = tech.get("rsi",  50)
    macd  = tech.get("macd",  0)
    ma50  = tech.get("ma50",  price)
    ma100 = tech.get("ma100", price)
    support = tech.get("support", price * 0.9)
    resist  = tech.get("resist",  price * 1.1)

    # روند قیمت نسبت به MA
    above_ma50  = price > ma50  if ma50  else False
    above_ma100 = price > ma100 if ma100 else False

    if above_ma50 and above_ma100:
        trend_score = 400
        trend_label = "STRONG_UP"
    elif above_ma50:
        trend_score = 270
        trend_label = "UP"
    elif not above_ma50 and not above_ma100:
        trend_score = 50
        trend_label = "STRONG_DOWN"
    else:
        trend_score = 130
        trend_label = "SIDEWAYS"
    score += trend_score
    details["trend"] = trend_label

    # RSI
    if 50 < rsi < 70:
        rsi_score = 320
    elif rsi >= 70:
        rsi_score = 180  # اشباع خرید
    elif rsi < 30:
        rsi_score = 90   # اشباع فروش
    else:
        rsi_score = 160
    score += rsi_score
    details["rsi"] = round(rsi, 1)

    # MACD
    if macd > 0:
        macd_score = min(400, int(200 + abs(macd) * 0.3))
    else:
        macd_score = max(0, int(200 - abs(macd) * 0.3))
    score += macd_score
    details["macd"] = round(macd, 1)

    # شکست مقاومت
    breakout = price > resist * 0.98
    if breakout:
        score += 280
    details["breakout"]  = breakout
    details["support"]   = support
    details["resist"]    = resist
    details["ma50"]      = ma50
    details["ma100"]     = ma100
    details["score"]     = min(1500, score)

    return details


# ─────────────────────────────────────────────────────────────────────────────
#  ۲. امتیاز بنیادی (حداکثر ۱۲۰۰)
# ─────────────────────────────────────────────────────────────────────────────
def score_fundamental(pe: Optional[float], eps: Optional[float],
                       eps_growth: Optional[float], sales_growth: Optional[float],
                       margin: Optional[float], export_pct: float = 0) -> Dict:
    score = 0
    details = {}

    pe = pe or 99
    eps = eps or 0
    eps_growth = eps_growth or 0
    sales_growth = sales_growth or 0
    margin = margin or 0

    # P/E
    if pe < 6:      pe_score = 340
    elif pe < 10:   pe_score = 270
    elif pe < 15:   pe_score = 190
    elif pe < 22:   pe_score = 120
    elif pe < 35:   pe_score = 60
    else:           pe_score = 10
    score += pe_score

    # رشد EPS
    if eps_growth > 60:   eg_score = 350
    elif eps_growth > 35: eg_score = 270
    elif eps_growth > 15: eg_score = 190
    elif eps_growth > 0:  eg_score = 110
    else:                 eg_score = max(0, 60 + eps_growth * 1.5)
    score += eg_score

    # رشد فروش
    if sales_growth > 40:   sg_score = 260
    elif sales_growth > 20: sg_score = 190
    elif sales_growth > 5:  sg_score = 120
    elif sales_growth > 0:  sg_score = 70
    else:                   sg_score = 10
    score += sg_score

    # حاشیه سود
    if margin > 40:   mg_score = 210
    elif margin > 25: mg_score = 170
    elif margin > 15: mg_score = 120
    elif margin > 7:  mg_score = 70
    else:             mg_score = 20
    score += mg_score

    # صادرات (مقاوم در برابر ریسک ارزی)
    if export_pct > 60:   exp_score = 100
    elif export_pct > 40: exp_score = 70
    elif export_pct > 20: exp_score = 40
    else:                 exp_score = 0
    score += exp_score

    # ارزش‌گذاری
    if pe < 8:         valuation = "بسیار ارزان"
    elif pe < 12:      valuation = "ارزان"
    elif pe < 18:      valuation = "منصفانه"
    elif pe < 28:      valuation = "گران"
    else:              valuation = "بسیار گران"

    details.update({
        "pe": pe, "eps": eps, "eps_growth": eps_growth,
        "sales_growth": sales_growth, "margin": margin,
        "export_pct": export_pct, "valuation": valuation,
        "score": min(1200, score),
    })
    return details


# ─────────────────────────────────────────────────────────────────────────────
#  ۳. امتیاز تابلوخوانی (حداکثر ۱۰۰۰)
# ─────────────────────────────────────────────────────────────────────────────
def score_orderflow(client_type: Dict, abnormal_vol: bool) -> Dict:
    score = 0

    buyer_power  = client_type.get("buyer_power",  50)
    buy_ratio    = client_type.get("buy_ratio",    1.0)
    real_inflow  = client_type.get("real_inflow",  0)
    legal_inflow = client_type.get("legal_inflow", 0)
    buy_per      = client_type.get("buy_per_share",  0)
    sell_per     = client_type.get("sell_per_share", 0)

    # قدرت خریدار
    score += min(400, int(buyer_power * 4))

    # نسبت خریدار به فروشنده
    if buy_ratio > 3:    score += 280
    elif buy_ratio > 2:  score += 210
    elif buy_ratio > 1.5:score += 150
    elif buy_ratio > 1:  score += 90
    else:                score += 20

    # جریان پول حقیقی (میلیارد ریال)
    ri_b = real_inflow / 1e9  # به میلیارد ریال
    if ri_b > 100:    score += 200
    elif ri_b > 40:   score += 150
    elif ri_b > 0:    score += 90
    else:             score += max(0, int(50 + ri_b * 0.8))

    # حجم غیرعادی + جریان مثبت = بونوس
    if abnormal_vol and real_inflow > 0:
        score += 50

    return {
        "buyer_power":  round(buyer_power, 1),
        "buy_ratio":    round(buy_ratio, 2),
        "real_inflow":  real_inflow,
        "legal_inflow": legal_inflow,
        "buy_per_share":  buy_per,
        "sell_per_share": sell_per,
        "real_buy_vol":   client_type.get("real_buy_vol",  0),
        "real_sell_vol":  client_type.get("real_sell_vol", 0),
        "real_buy_count": client_type.get("real_buy_count",  0),
        "real_sell_count":client_type.get("real_sell_count", 0),
        "abnormal_vol": abnormal_vol,
        "score": min(1000, score),
    }


# ─────────────────────────────────────────────────────────────────────────────
#  ۴. پول هوشمند و فاز بازار (حداکثر ۸۰۰ + ۵۰۰)
# ─────────────────────────────────────────────────────────────────────────────
def score_smart_money(tech: Dict, flow: Dict) -> Dict:
    smart_score = 0
    phase_score = 0

    rsi        = tech.get("rsi", 50)
    trend      = tech.get("trend", "SIDEWAYS")
    real_inf   = flow.get("real_inflow", 0)
    buyer_pow  = flow.get("buyer_power", 50)
    breakout   = tech.get("breakout", False)

    # تشخیص فاز
    if trend in ("STRONG_UP", "UP") and real_inf > 30e9:
        phase = "MARKUP"
        phase_score = 470
    elif real_inf > 10e9 and rsi < 60:
        phase = "ACCUMULATION"
        phase_score = 330
    elif trend in ("STRONG_DOWN", "DOWN") and real_inf < -30e9:
        phase = "MARKDOWN"
        phase_score = 60
    elif real_inf < -10e9 and rsi > 55:
        phase = "DISTRIBUTION"
        phase_score = 150
    else:
        phase = "SIDEWAYS"
        phase_score = 210

    # پول هوشمند
    smart_money = buyer_pow > 60 and real_inf > 20e9
    if smart_money:     smart_score += 400
    elif buyer_pow > 50: smart_score += 220

    if breakout and real_inf > 30e9:
        smart_score += 250
    elif breakout:
        smart_score += 130

    distribution = real_inf < -30e9 and rsi > 55
    if distribution:
        smart_score -= 130

    return {
        "phase":        phase,
        "smart_money":  smart_money,
        "break_valid":  breakout and real_inf > 30e9,
        "distribution": distribution,
        "smart_score":  max(0, min(800, smart_score)),
        "phase_score":  phase_score,
    }


# ─────────────────────────────────────────────────────────────────────────────
#  ۵. تشخیص دستکاری بازار
# ─────────────────────────────────────────────────────────────────────────────
def detect_manipulation(realtime: Dict, flow: Dict, avg_volume: float) -> Dict:
    price      = realtime.get("price", 0)
    yesterday  = realtime.get("yesterday", price)
    change_pct = abs(realtime.get("change", 0))
    volume     = realtime.get("volume", 0)
    buyer_pow  = flow.get("buyer_power", 50)
    legal_inf  = flow.get("legal_inflow", 0)
    real_inf   = flow.get("real_inflow", 0)
    buy_cnt    = flow.get("real_buy_count", 1)
    sell_cnt   = flow.get("real_sell_count", 1)
    buy_per    = flow.get("buy_per_share", 0)
    sell_per   = flow.get("sell_per_share", 0)

    # سیگنال‌های پایه
    vol_spike   = volume > avg_volume * 2.8 if avg_volume > 0 else False
    price_jump  = change_pct > 5.5
    low_buyer   = buyer_pow < 30
    high_legal  = legal_inf > 50e9

    # الگوریتم‌ها
    # Pump & Dump: رشد شدید + حجم بالا + خروج پول حقیقی
    pump_dump = (
        price_jump
        and vol_spike
        and real_inf < 0
        and legal_inf > 30e9
    )

    # حجم مصنوعی: حجم غیرعادی بدون منشأ مشخص + خریدار حقیقی ضعیف
    fake_vol = (
        vol_spike
        and low_buyer
        and high_legal
    )

    # Spoofing: تعداد بالای سفارش‌گذاری + عدم تناسب سرانه خرید/فروش
    per_ratio = buy_per / sell_per if sell_per > 0 else 1
    spoofing = (
        buy_cnt > 1500
        and sell_cnt > 1500
        and (per_ratio > 3 or per_ratio < 0.33)
    )

    # دستکاری قیمت: ترکیب چند سیگنال
    price_manip = pump_dump and (buy_per / sell_per > 4 if sell_per else False)

    manip_score = (
        (35 if pump_dump  else 0) +
        (25 if fake_vol   else 0) +
        (20 if spoofing   else 0) +
        (20 if price_manip else 0)
    )

    danger = (
        "بحرانی" if manip_score >= 55 else
        "بالا"   if manip_score >= 35 else
        "متوسط"  if manip_score >= 20 else
        "پایین"
    )

    return {
        "pump_dump":    pump_dump,
        "fake_vol":     fake_vol,
        "spoofing":     spoofing,
        "price_manip":  price_manip,
        "manip_score":  manip_score,
        "danger_level": danger,
        "evidence": {
            "vol_spike":   vol_spike,
            "price_jump":  price_jump,
            "low_buyer":   low_buyer,
            "high_legal":  high_legal,
            "vol_ratio":   round(volume / avg_volume, 1) if avg_volume else 0,
        }
    }


# ─────────────────────────────────────────────────────────────────────────────
#  ۶. احتمال رشد
# ─────────────────────────────────────────────────────────────────────────────
def calc_growth_probability(tech: Dict, fund: Dict, flow: Dict, smart: Dict) -> Dict:
    t_sc = tech.get("score", 0)
    f_sc = fund.get("score", 0)
    fl_sc = flow.get("score", 0)
    sm_sc = smart.get("smart_score", 0)

    short = min(94, max(6, round(
        t_sc / 15 * 0.35 +
        fl_sc / 10 * 0.35 +
        (15 if tech.get("breakout") else 0) +
        (10 if smart.get("smart_money") else 0) +
        (5  if smart.get("phase") == "MARKUP" else 0)
    )))

    mid = min(94, max(6, round(
        f_sc / 12 * 0.4 +
        sm_sc / 8 * 0.3 +
        short * 0.3
    )))

    break_prob = min(94, max(6, round(
        (25 if tech.get("rsi", 50) > 60 else 10) +
        (20 if tech.get("macd", 0) > 0 else 0)  +
        (30 if tech.get("breakout") else 0)      +
        (15 if smart.get("smart_money") else 0)
    )))

    return {
        "short_term":  short,
        "mid_term":    mid,
        "break_prob":  break_prob,
    }


# ─────────────────────────────────────────────────────────────────────────────
#  ۷. سیگنال نهایی
# ─────────────────────────────────────────────────────────────────────────────
SIGNALS = [
    (4500, {"label": "خرید بسیار قوی", "en": "STRONG BUY",  "color": "#00FF88", "icon": "⚡"}),
    (3800, {"label": "خرید",            "en": "BUY",         "color": "#22C55E", "icon": "▲"}),
    (3000, {"label": "نگهداری",          "en": "HOLD",        "color": "#F5A623", "icon": "◆"}),
    (2000, {"label": "خنثی",             "en": "NEUTRAL",     "color": "#94A3B8", "icon": "■"}),
    (1200, {"label": "فروش",             "en": "SELL",        "color": "#FF6B35", "icon": "▼"}),
    (0,    {"label": "فروش قوی",        "en": "STRONG SELL", "color": "#EF4444", "icon": "⚠"}),
]

def get_signal(total: int) -> Dict:
    for threshold, sig in SIGNALS:
        if total >= threshold:
            return sig
    return SIGNALS[-1][1]


# ─────────────────────────────────────────────────────────────────────────────
#  ۸. ورودی اصلی — score_stock
# ─────────────────────────────────────────────────────────────────────────────
def score_stock(raw: Dict) -> Dict:
    """
    ورودی: خروجی fetch_full_stock
    خروجی: آبجکت کامل برای داشبورد
    """
    realtime   = raw.get("realtime",    {})
    client_t   = raw.get("client_type", {})
    tech_raw   = raw.get("technical",   {})
    history    = raw.get("history",     [])
    avg_vol    = raw.get("avg_volume",  0)
    abn_vol    = raw.get("abnormal_vol", False)

    price    = realtime.get("price",    0)
    yesterday= realtime.get("yesterday",price)
    change   = realtime.get("change",   0)
    eps      = realtime.get("eps",      None)
    pe       = realtime.get("pe",       None)

    # امتیازدهی
    tech  = score_technical(tech_raw, price)
    fund  = score_fundamental(pe, eps, None, None, None)
    flow  = score_orderflow(client_t, abn_vol)
    smart = score_smart_money(tech, flow)
    manip = detect_manipulation(realtime, flow, avg_vol)
    prob  = calc_growth_probability(tech, fund, flow, smart)

    # کسر دستکاری
    manip_penalty = manip["manip_score"] * 4
    total = max(0,
        tech["score"] + fund["score"] + flow["score"] +
        smart["smart_score"] + smart["phase_score"] - manip_penalty
    )

    signal = get_signal(total)

    return {
        "symbol":   raw.get("symbol", ""),
        "inscode":  raw.get("inscode", ""),
        "name":     realtime.get("name", raw.get("symbol", "")),
        "sector":   realtime.get("sector", ""),
        "price":    price,
        "yesterday":yesterday,
        "change":   change,
        "change_abs": realtime.get("change_abs", 0),
        "volume":   realtime.get("volume", 0),
        "value":    realtime.get("value", 0),
        "trade_count": realtime.get("trade_count", 0),
        "market_cap":  realtime.get("market_cap", 0),
        "eps":      eps,
        "pe":       pe,
        "total_shares": realtime.get("total_shares", 0),
        "technical":  tech,
        "fundamental":fund,
        "orderflow":  flow,
        "smart_money":smart,
        "manipulation":manip,
        "growth":   prob,
        "scores": {
            "technical":   tech["score"],
            "fundamental": fund["score"],
            "orderflow":   flow["score"],
            "smart_money": smart["smart_score"],
            "phase":       smart["phase_score"],
            "manip_penalty": manip_penalty,
            "total":       total,
        },
        "signal":   signal,
        "history":  history,
        "fetched_at": raw.get("fetched_at", ""),
    }
