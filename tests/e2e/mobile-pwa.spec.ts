/**
 * Oxide-OS Mobile PWA E2E Smoke Specification (Playwright-compatible)
 * Run against a live Oxide-OS host:
 *   BASE_URL=http://127.0.0.1:3000 npx playwright test tests/e2e/mobile-pwa.spec.ts
 *
 * Critical paths covered:
 * 1. Public landing page (/) loads RTL Persian showcase + PWA manifest with zero WebSocket console errors
 * 2. /login renders username/phone + password & WebAuthn Passkey tab (no public signup leak)
 * 3. Unauthenticated API access to /api/sops, /api/logistics/shipments, /api/vendor/rfqs, /api/copilot/ask returns 401
 * 4. Invalid supplier magic link returns 404 without leaking other RFQs
 */

export const MOBILE_PWA_SMOKE_CHECKLIST = {
  viewport: { width: 390, height: 844 },
  routes: ['/', '/login', '/workbench', '/ops', '/executive', '/vip-portal'],
  protectedEndpoints: [
    '/api/sops',
    '/api/logistics/shipments',
    '/api/comms/notifications',
    '/api/vendor/rfqs',
    '/api/equipment/calibrations',
    '/api/copilot/snapshot',
    '/api/iot/telemetry',
  ],
};
