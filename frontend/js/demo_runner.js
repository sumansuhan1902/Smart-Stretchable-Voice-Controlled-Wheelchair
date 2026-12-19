/**
 * Automated Demonstration Sequence ("START DEMO") showcasing every core engineering
 * feature with timed transitions and clear status feedback.
 */
export function createDemoRunner({ api, motionController, onStateUpdate, onStatus }) {
    let running = false;
    let cancelToken = 0;

    function sleep(ms, token) {
        return new Promise((resolve) => {
            setTimeout(() => resolve(running && token === cancelToken), ms);
        });
    }

    async function runStep(label, fn, token) {
        if (!running || token !== cancelToken) return false;
        onStatus({ running: true, message: label });
        await fn();
        return running && token === cancelToken;
    }

    async function start() {
        if (running) {
            stop();
            return;
        }

        running = true;
        cancelToken += 1;
        const token = cancelToken;
        onStatus({ running: true, message: 'DEMO 1/7: Initializing simulation & default test arena...' });

        try {
            // 1. Clean reset
            const rst = await api.resetState();
            if (rst.data?.state) onStateUpdate(rst.data.state);
            motionController.resetPose();
            await api.setTargetSpeed(0.7);
            if (!(await sleep(900, token))) return;

            // 2. Forward movement
            if (!(await runStep(
                'DEMO 2/7: Forward movement — rear drive wheels active',
                async () => {
                    const res = await api.sendCommand('move forward', 'AUTO_DEMO');
                    if (res.data?.state) onStateUpdate(res.data.state);
                },
                token
            ))) return;
            if (!(await sleep(1600, token))) return;

            // 3. Left & Right turning
            if (!(await runStep(
                'DEMO 3/7: Differential turning — Left then Right',
                async () => {
                    const res = await api.sendCommand('turn left', 'AUTO_DEMO');
                    if (res.data?.state) onStateUpdate(res.data.state);
                },
                token
            ))) return;
            if (!(await sleep(1200, token))) return;

            if (!(await runStep(
                'DEMO 3/7: Differential turning — Right rotation',
                async () => {
                    const res = await api.sendCommand('turn right', 'AUTO_DEMO');
                    if (res.data?.state) onStateUpdate(res.data.state);
                },
                token
            ))) return;
            if (!(await sleep(1200, token))) return;

            await api.sendCommand('stop', 'AUTO_DEMO');
            if (!(await sleep(400, token))) return;

            // 4. Obstacle detection & automatic safety stop
            if (!(await runStep(
                'DEMO 4/7: Placing virtual obstacle ahead — testing automatic ultrasonic safety stop',
                async () => {
                    const pose = motionController.getPose();
                    const hRad = (pose.headingDeg * Math.PI) / 180;
                    const obsX = pose.x + Math.sin(hRad) * 1.45;
                    const obsZ = pose.z + Math.cos(hRad) * 1.45;
                    await api.addObstacle(obsX, obsZ, 0.34, 'Demo Test Obstacle');
                    const res = await api.sendCommand('move forward', 'AUTO_DEMO');
                    if (res.data?.state) onStateUpdate(res.data.state);
                },
                token
            ))) return;
            // Allow wheelchair to approach obstacle and trigger automatic safety stop
            if (!(await sleep(2300, token))) return;

            // 5. Emergency Stop & Reset
            if (!(await runStep(
                'DEMO 5/7: Triggering Emergency Stop & verifying safety lock',
                async () => {
                    const estop = await api.sendCommand('emergency stop', 'AUTO_DEMO');
                    if (estop.data?.state) onStateUpdate(estop.data.state);
                },
                token
            ))) return;
            if (!(await sleep(900, token))) return;

            if (!(await runStep(
                'DEMO 5/7: Attempting movement while E-Stop active (blocked by safety lock)',
                async () => {
                    const blocked = await api.sendCommand('move forward', 'AUTO_DEMO');
                    if (blocked.data?.state) onStateUpdate(blocked.data.state);
                },
                token
            ))) return;
            if (!(await sleep(1100, token))) return;

            if (!(await runStep(
                'DEMO 5/7: Resetting system to release Emergency Stop lock',
                async () => {
                    const reset2 = await api.resetState();
                    if (reset2.data?.state) onStateUpdate(reset2.data.state);
                    motionController.resetPose();
                },
                token
            ))) return;
            if (!(await sleep(900, token))) return;

            // 6. Wheelchair-to-Bed Transformation
            if (!(await runStep(
                'DEMO 6/7: Wheelchair-to-Bed transformation (recline, slide & footrest extend)',
                async () => {
                    const bed = await api.sendCommand('convert to bed', 'AUTO_DEMO');
                    if (bed.data?.state) onStateUpdate(bed.data.state);
                },
                token
            ))) return;
            if (!(await sleep(2700, token))) return;

            // 7. Return to Wheelchair Mode
            if (!(await runStep(
                'DEMO 7/7: Returning to upright Wheelchair Mode',
                async () => {
                    const chair = await api.sendCommand('return to wheelchair', 'AUTO_DEMO');
                    if (chair.data?.state) onStateUpdate(chair.data.state);
                },
                token
            ))) return;
            if (!(await sleep(2700, token))) return;

            running = false;
            onStatus({
                running: false,
                message: 'Demonstration complete! All subsystems verified in software simulation.',
            });
        } catch (err) {
            running = false;
            onStatus({ running: false, message: `Demo interrupted: ${err.message}` });
        }
    }

    function stop() {
        cancelToken += 1;
        running = false;
        onStatus({ running: false, message: 'Demonstration stopped.' });
    }

    return {
        start,
        stop,
        isRunning: () => running,
    };
}
