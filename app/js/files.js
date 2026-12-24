// Getting a file out of the app and back in.

// Hands a text file to the user. On iPhone this opens the share sheet
// ("Enregistrer dans Fichiers"); elsewhere it falls back to a plain download.
// Resolves to 'shared', 'downloaded' or 'cancelled'.
export async function saveTextFile(text, fileName, types = ['application/json', 'text/plain']) {
  for (const type of types) {
    let file;
    try {
      file = new File([text], fileName, { type });
    } catch {
      break;
    }
    if (!navigator.canShare?.({ files: [file] })) continue;
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (error) {
      if (error?.name === 'AbortError') return 'cancelled';
      break;
    }
  }

  const url = URL.createObjectURL(new Blob([text], { type: types[0] }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return 'downloaded';
}

// Opens the file picker. Resolves to the file text, or null when nothing was picked.
export function pickTextFile() {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.className = 'visually-hidden';
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      input.remove();
      if (!file) return resolve(null);
      try {
        resolve(await file.text());
      } catch (error) {
        reject(error);
      }
    });
    input.addEventListener('cancel', () => {
      input.remove();
      resolve(null);
    });
    document.body.append(input);
    input.click();
  });
}
