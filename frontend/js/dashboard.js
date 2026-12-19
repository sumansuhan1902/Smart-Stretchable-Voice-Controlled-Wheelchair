import { WHEELCHAIR_COMPONENT_CATALOG } from '/models_3d/wheelchair_assembly.js';

/**
 * Manages DOM bindings for the Engineering Control Dashboard, Voice UI, and AI Control Panel.
 */
export function createDashboardController({
    onSelectComponent,
    onSendCommand,
    onSpeedChange,
    onToggleVoice,
    onReset,
    onAddObstacleAhead,
    onClearObstacles,
    onResetObstacles,
    onSafetyDistanceChange,
}) {
    const els = {
        backendBadge: document.getElementById('badge-backend'),
        componentSelect: document.getElementById('component-select'),
        componentChips: document.getElementById('component-chips'),
        componentDesc: document.getElementById('component-description'),
        clearInspectBtn: document.getElementById('btn-clear-inspect'),
        resetBtn: document.getElementById('btn-reset-sim'),
        estopBtn: document.getElementById('btn-estop'),
        voiceBtn: document.getElementById('btn-voice'),
        voiceStatus: document.getElementById('voice-status'),

        aiRawCmd: document.getElementById('ai-raw-cmd'),
        aiInterpretation: document.getElementById('ai-interpretation'),
        statusMode: document.getElementById('status-mode'),
        statusObstacle: document.getElementById('status-obstacle'),
        statusSafety: document.getElementById('status-safety'),
        statusMovement: document.getElementById('status-movement'),
        statusObstacleMsg: document.getElementById('status-obstacle-msg'),

        cmdForm: document.getElementById('text-command-form'),
        cmdInput: document.getElementById('text-command-input'),

        batteryReadout: document.getElementById('battery-readout'),
        batteryBar: document.getElementById('battery-bar'),
        speedReadout: document.getElementById('speed-readout'),
        speedSlider: document.getElementById('speed-slider'),
        poseReadout: document.getElementById('pose-readout'),

        sensorFL: document.getElementById('sensor-fl'),
        sensorFC: document.getElementById('sensor-fc'),
        sensorFR: document.getElementById('sensor-fr'),
        sensorRear: document.getElementById('sensor-rear'),

        hwNotice: document.getElementById('hw-notice'),
        hwAdapterTag: document.getElementById('hw-adapter-tag'),
        safetyDistSlider: document.getElementById('safety-dist-slider'),
        safetyDistReadout: document.getElementById('safety-dist-readout'),
        addObstacleAheadBtn: document.getElementById('btn-add-obs-ahead'),
        clearObstaclesBtn: document.getElementById('btn-clear-obs'),
        resetObstaclesBtn: document.getElementById('btn-reset-obs'),
        bedProgressReadout: document.getElementById('bed-progress-readout'),
        bedProgressBar: document.getElementById('bed-progress-bar'),
        obstacleWarningBanner: document.getElementById('obstacle-warning-banner'),
    };

    const dirButtons = Array.from(document.querySelectorAll('.btn-control[data-dir]'));

    // Populate CAD Component Inspector dropdown and quick-select chips
    WHEELCHAIR_COMPONENT_CATALOG.forEach((item) => {
        const opt = document.createElement('option');
        opt.value = item.key;
        opt.textContent = item.label;
        els.componentSelect.appendChild(opt);

        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'comp-chip';
        chip.dataset.key = item.key;
        chip.textContent = item.label.split(' (')[0];
        chip.addEventListener('click', () => selectComponent(item.key));
        els.componentChips.appendChild(chip);
    });

    function selectComponent(key) {
        els.componentSelect.value = key || '';
        document.querySelectorAll('.comp-chip').forEach((chip) => {
            chip.classList.toggle('active', chip.dataset.key === key);
        });
        const found = WHEELCHAIR_COMPONENT_CATALOG.find((c) => c.key === key);
        els.componentDesc.textContent = found
            ? `${found.label}: ${found.desc}`
            : 'Showing complete articulated 3D wheelchair assembly (12 subsystems).';
        onSelectComponent(key || null);
    }

    els.componentSelect.addEventListener('change', (e) => selectComponent(e.target.value));
    els.clearInspectBtn.addEventListener('click', () => selectComponent(''));

    // Movement, Stop, Bed & E-Stop buttons
    document.querySelectorAll('.cmd-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            const cmd = btn.dataset.command;
            if (cmd) {
                onSendCommand(cmd, 'DASHBOARD_BUTTON');
            }
        });
    });

    // Web Speech API toggle
    els.voiceBtn.addEventListener('click', () => {
        if (onToggleVoice) {
            onToggleVoice();
        }
    });

    // Text command fallback
    els.cmdForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const text = els.cmdInput.value.trim();
        if (!text) return;
        onSendCommand(text, 'TEXT_INPUT');
        els.cmdInput.value = '';
    });

    // Speed slider with debounced live backend sync
    let speedDebounce = null;
    els.speedSlider.addEventListener('input', (e) => {
        const val = parseFloat(e.target.value);
        clearTimeout(speedDebounce);
        speedDebounce = setTimeout(() => onSpeedChange(val), 75);
    });
    els.speedSlider.addEventListener('change', (e) => {
        clearTimeout(speedDebounce);
        onSpeedChange(parseFloat(e.target.value));
    });

    els.resetBtn.addEventListener('click', () => {
        selectComponent('');
        onReset();
    });

    if (els.addObstacleAheadBtn) {
        els.addObstacleAheadBtn.addEventListener('click', onAddObstacleAhead);
    }
    if (els.clearObstaclesBtn) {
        els.clearObstaclesBtn.addEventListener('click', onClearObstacles);
    }
    if (els.resetObstaclesBtn) {
        els.resetObstaclesBtn.addEventListener('click', onResetObstacles);
    }
    if (els.safetyDistSlider) {
        let safetyDebounce = null;
        els.safetyDistSlider.addEventListener('input', (event) => {
            const value = Number(event.target.value);
            els.safetyDistReadout.textContent = `${value} cm`;
            clearTimeout(safetyDebounce);
            safetyDebounce = setTimeout(() => onSafetyDistanceChange?.(value), 75);
        });
    }

    function setBackendOnline(online) {
        els.backendBadge.textContent = online ? 'BACKEND: ONLINE' : 'BACKEND: OFFLINE';
        els.backendBadge.className = `status-pill ${online ? 'pill-online' : 'pill-offline'}`;
    }

    function renderVoiceStatus({ listening, message }) {
        els.voiceBtn.classList.toggle('btn-voice-active', Boolean(listening));
        els.voiceBtn.innerHTML = listening
            ? '&#127908; Listening... (Click to Stop)'
            : '&#127908; Start Voice Control';
        if (message) {
            els.voiceStatus.textContent = message;
        }
    }

    function renderState(state) {
        if (!state) return;
        const { ai, mode, sensors, safety, movement, battery, transformation } = state;
        const estopActive = Boolean(safety.emergency_stop);

        els.aiRawCmd.textContent = ai.last_command || '--';
        els.aiInterpretation.textContent = ai.interpretation || '--';
        els.statusMode.textContent = mode;

        els.statusObstacle.textContent = sensors.obstacle_detected ? 'DETECTED' : 'CLEAR';
        els.statusObstacle.className = `value badge-val ${sensors.obstacle_detected ? 'danger' : 'ok'}`;
        if (els.statusObstacleMsg) {
            els.statusObstacleMsg.textContent = sensors.warning_message || 'Path clear';
        }
        if (els.obstacleWarningBanner) {
            const showWarning = sensors.warning_level !== 'CLEAR';
            els.obstacleWarningBanner.classList.toggle('hidden', !showWarning);
            els.obstacleWarningBanner.textContent = sensors.warning_message || '';
            els.obstacleWarningBanner.style.borderColor =
                sensors.warning_level === 'DANGER' ? '#f87171' : '#f59e0b';
        }

        els.statusSafety.textContent = safety.status;
        els.statusSafety.className = `value badge-val ${estopActive ? 'danger' : 'ok'}`;

        els.statusMovement.textContent = movement.status;
        const isMoving = !estopActive && movement.status !== 'IDLE';
        els.statusMovement.className = `value badge-val ${
            estopActive ? 'danger' : isMoving ? 'moving' : ''
        }`;

        // Visual feedback on Emergency Stop, Reset, and directional buttons
        els.estopBtn.classList.toggle('engaged', estopActive);
        els.estopBtn.textContent = estopActive ? 'EMERGENCY STOP ENGAGED' : 'EMERGENCY STOP';
        els.resetBtn.classList.toggle('btn-reset-needed', estopActive);
        els.resetBtn.textContent = estopActive ? 'Reset to Resume' : 'Reset State';

        dirButtons.forEach((btn) => {
            const dir = btn.dataset.dir;
            btn.classList.toggle('active-dir', !estopActive && dir === movement.direction && dir !== 'NONE');
            btn.classList.toggle('safety-locked', estopActive && dir !== 'NONE');
        });

        const pct = Number(battery.percentage ?? 0).toFixed(1);
        const volts = Number(battery.voltage_v ?? 0).toFixed(1);
        els.batteryReadout.textContent = `${pct}% • ${volts} V`;
        els.batteryBar.style.width = `${Math.max(0, Math.min(100, pct))}%`;

        const curSpeed = Math.abs(Number(movement.speed_mps ?? 0)).toFixed(2);
        const targetSpeed = Number(movement.target_speed_mps ?? 0.6).toFixed(2);
        els.speedReadout.textContent = `${curSpeed} / ${targetSpeed} m/s`;
        if (document.activeElement !== els.speedSlider) {
            els.speedSlider.value = targetSpeed;
        }

        els.sensorFL.textContent = `${Math.round(sensors.front_left_cm)} cm`;
        els.sensorFC.textContent = `${Math.round(sensors.front_center_cm)} cm`;
        els.sensorFR.textContent = `${Math.round(sensors.front_right_cm)} cm`;
        els.sensorRear.textContent = `${Math.round(sensors.rear_cm)} cm`;

        if (els.safetyDistSlider && document.activeElement !== els.safetyDistSlider) {
            const safetyCm = Number(sensors.safety_distance_cm ?? 60);
            els.safetyDistSlider.value = safetyCm;
            els.safetyDistReadout.textContent = `${Math.round(safetyCm)} cm`;
        }

        if (transformation) {
            const progress = Math.max(0, Math.min(1, Number(transformation.progress ?? 0)));
            const percent = Math.round(progress * 100);
            const label = mode === 'BED' ? 'BED' : mode === 'WHEELCHAIR' ? 'CHAIR' : mode;
            els.bedProgressReadout.textContent = `${percent}% (${label})`;
            els.bedProgressBar.style.width = `${percent}%`;
        }
    }

    function updateLiveTelemetry(livePose, targetSpeedMps) {
        if (!livePose) return;
        const curSpeed = Math.abs(Number(livePose.linearSpeed || 0)).toFixed(2);
        const target = Number(targetSpeedMps ?? 0.6).toFixed(2);
        els.speedReadout.textContent = `${curSpeed} / ${target} m/s`;

        if (els.poseReadout) {
            const hdg = Math.round(((livePose.headingDeg % 360) + 360) % 360);
            const boundaryTag = livePose.atBoundary ? ' [ARENA EDGE]' : '';
            els.poseReadout.textContent =
                `Pos: (${livePose.x.toFixed(2)}, ${livePose.z.toFixed(2)}) m • Hdg: ${hdg}°${boundaryTag}`;
        }
    }

    function renderHardwareStatus(hw) {
        if (!hw) return;
        els.hwAdapterTag.textContent = hw.is_physical_hardware ? 'HW LINK' : 'SIM HAL';
        els.hwNotice.textContent = `${hw.adapter_name}: ${hw.notice}`;
    }

    return {
        setBackendOnline,
        renderState,
        renderHardwareStatus,
        renderVoiceStatus,
        updateLiveTelemetry,
        selectComponent,
    };
}
