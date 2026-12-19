/**
 * Browser Web Speech API wrapper for hands-free wheelchair voice commands.
 * Falls back gracefully when SpeechRecognition is unavailable or denied.
 */
export function createVoiceController({ onTranscript, onStatusChange }) {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const supported = Boolean(SpeechRecognition);

    let recognition = null;
    let listening = false;

    function notify(state, message) {
        if (onStatusChange) {
            onStatusChange({ supported, listening, state, message });
        }
    }

    if (supported) {
        recognition = new SpeechRecognition();
        recognition.lang = 'en-US';
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.maxAlternatives = 1;

        recognition.onstart = () => {
            listening = true;
            notify('listening', 'Listening... Say Forward, Backward, Left, Right, or Stop.');
        };

        recognition.onresult = (event) => {
            const latest = event.results[event.results.length - 1];
            if (!latest || !latest[0]) return;
            const transcript = latest[0].transcript.trim();
            if (!transcript) return;

            if (latest.isFinal) {
                notify('recognized', `Heard: "${transcript}"`);
                if (onTranscript) {
                    onTranscript(transcript);
                }
            } else {
                notify('interim', `Hearing: "${transcript}"...`);
            }
        };

        recognition.onerror = (event) => {
            listening = false;
            const reasonMap = {
                'not-allowed': 'Microphone permission denied. Use text command fallback below.',
                'no-speech': 'No speech detected. Click Voice Control to try again.',
                'audio-capture': 'No microphone detected. Use text command fallback below.',
                network: 'Speech service network error. Use text command fallback below.',
            };
            const msg = reasonMap[event.error] || `Voice error (${event.error}). Use text fallback.`;
            notify('error', msg);
        };

        recognition.onend = () => {
            const wasListening = listening;
            listening = false;
            if (wasListening) {
                notify('idle', 'Voice recognition stopped. Click to start again.');
            }
        };
    }

    function toggle() {
        if (!supported) {
            notify(
                'unsupported',
                'Web Speech API is not supported in this browser. Use the text command input below.'
            );
            return false;
        }
        if (listening) {
            recognition.stop();
            listening = false;
            notify('idle', 'Voice recognition stopped.');
            return false;
        }
        try {
            recognition.start();
            return true;
        } catch (err) {
            listening = false;
            notify('error', `Could not start microphone: ${err.message}`);
            return false;
        }
    }

    function stop() {
        if (supported && listening && recognition) {
            recognition.stop();
            listening = false;
        }
    }

    return {
        isSupported: () => supported,
        isListening: () => listening,
        toggle,
        stop,
    };
}
