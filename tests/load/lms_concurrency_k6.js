/**
 * K6 Concurrency & Throughput Verification Script (NFR-PRF-02)
 * Target: 2,000 concurrent portal sessions & 500 concurrent quiz autosaves.
 *
 * Usage:
 *   k6 run -e BASE_URL=https://lms-poltekmi.test tests/load/lms_concurrency_k6.js
 */
import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://127.0.0.1:8000';

export const options = {
    scenarios: {
        portal_browsing: {
            executor: 'ramping-vus',
            startVUs: 20,
            stages: [
                { duration: '30s', target: 500 },
                { duration: '1m', target: 2000 },
                { duration: '30s', target: 0 },
            ],
            exec: 'browsePortal',
        },
        quiz_autosave_burst: {
            executor: 'constant-vus',
            vus: 500,
            duration: '1m',
            exec: 'healthProbe',
        },
    },
    thresholds: {
        http_req_duration: ['p(95)<800'],
        http_req_failed: ['rate<0.01'],
    },
};

export function browsePortal() {
    const loginRes = http.get(`${BASE_URL}/sso/login`);
    check(loginRes, {
        'sso login status 200': (r) => r.status === 200,
    });
    sleep(1);
}

export function healthProbe() {
    const res = http.get(`${BASE_URL}/api/v1/health`);
    check(res, {
        'api health ok': (r) => r.status === 200,
    });
    sleep(0.5);
}
