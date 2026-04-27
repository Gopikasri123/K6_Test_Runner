import { useState, useEffect, useRef } from "react";
import config from "./config";

const API = config.API_URL;

export default function App() {
    const [scripts, setScripts] = useState([]);
    const [selected, setSelected] = useState("");
    const [vus, setVus] = useState(1);
    const [duration, setDuration] = useState("10s");
    const [logs, setLogs] = useState([]);
    const [running, setRunning] = useState(false);
    const [reports, setReports] = useState([]);
    const [activeReport, setActiveReport] = useState(null);
    const [activeTab, setActiveTab] = useState("runner");
    const logRef = useRef(null);

    useEffect(() => {
        fetch(`${API}/scripts`)
            .then(r => r.json())
            .then(data => { setScripts(data); setSelected(data[0] || ""); });
        fetchReports();
    }, []);

    useEffect(() => {
        logRef.current?.scrollTo(0, logRef.current.scrollHeight);
    }, [logs]);

    const fetchReports = () => {
        fetch(`${API}/reports`)
            .then(r => r.json())
            .then(setReports);
    };

    const runTest = () => {
        setLogs([]);
        setRunning(true);
        const url = `${API}/run?script=${selected}&vus=${vus}&duration=${duration}`;
        const es = new EventSource(url);
        es.onmessage = (e) => {
            const { type, data } = JSON.parse(e.data);
            setLogs(prev => [...prev, { type, data }]);
            if (type === "done") { es.close(); setRunning(false); fetchReports(); }
        };
        es.onerror = () => { es.close(); setRunning(false); };
    };

    return (
        <div style={styles.page}>

            {/* HEADER */}
            <div style={styles.header}>
                <div style={styles.headerLeft}>
                    <span style={styles.logo}>⚡</span>
                    <h1 style={styles.title}>K6 Test Runner</h1>
                </div>
                <div style={styles.tabs}>
                    <button style={activeTab === "runner" ? styles.tabActive : styles.tab}
                        onClick={() => setActiveTab("runner")}>
                        🚀 Runner
                    </button>
                    <button style={activeTab === "reports" ? styles.tabActive : styles.tab}
                        onClick={() => { setActiveTab("reports"); setActiveReport(null); fetchReports(); }}>
                        📊 Reports {reports.length > 0 && <span style={styles.badge}>{reports.length}</span>}
                    </button>
                </div>
            </div>

            {/* RUNNER TAB */}
            {activeTab === "runner" && (
                <div style={styles.runnerContent}>

                    <div style={styles.card}>
                        <div style={styles.cardHeader}>⚙️ Test Configuration</div>

                        <div style={styles.formGroup}>
                            <label style={styles.label}>Script File</label>
                            <select style={styles.select} value={selected}
                                onChange={e => setSelected(e.target.value)}>
                                {scripts.map(s => <option key={s}>{s}</option>)}
                            </select>
                        </div>

                        <div style={styles.row}>
                            <div style={styles.field}>
                                <label style={styles.label}>👥 Virtual Users (VUs)</label>
                                <input style={styles.input} type="number" min={1} value={vus}
                                    onChange={e => setVus(e.target.value)} />
                            </div>
                            <div style={styles.field}>
                                <label style={styles.label}>⏱ Duration</label>
                                <input style={styles.input} type="text" placeholder="e.g. 30s, 2m"
                                    value={duration} onChange={e => setDuration(e.target.value)} />
                            </div>
                        </div>

                        <button style={running ? styles.btnRunning : styles.btnRun}
                            onClick={runTest} disabled={running || !selected}>
                            {running ? "⏳  Running test..." : "▶  Run Test"}
                        </button>
                    </div>

                    <div style={styles.terminalWrapper}>
                        <div style={styles.terminalHeader}>

                            <span style={styles.terminalTitle}>Terminal Output</span>
                        </div>
                        <div style={styles.terminal} ref={logRef}>
                            {logs.length === 0
                                ? <span style={styles.placeholder}>Output will appear here once the test runs...</span>
                                : logs.map((l, i) => (
                                    <div key={i} style={{
                                        color: l.type === "done" ? "#34d399"
                                            : l.data?.includes("error") || l.data?.includes("❌") ? "#f87171"
                                                : "#cbd5e1",
                                        marginBottom: 2,
                                    }}>
                                        {l.data}
                                    </div>
                                ))
                            }
                        </div>
                    </div>

                    {logs.some(l => l.type === "done") && reports.length > 0 && (
                        <button style={styles.viewReportBtn} onClick={() => {
                            setActiveReport(reports[0]);
                            setActiveTab("reports");
                        }}>
                            📊 View Latest Report
                        </button>
                    )}

                </div>
            )}

            {/* REPORTS TAB */}
            {activeTab === "reports" && (
                <div style={styles.reportsPage}>
                    <div style={styles.reportsList}>
                        <div style={styles.reportsHeader}>📁 Test Reports</div>
                        {reports.length === 0
                            ? <p style={styles.noReportsText}>No reports yet.<br />Run a test first.</p>
                            : reports.map(r => (
                                <div key={r}
                                    style={activeReport === r ? styles.reportItemActive : styles.reportItem}
                                    onClick={() => setActiveReport(r)}>
                                    <span style={styles.reportIcon}>📄</span>
                                    <span style={activeReport === r ? styles.reportNameActive : styles.reportName}>
                                        {r.replace(".html", "").replace(/_/g, " ")}
                                    </span>
                                </div>
                            ))
                        }
                    </div>

                    <div style={styles.reportViewer}>
                        {activeReport
                            ? <iframe
                                src={`${API}/reports/${activeReport}`}
                                style={styles.iframe}
                                title="k6 Report"
                            />
                            : <div style={styles.noReport}>
                                <div style={styles.noReportIcon}>📊</div>
                                <div style={styles.noReportText}>Select a report from the left to view it</div>
                            </div>
                        }
                    </div>
                </div>
            )}

        </div>
    );
}

const styles = {
    // ── Page shell ──────────────────────────────────
    page: {
        position: "fixed",
        top: 0, left: 0, right: 0, bottom: 0,
        fontFamily: "'Segoe UI', system-ui, sans-serif",
        background: "#f0f4f8",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        boxSizing: "border-box",
    },

    // ── Header ──────────────────────────────────────
    header: {
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        padding: "10px 24px",
        background: "linear-gradient(135deg, #1e293b 0%, #334155 100%)",
        boxShadow: "0 2px 8px rgba(0,0,0,0.2)",
        flexShrink: 0,
        width: "100%",
        boxSizing: "border-box",
    },
    headerLeft: { display: "flex", alignItems: "center", gap: 10 },
    logo: { fontSize: 22 },
    title: { color: "#f1f5f9", fontSize: 18, fontWeight: 700, margin: 0 },
    tabs: { display: "flex", gap: 8 },
    tab: {
        padding: "7px 16px",
        background: "rgba(255,255,255,0.08)",
        color: "#94a3b8",
        border: "1px solid rgba(255,255,255,0.12)",
        borderRadius: 8, cursor: "pointer",
        fontSize: 13, fontWeight: 500,
    },
    tabActive: {
        padding: "7px 16px",
        background: "#6366f1",
        color: "#fff",
        border: "1px solid #6366f1",
        borderRadius: 8, cursor: "pointer",
        fontSize: 13, fontWeight: 600,
        boxShadow: "0 2px 8px rgba(99,102,241,0.4)",
    },
    badge: {
        background: "#f59e0b", color: "#fff",
        borderRadius: 8, padding: "1px 6px",
        fontSize: 10, marginLeft: 4, fontWeight: 700,
    },

    // ── Runner tab ───────────────────────────────────
    runnerContent: {
        flex: 1,
        display: "flex",
        flexDirection: "column",
        overflowY: "auto",
        overflowX: "hidden",
        padding: "16px 24px",
        minHeight: 0,
        boxSizing: "border-box",
        width: "100%",
    },
    card: {
        background: "#fff",
        borderRadius: 12,
        padding: "16px 20px",
        marginBottom: 14,
        boxShadow: "0 1px 8px rgba(0,0,0,0.07)",
        border: "1px solid #e2e8f0",
        boxSizing: "border-box",
        width: "100%",
        flexShrink: 0,
    },
    cardHeader: {
        fontSize: 13, fontWeight: 700, color: "#334155",
        marginBottom: 14, paddingBottom: 10,
        borderBottom: "1px solid #f1f5f9",
    },
    formGroup: { marginBottom: 12 },
    label: {
        display: "block", color: "#64748b",
        fontSize: 12, fontWeight: 600, marginBottom: 6,
    },
    select: {
        width: "100%", padding: "9px 12px",
        background: "#f8fafc", color: "#1e293b",
        border: "1.5px solid #e2e8f0", borderRadius: 8,
        fontSize: 13, outline: "none", cursor: "pointer",
        boxSizing: "border-box",
    },
    input: {
        width: "100%", padding: "9px 12px",
        background: "#f8fafc", color: "#1e293b",
        border: "1.5px solid #e2e8f0", borderRadius: 8,
        fontSize: 13, outline: "none",
        boxSizing: "border-box",
    },
    row: {
        display: "flex", gap: 12,
        marginBottom: 14,
        boxSizing: "border-box",
        width: "100%",
    },
    field: { flex: 1, minWidth: 0 },
    btnRun: {
        width: "100%", padding: "11px",
        background: "linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)",
        color: "#fff", border: "none", borderRadius: 8,
        fontSize: 14, fontWeight: 700, cursor: "pointer",
        boxShadow: "0 3px 10px rgba(99,102,241,0.35)",
        boxSizing: "border-box",
    },
    btnRunning: {
        width: "100%", padding: "11px",
        background: "#94a3b8", color: "#fff",
        border: "none", borderRadius: 8,
        fontSize: 14, fontWeight: 700,
        cursor: "not-allowed",
        boxSizing: "border-box",
    },

    // ── Terminal ─────────────────────────────────────
    terminalWrapper: {
        flex: 1,
        minHeight: 0,
        background: "#1a1f2e",
        borderRadius: 12,
        overflow: "hidden",
        marginBottom: 14,
        boxShadow: "0 3px 14px rgba(0,0,0,0.15)",
        boxSizing: "border-box",
        width: "100%",
        display: "flex",
        flexDirection: "column",
    },
    terminalHeader: {
        background: "#252b3b",
        padding: "8px 14px",
        display: "flex",
        alignItems: "center",
        gap: 5,
        flexShrink: 0,
    },
    dot1: { width: 10, height: 10, borderRadius: "50%", background: "#ff5f57", flexShrink: 0 },
    dot2: { width: 10, height: 10, borderRadius: "50%", background: "#febc2e", flexShrink: 0 },
    dot3: { width: 10, height: 10, borderRadius: "50%", background: "#28c840", flexShrink: 0 },
    terminalTitle: { color: "#64748b", fontSize: 11, marginLeft: 6 },
    terminal: {
        flex: 1,
        minHeight: 0,
        padding: "12px 16px",
        overflowY: "auto",
        overflowX: "hidden",
        whiteSpace: "pre-wrap",
        wordBreak: "break-word",
        fontSize: 12,
        lineHeight: 1.6,
        color: "#cbd5e1",
        boxSizing: "border-box",
    },
    placeholder: { color: "#475569", fontStyle: "italic" },
    viewReportBtn: {
        flexShrink: 0,
        display: "block", width: "100%", padding: "11px",
        background: "linear-gradient(135deg, #059669 0%, #10b981 100%)",
        color: "#fff", border: "none", borderRadius: 8,
        fontSize: 13, fontWeight: 700, cursor: "pointer",
        boxShadow: "0 3px 10px rgba(5,150,105,0.3)",
        boxSizing: "border-box",
        marginBottom: 4,
    },

    // ── Reports tab ──────────────────────────────────
    reportsPage: {
        display: "flex",
        flex: 1,
        overflow: "hidden",
        minHeight: 0,
        width: "100%",
    },
    reportsList: {
        width: 260,
        flexShrink: 0,
        background: "#fff",
        padding: 14,
        overflowY: "auto",
        minHeight: 0,
        borderRight: "1px solid #e2e8f0",
        boxSizing: "border-box",
    },
    reportsHeader: {
        fontSize: 13, fontWeight: 700, color: "#334155",
        marginBottom: 12, paddingBottom: 10,
        borderBottom: "1px solid #f1f5f9",
    },
    noReportsText: { color: "#94a3b8", fontSize: 12, lineHeight: 1.6 },
    reportItem: {
        display: "flex", alignItems: "flex-start", gap: 7,
        padding: "9px 10px", borderRadius: 8,
        cursor: "pointer", marginBottom: 6,
        background: "#f8fafc", border: "1px solid #e2e8f0",
        boxSizing: "border-box",
    },
    reportItemActive: {
        display: "flex", alignItems: "flex-start", gap: 7,
        padding: "9px 10px", borderRadius: 8,
        cursor: "pointer", marginBottom: 6,
        background: "#6366f1", border: "1px solid #6366f1",
        boxSizing: "border-box",
    },
    reportIcon: { fontSize: 13, flexShrink: 0, marginTop: 1 },
    reportName: { fontSize: 11, color: "#64748b", wordBreak: "break-word", lineHeight: 1.5 },
    reportNameActive: { fontSize: 11, color: "#fff", wordBreak: "break-word", lineHeight: 1.5 },
    reportViewer: {
        flex: 1,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        minHeight: 0,
    },
    iframe: {
        flex: 1,
        width: "100%",
        height: "100%",
        border: "none",
        display: "block",
        minHeight: 0,
    },
    noReport: {
        display: "flex", flexDirection: "column",
        alignItems: "center", justifyContent: "center",
        height: "100%", gap: 12, background: "#f0f4f8",
    },
    noReportIcon: { fontSize: 44, opacity: 0.2 },
    noReportText: { color: "#94a3b8", fontSize: 14 },
};