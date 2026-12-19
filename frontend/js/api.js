/**
 * REST API client communicating with the Flask simulation backend.
 */
const API_BASE = window.location.protocol === 'file:' ? 'http://127.0.0.1:5000' : '';

async function requestJson(path, options = {}) {
    const response = await fetch(`${API_BASE}${path}`, {
        headers: {
            'Content-Type': 'application/json',
            ...(options.headers || {}),
        },
        ...options,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok && !data.state) {
        throw new Error(data.error || `HTTP ${response.status}`);
    }
    return { ok: response.ok, status: response.status, data };
}

export const WheelchairApi = {
    getHealth: () => requestJson('/api/health'),
    getState: () => requestJson('/api/state'),
    getHardwareStatus: () => requestJson('/api/hardware/status'),
    sendCommand: (command, source = 'TEXT') =>
        requestJson('/api/command', {
            method: 'POST',
            body: JSON.stringify({ command, source }),
        }),
    setTargetSpeed: (speedMps) =>
        requestJson('/api/config/speed', {
            method: 'POST',
            body: JSON.stringify({ speed_mps: speedMps }),
        }),
    setSafetyDistance: (distanceCm) =>
        requestJson('/api/config/safety-distance', {
            method: 'POST',
            body: JSON.stringify({ distance_cm: distanceCm }),
        }),
    addObstacle: (x, z, radius = 0.34, label = 'Virtual Obstacle') =>
        requestJson('/api/obstacles', {
            method: 'POST',
            body: JSON.stringify({ x, z, radius, label }),
        }),
    resetDefaultObstacles: () =>
        requestJson('/api/obstacles', {
            method: 'POST',
            body: JSON.stringify({ reset_defaults: true }),
        }),
    clearObstacles: () =>
        requestJson('/api/obstacles', {
            method: 'DELETE',
        }),
    syncPose: (x, z, headingDeg) =>
        requestJson('/api/simulation/pose', {
            method: 'POST',
            body: JSON.stringify({ x, z, heading_deg: headingDeg }),
        }),
    setTransformationProgress: (progress) =>
        requestJson('/api/transformation/progress', {
            method: 'POST',
            body: JSON.stringify({ progress }),
        }),
    resetState: () =>
        requestJson('/api/reset', {
            method: 'POST',
        }),
};
