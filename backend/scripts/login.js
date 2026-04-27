/**
 * ============================================================
 *  k6 Performance Test — Login Flow
 *  Target: https://demowebshop.tricentis.com
 *  Run:    k6 run Claude-login.js
 *  Report: reports/login_report_YYYYMMDD_HHMMSS.html
 * ============================================================
 *
 * Flow (5 steps per VU iteration):
 *   1. Homepage
 *   2. Load Login Page
 *   3. Register unique user (avoids credential collisions across VUs)
 *   4. Submit Login + verify session
 *   5. Logout
 * ============================================================
 */

import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Rate, Trend, Counter } from 'k6/metrics';
import { randomString } from 'https://jslib.k6.io/k6-utils/1.2.0/index.js';

// ─── Journey-level Metrics ────────────────────────────────────────────────────
const loginSuccessRate = new Rate('login_success_rate');
const loginDuration = new Trend('login_duration_ms', true);
const loginErrors = new Counter('login_errors');
const registrationErrors = new Counter('registration_errors');
const logoutErrors = new Counter('logout_errors');

// ─── Button Click Metrics (one set per interactive button) ────────────────────
// Register button
const btnRegisterDuration = new Trend('btn_register_click_ms', true);
const btnRegisterRate = new Rate('btn_register_click_success');
const btnRegisterErrors = new Counter('btn_register_click_errors');

// Login button
const btnLoginDuration = new Trend('btn_login_click_ms', true);
const btnLoginRate = new Rate('btn_login_click_success');
const btnLoginErrors = new Counter('btn_login_click_errors');

// Logout link
const btnLogoutDuration = new Trend('btn_logout_click_ms', true);
const btnLogoutRate = new Rate('btn_logout_click_success');
const btnLogoutErrors = new Counter('btn_logout_click_errors');

// ─── Load Profile ─────────────────────────────────────────────────────────────
export const options = {
    stages: [
        { duration: '30s', target: 5 },  // Ramp-up
        { duration: '1m', target: 10 },  // Steady state
        { duration: '30s', target: 20 },  // Spike
        { duration: '1m', target: 10 },  // Recovery
        { duration: '30s', target: 0 },  // Ramp-down
    ],
    thresholds: {
        http_req_duration: ['p(95)<4000', 'p(99)<8000'],
        http_req_failed: ['rate<0.05'],
        login_success_rate: ['rate>0.90'],
        login_duration_ms: ['p(95)<4000'],
        'group_duration{group:::3. Submit Login}': ['p(95)<3000'],
        // Per-button click thresholds
        btn_register_click_ms: ['p(95)<5000'],
        btn_login_click_ms: ['p(95)<3000'],
        btn_logout_click_ms: ['p(95)<2000'],
        btn_register_click_success: ['rate>0.90'],
        btn_login_click_success: ['rate>0.90'],
        btn_logout_click_success: ['rate>0.95'],
    },
};

// ─── Constants ────────────────────────────────────────────────────────────────
const BASE_URL = 'https://demowebshop.tricentis.com';
const FORM_HEADERS = { 'Content-Type': 'application/x-www-form-urlencoded' };

// ─── Helpers ──────────────────────────────────────────────────────────────────
function extractToken(body) {
    const m = body.match(/name="__RequestVerificationToken"[^>]+value="([^"]+)"/);
    return m ? m[1] : '';
}

function randomBetween(min, max) {
    return Math.random() * (max - min) + min;
}

// ─── Setup ────────────────────────────────────────────────────────────────────
export function setup() {
    const res = http.get(`${BASE_URL}/`);
    if (res.status !== 200) {
        throw new Error(`[setup] Site unreachable — HTTP ${res.status}. Aborting.`);
    }
    console.log('[setup] Site reachable. Starting login performance test...');
    return {};
}

// ─── Main Scenario ────────────────────────────────────────────────────────────
export default function () {
    const email = `login_vu${__VU}_i${__ITER}_${randomString(5)}@loadtest.dev`;
    const password = 'Login@Test123';

    const iterStart = Date.now();
    let loginSuccess = false;

    // ── Step 1: Homepage ────────────────────────────────────────────────────────
    group('1. Homepage', () => {
        const res = http.get(`${BASE_URL}/`);
        check(res, {
            'homepage → 200': (r) => r.status === 200,
            'homepage has product grid': (r) => r.body.includes('product-item'),
            'homepage loads < 3s': (r) => r.timings.duration < 3000,
        });
        sleep(randomBetween(0.5, 1));
    });

    // ── Step 2: Register unique test user ───────────────────────────────────────
    let registered = false;
    group('2. Register', () => {
        const regPage = http.get(`${BASE_URL}/register`);
        if (!check(regPage, { 'register page → 200': (r) => r.status === 200 })) {
            registrationErrors.add(1);
            return;
        }

        const token = extractToken(regPage.body);
        const regRes = http.post(
            `${BASE_URL}/register`,
            {
                Gender: 'M',
                FirstName: 'Load',
                LastName: 'Tester',
                Email: email,
                Password: password,
                ConfirmPassword: password,
                '__RequestVerificationToken': token,
            },
            { headers: FORM_HEADERS }
        );

        registered = check(regRes, {
            'register → 200': (r) => r.status === 200,
            'no validation errors': (r) => !r.body.includes('field-validation-error'),
            'registration success': (r) => !r.body.includes('message-error'),
            'register < 5s': (r) => r.timings.duration < 5000,
        });

        // Button click metrics — Register button POST response
        btnRegisterDuration.add(regRes.timings.duration);
        btnRegisterRate.add(registered);
        if (!registered) { btnRegisterErrors.add(1); registrationErrors.add(1); }
        sleep(randomBetween(0.5, 1));
    });

    if (!registered) return;

    // ── Step 3: Load Login Page ─────────────────────────────────────────────────
    let loginToken = '';
    group('3. Load Login Page', () => {
        const res = http.get(`${BASE_URL}/login`);
        check(res, {
            'login page → 200': (r) => r.status === 200,
            'login form present': (r) => r.body.includes('login-block'),
            'login page < 3s': (r) => r.timings.duration < 3000,
        });
        loginToken = extractToken(res.body);
        sleep(randomBetween(0.5, 1.5));
    });

    // ── Step 4: Submit Login ────────────────────────────────────────────────────
    group('4. Submit Login', () => {
        const loginRes = http.post(
            `${BASE_URL}/login`,
            {
                Email: email,
                Password: password,
                RememberMe: 'false',
                '__RequestVerificationToken': loginToken,
            },
            { headers: FORM_HEADERS }
        );

        loginSuccess = check(loginRes, {
            'login → 200': (r) => r.status === 200,
            'no login error block': (r) => !r.body.includes('message-error'),
            'session established': (r) =>
                r.body.includes('ico-account') || r.body.includes('account') ||
                !r.body.includes('login-block'),
            'login < 3s': (r) => r.timings.duration < 3000,
        });

        // Button click metrics — Login button POST response
        btnLoginDuration.add(loginRes.timings.duration);
        btnLoginRate.add(loginSuccess);
        if (!loginSuccess) { btnLoginErrors.add(1); loginErrors.add(1); }
        loginDuration.add(Date.now() - iterStart);
        sleep(randomBetween(1, 2));
    });

    loginSuccessRate.add(loginSuccess);

    if (!loginSuccess) return;

    // ── Step 5: Verify Session via Account Info Page ────────────────────────────
    group('5. Account Info', () => {
        const res = http.get(`${BASE_URL}/customer/info`);
        check(res, {
            'account info → 200': (r) => r.status === 200,
            'account content loads': (r) =>
                r.body.includes('customer-info') || r.body.includes('account-page'),
            'account page < 3s': (r) => r.timings.duration < 3000,
        });
        sleep(randomBetween(0.5, 1));
    });

    // ── Step 6: Logout ──────────────────────────────────────────────────────────
    group('6. Logout', () => {
        const res = http.get(`${BASE_URL}/logout`);
        const ok = check(res, {
            'logout → 200': (r) => r.status === 200,
            'back on homepage': (r) =>
                r.body.includes('product-item') || r.url.endsWith('/'),
            'logout < 2s': (r) => r.timings.duration < 2000,
        });
        // Button click metrics — Logout link response
        btnLogoutDuration.add(res.timings.duration);
        btnLogoutRate.add(ok);
        if (!ok) { btnLogoutErrors.add(1); logoutErrors.add(1); }
        sleep(1);
    });
}

// ─── Inline HTML Report Builder (no external dependencies) ───────────────────
function buildHtmlReport(data) {
    const metrics = data.metrics || {};
    const pad = (n) => String(n).padStart(2, '0');
    const now = new Date();
    const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} `
        + `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;

    const fmtMs = (v) => (v != null && !isNaN(v)) ? `${Number(v).toFixed(1)} ms` : '—';
    const fmtPct = (v) => (v != null && !isNaN(v)) ? `${(Number(v) * 100).toFixed(2)}%` : '—';
    const fmtNum = (v, d = 2) => (v != null && !isNaN(v)) ? Number(v).toFixed(d) : '—';
    const mval = (name, key) => { const m = metrics[name]; return m && m.values ? m.values[key] : null; };

    // Collect threshold results
    const thresholdRows = [];
    for (const [name, m] of Object.entries(metrics)) {
        if (m.thresholds) {
            for (const [cond, result] of Object.entries(m.thresholds)) {
                thresholdRows.push({ metric: name, cond, ok: result.ok });
            }
        }
    }
    const allPassed = thresholdRows.every(t => t.ok);
    const statusLabel = allPassed ? 'PASSED' : 'FAILED';
    const statusColor = allPassed ? '#16a34a' : '#dc2626';

    const httpReqs = metrics['http_reqs'];
    const iterations = metrics['iterations'];
    const vusMax = metrics['vus_max'];
    const dataSent = metrics['data_sent'];
    const dataRecv = metrics['data_received'];
    const checks = metrics['checks'];
    const passed = checks ? checks.values.passes : 0;
    const failed = checks ? checks.values.fails : 0;
    const total = passed + failed;
    const checkPct = total > 0 ? ((passed / total) * 100).toFixed(1) : '0';

    const lsr = metrics['login_success_rate'];
    const ldur = metrics['login_duration_ms'];
    const lerr = metrics['login_errors'];
    const rerr = metrics['registration_errors'];
    const oerr = metrics['logout_errors'];

    // Button click metrics
    const brd = metrics['btn_register_click_ms'];
    const bld = metrics['btn_login_click_ms'];
    const bod = metrics['btn_logout_click_ms'];
    const brr = metrics['btn_register_click_success'];
    const blr = metrics['btn_login_click_success'];
    const bor = metrics['btn_logout_click_success'];
    const bre = metrics['btn_register_click_errors'];
    const ble = metrics['btn_login_click_errors'];
    const boe = metrics['btn_logout_click_errors'];

    const thTbody = thresholdRows.map(t =>
        `<tr><td>${t.metric}</td><td><code>${t.cond}</code></td>
     <td class="${t.ok ? 'pass' : 'fail'}">${t.ok ? '✓ PASS' : '✗ FAIL'}</td></tr>`
    ).join('') || '<tr><td colspan="3" style="color:#94a3b8">No thresholds defined</td></tr>';

    const errbg = (n) => (n && n.values.count > 0) ? 'fail' : 'pass';

    return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">
<title>k6 Login Performance Report</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#f1f5f9;color:#1e293b}
.hdr{background:#1e293b;color:#fff;padding:22px 32px;display:flex;align-items:center;justify-content:space-between}
.hdr h1{font-size:1.4rem;font-weight:700}.hdr .sub{font-size:.82rem;color:#94a3b8;margin-top:4px}
.badge{padding:6px 20px;border-radius:20px;font-weight:700;color:#fff;background:${statusColor};font-size:.95rem}
.wrap{max-width:1080px;margin:28px auto;padding:0 16px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:14px;margin-bottom:24px}
.card{background:#fff;border-radius:8px;padding:18px 20px;box-shadow:0 1px 3px rgba(0,0,0,.08)}
.card .lbl{font-size:.72rem;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:#64748b;margin-bottom:5px}
.card .val{font-size:1.5rem;font-weight:700;color:#0f172a}.card .unit{font-size:.75rem;color:#94a3b8}
.sec{background:#fff;border-radius:8px;box-shadow:0 1px 3px rgba(0,0,0,.08);margin-bottom:22px;overflow:hidden}
.sec-ttl{background:#f8fafc;border-bottom:1px solid #e2e8f0;padding:12px 22px;font-size:.9rem;font-weight:700;color:#334155}
table{width:100%;border-collapse:collapse}
th{background:#f8fafc;color:#64748b;font-size:.73rem;text-transform:uppercase;letter-spacing:.04em;padding:9px 15px;text-align:left;border-bottom:1px solid #e2e8f0}
td{padding:10px 15px;font-size:.85rem;border-bottom:1px solid #f1f5f9;color:#334155}
tr:last-child td{border-bottom:none}tr:hover td{background:#fafafa}
.pass{color:#16a34a;font-weight:600}.fail{color:#dc2626;font-weight:600}.warn{color:#d97706;font-weight:600}
code{background:#f1f5f9;padding:2px 5px;border-radius:3px;font-size:.8rem;font-family:monospace}
.foot{text-align:center;color:#94a3b8;font-size:.78rem;padding:20px 0}
</style></head><body>
<div class="hdr">
  <div><h1>k6 Login Performance Report</h1>
  <div class="sub">Target: https://demowebshop.tricentis.com &nbsp;|&nbsp; ${date}</div></div>
  <div class="badge">${statusLabel}</div>
</div>
<div class="wrap">

<div class="grid">
  <div class="card"><div class="lbl">Total Requests</div><div class="val">${httpReqs ? Math.round(httpReqs.values.count) : '—'}</div></div>
  <div class="card"><div class="lbl">Req Rate</div><div class="val">${httpReqs ? fmtNum(httpReqs.values.rate) : '—'}</div><div class="unit">req/s</div></div>
  <div class="card"><div class="lbl">Avg Duration</div><div class="val">${fmtNum(mval('http_req_duration', 'avg'), 0)}</div><div class="unit">ms</div></div>
  <div class="card"><div class="lbl">p95 Duration</div><div class="val">${fmtNum(mval('http_req_duration', 'p(95)'), 0)}</div><div class="unit">ms</div></div>
  <div class="card"><div class="lbl">Login Success</div><div class="val">${fmtPct(lsr ? lsr.values.rate : null)}</div></div>
  <div class="card"><div class="lbl">Checks Passed</div><div class="val">${checkPct}%</div><div class="unit">${passed} / ${total}</div></div>
  <div class="card"><div class="lbl">Peak VUs</div><div class="val">${vusMax ? Math.round(vusMax.values.max) : '—'}</div></div>
  <div class="card"><div class="lbl">Iterations</div><div class="val">${iterations ? Math.round(iterations.values.count) : '—'}</div></div>
</div>

<div class="sec"><div class="sec-ttl">Threshold Results</div>
<table><thead><tr><th>Metric</th><th>Condition</th><th>Status</th></tr></thead>
<tbody>${thTbody}</tbody></table></div>

<div class="sec"><div class="sec-ttl">HTTP Request Metrics</div>
<table><thead><tr><th>Metric</th><th>Min</th><th>Avg</th><th>Median</th><th>p90</th><th>p95</th><th>p99</th><th>Max</th></tr></thead>
<tbody>
<tr><td>http_req_duration</td>
  <td>${fmtMs(mval('http_req_duration', 'min'))}</td><td>${fmtMs(mval('http_req_duration', 'avg'))}</td>
  <td>${fmtMs(mval('http_req_duration', 'med'))}</td><td>${fmtMs(mval('http_req_duration', 'p(90)'))}</td>
  <td>${fmtMs(mval('http_req_duration', 'p(95)'))}</td><td>${fmtMs(mval('http_req_duration', 'p(99)'))}</td>
  <td>${fmtMs(mval('http_req_duration', 'max'))}</td></tr>
<tr><td>http_req_waiting (TTFB)</td>
  <td>${fmtMs(mval('http_req_waiting', 'min'))}</td><td>${fmtMs(mval('http_req_waiting', 'avg'))}</td>
  <td>${fmtMs(mval('http_req_waiting', 'med'))}</td><td>${fmtMs(mval('http_req_waiting', 'p(90)'))}</td>
  <td>${fmtMs(mval('http_req_waiting', 'p(95)'))}</td><td>${fmtMs(mval('http_req_waiting', 'p(99)'))}</td>
  <td>${fmtMs(mval('http_req_waiting', 'max'))}</td></tr>
<tr><td>http_req_connecting</td>
  <td>${fmtMs(mval('http_req_connecting', 'min'))}</td><td>${fmtMs(mval('http_req_connecting', 'avg'))}</td>
  <td>${fmtMs(mval('http_req_connecting', 'med'))}</td><td>${fmtMs(mval('http_req_connecting', 'p(90)'))}</td>
  <td>${fmtMs(mval('http_req_connecting', 'p(95)'))}</td><td>${fmtMs(mval('http_req_connecting', 'p(99)'))}</td>
  <td>${fmtMs(mval('http_req_connecting', 'max'))}</td></tr>
</tbody></table></div>

<div class="sec"><div class="sec-ttl">Request Rate &amp; Data Transfer</div>
<table><thead><tr><th>Metric</th><th>Value</th></tr></thead><tbody>
<tr><td>Total HTTP Requests</td><td>${httpReqs ? Math.round(httpReqs.values.count) : '—'}</td></tr>
<tr><td>Request Rate</td><td>${httpReqs ? fmtNum(httpReqs.values.rate) + ' req/s' : '—'}</td></tr>
<tr><td>HTTP Error Rate</td><td class="${(mval('http_req_failed', 'rate') || 0) > 0.05 ? 'fail' : 'pass'}">${fmtPct(mval('http_req_failed', 'rate'))}</td></tr>
<tr><td>Iterations</td><td>${iterations ? Math.round(iterations.values.count) : '—'}</td></tr>
<tr><td>Iteration Duration (avg)</td><td>${fmtMs(mval('iteration_duration', 'avg'))}</td></tr>
<tr><td>Data Sent</td><td>${dataSent ? fmtNum(dataSent.values.count / 1024, 1) + ' KB' : '—'}</td></tr>
<tr><td>Data Received</td><td>${dataRecv ? fmtNum(dataRecv.values.count / 1024, 1) + ' KB' : '—'}</td></tr>
</tbody></table></div>

<div class="sec"><div class="sec-ttl">Login Business Metrics</div>
<table><thead><tr><th>Metric</th><th>Value</th><th>p95</th><th>Max</th></tr></thead><tbody>
<tr><td>Login Success Rate</td>
  <td class="${lsr && lsr.values.rate >= 0.9 ? 'pass' : 'fail'}">${fmtPct(lsr ? lsr.values.rate : null)}</td><td>—</td><td>—</td></tr>
<tr><td>Login Duration (end-to-end)</td>
  <td>${fmtMs(ldur ? ldur.values.avg : null)}</td>
  <td>${fmtMs(ldur ? ldur.values['p(95)'] : null)}</td>
  <td>${fmtMs(ldur ? ldur.values.max : null)}</td></tr>
<tr><td>Login Errors</td>
  <td class="${errbg(lerr)}">${lerr ? Math.round(lerr.values.count) : 0}</td><td>—</td><td>—</td></tr>
<tr><td>Registration Errors</td>
  <td class="${rerr && rerr.values.count > 0 ? 'warn' : 'pass'}">${rerr ? Math.round(rerr.values.count) : 0}</td><td>—</td><td>—</td></tr>
<tr><td>Logout Errors</td>
  <td class="${oerr && oerr.values.count > 0 ? 'warn' : 'pass'}">${oerr ? Math.round(oerr.values.count) : 0}</td><td>—</td><td>—</td></tr>
<tr><td>Checks Passed / Total</td>
  <td class="${Number(checkPct) < 95 ? 'fail' : 'pass'}">${passed} / ${total} (${checkPct}%)</td><td>—</td><td>—</td></tr>
</tbody></table></div>

<div class="sec"><div class="sec-ttl">Button Click Metrics</div>
<table><thead><tr><th>Button</th><th>Avg</th><th>p95</th><th>Max</th><th>Success Rate</th><th>Errors</th></tr></thead><tbody>
<tr>
  <td>Register Button</td>
  <td>${fmtMs(brd ? brd.values.avg : null)}</td>
  <td>${fmtMs(brd ? brd.values['p(95)'] : null)}</td>
  <td>${fmtMs(brd ? brd.values.max : null)}</td>
  <td class="${brr && brr.values.rate >= 0.9 ? 'pass' : 'fail'}">${fmtPct(brr ? brr.values.rate : null)}</td>
  <td class="${bre && bre.values.count > 0 ? 'fail' : 'pass'}">${bre ? Math.round(bre.values.count) : 0}</td>
</tr>
<tr>
  <td>Login Button</td>
  <td>${fmtMs(bld ? bld.values.avg : null)}</td>
  <td>${fmtMs(bld ? bld.values['p(95)'] : null)}</td>
  <td>${fmtMs(bld ? bld.values.max : null)}</td>
  <td class="${blr && blr.values.rate >= 0.9 ? 'pass' : 'fail'}">${fmtPct(blr ? blr.values.rate : null)}</td>
  <td class="${ble && ble.values.count > 0 ? 'fail' : 'pass'}">${ble ? Math.round(ble.values.count) : 0}</td>
</tr>
<tr>
  <td>Logout Link</td>
  <td>${fmtMs(bod ? bod.values.avg : null)}</td>
  <td>${fmtMs(bod ? bod.values['p(95)'] : null)}</td>
  <td>${fmtMs(bod ? bod.values.max : null)}</td>
  <td class="${bor && bor.values.rate >= 0.95 ? 'pass' : 'fail'}">${fmtPct(bor ? bor.values.rate : null)}</td>
  <td class="${boe && boe.values.count > 0 ? 'warn' : 'pass'}">${boe ? Math.round(boe.values.count) : 0}</td>
</tr>
</tbody></table></div>

</div>
<div class="foot">Generated by k6 &nbsp;|&nbsp; demowebshop.tricentis.com login flow &nbsp;|&nbsp; ${date}</div>
</body></html>`;
}

// ─── handleSummary ────────────────────────────────────────────────────────────
export function handleSummary(data) {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const ts = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`
        + `_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const htmlPath = `reports/login_report_${ts}.html`;
    console.log(`\n[summary] HTML report → ${htmlPath}`);
    return { [htmlPath]: buildHtmlReport(data) };
}

// ─── Teardown ─────────────────────────────────────────────────────────────────
export function teardown() {
    console.log('[teardown] Login performance test complete.');
}
