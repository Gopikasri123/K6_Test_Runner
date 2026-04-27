import http from 'k6/http';
import { check, sleep } from 'k6';
import { htmlReport } from 'https://raw.githubusercontent.com/benc-uk/k6-reporter/main/dist/bundle.js';
import { textSummary } from 'https://jslib.k6.io/k6-summary/0.0.1/index.js';
import { BASE_URL } from '../config/config.js';

// load all product IDs
const productIds = JSON.parse(open('../data/productIds.json'));

export const options = {
    vus: 5,
    duration: '20s',
    thresholds: {
        http_req_duration: ['p(95)<1000'],
        http_req_failed: ['rate<0.01'],
    },
};

export default function () {

    // loop through ALL products
    for (let i = 0; i < productIds.length; i++) {

        const productId = productIds[i];
        const url = `${BASE_URL}/products/${productId}`;

        const res = http.get(url);

        let body;
        try {
            body = JSON.parse(res.body);
        } catch (e) {
            body = null;
        }

        check(res, {
            'status is 200': (r) => r.status === 200,
            'valid product id': () => body && body.id !== undefined,
        });

        console.log(`VU ${__VU} → Product ${productId} → ${res.status}`);

        sleep(0.5);
    }
}

// Add this at the bottom — runs automatically after the test
export function handleSummary(data) {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-'); // e.g., 2026-04-20T12-31-54-123Z
    const reportPath = `reports/AllProducts-${timestamp}.html`;

    return {
        [reportPath]: htmlReport(data), // save HTML report with timestamp
        stdout: textSummary(data, { indent: ' ', enableColors: true }), // also print summary to console
    };
}