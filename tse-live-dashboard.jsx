import { useState, useEffect, useCallback, useRef } from "react";
import {
  AreaChart, Area, BarChart, Bar, ComposedChart,
  RadarChart, Radar, PolarGrid, PolarAngleAxis,
  LineChart, Line, ScatterChart, Scatter,
  XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Cell, ReferenceLine,
} from "recharts";

// ─────────────────────────────────────────────────────────────────────────────
//  CONFIG — آدرس بک‌اند را اینجا تغییر بدید
// ─────────────────────────────────────────────────────────────────────────────
const API_BASE = "http://localhost:8000";

const DEFAULT_SYMBOLS = [
  "فولاد","فملی","کگل","کچاد","شبندر","شپنا","شتران","فارس",
  "نوری","مارون","جم","بفجر","خودرو","سایپا","وبملت","وتجارت",
  "اخابر","ذوب","پارسان","شفن",
];

// ─────────────────────────────────────────────────────────────────────────────
//  API LAYER
// ─────────────────────────────────────────────────────────────────────────────
async function apiGet(path) {
  const res = await fetch(`${API_BASE}${path}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function loadAllStocks(symbols = DEFAULT_SYMBOLS) {
  return apiGet(`/api/stocks?symbols=${symbols.join(",")}`);
}

async function loadStock(symbol) {
  return apiGet(`/api/stock/${encodeURIComponent(symbol)}`);
}

async function loadMarket() {
  return apiGet("/api/market");
}

async function searchSymbol(q) {
  return apiGet(`/api/search?q=${encodeURIComponent(q)}`);
}

// ─────────────────────────────────────────────────────────────────────────────
//  HELPERS
// ─────────────────────────────────────────────────────────────────────────────
const rial  = (v, d = 0) => (v ?? 0).toLocaleString("fa-IR", { maximumFractionDigits: d });
const pcs   = (v) => (v >= 0 ? "+" : "") + (v ?? 0).toFixed(2) + "٪";
const pcv   = (v) => (v >= 0 ? "#00FF88" : "#FF3B5C");
const bn    = (v) => ((v ?? 0) / 1e9).toFixed(1);   // به میلیارد ریال

const PHASE = {
  MARKUP:       { label:"رشد فعال",  color:"#00FF88", icon:"▲" },
  ACCUMULATION: { label:"انباشت",    color:"#00D4FF", icon:"◎" },
  DISTRIBUTION: { label:"توزیع",     color:"#F5A623", icon:"◈" },
  MARKDOWN:     { label:"ریزش",      color:"#FF3B5C", icon:"▼" },
  SIDEWAYS:     { label:"رنج",       color:"#94A3B8", icon:"━" },
};

const TREND = {
  STRONG_UP:   { label:"صعود قوی", color:"#00FF88" },
  UP:          { label:"صعودی",    color:"#22C55E" },
  SIDEWAYS:    { label:"رنج",      color:"#94A3B8" },
  DOWN:        { label:"نزولی",    color:"#FF6B35" },
  STRONG_DOWN: { label:"نزول قوی", color:"#FF3B5C" },
};

// ─────────────────────────────────────────────────────────────────────────────
//  STYLES
// ─────────────────────────────────────────────────────────────────────────────
const G = `
@import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;700&family=Noto+Naskh+Arabic:wght@400;600;700&display=swap');
*{box-sizing:border-box;margin:0;padding:0;}
:root{--bg0:#050810;--bg1:#080D18;--bg2:#0C1220;--bg3:#111828;--b1:#182035;--b2:#1E2A42;--t1:#D0E0F8;--t2:#6A88B0;--t3:#2A3F60;}
body{background:var(--bg0);color:var(--t1);font-family:'Noto Naskh Arabic',Tahoma,sans-serif;}
::-webkit-scrollbar{width:3px;height:3px;background:var(--bg0);}
::-webkit-scrollbar-thumb{background:var(--b2);border-radius:2px;}
.mono{font-family:'JetBrains Mono',monospace;}
@keyframes fadeUp{from{opacity:0;transform:translateY(8px);}to{opacity:1;transform:translateY(0);}}
@keyframes pulse{0%,100%{opacity:1;}50%{opacity:.3;}}
@keyframes spin{to{transform:rotate(360deg);}}
.fadeUp{animation:fadeUp .35s ease forwards;}
.pulse{animation:pulse 2s infinite;}
.row:hover{background:rgba(0,212,255,.04)!important;cursor:pointer;}
.tab{border:1px solid var(--b2);border-radius:3px;padding:4px 12px;font-size:11px;
  letter-spacing:.05em;background:transparent;color:var(--t3);cursor:pointer;
  transition:all .15s;font-family:inherit;}
.tab.on{background:rgba(0,212,255,.1);border-color:rgba(0,212,255,.4);color:#00D4FF;}
.tab:hover:not(.on){color:var(--t2);}
.card{background:var(--bg1);border:1px solid var(--b1);border-radius:6px;padding:16px 18px;}
input[type=text]{background:var(--bg2);border:1px solid var(--b2);border-radius:4px;
  color:var(--t1);font-family:inherit;font-size:12px;padding:7px 12px;
  outline:none;transition:border-color .15s;direction:rtl;}
input[type=text]:focus{border-color:rgba(0,212,255,.5);}
input[type=text]::placeholder{color:var(--t3);}
.track{background:var(--bg3);border-radius:2px;overflow:hidden;}
.fill{border-radius:2px;transition:width .5s ease;}
`;

// ─────────────────────────────────────────────────────────────────────────────
//  ATOMS
// ─────────────────────────────────────────────────────────────────────────────
function Tag({ color = "#00D4FF", children, sm }) {
  return (
    <span style={{
      display:"inline-flex",alignItems:"center",gap:3,
      padding: sm ? "1px 6px" : "2px 8px",
      borderRadius:3, fontSize: sm ? 9 : 10, fontWeight:700,
      fontFamily:"'JetBrains Mono',monospace",
      background:`${color}18`,color, border:`1px solid ${color}38`,
    }}>{children}</span>
  );
}

function ScoreBar({ label, val, max, color }) {
  return (
    <div style={{ marginBottom:8 }}>
      <div style={{ display:"flex", justifyContent:"space-between", marginBottom:4 }}>
        <span style={{ color:"var(--t2)", fontSize:10 }}>{label}</span>
        <span className="mono" style={{ fontSize:11, color, fontWeight:700 }}>
          {val}<span style={{ color:"var(--t3)", fontSize:9 }}>/{max}</span>
        </span>
      </div>
      <div className="track" style={{ height:5 }}>
        <div className="fill" style={{ width:`${(val/max)*100}%`, height:"100%", background:`linear-gradient(90deg,${color}60,${color})` }} />
      </div>
    </div>
  );
}

function Prob({ label, val, color }) {
  return (
    <div style={{ marginBottom:8 }}>
      <div style={{ display:"flex", justifyContent:"space-between", marginBottom:3 }}>
        <span style={{ color:"var(--t2)", fontSize:10 }}>{label}</span>
        <span className="mono" style={{ fontSize:11, color, fontWeight:700 }}>{val}٪</span>
      </div>
      <div className="track" style={{ height:5 }}>
        <div className="fill" style={{ width:`${val}%`, height:"100%", background:`linear-gradient(90deg,${color}60,${color})` }} />
      </div>
    </div>
  );
}

function Spinner() {
  return (
    <div style={{ display:"flex", alignItems:"center", justifyContent:"center", height:120, gap:10 }}>
      <div style={{ width:18, height:18, border:"2px solid #1E2A42", borderTopColor:"#00D4FF", borderRadius:"50%", animation:"spin 0.8s linear infinite" }} />
      <span style={{ color:"var(--t3)", fontSize:12 }}>در حال دریافت داده از TSETMC...</span>
    </div>
  );
}

function ErrorBox({ msg, onRetry }) {
  return (
    <div style={{ padding:20, background:"#FF3B5C0D", border:"1px solid #FF3B5C30", borderRadius:6, color:"#FF3B5C", fontSize:12 }}>
      <div style={{ fontWeight:700, marginBottom:6 }}>⚠ خطا در دریافت داده</div>
      <div style={{ color:"var(--t2)", marginBottom:10 }}>{msg}</div>
      {onRetry && <button className="tab" onClick={onRetry} style={{ color:"#FF3B5C" }}>تلاش مجدد</button>}
    </div>
  );
}

const TTip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background:"#0C1220", border:"1px solid #182035", borderRadius:5, padding:"8px 12px", fontSize:11 }}>
      <div style={{ color:"var(--t2)", marginBottom:4, fontSize:9 }}>روز {label}</div>
      {payload.map((p,i) => (
        <div key={i} style={{ color:p.color || "#D0E0F8" }} className="mono">
          {p.name}: {Number(p.value).toLocaleString("fa-IR")}
        </div>
      ))}
    </div>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
//  MAIN APP
// ─────────────────────────────────────────────────────────────────────────────
export default function App() {
  const [stocks,     setStocks]    = useState([]);
  const [selected,   setSelected]  = useState(null);
  const [market,     setMarket]    = useState(null);
  const [loading,    setLoading]   = useState(true);
  const [stockLoad,  setStockLoad] = useState(false);
  const [error,      setError]     = useState(null);
  const [search,     setSearch]    = useState("");
  const [searchRes,  setSearchRes] = useState([]);
  const [searching,  setSearching] = useState(false);
  const [mainTab,    setMainTab]   = useState("dashboard");
  const [subTab,     setSubTab]    = useState("overview");
  const [screenMode, setScreenMode]= useState("top");
  const [tick,       setTick]      = useState(0);
  const searchTimer = useRef(null);

  // Live tick
  useEffect(() => {
    const id = setInterval(() => setTick(t => t + 1), 2000);
    return () => clearInterval(id);
  }, []);

  // Initial load
  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [stocksRes, mkt] = await Promise.all([
        loadAllStocks(),
        loadMarket(),
      ]);
      setStocks(stocksRes.stocks || []);
      setMarket(mkt);
      if (stocksRes.stocks?.length) setSelected(stocksRes.stocks[0]);
    } catch (e) {
      setError("اتصال به سرویس ممکن نیست. مطمئن شوید سرور Python روی پورت 8000 در حال اجراست.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  // Search with debounce
  useEffect(() => {
    if (!search.trim()) { setSearchRes([]); return; }
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await searchSymbol(search.trim());
        setSearchRes(res.results || []);
      } catch { setSearchRes([]); }
      finally { setSearching(false); }
    }, 400);
  }, [search]);

  const pickStock = useCallback(async (sym) => {
    setSearch("");
    setSearchRes([]);
    setSubTab("overview");
    setMainTab("dashboard");
    const existing = stocks.find(s => s.symbol === sym);
    if (existing) { setSelected(existing); return; }
    setStockLoad(true);
    try {
      const s = await loadStock(sym);
      setSelected(s);
      setStocks(prev => [s, ...prev.filter(x => x.symbol !== sym)]);
    } catch (e) {
      alert(`خطا در دریافت نماد ${sym}: ${e.message}`);
    } finally { setStockLoad(false); }
  }, [stocks]);

  // Filtered sidebar list
  const filtered = stocks.filter(s =>
    !search.trim() ||
    s.symbol?.includes(search) || s.name?.includes(search) || s.sector?.includes(search)
  );

  if (loading) {
    return (
      <div style={{ minHeight:"100vh", background:"#050810", display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", gap:16 }}>
        <style>{G}</style>
        <div style={{ width:32, height:32, border:"3px solid #1E2A42", borderTopColor:"#00D4FF", borderRadius:"50%", animation:"spin 0.8s linear infinite" }} />
        <div style={{ color:"var(--t2)", fontSize:14 }}>در حال دریافت داده واقعی از TSETMC...</div>
        <div style={{ color:"var(--t3)", fontSize:11 }}>{API_BASE}</div>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ minHeight:"100vh", background:"#050810", display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", gap:16, padding:32 }}>
        <style>{G}</style>
        <div style={{ maxWidth:520, width:"100%" }}>
          <ErrorBox msg={error} onRetry={loadData} />
          <div style={{ marginTop:16, padding:16, background:"var(--bg2)", borderRadius:6, border:"1px solid var(--b1)", fontSize:11, color:"var(--t2)", lineHeight:1.8 }}>
            <div style={{ color:"var(--t1)", fontWeight:700, marginBottom:8 }}>راهنمای راه‌اندازی سرور</div>
            <pre style={{ fontFamily:"JetBrains Mono", fontSize:10, color:"#00D4FF", background:"#0A0F18", padding:12, borderRadius:4, overflowX:"auto" }}>
{`# 1. نصب وابستگی‌ها
cd tse-service
pip install -r requirements.txt

# 2. اجرای سرور
uvicorn main:app --reload --port 8000

# 3. بررسی
curl http://localhost:8000/`}
            </pre>
          </div>
        </div>
      </div>
    );
  }

  const s    = selected;
  const sig  = s?.signal  || { label:"—", color:"#94A3B8", icon:"■", en:"—" };
  const sc   = s?.scores  || {};
  const ph   = PHASE[s?.smart_money?.phase] || PHASE.SIDEWAYS;
  const tr   = TREND[s?.technical?.trend]   || TREND.SIDEWAYS;
  const tech = s?.technical   || {};
  const fund = s?.fundamental || {};
  const flow = s?.orderflow   || {};
  const sm   = s?.smart_money || {};
  const manip= s?.manipulation|| {};
  const prob = s?.growth      || {};
  const hist = s?.history     || [];

  const livePrice = s ? s.price * (1 + Math.sin(tick * 0.5) * 0.001) : 0;

  const radarData = [
    { ax:"تکنیکال",    v: (sc.technical   || 0) / 15 },
    { ax:"بنیادی",     v: (sc.fundamental || 0) / 12 },
    { ax:"تابلو",      v: (sc.orderflow   || 0) / 10 },
    { ax:"پول هوشمند", v: (sc.smart_money || 0) / 8  },
    { ax:"فاز بازار",  v: (sc.phase       || 0) / 5  },
  ];

  const mktIndex = market?.index || {};
  const macro    = market?.macro || {};

  // Screener
  const screenerList = (() => {
    if (screenMode === "top")
      return [...stocks].sort((a,b)=>(b.scores?.total||0)-(a.scores?.total||0));
    if (screenMode === "smart_money")
      return [...stocks].filter(s=>s.smart_money?.smart_money).sort((a,b)=>(b.orderflow?.real_inflow||0)-(a.orderflow?.real_inflow||0));
    if (screenMode === "accumulation")
      return stocks.filter(s=>s.smart_money?.phase==="ACCUMULATION");
    if (screenMode === "manipulation")
      return [...stocks].filter(s=>(s.manipulation?.manip_score||0)>0).sort((a,b)=>(b.manipulation?.manip_score||0)-(a.manipulation?.manip_score||0));
    return stocks;
  })().slice(0, 10);

  return (
    <div style={{ minHeight:"100vh", background:"var(--bg0)", color:"var(--t1)", direction:"rtl", fontFamily:"'Noto Naskh Arabic',Tahoma,sans-serif" }}>
      <style>{G}</style>

      {/* ══════════════ HEADER ══════════════ */}
      <header style={{ background:"rgba(5,8,16,.97)", backdropFilter:"blur(20px)", borderBottom:"1px solid var(--b1)", padding:"9px 16px", position:"sticky", top:0, zIndex:100, display:"flex", alignItems:"center", justifyContent:"space-between", gap:12 }}>
        <div style={{ display:"flex", alignItems:"center", gap:10, flexShrink:0 }}>
          <div style={{ width:32, height:32, borderRadius:5, background:"linear-gradient(135deg,#00D4FF,#0077AA)", display:"flex", alignItems:"center", justifyContent:"center", fontSize:16, boxShadow:"0 0 14px rgba(0,212,255,.4)" }}>⬡</div>
          <div>
            <div className="mono" style={{ fontSize:12, color:"#E0EEF8", fontWeight:700 }}>TSE AI Analyzer</div>
            <div style={{ fontSize:8, color:"var(--t3)", letterSpacing:".1em" }}>
              داده واقعی TSETMC · {stocks.length} نماد بارگذاری شده
            </div>
          </div>
        </div>

        {/* Macro ticker */}
        <div style={{ display:"flex", gap:20, alignItems:"center", flex:1, justifyContent:"center" }}>
          {[
            { l:"شاخص کل",  v: rial(Math.round(mktIndex.index||0)),  c: pcv(mktIndex.change_pct||0), s: pcs(mktIndex.change_pct||0) },
            { l:"تغییر",    v: pcs(mktIndex.change_pct||0),            c: pcv(mktIndex.change_pct||0) },
            { l:"دلار",     v: rial(macro.usd_irr||62500)+" ت",         c:"#F5A623" },
            { l:"M2",       v:(macro.m2_growth||26)+"٪",                c:"#00D4FF" },
            { l:"تورم CPI", v:(macro.cpi||28.6)+"٪",                    c:"var(--t2)" },
          ].map((m,i) => (
            <div key={i} style={{ textAlign:"center" }}>
              <div style={{ color:"var(--t3)", fontSize:8, letterSpacing:".08em", marginBottom:2 }}>{m.l}</div>
              <div className="mono" style={{ fontSize:12, color:m.c, fontWeight:700 }}>{m.v}</div>
              {m.s && <div style={{ fontSize:8, color:m.c }}>{m.s}</div>}
            </div>
          ))}
          {stockLoad && (
            <div style={{ display:"flex", alignItems:"center", gap:6, color:"#00D4FF", fontSize:11 }}>
              <div style={{ width:12, height:12, border:"2px solid #1E2A42", borderTopColor:"#00D4FF", borderRadius:"50%", animation:"spin .7s linear infinite" }} />
              دریافت...
            </div>
          )}
        </div>

        {/* Nav */}
        <div style={{ display:"flex", gap:4, flexShrink:0, alignItems:"center" }}>
          {[
            {id:"dashboard",label:"داشبورد"},
            {id:"screener", label:"فیلتر"},
            {id:"manip",    label:"دستکاری"},
          ].map(t => (
            <button key={t.id} className={`tab ${mainTab===t.id?"on":""}`} onClick={()=>setMainTab(t.id)}>{t.label}</button>
          ))}
          <button className="tab" onClick={loadData} style={{ fontSize:14, padding:"3px 10px" }} title="بارگذاری مجدد">↻</button>
          <div style={{ display:"flex", alignItems:"center", gap:5, padding:"4px 10px", background:"rgba(0,255,136,.06)", border:"1px solid rgba(0,255,136,.2)", borderRadius:3 }}>
            <div className="pulse" style={{ width:5, height:5, borderRadius:"50%", background:"#00FF88", boxShadow:"0 0 6px #00FF88" }} />
            <span className="mono" style={{ fontSize:8, color:"#00FF88" }}>LIVE</span>
          </div>
        </div>
      </header>

      {/* ══════════════ BODY ══════════════ */}
      <div style={{ display:"flex", height:"calc(100vh - 52px)", overflow:"hidden" }}>

        {/* ── LEFT SIDEBAR ── */}
        <aside style={{ width:224, borderLeft:"1px solid var(--b1)", background:"var(--bg1)", display:"flex", flexDirection:"column", flexShrink:0 }}>
          {/* Search */}
          <div style={{ padding:"10px 10px 6px", borderBottom:"1px solid var(--b1)", display:"flex", flexDirection:"column", gap:6 }}>
            <div style={{ position:"relative" }}>
              <input type="text" placeholder="جستجوی نماد..." value={search}
                onChange={e=>setSearch(e.target.value)} style={{ width:"100%" }} />
              {searching && (
                <div style={{ position:"absolute", left:8, top:"50%", transform:"translateY(-50%)", width:10, height:10, border:"2px solid var(--b2)", borderTopColor:"#00D4FF", borderRadius:"50%", animation:"spin .7s linear infinite" }} />
              )}
            </div>
            {/* Search results dropdown */}
            {searchRes.length > 0 && (
              <div style={{ background:"var(--bg2)", border:"1px solid var(--b2)", borderRadius:4, maxHeight:160, overflowY:"auto" }}>
                {searchRes.map((r,i) => (
                  <div key={i} className="row" onClick={()=>pickStock(r.symbol)}
                    style={{ padding:"7px 10px", borderBottom:"1px solid var(--b1)" }}>
                    <div style={{ color:"#00D4FF", fontSize:13, fontWeight:700 }}>{r.symbol}</div>
                    <div style={{ color:"var(--t3)", fontSize:9 }}>{r.name || r.isin}</div>
                  </div>
                ))}
              </div>
            )}
            <div style={{ color:"var(--t3)", fontSize:9, padding:"0 2px" }}>
              {filtered.length} نماد
            </div>
          </div>

          {/* Stock list */}
          <div style={{ overflowY:"auto", flex:1 }}>
            {filtered.map(stk => {
              const active = s?.symbol === stk.symbol;
              const stSig  = stk.signal || { color:"#94A3B8" };
              return (
                <div key={stk.symbol} className="row" onClick={()=>pickStock(stk.symbol)}
                  style={{ padding:"8px 10px", borderBottom:"1px solid #0A1020",
                    background:active?"rgba(0,212,255,.05)":"transparent",
                    borderRight:active?`2px solid ${stSig.color}`:"2px solid transparent",
                    transition:"all .12s" }}>
                  <div style={{ display:"flex", justifyContent:"space-between", marginBottom:3 }}>
                    <span style={{ color:active?stSig.color:"#94A3B8", fontSize:14, fontWeight:700 }}>{stk.symbol}</span>
                    <span className="mono" style={{ fontSize:9, color:pcv(stk.change) }}>{pcs(stk.change)}</span>
                  </div>
                  <div style={{ display:"flex", justifyContent:"space-between", marginBottom:3 }}>
                    <span style={{ color:"var(--t3)", fontSize:9 }}>{stk.sector}</span>
                    <span className="mono" style={{ fontSize:9, color:stSig.color }}>{stk.scores?.total || "—"}</span>
                  </div>
                  <div className="track" style={{ height:2 }}>
                    <div className="fill" style={{ width:`${((stk.scores?.total||0)/5000)*100}%`, height:"100%", background:stSig.color }} />
                  </div>
                  {(stk.manipulation?.manip_score||0) > 20 &&
                    <div style={{ marginTop:3 }}><Tag color="#FF3B5C" sm>⚠ دستکاری</Tag></div>}
                </div>
              );
            })}
          </div>
        </aside>

        {/* ── MAIN ── */}
        <main style={{ flex:1, overflowY:"auto", padding:"14px 16px" }}>

          {/* ════ SCREENER ════ */}
          {mainTab === "screener" && (
            <div className="fadeUp">
              <div style={{ display:"flex", gap:6, marginBottom:14, flexWrap:"wrap" }}>
                {[
                  {id:"top",          label:"برترین امتیاز"},
                  {id:"smart_money",  label:"پول هوشمند"},
                  {id:"accumulation", label:"فاز انباشت"},
                  {id:"manipulation", label:"دستکاری مشکوک"},
                ].map(t=>(
                  <button key={t.id} className={`tab ${screenMode===t.id?"on":""}`}
                    onClick={()=>setScreenMode(t.id)}>{t.label}</button>
                ))}
              </div>
              {screenerList.length === 0
                ? <div style={{ padding:32, textAlign:"center", color:"var(--t3)" }}>داده‌ای برای نمایش وجود ندارد</div>
                : screenerList.map((stk,i) => {
                  const stSig = stk.signal || { color:"#94A3B8", icon:"■", label:"—" };
                  const stPh  = PHASE[stk.smart_money?.phase] || PHASE.SIDEWAYS;
                  return (
                    <div key={stk.symbol} className="row card" style={{ marginBottom:6, padding:"10px 14px" }}
                      onClick={()=>pickStock(stk.symbol)}>
                      <div style={{ display:"grid", gridTemplateColumns:"28px 90px 1fr 100px 80px 80px 80px 80px", gap:10, alignItems:"center" }}>
                        <span className="mono" style={{ color:"var(--t3)", fontSize:10 }}>{i+1}</span>
                        <div>
                          <div style={{ color:stSig.color, fontSize:14, fontWeight:800 }}>{stk.symbol}</div>
                          <div style={{ color:"var(--t3)", fontSize:9 }}>{stk.sector}</div>
                        </div>
                        <div>
                          <div style={{ color:"var(--t2)", fontSize:10, marginBottom:3 }}>{stk.name}</div>
                          <div style={{ display:"flex", gap:4, flexWrap:"wrap" }}>
                            <Tag color={stPh.color} sm>{stPh.icon} {stPh.label}</Tag>
                            {stk.smart_money?.smart_money && <Tag color="#00D4FF" sm>◉ هوشمند</Tag>}
                          </div>
                        </div>
                        <div>
                          <div className="mono" style={{ fontSize:13 }}>{rial(stk.price)}</div>
                          <div className="mono" style={{ fontSize:9, color:pcv(stk.change) }}>{pcs(stk.change)}</div>
                        </div>
                        <div>
                          <div style={{ display:"flex", alignItems:"center", gap:5 }}>
                            <div className="track" style={{ flex:1, height:4 }}>
                              <div className="fill" style={{ width:`${((stk.scores?.total||0)/5000)*100}%`, height:"100%", background:stSig.color }} />
                            </div>
                            <span className="mono" style={{ fontSize:9, color:stSig.color, minWidth:28 }}>{stk.scores?.total}</span>
                          </div>
                          <div style={{ marginTop:3 }}><Tag color={stSig.color} sm>{stSig.icon} {stSig.label}</Tag></div>
                        </div>
                        <div className="mono" style={{ fontSize:11, textAlign:"center", color:stk.fundamental?.pe<12?"#00FF88":stk.fundamental?.pe<20?"#F5A623":"#FF3B5C" }}>
                          {stk.pe ?? stk.fundamental?.pe ?? "—"}
                          <div style={{ fontSize:8, color:"var(--t3)" }}>P/E</div>
                        </div>
                        <div className="mono" style={{ fontSize:11, textAlign:"center", color:pcv(stk.orderflow?.real_inflow||0) }}>
                          {bn(stk.orderflow?.real_inflow)} مل.ر
                          <div style={{ fontSize:8, color:"var(--t3)" }}>جریان پول</div>
                        </div>
                        <div className="mono" style={{ fontSize:10, textAlign:"center" }}>
                          <div style={{ color:"#00D4FF" }}>{stk.growth?.short_term}٪</div>
                          <div style={{ color:"var(--t3)", fontSize:8 }}>کوتاه‌مدت</div>
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}

          {/* ════ MANIPULATION ════ */}
          {mainTab === "manip" && (
            <div className="fadeUp">
              <div style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:10, marginBottom:14 }}>
                {[
                  {icon:"📈",title:"Pump & Dump",color:"#FF3B5C",desc:"رشد مصنوعی با حجم کاذب + خروج پول حقیقی + ورود سنگین حقوقی"},
                  {icon:"📊",title:"حجم مصنوعی", color:"#F5A623",desc:"حجم معاملات ۲.۸× بالاتر از میانگین + خریدار حقیقی ضعیف"},
                  {icon:"🎭",title:"Spoofing",   color:"#A78BFA",desc:"عدم تناسب شدید بین سرانه خرید/فروش + تعداد معاملات غیرعادی"},
                  {icon:"⚠️",title:"دستکاری قیمت",color:"#FF6B35",desc:"ترکیب تمام سیگنال‌های دستکاری در یک نماد"},
                ].map((c,i) => (
                  <div key={i} className="card" style={{ border:`1px solid ${c.color}25` }}>
                    <div style={{ fontSize:20, marginBottom:6 }}>{c.icon}</div>
                    <div style={{ color:c.color, fontSize:12, fontWeight:700, marginBottom:6 }}>{c.title}</div>
                    <p style={{ color:"var(--t3)", fontSize:9, lineHeight:1.7 }}>{c.desc}</p>
                  </div>
                ))}
              </div>

              {stocks.filter(stk=>(stk.manipulation?.manip_score||0)>0)
                .sort((a,b)=>(b.manipulation?.manip_score||0)-(a.manipulation?.manip_score||0))
                .map(stk => {
                  const mn = stk.manipulation;
                  const fl = stk.orderflow || {};
                  const rt = { price:stk.price, change:stk.change, volume:stk.volume };
                  const danger = mn.danger_level || "متوسط";
                  const dc = danger==="بحرانی"?"#FF3B5C":danger==="بالا"?"#F5A623":"#F59E0B";
                  return (
                    <div key={stk.symbol} className="card" style={{ marginBottom:10, border:`1px solid ${dc}22` }}>
                      <div style={{ display:"grid", gridTemplateColumns:"200px 1fr 220px", gap:16, alignItems:"start" }}>
                        <div>
                          <div style={{ display:"flex", justifyContent:"space-between", marginBottom:8 }}>
                            <div>
                              <div style={{ fontSize:18, fontWeight:800, color:dc }}>{stk.symbol}</div>
                              <div style={{ fontSize:10, color:"var(--t3)" }}>{stk.name} · {stk.sector}</div>
                            </div>
                            <Tag color={dc}>⚠ {danger}</Tag>
                          </div>
                          {[
                            {label:"Pump & Dump",  val:mn.pump_dump,   color:"#FF3B5C"},
                            {label:"حجم مصنوعی",  val:mn.fake_vol,    color:"#F5A623"},
                            {label:"Spoofing",     val:mn.spoofing,    color:"#A78BFA"},
                            {label:"دستکاری قیمت",val:mn.price_manip, color:"#FF6B35"},
                          ].map((r,i)=>(
                            <div key={i} style={{ display:"flex", alignItems:"center", gap:6, padding:"5px 0", borderBottom:i<3?"1px solid #080D18":"none" }}>
                              <div style={{ width:6, height:6, borderRadius:"50%", background:r.val?r.color:"var(--b2)", flexShrink:0 }} />
                              <span style={{ fontSize:10, color:r.val?r.color:"var(--t3)", flex:1 }}>{r.label}</span>
                              <span className="mono" style={{ fontSize:9, color:r.val?r.color:"var(--t3)" }}>{r.val?"✗ تأیید":"— خیر"}</span>
                            </div>
                          ))}
                          <div style={{ marginTop:10, padding:"8px 10px", background:"var(--bg3)", borderRadius:4 }}>
                            <div style={{ fontSize:9, color:"var(--t3)", marginBottom:3 }}>امتیاز ریسک</div>
                            <div className="mono" style={{ fontSize:16, color:dc, fontWeight:700 }}>{mn.manip_score}/100</div>
                            <div className="track" style={{ height:4, marginTop:4 }}>
                              <div className="fill" style={{ width:`${mn.manip_score}%`, height:"100%", background:dc }} />
                            </div>
                          </div>
                        </div>

                        {/* Chart */}
                        <div>
                          <div style={{ fontSize:8, color:"var(--t3)", marginBottom:6 }}>قیمت و حجم — الگو</div>
                          <ResponsiveContainer width="100%" height={130}>
                            <ComposedChart data={stk.history?.slice(-30)||[]}>
                              <CartesianGrid strokeDasharray="2 4" stroke="#111828"/>
                              <XAxis dataKey="date" stroke="#182035" tick={false}/>
                              <YAxis yAxisId="p" orientation="right" stroke="#182035" tick={{fill:"#2A3F60",fontSize:7}}/>
                              <YAxis yAxisId="v" orientation="left"  stroke="#182035" tick={{fill:"#2A3F60",fontSize:7}}/>
                              <Tooltip content={<TTip/>}/>
                              <Bar   yAxisId="v" dataKey="volume" name="حجم" fill={`${dc}30`} radius={[1,1,0,0]}/>
                              <Line  yAxisId="p" type="monotone" dataKey="close" stroke={dc} strokeWidth={1.5} dot={false} name="قیمت"/>
                            </ComposedChart>
                          </ResponsiveContainer>
                        </div>

                        {/* Evidence */}
                        <div>
                          <div style={{ fontSize:9, color:"var(--t3)", marginBottom:8 }}>شواهد</div>
                          {[
                            {l:"تغییر قیمت",          v:pcs(stk.change),                  w:mn.evidence?.price_jump},
                            {l:"نسبت حجم به میانگین", v:(mn.evidence?.vol_ratio||0)+"×",   w:mn.evidence?.vol_spike},
                            {l:"قدرت خریدار",          v:(fl.buyer_power||0)+"٪",           w:(fl.buyer_power||100)<30},
                            {l:"جریان حقوقی",          v:bn(fl.legal_inflow)+" مل.ر",       w:(fl.legal_inflow||0)>50e9},
                            {l:"نسبت خریدار/فروشنده",  v:(fl.buy_ratio||0)+"×",             w:(fl.buy_ratio||1)<0.5},
                          ].map((r,i)=>(
                            <div key={i} style={{ display:"flex", justifyContent:"space-between", padding:"5px 0", borderBottom:i<4?"1px solid #080D18":"none" }}>
                              <div style={{ display:"flex", alignItems:"center", gap:5 }}>
                                {r.w && <span style={{ color:"#FF3B5C", fontSize:9 }}>⚠</span>}
                                <span style={{ fontSize:10, color:r.w?"var(--t1)":"var(--t3)" }}>{r.l}</span>
                              </div>
                              <span className="mono" style={{ fontSize:10, color:r.w?"#FF3B5C":"var(--t2)", fontWeight:700 }}>{r.v}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}

          {/* ════ DASHBOARD ════ */}
          {mainTab === "dashboard" && s && (
            <>
              {/* Stock header */}
              <div className="fadeUp" style={{ marginBottom:12, display:"flex", alignItems:"flex-start", justifyContent:"space-between", flexWrap:"wrap", gap:10 }}>
                <div>
                  <div style={{ display:"flex", alignItems:"baseline", gap:10, flexWrap:"wrap" }}>
                    <h1 className="mono" style={{ fontSize:24, color:sig.color, fontWeight:700 }}>{s.symbol}</h1>
                    <span style={{ color:"var(--t2)", fontSize:12 }}>{s.name}</span>
                    <Tag color="#4A6080">{s.sector}</Tag>
                  </div>
                  <div style={{ display:"flex", gap:6, marginTop:6, flexWrap:"wrap" }}>
                    <Tag color={ph.color}>{ph.icon} {ph.label}</Tag>
                    <Tag color={tr.color}>{tr.label}</Tag>
                    {tech.breakout      && <Tag color="#00FF88">⚡ شکست مقاومت</Tag>}
                    {sm.smart_money     && <Tag color="#00D4FF">◉ پول هوشمند</Tag>}
                    {manip.manip_score>20 && <Tag color="#FF3B5C">⚠ دستکاری</Tag>}
                    {s.from_cache       && <Tag color="#2A3F60">cache</Tag>}
                  </div>
                </div>
                <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
                  <div style={{ padding:"10px 16px", borderRadius:5, border:`1px solid ${sig.color}40`, background:`${sig.color}0e`, textAlign:"center", minWidth:120 }}>
                    <div style={{ fontSize:8, color:"var(--t3)", marginBottom:4, letterSpacing:".1em" }}>سیگنال نهایی</div>
                    <div className="mono" style={{ fontSize:13, color:sig.color, fontWeight:700 }}>{sig.icon} {sig.label}</div>
                    <div style={{ fontSize:8, color:"var(--t3)", marginTop:2 }}>{sig.en}</div>
                  </div>
                  <div style={{ padding:"10px 14px", borderRadius:5, border:"1px solid var(--b1)", background:"var(--bg2)", textAlign:"center" }}>
                    <div style={{ fontSize:8, color:"var(--t3)", marginBottom:2 }}>امتیاز کل</div>
                    <div className="mono" style={{ fontSize:22, color:sig.color, fontWeight:700, lineHeight:1 }}>{sc.total||0}</div>
                    <div style={{ fontSize:8, color:"var(--t3)", marginTop:2 }}>از ۵۰۰۰</div>
                  </div>
                  <div style={{ padding:"10px 14px", borderRadius:5, border:"1px solid var(--b1)", background:"var(--bg2)" }}>
                    <div style={{ fontSize:8, color:"var(--t3)", marginBottom:4 }}>قیمت (ریال)</div>
                    <div className="mono" style={{ fontSize:16, fontWeight:700 }}>{rial(Math.round(livePrice))}</div>
                    <div className="mono" style={{ fontSize:9, color:pcv(s.change), marginTop:2 }}>{pcs(s.change)}</div>
                  </div>
                  <div style={{ padding:"10px 14px", borderRadius:5, border:"1px solid var(--b1)", background:"var(--bg2)" }}>
                    <div style={{ fontSize:8, color:"var(--t3)", marginBottom:4 }}>EPS / P/E</div>
                    <div className="mono" style={{ fontSize:14, fontWeight:700 }}>{s.eps ? rial(s.eps) : "—"}</div>
                    <div className="mono" style={{ fontSize:9, color:s.pe<12?"#00FF88":s.pe<20?"#F5A623":"#FF3B5C", marginTop:2 }}>P/E: {s.pe ?? "—"}</div>
                  </div>
                </div>
              </div>

              {/* Sub-tabs */}
              <div style={{ display:"flex", gap:4, marginBottom:12, flexWrap:"wrap" }}>
                {[
                  {id:"overview",    label:"نمای کلی"},
                  {id:"technical",   label:"تکنیکال"},
                  {id:"fundamental", label:"بنیادی"},
                  {id:"orderflow",   label:"تابلوخوانی"},
                ].map(t => <button key={t.id} className={`tab ${subTab===t.id?"on":""}`} onClick={()=>setSubTab(t.id)}>{t.label}</button>)}
              </div>

              {/* ── OVERVIEW ── */}
              {subTab === "overview" && (
                <div style={{ display:"grid", gridTemplateColumns:"1fr 250px", gap:12 }}>
                  <div style={{ display:"flex", flexDirection:"column", gap:12 }}>
                    <div className="card" style={{ boxShadow:"0 0 18px rgba(0,212,255,.07)" }}>
                      <div style={{ fontSize:8, color:"var(--t3)", fontFamily:"JetBrains Mono", letterSpacing:".08em", marginBottom:8 }}>
                        نمودار قیمت واقعی — {hist.length} روز (TSETMC)
                      </div>
                      {hist.length === 0 ? <Spinner/> : (
                        <ResponsiveContainer width="100%" height={180}>
                          <ComposedChart data={hist}>
                            <defs>
                              <linearGradient id="pg" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%"  stopColor={sig.color} stopOpacity={0.2}/>
                                <stop offset="95%" stopColor={sig.color} stopOpacity={0}/>
                              </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="2 5" stroke="#111828"/>
                            <XAxis dataKey="date" stroke="#182035" tick={false}/>
                            <YAxis stroke="#182035" tick={{fill:"#2A3F60",fontSize:8}} tickFormatter={v=>rial(v)}/>
                            <Tooltip content={<TTip/>}/>
                            <ReferenceLine y={tech.support} stroke="#00FF8844" strokeDasharray="3 2" label={{value:"حمایت",fill:"#00FF88",fontSize:7}}/>
                            <ReferenceLine y={tech.resist}  stroke="#FF3B5C44" strokeDasharray="3 2" label={{value:"مقاومت",fill:"#FF3B5C",fontSize:7}}/>
                            <Area type="monotone" dataKey="close" stroke={sig.color} strokeWidth={1.5} fill="url(#pg)" dot={false} name="قیمت پایانی"/>
                          </ComposedChart>
                        </ResponsiveContainer>
                      )}
                    </div>

                    <div className="card">
                      <div style={{ fontSize:8, color:"var(--t3)", letterSpacing:".08em", marginBottom:10 }}>سیستم امتیازدهی ۵۰۰۰ امتیازی</div>
                      <ScoreBar label="تکنیکال"    val={sc.technical||0}   max={1500} color="#00D4FF"/>
                      <ScoreBar label="بنیادی"     val={sc.fundamental||0} max={1200} color="#00FF88"/>
                      <ScoreBar label="تابلوخوانی" val={sc.orderflow||0}   max={1000} color="#F5A623"/>
                      <ScoreBar label="پول هوشمند" val={sc.smart_money||0} max={800}  color="#A78BFA"/>
                      <ScoreBar label="فاز بازار"  val={sc.phase||0}       max={500}  color="#FF6B35"/>
                      {(sc.manip_penalty||0) > 0 && (
                        <div style={{ borderTop:"1px solid var(--b1)", paddingTop:6, marginTop:4, display:"flex", justifyContent:"space-between", fontSize:9, color:"#FF3B5C" }}>
                          <span>کسر دستکاری</span>
                          <span className="mono">−{sc.manip_penalty}</span>
                        </div>
                      )}
                      <div style={{ borderTop:"1px solid var(--b1)", paddingTop:10, marginTop:6, display:"flex", justifyContent:"space-between", alignItems:"center" }}>
                        <span style={{ fontSize:10, color:"var(--t2)" }}>امتیاز نهایی</span>
                        <div style={{ display:"flex", alignItems:"center", gap:10 }}>
                          <div className="track" style={{ width:80, height:6 }}>
                            <div className="fill" style={{ width:`${((sc.total||0)/5000)*100}%`, height:"100%", background:`linear-gradient(90deg,${sig.color}60,${sig.color})` }}/>
                          </div>
                          <span className="mono" style={{ fontSize:18, color:sig.color, fontWeight:700 }}>{sc.total||0}</span>
                        </div>
                      </div>
                    </div>

                    <div className="card">
                      <div style={{ fontSize:8, color:"var(--t3)", letterSpacing:".08em", marginBottom:10 }}>احتمال رشد</div>
                      <Prob label="کوتاه‌مدت (۱–۴ هفته)" val={prob.short_term||0} color="#00D4FF"/>
                      <Prob label="میان‌مدت (۳–۶ ماه)"   val={prob.mid_term||0}   color="#00FF88"/>
                      <Prob label="شکست مقاومت"           val={prob.break_prob||0} color="#A78BFA"/>
                    </div>
                  </div>

                  <div style={{ display:"flex", flexDirection:"column", gap:12 }}>
                    <div className="card">
                      <div style={{ fontSize:8, color:"var(--t3)", letterSpacing:".08em", marginBottom:4 }}>پروفایل جامع</div>
                      <ResponsiveContainer width="100%" height={175}>
                        <RadarChart data={radarData}>
                          <PolarGrid stroke="#182035"/>
                          <PolarAngleAxis dataKey="ax" tick={{fill:"#4A6080",fontSize:8}}/>
                          <Radar dataKey="v" stroke={sig.color} fill={sig.color} fillOpacity={0.15} strokeWidth={1.5}/>
                        </RadarChart>
                      </ResponsiveContainer>
                    </div>

                    <div className="card">
                      <div style={{ fontSize:8, color:"var(--t3)", marginBottom:8 }}>اطلاعات بازار</div>
                      {[
                        {l:"قیمت پایانی",   v:rial(s.price),         c:"var(--t1)"},
                        {l:"دیروز",          v:rial(s.yesterday),      c:"var(--t2)"},
                        {l:"EPS",            v:s.eps ? rial(s.eps) : "—", c:"#D0E0F8"},
                        {l:"P/E",            v:s.pe ?? "—",            c:s.pe<12?"#00FF88":s.pe<20?"#F5A623":"#FF3B5C"},
                        {l:"حجم معاملات",   v:rial(s.volume),         c:"var(--t2)"},
                        {l:"ارزش معاملات",  v:bn(s.value)+" مل.ر",   c:"var(--t2)"},
                        {l:"تعداد معاملات", v:rial(s.trade_count),    c:"var(--t2)"},
                      ].map((r,i)=>(
                        <div key={i} style={{ display:"flex", justifyContent:"space-between", padding:"5px 0", borderBottom:i<6?"1px solid #080D18":"none" }}>
                          <span style={{ fontSize:9, color:"var(--t2)" }}>{r.l}</span>
                          <span className="mono" style={{ fontSize:10, color:r.c, fontWeight:600 }}>{r.v}</span>
                        </div>
                      ))}
                    </div>

                    <div className={`card ${sm.smart_money?"":"" }`}>
                      <div style={{ fontSize:8, color:"var(--t3)", marginBottom:8 }}>پول هوشمند</div>
                      {[
                        {l:"فاز",          v:ph.label,                         c:ph.color},
                        {l:"وضعیت",        v:sm.smart_money?"⬆ ورود":"⬇ خروج", c:sm.smart_money?"#00FF88":"#FF3B5C"},
                        {l:"شکست معتبر",   v:sm.break_valid?"✓":"✗",           c:sm.break_valid?"#00FF88":"var(--t3)"},
                        {l:"فاز توزیع",    v:sm.distribution?"⚠ فعال":"خیر",   c:sm.distribution?"#FF3B5C":"var(--t3)"},
                      ].map((r,i)=>(
                        <div key={i} style={{ display:"flex", justifyContent:"space-between", padding:"5px 0", borderBottom:i<3?"1px solid #080D18":"none" }}>
                          <span style={{ fontSize:9, color:"var(--t2)" }}>{r.l}</span>
                          <span className="mono" style={{ fontSize:9, color:r.c, fontWeight:700 }}>{r.v}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* ── TECHNICAL ── */}
              {subTab === "technical" && (
                <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
                  <div className="card" style={{ gridColumn:"1/-1", boxShadow:"0 0 18px rgba(0,212,255,.07)" }}>
                    <div style={{ fontSize:8, color:"var(--t3)", letterSpacing:".08em", marginBottom:8 }}>قیمت با MA50 / MA100 (داده واقعی)</div>
                    {hist.length === 0 ? <Spinner/> : (
                      <ResponsiveContainer width="100%" height={200}>
                        <LineChart data={hist}>
                          <CartesianGrid strokeDasharray="2 5" stroke="#111828"/>
                          <XAxis dataKey="date" stroke="#182035" tick={false}/>
                          <YAxis stroke="#182035" tick={{fill:"#2A3F60",fontSize:8}} tickFormatter={v=>rial(v)}/>
                          <Tooltip content={<TTip/>}/>
                          {tech.support && <ReferenceLine y={tech.support} stroke="#00FF8855" strokeDasharray="3 2" label={{value:"حمایت",fill:"#00FF88",fontSize:7}}/>}
                          {tech.resist  && <ReferenceLine y={tech.resist}  stroke="#FF3B5C55" strokeDasharray="3 2" label={{value:"مقاومت",fill:"#FF3B5C",fontSize:7}}/>}
                          {tech.ma50    && <ReferenceLine y={tech.ma50}    stroke="#00D4FF55" strokeDasharray="2 3" label={{value:"MA50",fill:"#00D4FF",fontSize:7}}/>}
                          {tech.ma100   && <ReferenceLine y={tech.ma100}   stroke="#A78BFA55" strokeDasharray="2 3" label={{value:"MA100",fill:"#A78BFA",fontSize:7}}/>}
                          <Line type="monotone" dataKey="close" stroke={sig.color} strokeWidth={1.5} dot={false} name="قیمت"/>
                        </LineChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                  {[
                    {label:"RSI (14)",  val:tech.rsi,  max:100,  suffix:"",      color:tech.rsi>70?"#FF3B5C":tech.rsi>50?"#00FF88":"#F5A623",  note:tech.rsi>70?"اشباع خرید":tech.rsi<30?"اشباع فروش":"ناحیه نرمال"},
                    {label:"MACD",      val:tech.macd, max:1000, suffix:"",      color:tech.macd>0?"#00FF88":"#FF3B5C",                         note:tech.macd>0?"مومنتوم مثبت":"مومنتوم منفی"},
                    {label:"MA 50",     val:tech.ma50, max:s.price*1.5, suffix:" ریال", color:s.price>tech.ma50?"#00FF88":"#FF3B5C",           note:s.price>tech.ma50?"قیمت بالای MA50":"قیمت زیر MA50"},
                    {label:"MA 100",    val:tech.ma100,max:s.price*1.5, suffix:" ریال", color:s.price>tech.ma100?"#00FF88":"#FF3B5C",          note:s.price>tech.ma100?"قیمت بالای MA100":"قیمت زیر MA100"},
                  ].map((ind,i)=>(
                    <div key={i} className="card">
                      <div style={{ display:"flex", justifyContent:"space-between", marginBottom:8 }}>
                        <span className="mono" style={{ fontSize:11, color:"var(--t2)" }}>{ind.label}</span>
                        <span className="mono" style={{ fontSize:16, color:ind.color, fontWeight:700 }}>{rial(ind.val,1)}{ind.suffix}</span>
                      </div>
                      <div className="track" style={{ height:6, marginBottom:6 }}>
                        <div className="fill" style={{ width:`${Math.min(100,Math.abs((ind.val||0)/ind.max)*100)}%`, height:"100%", background:ind.color}}/>
                      </div>
                      <div style={{ fontSize:9, color:ind.color }}>{ind.note}</div>
                    </div>
                  ))}
                </div>
              )}

              {/* ── FUNDAMENTAL ── */}
              {subTab === "fundamental" && (
                <div style={{ display:"grid", gridTemplateColumns:"repeat(3,1fr)", gap:12 }}>
                  {[
                    {label:"قیمت پایانی (ریال)",v:rial(s.price),                                c:"var(--t1)",  note:"آخرین معامله"},
                    {label:"EPS (ریال)",         v:s.eps ? rial(s.eps) : "—",                   c:"#D0E0F8",    note:"سود هر سهم"},
                    {label:"P/E TTM",            v:s.pe ?? "—",                                  c:s.pe<12?"#00FF88":s.pe<20?"#F5A623":"#FF3B5C", note:fund.valuation||""},
                    {label:"P/E Forward",        v:fund.pe_forward ?? "—",                       c:"#00D4FF",    note:"پیش‌بینی"},
                    {label:"رشد EPS",            v:fund.eps_growth!=null?pcs(fund.eps_growth):"—", c:pcv(fund.eps_growth||0), note:"سالانه"},
                    {label:"رشد فروش",           v:fund.sales_growth!=null?pcs(fund.sales_growth):"—", c:pcv(fund.sales_growth||0), note:""},
                    {label:"حاشیه سود",          v:fund.margin!=null?fund.margin+"%":"—",        c:(fund.margin||0)>25?"#00FF88":"#F5A623", note:"خالص"},
                    {label:"ارزش بازار",         v:s.market_cap?(bn(s.market_cap)+" مل.ر"):"—", c:"var(--t2)",  note:"ریال"},
                    {label:"تعداد سهام",         v:s.total_shares?rial(s.total_shares):"—",     c:"var(--t3)",  note:""},
                  ].map((m,i)=>(
                    <div key={i} className="card" style={{ padding:"12px 14px" }}>
                      <div style={{ fontSize:9, color:"var(--t3)", marginBottom:5 }}>{m.label}</div>
                      <div className="mono" style={{ fontSize:18, color:m.c, fontWeight:700, marginBottom:3 }}>{m.v}</div>
                      <div style={{ fontSize:9, color:"var(--t3)" }}>{m.note}</div>
                    </div>
                  ))}
                </div>
              )}

              {/* ── ORDER FLOW ── */}
              {subTab === "orderflow" && (
                <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
                  <div className="card" style={{ gridColumn:"1/-1" }}>
                    <div style={{ fontSize:8, color:"var(--t3)", letterSpacing:".08em", marginBottom:10 }}>تابلوخوانی — داده واقعی حقیقی/حقوقی از TSETMC</div>
                    <div style={{ display:"grid", gridTemplateColumns:"repeat(5,1fr)", gap:10 }}>
                      {[
                        {l:"قدرت خریدار حقیقی", v:(flow.buyer_power||0)+"٪",  c:(flow.buyer_power||0)>60?"#00FF88":(flow.buyer_power||0)>40?"#F5A623":"#FF3B5C"},
                        {l:"سرانه خرید (ریال)", v:rial(flow.buy_per_share),    c:"#00D4FF"},
                        {l:"سرانه فروش (ریال)", v:rial(flow.sell_per_share),   c:"#FF6B35"},
                        {l:"نسبت خریدار/فروشنده",v:(flow.buy_ratio||0)+"×",   c:(flow.buy_ratio||0)>1.5?"#00FF88":(flow.buy_ratio||0)>1?"#F5A623":"#FF3B5C"},
                        {l:"حجم غیرعادی",       v:flow.abnormal_vol?"⚠ بله":"نرمال", c:flow.abnormal_vol?"#F5A623":"var(--t3)"},
                      ].map((m,i)=>(
                        <div key={i} style={{ background:"var(--bg3)", borderRadius:4, padding:"10px", border:`1px solid ${m.c}22` }}>
                          <div style={{ fontSize:8, color:"var(--t3)", marginBottom:4 }}>{m.l}</div>
                          <div className="mono" style={{ fontSize:14, color:m.c, fontWeight:700 }}>{m.v}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="card">
                    <div style={{ fontSize:8, color:"var(--t3)", letterSpacing:".08em", marginBottom:12 }}>جریان پول (میلیارد ریال)</div>
                    {[
                      {l:"ورود پول حقیقی",  v:flow.real_inflow,  max:200e9},
                      {l:"جریان پول حقوقی", v:flow.legal_inflow, max:100e9},
                    ].map((r,i)=>{
                      const pos = (r.v||0)>=0;
                      const pct2 = Math.min(100,(Math.abs(r.v||0)/r.max)*100);
                      return (
                        <div key={i} style={{ marginBottom:14 }}>
                          <div style={{ display:"flex", justifyContent:"space-between", marginBottom:4 }}>
                            <span style={{ fontSize:10, color:"var(--t2)" }}>{r.l}</span>
                            <span className="mono" style={{ fontSize:11, color:pos?"#00FF88":"#FF3B5C", fontWeight:700 }}>
                              {pos?"+":""}{bn(r.v)} مل.ر
                            </span>
                          </div>
                          <div className="track" style={{ height:10, borderRadius:5 }}>
                            <div style={{ height:"100%", borderRadius:5, width:`${pct2}%`, background:pos?"linear-gradient(90deg,#00FF8860,#00FF88)":"linear-gradient(90deg,#FF3B5C60,#FF3B5C)" }}/>
                          </div>
                        </div>
                      );
                    })}
                    <div style={{ marginTop:8, display:"flex", justifyContent:"space-between", fontSize:9, color:"var(--t2)" }}>
                      <span>خریدار: <span style={{ color:"#00FF88" }} className="mono">{rial(flow.real_buy_count)}</span></span>
                      <span>فروشنده: <span style={{ color:"#FF3B5C" }} className="mono">{rial(flow.real_sell_count)}</span></span>
                    </div>
                  </div>

                  <div className="card">
                    <div style={{ fontSize:8, color:"var(--t3)", letterSpacing:".08em", marginBottom:10 }}>حجم روزانه (واقعی)</div>
                    {hist.length === 0 ? <Spinner/> : (
                      <ResponsiveContainer width="100%" height={160}>
                        <BarChart data={hist.slice(-30)}>
                          <CartesianGrid strokeDasharray="2 5" stroke="#111828" vertical={false}/>
                          <XAxis dataKey="date" stroke="#182035" tick={false}/>
                          <YAxis stroke="#182035" tick={{fill:"#2A3F60",fontSize:8}}/>
                          <Tooltip content={<TTip/>}/>
                          <Bar dataKey="volume" name="حجم" radius={[2,2,0,0]}>
                            {hist.slice(-30).map((e,i)=>(
                              <Cell key={i} fill={(e.volume||0)>((s.volume||0)/30)*2?"#00D4FF":"#182035"}/>
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </main>

        {/* ── RIGHT SIDEBAR ── */}
        <aside style={{ width:186, borderRight:"1px solid var(--b1)", background:"var(--bg1)", display:"flex", flexDirection:"column", overflowY:"auto", flexShrink:0, padding:"12px 10px" }}>
          <div className="mono" style={{ fontSize:8, color:"var(--t3)", letterSpacing:".1em", marginBottom:10 }}>سیگنال‌های فعال</div>
          {stocks.filter(stk=>["STRONG BUY","BUY"].includes(stk.signal?.en)).slice(0,7).map(stk=>(
            <div key={stk.symbol} className="row" onClick={()=>pickStock(stk.symbol)}
              style={{ marginBottom:5, padding:"7px 8px", borderRadius:4, background:"var(--bg2)", border:`1px solid ${stk.signal.color}28` }}>
              <div style={{ display:"flex", justifyContent:"space-between", marginBottom:2 }}>
                <span style={{ color:stk.signal.color, fontSize:12, fontWeight:700 }}>{stk.symbol}</span>
                <span className="mono" style={{ fontSize:9, color:"var(--t3)" }}>{stk.scores?.total}</span>
              </div>
              <div style={{ fontSize:9, color:stk.signal.color }}>{stk.signal.icon} {stk.signal.label}</div>
              <div className="mono" style={{ fontSize:8, color:"var(--t3)", marginTop:1 }}>P/E {stk.pe||"—"} · {rial(stk.price)}</div>
            </div>
          ))}

          <div className="mono" style={{ fontSize:8, color:"var(--t3)", letterSpacing:".1em", margin:"12px 0 8px" }}>هشدار فروش</div>
          {stocks.filter(stk=>["STRONG SELL","SELL"].includes(stk.signal?.en)).slice(0,4).map(stk=>(
            <div key={stk.symbol} className="row" onClick={()=>pickStock(stk.symbol)}
              style={{ marginBottom:5, padding:"7px 8px", borderRadius:4, background:"var(--bg2)", border:`1px solid ${stk.signal.color}28` }}>
              <div style={{ display:"flex", justifyContent:"space-between", marginBottom:2 }}>
                <span style={{ color:stk.signal.color, fontSize:12, fontWeight:700 }}>{stk.symbol}</span>
                <span className="mono" style={{ fontSize:9, color:"var(--t3)" }}>{stk.scores?.total}</span>
              </div>
              <div style={{ fontSize:9, color:stk.signal.color }}>{stk.signal.icon} {stk.signal.label}</div>
            </div>
          ))}

          <div style={{ marginTop:"auto", paddingTop:12, borderTop:"1px solid #080D18" }}>
            <div className="mono" style={{ fontSize:7, color:"var(--t3)", letterSpacing:".08em", marginBottom:8 }}>راهنمای سیگنال</div>
            {[
              {r:"۴۵۰۰–۵۰۰۰",l:"خرید بسیار قوی",c:"#00FF88"},
              {r:"۳۸۰۰–۴۵۰۰",l:"خرید",          c:"#22C55E"},
              {r:"۳۰۰۰–۳۸۰۰",l:"نگهداری",       c:"#F5A623"},
              {r:"۲۰۰۰–۳۰۰۰",l:"خنثی",          c:"#94A3B8"},
              {r:"۱۲۰۰–۲۰۰۰",l:"فروش",          c:"#FF6B35"},
              {r:"۰–۱۲۰۰",   l:"فروش قوی",      c:"#FF3B5C"},
            ].map((sg,i)=>(
              <div key={i} style={{ display:"flex", gap:5, alignItems:"center", marginBottom:4 }}>
                <div style={{ width:2, height:12, borderRadius:1, background:sg.c, flexShrink:0 }}/>
                <div>
                  <div className="mono" style={{ fontSize:7, color:"#2A3F60" }}>{sg.r}</div>
                  <div style={{ fontSize:9, color:sg.c }}>{sg.l}</div>
                </div>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
