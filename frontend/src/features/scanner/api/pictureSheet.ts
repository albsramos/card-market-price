/** Many small card pictures in one image, row by row. Must match `sheet_of` in tools/build_snapshot.py. */
const PICTURE = { width: 90, height: 124, perRow: 32 };

/** One picture of a sheet, as a data URL. `place` counts row by row. */
export async function cutOut(sheet: Blob, place: number): Promise<string> {
  const { width, height, perRow } = PICTURE;
  const left = (place % perRow) * width;
  const top = Math.floor(place / perRow) * height;
  const picture = await createImageBitmap(sheet, left, top, width, height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d')!.drawImage(picture, 0, 0);
  picture.close();
  return canvas.toDataURL('image/jpeg', 0.85);
}

/** Loads a file that ships with the app. */
export async function fetchOk(path: string): Promise<Response> {
  const response = await fetch(new URL(path, document.baseURI));
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  return response;
}
