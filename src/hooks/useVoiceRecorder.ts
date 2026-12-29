import * as React from 'react';

export function useVoiceRecorder() {
  const [isRecording, setIsRecording] = React.useState(false);
  const [durationSeconds, setDurationSeconds] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const recorderRef = React.useRef<MediaRecorder | null>(null);
  const chunksRef = React.useRef<Blob[]>([]);
  const timerRef = React.useRef<number | null>(null);

  const cleanup = React.useCallback(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    recorderRef.current?.stream.getTracks().forEach((track) => track.stop());
    recorderRef.current = null;
    chunksRef.current = [];
    setIsRecording(false);
    setDurationSeconds(0);
  }, []);

  const start = React.useCallback(async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Voice recording is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/ogg')
          ? 'audio/ogg'
          : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };

      recorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setDurationSeconds(0);
      timerRef.current = window.setInterval(() => {
        setDurationSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setError('Microphone permission denied.');
      cleanup();
    }
  }, [cleanup]);

  const stop = React.useCallback((): Promise<File | null> => {
    return new Promise((resolve) => {
      const recorder = recorderRef.current;
      if (!recorder || recorder.state === 'inactive') {
        cleanup();
        resolve(null);
        return;
      }

      recorder.onstop = () => {
        const mimeType = recorder.mimeType || 'audio/webm';
        const ext = mimeType.includes('ogg') ? 'ogg' : 'webm';
        const blob = new Blob(chunksRef.current, { type: mimeType });
        cleanup();
        if (blob.size === 0) {
          resolve(null);
          return;
        }
        resolve(new File([blob], `voice-${Date.now()}.${ext}`, { type: mimeType }));
      };

      recorder.stop();
    });
  }, [cleanup]);

  const cancel = React.useCallback(() => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.onstop = () => cleanup();
      recorder.stop();
      return;
    }
    cleanup();
  }, [cleanup]);

  React.useEffect(() => cleanup, [cleanup]);

  return { isRecording, durationSeconds, error, start, stop, cancel };
}
