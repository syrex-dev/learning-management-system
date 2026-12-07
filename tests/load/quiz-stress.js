import http from 'k6/http';
import { check, sleep } from 'k6';

/**
 * k6 Load Test — LMS PANDU Poltekmi
 * Simulates up to 500 concurrent students opening the SSO gateway / quiz page
 * and triggering periodic autosave requests (target p95 < 1500ms, error rate < 1%).
 *
 * Run example:
 *   BASE_URL=http://lms-poltekmi.test k6 run tests/load/quiz-stress.js
 */
export const options = {
  stages: [
    { duration: '30s', target: 100 },
    { duration: '1m', target: 300 },
    { duration: '1m', target: 500 },
    { duration: '30s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<1500'],
    http_req_failed: ['rate<0.01'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://127.0.0.1:8000';
const SESSION_COOKIE = __ENV.SESSION_COOKIE || '';
const XSRF_TOKEN = __ENV.XSRF_TOKEN || '';
const ATTEMPT_ID = __ENV.ATTEMPT_ID || '';

export default function () {
  const healthRes = http.get(`${BASE_URL}/up`);
  check(healthRes, {
    'health endpoint returns 200': (r) => r.status === 200,
  });

  const authRes = http.get(`${BASE_URL}/sso/authorize`);
  check(authRes, {
    'sso authorize loads cleanly': (r) => r.status === 200,
  });

  if (SESSION_COOKIE && XSRF_TOKEN && ATTEMPT_ID) {
    const autosaveRes = http.post(
      `${BASE_URL}/quiz-attempts/${ATTEMPT_ID}/autosave`,
      JSON.stringify({ answers: { '1': 'A' } }),
      {
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Cookie: SESSION_COOKIE,
          'X-XSRF-TOKEN': decodeURIComponent(XSRF_TOKEN),
        },
      }
    );

    check(autosaveRes, {
      'quiz autosave accepted': (r) => r.status === 200 || r.status === 429,
    });
  }

  sleep(1);
}

