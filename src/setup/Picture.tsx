// The profile picture: a round button that opens the photos, and what comes back cut to a small square. null means
// that the file could not be opened, undefined that the picture was removed.
import { Button } from '../components/Button';
import { UserIcon } from '../components/icons';

const SIZE = 384;

async function square(file: File): Promise<string | null> {
  try {
    const image = await createImageBitmap(file);
    const side = Math.min(image.width, image.height);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    // Drawn anew, so nothing hidden in the photo, such as where it was taken, is kept.
    canvas.getContext('2d')!.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
    image.close();
    return canvas.toDataURL('image/jpeg', 0.82);
  } catch {
    return null;
  }
}

export function Picture({ value, onChange }: { value?: string; onChange: (picture: string | null | undefined) => void }) {
  const take = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    if (file) onChange(await square(file));
    input.value = '';
  };
  return (
    <div className="setup-face-row">
      <div className="setup-picture">
        <span className="setup-face">{value ? <img src={value} alt="Your picture" /> : <UserIcon size={56} />}</span>
        <span aria-hidden>{value ? 'Change picture' : 'Add a picture (optional)'}</span>
        <input type="file" accept="image/*" aria-label={value ? 'Change picture' : 'Add a picture'} onChange={(e) => void take(e.target)} />
      </div>
      {value && <Button variant="plain" onClick={() => onChange(undefined)}>Remove picture</Button>}
    </div>
  );
}
