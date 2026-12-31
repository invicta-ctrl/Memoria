// Reads the code on the PC's screen with the camera. In a file of its own, because the decoder is needed nowhere else.
// The picture stays on this device: it is looked at here and never kept or sent.
import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { PROGRESS, Step } from './Step';
import { linkIn } from './scanner';

/** How often a picture is looked at, in ms, and how wide it is made for that. */
const LOOK_EVERY = 200;
const WIDEST = 640;

export interface ScanProps { onCode: (code: string) => void; onType: () => void; onBack: () => void }

export default function Scan({ onCode, onType, onBack }: ScanProps) {
  const video = useRef<HTMLVideoElement>(null);
  const found = useRef(onCode);
  const [error, setError] = useState('');
  useEffect(() => {
    found.current = onCode;
  });
  useEffect(() => {
    let over = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    const canvas = document.createElement('canvas');
    const pen = canvas.getContext('2d', { willReadFrequently: true });
    const stop = () => {
      over = true;
      clearInterval(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
    const look = () => {
      const from = video.current;
      if (over || !pen || !from?.videoWidth) return;
      const scale = Math.min(1, WIDEST / from.videoWidth);
      canvas.width = Math.round(from.videoWidth * scale);
      canvas.height = Math.round(from.videoHeight * scale);
      pen.drawImage(from, 0, 0, canvas.width, canvas.height);
      const read = jsQR(pen.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: 'dontInvert' });
      if (!read?.data) return;
      const code = linkIn(read.data);
      if (!code) return setError('That is not the code from your PC.');
      stop();
      found.current(code);
    };
    const begin = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment' } });
        // Left again while the browser was asking.
        if (over || !video.current) return stop();
        video.current.srcObject = stream;
        await video.current.play();
        if (!over) timer = setInterval(look, LOOK_EVERY);
      } catch {
        stream?.getTracks().forEach((track) => track.stop());
        if (!over) setError('The camera could not be used. Type the code instead.');
      }
    };
    void begin();
    return stop;
  }, []);

  return (
    <Step id="scan" at={PROGRESS.identify} title="Scan the code on your PC" lead="On your PC, choose to link a phone, then hold this phone up to the code." next="Type the code instead" error={error} onNext={onType} onBack={onBack}>
      <video className="setup-camera" ref={video} muted playsInline aria-label="What the camera sees" />
    </Step>
  );
}
