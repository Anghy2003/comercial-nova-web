/**
 * Prepara la foto de un producto para la API: la achica a 800 px como máximo y la convierte en
 * data URI WEBP (o JPEG si el navegador no sabe hacer WEBP). Así pesa unos 40–120 KB y no
 * supera el límite de 2 MB que valida la API.
 */
const TIPOS = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const LADO_MAXIMO = 800;

export async function prepararImagen(archivo: File): Promise<string> {
  if (!TIPOS.includes(archivo.type)) throw new Error('Elige una imagen JPG, PNG, WEBP o GIF.');
  if (archivo.size > 15 * 1024 * 1024) throw new Error('La imagen pesa más de 15 MB. Elige una más liviana.');

  const bitmap = await createImageBitmap(archivo).catch(() => {
    throw new Error('No se pudo leer la imagen. Prueba con otro archivo.');
  });
  const escala = Math.min(1, LADO_MAXIMO / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * escala);
  canvas.height = Math.round(bitmap.height * escala);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff'; // fondo blanco para PNG transparentes al pasar a JPEG
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const webp = canvas.toDataURL('image/webp', 0.85);
  return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.85);
}
