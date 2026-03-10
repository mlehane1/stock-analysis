import { useState, useEffect, useCallback } from "react";
import {
  LineChart, Line, AreaChart, Area, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  ComposedChart, ReferenceLine,
} from "recharts";

// ─────────────────────────────────────────────────────────────────────────────
//  🔑 FINNHUB API KEY
//  Get your FREE key at https://finnhub.io  (30-second signup)
//  Paste it below in place of the empty string.
// ─────────────────────────────────────────────────────────────────────────────
const FINNHUB_KEY = "d6o0rvhr01qse5qndot0d6o0rvhr01qse5qndotg";   // ← paste key here

// ─── PALETTE ─────────────────────────────────────────────────────────────────
const G = {
  bg:       "#070d07",
  surface:  "#0c140c",
  card:     "#101810",
  border:   "#1c2e1c",
  borderHi: "#2a4a2a",
  green:    "#4ade80",
  greenBri: "#86efac",
  greenDim: "#166534",
  white:    "#f1f5f1",
  gray1:    "#d4dcd4",
  gray2:    "#94a894",
  gray3:    "#4a5e4a",
  gray4:    "#2a3a2a",
  red:      "#f87171",
  yellow:   "#fbbf24",
  blue:     "#60a5fa",
};

const MONO = "'Share Tech Mono', monospace";
const DISP = "'Orbitron', monospace";

// ─── TICKER META (static fundamentals, sector, name) ─────────────────────────
// Prices come from Finnhub; these are reference data only
const TICKERS = {
  AAPL:  { name: "Apple Inc.",       sector: "Tech",    fhSym: "AAPL",  pe: 28.4, beta: 1.2, div: 0.54, cap: "3.5T" },
  MSFT:  { name: "Microsoft Corp.",  sector: "Tech",    fhSym: "MSFT",  pe: 36.1, beta: 0.9, div: 0.92, cap: "3.2T" },
  NVDA:  { name: "NVIDIA Corp.",     sector: "Tech",    fhSym: "NVDA",  pe: 35.0, beta: 1.9, div: 0.03, cap: "2.8T" },
  TSLA:  { name: "Tesla Inc.",       sector: "Auto",    fhSym: "TSLA",  pe: 50.0, beta: 2.2, div: 0,    cap: "740B" },
  AMZN:  { name: "Amazon.com Inc.",  sector: "Retail",  fhSym: "AMZN",  pe: 40.0, beta: 1.3, div: 0,    cap: "2.1T" },
  JPM:   { name: "JPMorgan Chase",   sector: "Finance", fhSym: "JPM",   pe: 13.0, beta: 1.1, div: 2.4,  cap: "700B" },
  SPY:   { name: "S&P 500 ETF",      sector: "ETF",     fhSym: "SPY",   pe: 22.0, beta: 1.0, div: 1.28, cap: "—"   },
  QQQ:   { name: "Nasdaq-100 ETF",   sector: "ETF",     fhSym: "QQQ",   pe: 30.0, beta: 1.15,div: 0.53, cap: "—"   },
  GOOGL: { name: "Alphabet Inc.",    sector: "Tech",    fhSym: "GOOGL", pe: 22.0, beta: 1.1, div: 0.50, cap: "2.1T" },
  BRK:   { name: "Berkshire Hath.",  sector: "Finance", fhSym: "BRK.B", pe: 21.0, beta: 0.7, div: 0,    cap: "1.0T" },
};

const SC_COLORS  = { Bull: G.green, Base: G.yellow, Bear: G.red, Alt: G.blue };
const CMP_COLORS = [G.green, G.yellow, G.blue, G.red, "#e879f9"];

// ─── FINNHUB FETCH HELPERS ────────────────────────────────────────────────────

async function fetchQuote(sym) {
  const r = await fetch(
    `https://finnhub.io/api/v1/quote?symbol=${sym}&token=${FINNHUB_KEY}`
  );
  if (!r.ok) throw new Error(`Quote fetch failed: ${r.status}`);
  return r.json();
  // { c: current, d: change, dp: change%, h: dayHigh, l: dayLow, o: open, pc: prevClose }
}

async function fetchCandles(sym, days = 370) {
  const to   = Math.floor(Date.now() / 1000);
  const from = to - days * 86400;
  const r = await fetch(
    `https://finnhub.io/api/v1/stock/candle?symbol=${sym}&resolution=D&from=${from}&to=${to}&token=${FINNHUB_KEY}`
  );
  if (!r.ok) throw new Error(`Candle fetch failed: ${r.status}`);
  const data = await r.json();
  if (data.s !== "ok" || !data.t || !data.t.length) return [];
  const rows = data.t.map((ts, i) => ({
    date:   new Date(ts * 1000).toISOString().split("T")[0],
    price:  +data.c[i].toFixed(2),
    open:   +(data.o[i] || data.c[i]).toFixed(2),
    high:   +(data.h[i] || data.c[i]).toFixed(2),
    low:    +(data.l[i] || data.c[i]).toFixed(2),
    volume: data.v[i] || 0,
    ma20:   0,
    ma50:   0,
  }));
  for (let i = 0; i < rows.length; i++) {
    if (i >= 19) rows[i].ma20 = +(rows.slice(i - 19, i + 1).reduce((s, d) => s + d.price, 0) / 20).toFixed(2);
    if (i >= 49) rows[i].ma50 = +(rows.slice(i - 49, i + 1).reduce((s, d) => s + d.price, 0) / 50).toFixed(2);
  }
  return rows;
}

// ─── SCENARIO GENERATOR (forward projections — inherently simulated) ──────────
function genScenario(history, label, drift, vol) {
  if (!history.length) return [];
  let p = history[history.length - 1].price;
  const lastDate = new Date(history[history.length - 1].date);
  return Array.from({ length: 180 }, (_, i) => {
    const d = new Date(lastDate);
    d.setDate(d.getDate() + i + 1);
    p = Math.max(p + p * (drift / 252 + vol * (Math.random() - 0.5) * Math.sqrt(1 / 252)), 1);
    return { date: d.toISOString().split("T")[0], [label]: +p.toFixed(2) };
  });
}

// ─── CLAUDE AI ────────────────────────────────────────────────────────────────
async function callClaude(prompt) {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: 1000,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  const d = await r.json();
  return d.content?.[0]?.text || "Analysis unavailable.";
}

// ─── SMALL REUSABLE COMPONENTS ────────────────────────────────────────────────

function Sparkline({ data, up }) {
  if (!data || !data.length) return null;
  const mn = Math.min(...data), mx = Math.max(...data), rng = mx - mn || 1;
  const W = 72, H = 28;
  const pts = data.map((v, i) =>
    `${(i / (data.length - 1)) * W},${H - ((v - mn) / rng) * (H - 4) - 1}`
  ).join(" ");
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
      <polyline points={pts} fill="none" stroke={up ? G.green : G.red} strokeWidth={1.5} />
    </svg>
  );
}

function ChartTip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: G.card, border: `1px solid ${G.borderHi}`, borderRadius: 6, padding: "8px 12px", fontFamily: MONO, fontSize: 11 }}>
      <div style={{ color: G.gray2, marginBottom: 4 }}>{label}</div>
      {payload.map((p, i) => (
        <div key={i} style={{ color: p.color || G.green }}>
          {p.name}: <b>{typeof p.value === "number" ? `$${p.value.toFixed(2)}` : p.value}</b>
        </div>
      ))}
    </div>
  );
}

function SLabel({ children, color }) {
  return (
    <div style={{ fontFamily: MONO, fontSize: 10, letterSpacing: 2, color: color || G.gray3, textTransform: "uppercase", marginBottom: 3 }}>
      {children}
    </div>
  );
}

function SVal({ children, color, size }) {
  return (
    <div style={{ fontFamily: MONO, fontSize: size || 18, fontWeight: 700, color: color || G.white, lineHeight: 1.1 }}>
      {children}
    </div>
  );
}

function Divider() {
  return <div style={{ height: 1, background: G.border, margin: "12px 0" }} />;
}

function Card({ children, style }) {
  return (
    <div style={{ background: G.card, border: `1px solid ${G.border}`, borderRadius: 10, padding: 14, ...(style || {}) }}>
      {children}
    </div>
  );
}

function Pill({ children, active, color, onClick }) {
  const c = color || G.green;
  return (
    <button onClick={onClick} style={{
      background: active ? c + "22" : "transparent",
      border: `1px solid ${active ? c : G.border}`,
      color: active ? c : G.gray2,
      fontFamily: MONO, fontSize: 11, padding: "5px 13px",
      borderRadius: 20, cursor: "pointer", letterSpacing: 1,
      whiteSpace: "nowrap", flexShrink: 0,
    }}>{children}</button>
  );
}

function GreenBtn({ children, onClick, disabled, full }) {
  return (
    <button onClick={onClick} disabled={!!disabled} style={{
      background: disabled ? G.greenDim : G.green,
      color: G.bg, border: "none", borderRadius: 7,
      padding: "9px 16px", fontFamily: MONO, fontSize: 12,
      fontWeight: 700, letterSpacing: 1,
      cursor: disabled ? "not-allowed" : "pointer",
      width: full ? "100%" : undefined,
    }}>{children}</button>
  );
}

function Spinner() {
  return (
    <span style={{ display: "inline-block", animation: "spin 1s linear infinite", fontSize: 14, color: G.green }}>◌</span>
  );
}

function AIBlock({ title, content, loading, onRun, btnLabel }) {
  return (
    <div style={{ background: G.surface, border: `1px solid ${G.borderHi}`, borderRadius: 10, padding: 14, marginBottom: 12 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
        <div style={{ fontFamily: MONO, fontSize: 10, color: G.green, letterSpacing: 2, textTransform: "uppercase" }}>{title}</div>
        <GreenBtn onClick={onRun} disabled={loading}>{loading ? "···" : btnLabel}</GreenBtn>
      </div>
      {loading && <div style={{ color: G.gray2, fontFamily: MONO, fontSize: 12, display: "flex", gap: 8, alignItems: "center" }}><Spinner /> Analyzing…</div>}
      {content && !loading && (
        <div style={{ color: G.gray1, fontFamily: MONO, fontSize: 11, lineHeight: 1.85, whiteSpace: "pre-wrap" }}>{content}</div>
      )}
      {!content && !loading && (
        <div style={{ color: G.gray3, fontFamily: MONO, fontSize: 11, textAlign: "center", padding: "20px 0" }}>
          Tap "{btnLabel}" to generate AI analysis
        </div>
      )}
    </div>
  );
}

const NAV = [
  { id: "market",    icon: "◈", label: "Market"  },
  { id: "chart",     icon: "◎", label: "Chart"   },
  { id: "predict",   icon: "⬡", label: "AI"      },
  { id: "compare",   icon: "⊞", label: "Compare" },
  { id: "portfolio", icon: "◇", label: "Port."   },
  { id: "calc",      icon: "▦", label: "Calc"    },
];

const inputStyle = {
  background: G.surface, border: `1px solid ${G.border}`, borderRadius: 7,
  color: G.white, fontFamily: MONO, fontSize: 13, padding: "10px 12px", width: "100%",
};
const selectStyle = {
  background: G.surface, border: `1px solid ${G.border}`, borderRadius: 7,
  color: G.white, fontFamily: MONO, fontSize: 12, padding: "9px 10px", width: "100%",
};

// ═════════════════════════════════════════════════════════════════════════════
export default function App() {

  const [tab,          setTab]        = useState("market");
  const [ticker,       setTicker]     = useState("AAPL");
  const [quotes,       setQuotes]     = useState({});
  const [histories,    setHistories]  = useState({});
  const [quotesLoaded, setQLoaded]    = useState(false);
  const [histLoading,  setHistLd]     = useState({});
  const [apiError,     setApiError]   = useState("");
  const [scenarios,    setScen]       = useState(null);
  const [range,        setRange]      = useState("3M");
  const [aiShort,      setAiShort]    = useState("");
  const [aiLong,       setAiLong]     = useState("");
  const [ldShort,      setLdShort]    = useState(false);
  const [ldLong,       setLdLong]     = useState(false);
  const [portfolio,    setPort]       = useState([
    { ticker: "AAPL", shares: 50, cost: 155 },
    { ticker: "MSFT", shares: 20, cost: 380 },
    { ticker: "SPY",  shares: 30, cost: 480 },
    { ticker: "NVDA", shares: 10, cost: 620 },
  ]);
  const [newT,         setNewT]       = useState({ ticker: "AAPL", shares: "", cost: "" });
  const [portAI,       setPortAI]     = useState("");
  const [ldPort,       setLdPort]     = useState(false);
  const [investAmt,    setInvestAmt]  = useState("10000");
  const [investYrs,    setInvestYrs]  = useState("5");
  const [calcRes,      setCalcRes]    = useState(null);
  const [cmpList,      setCmpList]    = useState(["SPY", "QQQ", "AAPL"]);
  const [cmpSel,       setCmpSel]     = useState("MSFT");

  // ── Load all quotes on mount ──────────────────────────────────────────────
  useEffect(() => {
    if (!FINNHUB_KEY) return;
    const loadQuotes = async () => {
      try {
        const results = await Promise.allSettled(
          Object.entries(TICKERS).map(async ([t, info]) => {
            const q = await fetchQuote(info.fhSym);
            return [t, q];
          })
        );
        const q = {};
        results.forEach(r => {
          if (r.status === "fulfilled") {
            const [t, data] = r.value;
            if (data && data.c) q[t] = data;
          }
        });
        setQuotes(q);
        setQLoaded(true);
      } catch (e) {
        setApiError("Could not load quotes. Check your Finnhub API key.");
      }
    };
    loadQuotes();
  }, []);

  // ── Lazy-load candle history per ticker ───────────────────────────────────
  const ensureHistory = useCallback(async (t) => {
    if (!FINNHUB_KEY || histories[t] || histLoading[t]) return;
    setHistLd(prev => ({ ...prev, [t]: true }));
    try {
      const sym  = TICKERS[t]?.fhSym || t;
      const rows = await fetchCandles(sym, 370);
      setHistories(prev => ({ ...prev, [t]: rows }));
    } catch (e) {
      console.warn("History fetch failed for", t, e);
    }
    setHistLd(prev => ({ ...prev, [t]: false }));
  }, [histories, histLoading]);

  // ── Auto-fetch history when switching to chart / predict tabs ────────────
  useEffect(() => {
    if (tab === "chart" || tab === "predict") ensureHistory(ticker);
  }, [ticker, tab]);

  useEffect(() => {
    if (tab === "compare") cmpList.forEach(t => ensureHistory(t));
  }, [tab, cmpList]);

  // ── Rebuild scenarios whenever history refreshes ──────────────────────────
  useEffect(() => {
    const hist = histories[ticker];
    if (!hist || !hist.length) return;
    const bull = genScenario(hist, "Bull", 0.35, 0.18);
    const bear = genScenario(hist, "Bear", -0.15, 0.22);
    const bsc  = genScenario(hist, "Base", 0.12, 0.16);
    const alt  = genScenario(hist, "Alt",  0.05, 0.28);
    setScen(bull.map((b, i) => ({
      date: b.date, Bull: b.Bull,
      Bear: bear[i]?.Bear, Base: bsc[i]?.Base, Alt: alt[i]?.Alt,
    })));
    setAiShort(""); setAiLong("");
  }, [ticker, histories]);

  // ── Derived values ────────────────────────────────────────────────────────
  const info   = TICKERS[ticker] || TICKERS.AAPL;
  const hist   = histories[ticker] || [];
  const quote  = quotes[ticker];
  const cp     = quote?.c || (hist.length ? hist[hist.length - 1].price : 0);
  const chg    = quote?.d ?? (cp - (hist[hist.length - 2]?.price || cp));
  const chgPct = quote ? quote.dp?.toFixed(2) : (cp ? ((chg / cp) * 100).toFixed(2) : "0.00");
  const up     = (chg ?? 0) >= 0;

  const RM       = { W: 7, M: 30, "3M": 90, "6M": 180, Y: 365 };
  const cd       = hist.slice(-(RM[range] || 90));
  const combData = [
    ...cd.slice(-60).map(d => ({ date: d.date, Price: d.price })),
    ...(scenarios ? scenarios.slice(0, 120) : []),
  ];

  const getPrice = (t) => quotes[t]?.c || (histories[t]?.[histories[t].length - 1]?.price) || 0;
  const portVal  = portfolio.reduce((s, h) => s + h.shares * getPrice(h.ticker), 0);
  const portCost = portfolio.reduce((s, h) => s + h.shares * h.cost, 0);
  const portGain = portVal - portCost;
  const portPct  = portCost ? ((portGain / portCost) * 100).toFixed(2) : "0.00";

  const cmpBase = histories[cmpList[0]];
  const cmpData = cmpBase
    ? cmpBase.slice(-90).map((d, i) => {
        const obj = { date: d.date.slice(5) };
        cmpList.forEach(t => {
          const s = histories[t];
          if (!s || s.length < 90) return;
          const baseP = s[s.length - 90]?.price || 1;
          const curP  = s[s.length - 90 + i]?.price || 0;
          obj[t] = +((curP / baseP - 1) * 100).toFixed(2);
        });
        return obj;
      })
    : [];

  // ── AI runners ────────────────────────────────────────────────────────────
  const runAI = async (mode) => {
    const ytdP   = hist.length ? hist[0].price : 1;
    const ytdPct = (((cp - ytdP) / ytdP) * 100).toFixed(1);
    const prompt = mode === "short"
      ? `Senior equity analyst. Near-term 1-3 month analysis for ${ticker} (${info.name}).
Price: $${cp.toFixed(2)}. Day: ${chg >= 0 ? "+" : ""}${chg?.toFixed(2)} (${chgPct}%). YTD: ${ytdPct}%.
P/E: ${info.pe}. Beta: ${info.beta}. Sector: ${info.sector}.
Provide:
1) BULL CASE: specific price target + 2-sentence rationale
2) BEAR CASE: specific price target + 2-sentence rationale
3) BASE CASE: price target + key catalyst
4) KEY RISKS: 3 concise bullets
5) RECOMMENDATION: BUY / HOLD / SELL  ·  Conviction: HIGH / MED / LOW
Be specific with dollar targets. Concise.`
      : `Senior equity analyst. Long-term 1-3 year investment thesis for ${ticker} (${info.name}).
Price: $${cp.toFixed(2)}. YTD: ${ytdPct}%. P/E: ${info.pe}. Dividend: ${info.div}%. Cap: ${info.cap}. Sector: ${info.sector}.
Provide:
1) INVESTMENT THESIS: 3 sentences
2) 12-MONTH TARGET: price + key driver
3) 3-YEAR SCENARIO: growth assumptions & price
4) COMPETITIVE MOAT: 2 sentences
5) MACRO FACTORS: bullet headwinds & tailwinds
6) RATING: STRONG BUY / BUY / HOLD / UNDERPERFORM  ·  12M & 36M price targets
Be specific with dollar targets. Concise.`;

    if (mode === "short") {
      setLdShort(true); setAiShort("");
      try { setAiShort(await callClaude(prompt)); } catch { setAiShort("Error. Please retry."); }
      setLdShort(false);
    } else {
      setLdLong(true); setAiLong("");
      try { setAiLong(await callClaude(prompt)); } catch { setAiLong("Error. Please retry."); }
      setLdLong(false);
    }
  };

  const runPortAI = async () => {
    setLdPort(true); setPortAI("");
    try {
      const holdings = portfolio.map(h => {
        const p = getPrice(h.ticker);
        return `${h.ticker}: ${h.shares} shares, avg cost $${h.cost}, current $${p.toFixed(2)}`;
      }).join(" | ");
      setPortAI(await callClaude(
        `Portfolio manager. Review: ${holdings}.
Total: $${portVal.toFixed(0)}, cost: $${portCost.toFixed(0)}, P&L: ${portGain >= 0 ? "+" : ""}$${portGain.toFixed(0)} (${portPct}%).
Provide:
1) PORTFOLIO HEALTH: 2 sentences
2) CONCENTRATION RISKS
3) REBALANCING: top 1-2 specific moves with target %
4) TOP OPPORTUNITY in portfolio
5) BIGGEST RISK to manage
Be direct. Use bullets.`
      ));
    } catch { setPortAI("Error. Please retry."); }
    setLdPort(false);
  };

  const addHolding = () => {
    if (!newT.shares || !newT.cost || !TICKERS[newT.ticker]) return;
    const ex = portfolio.find(h => h.ticker === newT.ticker);
    if (ex) {
      setPort(portfolio.map(h =>
        h.ticker === newT.ticker ? { ...h, shares: +h.shares + +newT.shares } : h
      ));
    } else {
      setPort([...portfolio, { ticker: newT.ticker, shares: +newT.shares, cost: +newT.cost }]);
    }
    ensureHistory(newT.ticker);
    setNewT({ ticker: "AAPL", shares: "", cost: "" });
  };

  const runCalc = () => {
    const amt = parseFloat(investAmt), yrs = parseInt(investYrs);
    if (!amt || !yrs) return;
    const sc = [
      { l: "Bear −10%", r: -0.10, c: G.red    },
      { l: "Base +10%", r:  0.10, c: G.yellow  },
      { l: "Bull +25%", r:  0.25, c: G.green   },
      { l: "Mkt  +12%", r:  0.12, c: G.blue    },
    ];
    setCalcRes({
      data: Array.from({ length: yrs + 1 }, (_, i) => {
        const o = { yr: `Y${i}` };
        sc.forEach(s => { o[s.l] = +(amt * Math.pow(1 + s.r, i)).toFixed(0); });
        return o;
      }),
      sc,
    });
  };

  // ── No API key splash screen ──────────────────────────────────────────────
  if (!FINNHUB_KEY) {
    return (
      <div style={{ minHeight: "100vh", background: G.bg, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: MONO, padding: 24 }}>
        <style>{`@import url('https://fonts.googleapis.com/css2?family=Orbitron:wght@700;900&family=Share+Tech+Mono&display=swap');*{box-sizing:border-box;}`}</style>
        <div style={{ maxWidth: 400, textAlign: "center" }}>
          <div style={{ fontFamily: DISP, fontSize: 22, fontWeight: 900, color: G.green, letterSpacing: 3, marginBottom: 8 }}>AXIOM MARKETS</div>
          <div style={{ color: G.gray2, fontSize: 12, marginBottom: 28, lineHeight: 1.9 }}>
            Live stock data requires a free Finnhub API key.
          </div>
          <div style={{ background: G.card, border: `1px solid ${G.borderHi}`, borderRadius: 10, padding: 24, textAlign: "left" }}>
            <div style={{ color: G.green, fontSize: 11, letterSpacing: 2, marginBottom: 16 }}>SETUP — 3 STEPS</div>
            {[
              ["1", <>Go to <span style={{ color: G.green }}>finnhub.io</span> and sign up (free, 30 sec)</>],
              ["2", "Copy your API key from the dashboard"],
              ["3", <>Open <span style={{ color: G.green }}>StockAnalysisTool.jsx</span>, find <span style={{ color: G.yellow }}>const FINNHUB_KEY = ""</span> at the top and paste your key inside the quotes</>],
            ].map(([n, txt]) => (
              <div key={n} style={{ display: "flex", gap: 12, marginBottom: 14, fontSize: 11 }}>
                <div style={{ background: G.green, color: G.bg, borderRadius: "50%", width: 20, height: 20, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, flexShrink: 0, fontSize: 10 }}>{n}</div>
                <div style={{ color: G.gray1, lineHeight: 1.8 }}>{txt}</div>
              </div>
            ))}
          </div>
          <div style={{ color: G.gray3, fontSize: 10, marginTop: 16 }}>Free tier · 60 API calls/min · No credit card</div>
        </div>
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  return (
    <div style={{ minHeight: "100vh", background: G.bg, color: G.white, fontFamily: MONO, fontSize: 13, maxWidth: 480, margin: "0 auto", paddingBottom: 72 }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Orbitron:wght@700;900&family=Share+Tech+Mono&display=swap');
        * { box-sizing: border-box; }
        ::-webkit-scrollbar { height: 3px; width: 3px; }
        ::-webkit-scrollbar-thumb { background: ${G.borderHi}; }
        input, select { outline: none; }
        input:focus { border-color: ${G.green} !important; }
        @keyframes blink  { 0%,100%{opacity:1} 50%{opacity:.2} }
        @keyframes spin   { from{transform:rotate(0deg)} to{transform:rotate(360deg)} }
        @keyframes fadeUp { from{opacity:0;transform:translateY(7px)} to{opacity:1;transform:translateY(0)} }
        .fade  { animation: fadeUp .25s ease; }
        .blink { animation: blink .9s ease infinite; }
      `}</style>

      {/* ── TOP BAR ── */}
      <div style={{ background: G.surface, borderBottom: `1px solid ${G.border}`, padding: "10px 14px", display: "flex", alignItems: "center", justifyContent: "space-between", position: "sticky", top: 0, zIndex: 50 }}>
        <div>
          <div style={{ fontFamily: DISP, fontSize: 16, fontWeight: 900, color: G.green, letterSpacing: 3 }}>AXIOM</div>
          <div style={{ fontSize: 8, color: G.gray3, letterSpacing: 2, marginTop: -2 }}>MARKETS · LIVE DATA</div>
        </div>
        <div style={{ display: "flex", gap: 12 }}>
          {["SPY", "QQQ", "NVDA"].map(t => {
            const q = quotes[t];
            return (
              <div key={t} style={{ textAlign: "right", lineHeight: 1.3 }}>
                <div style={{ fontSize: 8, color: G.gray3 }}>{t}</div>
                {q
                  ? <div style={{ fontSize: 11, color: (q.d ?? 0) >= 0 ? G.green : G.red, fontWeight: 700 }}>
                      {(q.d ?? 0) >= 0 ? "▲" : "▼"}{Math.abs(q.dp ?? 0).toFixed(1)}%
                    </div>
                  : <div style={{ fontSize: 10, color: G.gray3 }}>—</div>
                }
              </div>
            );
          })}
        </div>
        <div>
          {quotesLoaded
            ? <div style={{ width: 7, height: 7, borderRadius: "50%", background: G.green, boxShadow: `0 0 5px ${G.green}` }} className="blink" />
            : <Spinner />
          }
        </div>
      </div>

      {/* ═══ MARKET ═══ */}
      {tab === "market" && (
        <div className="fade" style={{ padding: "12px 10px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
            <span style={{ fontFamily: DISP, fontSize: 11, letterSpacing: 3, color: G.green, textTransform: "uppercase" }}>Market Overview</span>
            <div style={{ flex: 1, height: 1, background: G.border }} />
            <span style={{ fontSize: 8, color: G.green, letterSpacing: 1 }}>● LIVE</span>
          </div>

          {apiError && (
            <div style={{ background: G.red + "18", border: `1px solid ${G.red}44`, borderRadius: 8, padding: "10px 14px", marginBottom: 12, color: G.red, fontSize: 11 }}>
              ⚠ {apiError}
            </div>
          )}

          {Object.entries(TICKERS).map(([t, meta]) => {
            const q    = quotes[t];
            const h    = histories[t];
            const p    = q?.c;
            const dp   = q?.dp;
            const isU  = (q?.d ?? 0) >= 0;
            const spark = h ? h.slice(-30).map(x => x.price) : null;
            const hi52  = h ? Math.max(...h.slice(-252).map(x => x.price)) : null;
            const lo52  = h ? Math.min(...h.slice(-252).map(x => x.price)) : null;
            return (
              <div key={t}
                onClick={() => { setTicker(t); setTab("chart"); ensureHistory(t); }}
                style={{
                  background: G.card, borderRadius: 10, marginBottom: 7,
                  padding: "11px 12px", cursor: "pointer",
                  display: "flex", alignItems: "center", gap: 10,
                  border: `1px solid ${G.border}`,
                  borderLeftWidth: 3, borderLeftColor: q ? (isU ? G.green : G.red) : G.gray4,
                }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "baseline", gap: 7 }}>
                    <span style={{ fontFamily: DISP, fontSize: 16, fontWeight: 700, color: G.white }}>{t}</span>
                    <span style={{ fontSize: 8, color: G.gray3, border: `1px solid ${G.border}`, borderRadius: 3, padding: "1px 4px", letterSpacing: 1 }}>{meta.sector}</span>
                  </div>
                  <div style={{ fontSize: 9, color: G.gray2, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{meta.name}</div>
                  <div style={{ display: "flex", gap: 10, marginTop: 5, fontSize: 9, color: G.gray3 }}>
                    {hi52 != null && <><span>Hi <span style={{ color: G.green }}>${hi52.toFixed(0)}</span></span><span>Lo <span style={{ color: G.red }}>${lo52.toFixed(0)}</span></span></>}
                    <span>β <span style={{ color: G.gray1 }}>{meta.beta}</span></span>
                    <span>P/E <span style={{ color: G.gray1 }}>{meta.pe}</span></span>
                  </div>
                </div>
                <div style={{ textAlign: "right" }}>
                  {p != null
                    ? <>
                        <div style={{ fontFamily: MONO, fontSize: 16, fontWeight: 700, color: G.white }}>${p.toFixed(2)}</div>
                        <div style={{ fontSize: 12, color: isU ? G.green : G.red, fontWeight: 700, marginTop: 2 }}>
                          {isU ? "▲" : "▼"}{Math.abs(dp ?? 0).toFixed(2)}%
                        </div>
                      </>
                    : <div style={{ color: G.gray3, fontSize: 11 }}><Spinner /></div>
                  }
                  <div style={{ marginTop: 4 }}>
                    {spark ? <Sparkline data={spark} up={isU} /> : <div style={{ width: 72, height: 28 }} />}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ═══ CHART ═══ */}
      {tab === "chart" && (
        <div className="fade" style={{ padding: "12px 10px" }}>
          <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 8, marginBottom: 10 }}>
            {Object.keys(TICKERS).map(t => (
              <Pill key={t} active={t === ticker} onClick={() => { setTicker(t); ensureHistory(t); }}>{t}</Pill>
            ))}
          </div>

          <Card style={{ marginBottom: 10, borderColor: up ? G.green + "55" : G.red + "55" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div>
                <div style={{ fontFamily: DISP, fontSize: 22, fontWeight: 900, color: G.white, letterSpacing: 2 }}>{ticker}</div>
                <div style={{ fontSize: 9, color: G.gray2 }}>{info.name}</div>
              </div>
              <div style={{ textAlign: "right" }}>
                {cp
                  ? <>
                      <div style={{ fontFamily: MONO, fontSize: 22, fontWeight: 700, color: G.green }}>${cp.toFixed(2)}</div>
                      <div style={{ fontSize: 12, color: up ? G.green : G.red, fontWeight: 700 }}>
                        {up ? "▲ +" : "▼ "}{chg?.toFixed(2)} ({up ? "+" : ""}{chgPct}%)
                      </div>
                    </>
                  : <Spinner />
                }
              </div>
            </div>
            <Divider />
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 6 }}>
              {[["P/E", info.pe], ["Beta", info.beta], ["Div", info.div + "%"], ["Cap", info.cap]].map(([l, v]) => (
                <div key={l}><SLabel>{l}</SLabel><SVal size={12} color={G.gray1}>{v}</SVal></div>
              ))}
            </div>
            {quote && (
              <>
                <Divider />
                <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 6 }}>
                  {[
                    ["Open",    "$" + (quote.o?.toFixed(2) ?? "—")],
                    ["High",    "$" + (quote.h?.toFixed(2) ?? "—")],
                    ["Low",     "$" + (quote.l?.toFixed(2) ?? "—")],
                    ["Prev Cl", "$" + (quote.pc?.toFixed(2) ?? "—")],
                  ].map(([l, v]) => (
                    <div key={l}><SLabel>{l}</SLabel><SVal size={11} color={G.gray2}>{v}</SVal></div>
                  ))}
                </div>
              </>
            )}
          </Card>

          <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
            {["W", "M", "3M", "6M", "Y"].map(r => (
              <Pill key={r} active={range === r} onClick={() => setRange(r)}>{r}</Pill>
            ))}
          </div>

          {histLoading[ticker] ? (
            <Card style={{ marginBottom: 10, textAlign: "center", padding: "50px 0" }}>
              <Spinner /> <span style={{ color: G.gray2, fontSize: 12, marginLeft: 8 }}>Loading price history…</span>
            </Card>
          ) : hist.length === 0 ? (
            <Card style={{ marginBottom: 10, textAlign: "center", padding: "40px 0", color: G.gray3, fontSize: 11 }}>
              No data available for {ticker}
            </Card>
          ) : (
            <>
              <Card style={{ marginBottom: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                  <SLabel>Price + Forecast Scenarios</SLabel>
                  <div style={{ display: "flex", gap: 8 }}>
                    {Object.entries(SC_COLORS).map(([k, c]) => (
                      <span key={k} style={{ fontSize: 9, color: c }}>■ {k}</span>
                    ))}
                  </div>
                </div>
                <ResponsiveContainer width="100%" height={210}>
                  <ComposedChart data={combData} margin={{ left: -14, right: 2 }}>
                    <defs>
                      <linearGradient id="ag" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%"  stopColor={G.green} stopOpacity={0.2} />
                        <stop offset="95%" stopColor={G.green} stopOpacity={0}   />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={G.border} />
                    <XAxis dataKey="date" stroke={G.gray4} tick={{ fontSize: 8, fill: G.gray3 }} interval={Math.floor(combData.length / 5)} />
                    <YAxis stroke={G.gray4} tick={{ fontSize: 8, fill: G.gray3 }} tickFormatter={v => `$${v.toFixed(0)}`} domain={["auto", "auto"]} />
                    <Tooltip content={<ChartTip />} />
                    <Area dataKey="Price" stroke={G.green} fill="url(#ag)" strokeWidth={2} dot={false} connectNulls />
                    <ReferenceLine x={cd[cd.length - 1]?.date} stroke={G.gray3} strokeDasharray="4 3" />
                    {Object.entries(SC_COLORS).map(([k, c]) => (
                      <Line key={k} dataKey={k} stroke={c} strokeWidth={1.5} dot={false} strokeDasharray="5 3" connectNulls />
                    ))}
                  </ComposedChart>
                </ResponsiveContainer>
              </Card>

              <Card style={{ marginBottom: 10 }}>
                <SLabel>Moving Averages (MA20 · MA50)</SLabel>
                <div style={{ marginBottom: 8 }} />
                <ResponsiveContainer width="100%" height={150}>
                  <LineChart data={cd} margin={{ left: -14, right: 2 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={G.border} />
                    <XAxis dataKey="date" stroke={G.gray4} tick={{ fontSize: 8, fill: G.gray3 }} interval={Math.floor(cd.length / 5)} />
                    <YAxis stroke={G.gray4} tick={{ fontSize: 8, fill: G.gray3 }} tickFormatter={v => `$${v}`} domain={["auto", "auto"]} />
                    <Tooltip content={<ChartTip />} />
                    <Line dataKey="price" name="Price" stroke={G.green}  strokeWidth={2}   dot={false} />
                    <Line dataKey="ma20"  name="MA20"  stroke={G.yellow} strokeWidth={1.5} dot={false} strokeDasharray="4 2" />
                    <Line dataKey="ma50"  name="MA50"  stroke={G.blue}   strokeWidth={1.5} dot={false} strokeDasharray="4 2" />
                  </LineChart>
                </ResponsiveContainer>
              </Card>

              <Card>
                <SLabel>Volume</SLabel>
                <div style={{ marginBottom: 8 }} />
                <ResponsiveContainer width="100%" height={110}>
                  <BarChart data={cd.slice(-60)} margin={{ left: -14, right: 2 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={G.border} />
                    <XAxis dataKey="date" stroke={G.gray4} tick={{ fontSize: 8, fill: G.gray3 }} interval={14} />
                    <YAxis stroke={G.gray4} tick={{ fontSize: 8, fill: G.gray3 }} tickFormatter={v => (v / 1e6).toFixed(0) + "M"} />
                    <Tooltip content={<ChartTip />} />
                    <Bar dataKey="volume" name="Volume" fill={G.greenDim} radius={[2, 2, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </Card>
            </>
          )}
        </div>
      )}

      {/* ═══ PREDICT ═══ */}
      {tab === "predict" && (
        <div className="fade" style={{ padding: "12px 10px" }}>
          <div style={{ fontFamily: DISP, fontSize: 13, letterSpacing: 3, color: G.green, marginBottom: 14 }}>AI PREDICTIONS</div>
          <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 8, marginBottom: 12 }}>
            {Object.keys(TICKERS).map(t => (
              <Pill key={t} active={t === ticker} onClick={() => { setTicker(t); ensureHistory(t); }}>{t}</Pill>
            ))}
          </div>
          <Card style={{ marginBottom: 12, borderColor: G.green + "33" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <div style={{ fontFamily: DISP, fontSize: 18, fontWeight: 700, color: G.white }}>{ticker}</div>
                <div style={{ fontSize: 9, color: G.gray2 }}>{info.name}</div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div style={{ fontFamily: MONO, fontSize: 16, color: G.green }}>{cp ? `$${cp.toFixed(2)}` : <Spinner />}</div>
                <div style={{ fontSize: 10, color: up ? G.green : G.red }}>{up ? "▲ +" : "▼ "}{chgPct}%</div>
              </div>
            </div>
          </Card>
          <AIBlock title="⚡ Near-Term · 1–3 Months" content={aiShort} loading={ldShort} onRun={() => runAI("short")} btnLabel="Analyze" />
          <AIBlock title="🔭 Long-Term · 1–3 Years"  content={aiLong}  loading={ldLong}  onRun={() => runAI("long")}  btnLabel="Analyze" />
          <Card>
            <SLabel>12-Month Forecast Scenarios</SLabel>
            <div style={{ color: G.gray3, fontSize: 9, marginBottom: 10 }}>Forward projections · Monte Carlo simulation from real price</div>
            {scenarios ? (
              <ResponsiveContainer width="100%" height={190}>
                <LineChart data={scenarios.map(s => ({ ...s, date: s.date.slice(5) }))} margin={{ left: -14, right: 2 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={G.border} />
                  <XAxis dataKey="date" stroke={G.gray4} tick={{ fontSize: 8, fill: G.gray3 }} interval={30} />
                  <YAxis stroke={G.gray4} tick={{ fontSize: 8, fill: G.gray3 }} tickFormatter={v => `$${v.toFixed(0)}`} domain={["auto", "auto"]} />
                  <Tooltip content={<ChartTip />} />
                  {Object.entries(SC_COLORS).map(([k, c]) => (
                    <Line key={k} dataKey={k} stroke={c} strokeWidth={2} dot={false} />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div style={{ textAlign: "center", padding: "40px 0", color: G.gray3, fontSize: 11 }}>
                <Spinner /> Loading…
              </div>
            )}
            {scenarios && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 7, marginTop: 12 }}>
                {Object.entries(SC_COLORS).map(([k, c]) => {
                  const end = scenarios[scenarios.length - 1]?.[k];
                  const ret = end ? (((end - cp) / cp) * 100).toFixed(0) : "—";
                  return (
                    <div key={k} style={{ background: G.surface, border: `1px solid ${c}33`, borderRadius: 8, padding: "9px 11px" }}>
                      <SLabel color={c}>{k} Case</SLabel>
                      <SVal color={c} size={15}>{end ? `$${end.toFixed(0)}` : "—"}</SVal>
                      <div style={{ fontSize: 9, color: parseFloat(ret) >= 0 ? G.green : G.red, marginTop: 3 }}>
                        {parseFloat(ret) >= 0 ? "+" : ""}{ret}% est.
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* ═══ COMPARE ═══ */}
      {tab === "compare" && (
        <div className="fade" style={{ padding: "12px 10px" }}>
          <div style={{ fontFamily: DISP, fontSize: 13, letterSpacing: 3, color: G.green, marginBottom: 14 }}>COMPARE</div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
            {cmpList.map((t, i) => (
              <div key={t} style={{ display: "flex", alignItems: "center", gap: 4, background: CMP_COLORS[i % 5] + "18", border: `1px solid ${CMP_COLORS[i % 5]}44`, borderRadius: 20, padding: "4px 10px" }}>
                <span style={{ color: CMP_COLORS[i % 5], fontWeight: 700, fontSize: 11 }}>{t}</span>
                <button onClick={() => setCmpList(cmpList.filter(x => x !== t))}
                  style={{ background: "none", border: "none", color: G.gray3, cursor: "pointer", fontSize: 13, lineHeight: 1, padding: 0 }}>×</button>
              </div>
            ))}
          </div>
          <div style={{ display: "flex", gap: 7, marginBottom: 14 }}>
            <select value={cmpSel} onChange={e => setCmpSel(e.target.value)} style={selectStyle}>
              {Object.keys(TICKERS).map(t => <option key={t} value={t}>{t}</option>)}
            </select>
            <GreenBtn onClick={() => {
              if (!cmpList.includes(cmpSel) && cmpList.length < 5) {
                setCmpList([...cmpList, cmpSel]);
                ensureHistory(cmpSel);
              }
            }}>+ Add</GreenBtn>
          </div>
          <Card style={{ marginBottom: 12 }}>
            <SLabel>90-Day Normalized Return %</SLabel>
            <div style={{ marginBottom: 8 }} />
            {cmpList.some(t => histLoading[t]) ? (
              <div style={{ textAlign: "center", padding: "40px 0", color: G.gray3, fontSize: 11 }}>
                <Spinner /> Loading history…
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={210}>
                <LineChart data={cmpData} margin={{ left: -4, right: 2 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={G.border} />
                  <XAxis dataKey="date" stroke={G.gray4} tick={{ fontSize: 8, fill: G.gray3 }} interval={20} />
                  <YAxis stroke={G.gray4} tick={{ fontSize: 8, fill: G.gray3 }} tickFormatter={v => v.toFixed(1) + "%"} />
                  <Tooltip content={<ChartTip />} />
                  <ReferenceLine y={0} stroke={G.gray3} strokeDasharray="4 3" />
                  {cmpList.map((t, i) => (
                    <Line key={t} dataKey={t} stroke={CMP_COLORS[i % 5]} strokeWidth={2} dot={false} />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            )}
            <div style={{ display: "flex", gap: 10, marginTop: 8, flexWrap: "wrap" }}>
              {cmpList.map((t, i) => <span key={t} style={{ fontSize: 9, color: CMP_COLORS[i % 5] }}>■ {t}</span>)}
            </div>
          </Card>
          {cmpList.map((t, i) => {
            const meta = TICKERS[t]; if (!meta) return null;
            const q    = quotes[t];
            const h    = histories[t];
            const p    = q?.c;
            const dp   = q?.dp;
            const isU  = (q?.d ?? 0) >= 0;
            const ytdP = h?.[0]?.price || 1;
            const ytdPct = p ? (((p - ytdP) / ytdP) * 100).toFixed(1) : "—";
            return (
              <Card key={t} style={{ marginBottom: 8, borderLeftWidth: 3, borderLeftColor: CMP_COLORS[i % 5], borderColor: CMP_COLORS[i % 5] + "33" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <span style={{ fontFamily: DISP, fontSize: 16, fontWeight: 700, color: CMP_COLORS[i % 5] }}>{t}</span>
                    <div style={{ fontSize: 9, color: G.gray2, marginTop: 2 }}>{meta.name}</div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontSize: 14, color: G.white }}>{p ? `$${p.toFixed(2)}` : "—"}</div>
                    <div style={{ fontSize: 10, color: isU ? G.green : G.red }}>
                      {dp != null ? `${isU ? "▲" : "▼"}${Math.abs(dp).toFixed(2)}%` : "—"}
                    </div>
                  </div>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 6, marginTop: 10 }}>
                  {[
                    ["YTD",  ytdPct !== "—" ? ytdPct + "%" : "—", parseFloat(ytdPct) >= 0 ? G.green : G.red],
                    ["P/E",  meta.pe,        G.gray1],
                    ["Beta", meta.beta,       G.gray1],
                    ["Div",  meta.div + "%",  G.gray1],
                  ].map(([l, v, c]) => (
                    <div key={l}><SLabel>{l}</SLabel><SVal size={12} color={c}>{v}</SVal></div>
                  ))}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* ═══ PORTFOLIO ═══ */}
      {tab === "portfolio" && (
        <div className="fade" style={{ padding: "12px 10px" }}>
          <div style={{ fontFamily: DISP, fontSize: 13, letterSpacing: 3, color: G.green, marginBottom: 14 }}>PORTFOLIO</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 14 }}>
            {[
              ["Total Value", "$" + portVal.toLocaleString("en-US", { maximumFractionDigits: 0 }), G.green],
              ["Cost Basis",  "$" + portCost.toLocaleString("en-US", { maximumFractionDigits: 0 }), G.gray1],
              ["Unrealized P&L", (portGain >= 0 ? "+$" : "-$") + Math.abs(portGain).toLocaleString("en-US", { maximumFractionDigits: 0 }), portGain >= 0 ? G.green : G.red],
              ["Total Return", (portGain >= 0 ? "+" : "") + portPct + "%", portGain >= 0 ? G.green : G.red],
            ].map(([l, v, c]) => (
              <div key={l} style={{ background: G.surface, border: `1px solid ${G.border}`, borderRadius: 8, padding: "10px 12px" }}>
                <SLabel>{l}</SLabel><SVal color={c}>{v}</SVal>
              </div>
            ))}
          </div>
          <Card style={{ marginBottom: 12 }}>
            <SLabel>Allocation</SLabel>
            <div style={{ marginBottom: 8 }} />
            {portfolio.map((h, i) => {
              const p   = getPrice(h.ticker);
              const val = h.shares * p;
              const pct = portVal ? (val / portVal * 100).toFixed(1) : "0";
              const colors = [G.green, G.blue, G.yellow, G.red, "#e879f9"];
              const c = colors[i % 5];
              return (
                <div key={h.ticker} style={{ marginBottom: 9 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, marginBottom: 3 }}>
                    <span style={{ color: c, fontWeight: 700 }}>{h.ticker}</span>
                    <span style={{ color: G.gray2 }}>{pct}% · ${val.toLocaleString("en-US", { maximumFractionDigits: 0 })}</span>
                  </div>
                  <div style={{ background: G.surface, borderRadius: 4, height: 6, overflow: "hidden" }}>
                    <div style={{ width: pct + "%", height: "100%", background: c, borderRadius: 4 }} />
                  </div>
                </div>
              );
            })}
          </Card>
          <Card style={{ marginBottom: 12 }}>
            <SLabel>Holdings</SLabel>
            <div style={{ marginBottom: 4 }} />
            {portfolio.map(h => {
              const p    = getPrice(h.ticker);
              const val  = h.shares * p;
              const cost = h.shares * h.cost;
              const gain = val - cost;
              const pct  = cost ? ((gain / cost) * 100).toFixed(1) : "0.0";
              return (
                <div key={h.ticker} style={{ display: "flex", alignItems: "center", padding: "10px 0", borderTop: `1px solid ${G.border}` }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontFamily: DISP, fontSize: 14, fontWeight: 700, color: G.white }}>{h.ticker}</div>
                    <div style={{ fontSize: 10, color: G.gray3, marginTop: 2 }}>{h.shares} shares · avg ${h.cost}</div>
                  </div>
                  <div style={{ textAlign: "right", marginRight: 10 }}>
                    <div style={{ fontSize: 13, color: G.white }}>${val.toLocaleString("en-US", { maximumFractionDigits: 0 })}</div>
                    <div style={{ fontSize: 11, color: gain >= 0 ? G.green : G.red, marginTop: 2 }}>{gain >= 0 ? "+" : ""}{pct}%</div>
                  </div>
                  <button onClick={() => setPort(portfolio.filter(x => x.ticker !== h.ticker))}
                    style={{ background: "none", border: `1px solid ${G.border}`, color: G.red, cursor: "pointer", borderRadius: 6, width: 28, height: 28, fontSize: 14 }}>×</button>
                </div>
              );
            })}
            <Divider />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr auto", gap: 6 }}>
              <select value={newT.ticker} onChange={e => setNewT({ ...newT, ticker: e.target.value })} style={{ ...selectStyle, fontSize: 11 }}>
                {Object.keys(TICKERS).map(t => <option key={t} value={t}>{t}</option>)}
              </select>
              <input type="number" placeholder="Qty"   value={newT.shares} onChange={e => setNewT({ ...newT, shares: e.target.value })} style={{ ...inputStyle, fontSize: 12, padding: "8px" }} />
              <input type="number" placeholder="$Cost" value={newT.cost}   onChange={e => setNewT({ ...newT, cost:   e.target.value })} style={{ ...inputStyle, fontSize: 12, padding: "8px" }} />
              <button onClick={addHolding}
                style={{ background: G.green, color: G.bg, border: "none", borderRadius: 7, fontFamily: MONO, fontSize: 18, fontWeight: 700, cursor: "pointer", width: 36 }}>+</button>
            </div>
          </Card>
          <AIBlock title="AI Portfolio Review" content={portAI} loading={ldPort} onRun={runPortAI} btnLabel="Review" />
        </div>
      )}

      {/* ═══ CALC ═══ */}
      {tab === "calc" && (
        <div className="fade" style={{ padding: "12px 10px" }}>
          <div style={{ fontFamily: DISP, fontSize: 13, letterSpacing: 3, color: G.green, marginBottom: 14 }}>CALCULATOR</div>
          <Card style={{ marginBottom: 14 }}>
            <SLabel>Growth Scenario Modeler</SLabel>
            <div style={{ marginBottom: 14 }} />
            <SLabel>Initial Investment ($)</SLabel>
            <input type="number" value={investAmt} onChange={e => setInvestAmt(e.target.value)} style={{ ...inputStyle, marginBottom: 14 }} />
            <SLabel>Horizon (Years)</SLabel>
            <input type="number" value={investYrs} onChange={e => setInvestYrs(e.target.value)} style={{ ...inputStyle, marginBottom: 14 }} />
            <GreenBtn onClick={runCalc} full>CALCULATE SCENARIOS</GreenBtn>
          </Card>
          {calcRes && (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 14 }}>
                {calcRes.sc.map(sc => {
                  const fin = calcRes.data[calcRes.data.length - 1][sc.l];
                  const g   = fin - parseFloat(investAmt);
                  return (
                    <div key={sc.l} style={{ background: G.surface, border: `1px solid ${sc.c}44`, borderRadius: 8, padding: "10px 12px" }}>
                      <SLabel color={sc.c}>{sc.l}</SLabel>
                      <SVal color={sc.c}>${fin.toLocaleString("en-US", { maximumFractionDigits: 0 })}</SVal>
                      <div style={{ fontSize: 10, color: g >= 0 ? G.green : G.red, marginTop: 3 }}>
                        {g >= 0 ? "+" : ""}{((g / parseFloat(investAmt)) * 100).toFixed(0)}% total
                      </div>
                    </div>
                  );
                })}
              </div>
              <Card style={{ marginBottom: 14 }}>
                <SLabel>Projected Growth</SLabel>
                <div style={{ marginBottom: 8 }} />
                <ResponsiveContainer width="100%" height={190}>
                  <LineChart data={calcRes.data} margin={{ left: -4, right: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={G.border} />
                    <XAxis dataKey="yr" stroke={G.gray4} tick={{ fontSize: 9, fill: G.gray3 }} />
                    <YAxis stroke={G.gray4} tick={{ fontSize: 9, fill: G.gray3 }} tickFormatter={v => "$" + (v >= 1000 ? (v / 1000).toFixed(0) + "k" : v)} />
                    <Tooltip content={<ChartTip />} />
                    {calcRes.sc.map(sc => <Line key={sc.l} dataKey={sc.l} stroke={sc.c} strokeWidth={2} dot={false} />)}
                  </LineChart>
                </ResponsiveContainer>
              </Card>
            </>
          )}
          <Card style={{ marginBottom: 14 }}>
            <SLabel>Rule of 72</SLabel>
            <div style={{ marginBottom: 8 }} />
            {[6, 8, 10, 12, 15, 20].map(r => (
              <div key={r} style={{ display: "flex", justifyContent: "space-between", padding: "7px 0", borderBottom: `1px solid ${G.border}`, fontSize: 12 }}>
                <span style={{ color: G.gray2 }}>At {r}% annual</span>
                <span style={{ color: G.green }}>doubles in ~{(72 / r).toFixed(1)}y</span>
              </div>
            ))}
          </Card>
          <Card>
            <SLabel>Historical Benchmarks (CAGR)</SLabel>
            <div style={{ marginBottom: 8 }} />
            {[
              ["S&P 500 (50yr avg)", "~10.7%"],
              ["NASDAQ (30yr avg)",  "~13.2%"],
              ["Gold (20yr avg)",    "~7.9%"],
              ["US Bonds 10yr",      "~3.4%"],
              ["REITs avg",          "~9.5%"],
              ["Bitcoin 5yr",        "~62%"],
            ].map(([l, v]) => (
              <div key={l} style={{ display: "flex", justifyContent: "space-between", padding: "7px 0", borderBottom: `1px solid ${G.border}`, fontSize: 12 }}>
                <span style={{ color: G.gray2 }}>{l}</span>
                <span style={{ color: G.greenBri, fontWeight: 700 }}>{v}</span>
              </div>
            ))}
          </Card>
        </div>
      )}

      {/* BOTTOM NAV */}
      <div style={{ position: "fixed", bottom: 0, left: "50%", transform: "translateX(-50%)", width: "100%", maxWidth: 480, background: G.surface, borderTop: `1px solid ${G.border}`, display: "flex", zIndex: 100 }}>
        {NAV.map(n => (
          <button key={n.id} onClick={() => setTab(n.id)} style={{
            flex: 1, background: "none", border: "none", cursor: "pointer",
            padding: "9px 0", display: "flex", flexDirection: "column", alignItems: "center", gap: 3,
            borderTop: `2px solid ${tab === n.id ? G.green : "transparent"}`,
          }}>
            <span style={{ fontSize: 15, color: tab === n.id ? G.green : G.gray3 }}>{n.icon}</span>
            <span style={{ fontFamily: MONO, fontSize: 8, color: tab === n.id ? G.green : G.gray3, letterSpacing: 1, textTransform: "uppercase" }}>{n.label}</span>
          </button>
        ))}
      </div>

      <div style={{ padding: "6px 12px 4px", fontSize: 9, color: G.gray4, letterSpacing: 1, textAlign: "center" }}>
        LIVE DATA VIA FINNHUB · NOT FINANCIAL ADVICE
      </div>
    </div>
  );
}
