// Speech into words, and nothing else. It runs inside the Durable Object, which may use 30 seconds of CPU where the
// free plan's Worker has 10 ms: the Worker only checks the sign-in and passes the request on unread.
// Neither the sound nor the words are stored or logged.
import { aiTrouble, type Allowance, type Model } from './ai';

export const WHISPER = '@cf/openai/whisper-large-v3-turbo';
/** The longest recording, and the most it may weigh. The app records speech at about 4 kB a second. */
export const MAX_SECONDS = 10 * 60;
export const MAX_AUDIO = 10 * 1024 * 1024;
/** No recorder the app uses writes faster, so the size says at least how long a recording is, whatever is claimed. */
const TOP_BYTES_PER_SECOND = 32_000;
/** What the app records: audio/mp4 on an iPhone, audio/webm elsewhere. */
const TYPES = /^audio\/(mp4|webm)\s*(;|$)/i;

export const FULL = 'Voice notes are full for today. The recording is kept here.';

const answer = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers } });
const refuse = (status: number, message: string, headers?: Record<string, string>) => answer({ message }, status, headers);
const off = () => refuse(501, 'Voice to words is off. The recording is kept here.');
/** The day's allowance starts again at midnight UTC. */
const full = () => refuse(429, FULL, { 'Retry-After': String(Math.ceil((86_400_000 - (Date.now() % 86_400_000)) / 1000)) });

/** How a webm and an mp4 file begin. The type a request claims is not proof. */
const isRecording = (b: Uint8Array) => (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) || String.fromCharCode(...b.subarray(4, 8)) === 'ftyp';

function base64(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

interface Heard {
  text?: unknown;
  transcription_info?: { duration?: number; duration_after_vad?: number };
}

/** The words, or '' when nothing was said: a model left with silence makes words up, and those are not kept. */
export function wordsFrom({ text, transcription_info: info }: Heard): string {
  const words = typeof text === 'string' ? text.trim() : '';
  const silent = info?.duration_after_vad !== undefined && info.duration_after_vad < 1;
  return silent || (words.match(/[\p{L}\p{N}]/gu)?.length ?? 0) < 2 ? '' : words;
}

export async function transcribe(request: Request, ai: Model | undefined, allowance: Allowance): Promise<Response> {
  const type = request.headers.get('Content-Type') ?? '';
  if (!TYPES.test(type)) return refuse(415, 'That is not a recording Memoria can read.');
  const claimed = Number(request.headers.get('X-Audio-Seconds') ?? NaN);
  if (!(Number.isInteger(claimed) && claimed >= 1 && claimed <= MAX_SECONDS)) return refuse(400, 'A recording lasts up to 10 minutes.');
  const length = Number(request.headers.get('Content-Length') ?? NaN);
  if (!(length > 0 && length <= MAX_AUDIO)) {
    // Read and dropped first: refusing with it unread can cut the connection before the answer arrives, and the app
    // would take that for being offline and send it again and again.
    await request.body?.pipeTo(new WritableStream()).catch(() => undefined);
    return refuse(413, 'That recording is too large to turn into words.');
  }
  const sound = new Uint8Array(await request.arrayBuffer());
  if (!sound.length || sound.length > MAX_AUDIO) return refuse(413, 'That recording is too large to turn into words.');
  if (!isRecording(sound)) return refuse(415, 'That is not a recording Memoria can read.');

  if (!ai) return off();

  const charge = Math.max(claimed, Math.ceil(sound.length / TOP_BYTES_PER_SECOND));
  if (!allowance.take('voice', charge)) return full();
  const later = (why: 'busy' | 'slow' | 'failed') => why === 'failed'
    ? refuse(502, 'That could not be turned into words. The recording is kept here.')
    : refuse(503, 'Voice to words is busy. The recording is kept here.', { 'Retry-After': '60' });
  let heard: Heard;
  try {
    // No language is named, because one sentence may mix English and Tagalog, and nothing is translated.
    heard = (await ai.run(WHISPER, { audio: base64(sound), task: 'transcribe', vad_filter: true, condition_on_previous_text: false })) as Heard;
  } catch (error) {
    const why = aiTrouble(error);
    // A model that ran out of time may have done the work, so that stays counted.
    if (why !== 'slow') allowance.add('voice', -charge);
    return why === 'full' ? full() : why === 'off' ? off() : later(why);
  }
  // The model's own length is the true one.
  const seconds = heard.transcription_info?.duration;
  if (typeof seconds === 'number' && seconds > 0) allowance.add('voice', Math.ceil(seconds) - charge);
  return answer({ text: wordsFrom(heard) });
}
