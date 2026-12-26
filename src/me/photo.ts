// Makes a picked photo small enough to keep with the profile. It never leaves the device.
const WIDTH = 480;
const HEIGHT = 600;

/** The middle of the photo at the card's shape, as a JPEG data: address. Throws when the file is not a picture. */
export async function readPhoto(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.max(WIDTH / bitmap.width, HEIGHT / bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('no canvas');
  context.imageSmoothingQuality = 'high';
  const [width, height] = [bitmap.width * scale, bitmap.height * scale];
  // Faces sit above the middle of most portraits, so more is cut from the bottom.
  context.drawImage(bitmap, (WIDTH - width) / 2, (HEIGHT - height) * 0.35, width, height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.82);
}
