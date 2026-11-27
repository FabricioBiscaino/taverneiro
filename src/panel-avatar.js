/** Imagens de perfil locais: valida assinatura, dimensões e decodificação, sem URLs externas. */
import { loadImage } from '@napi-rs/canvas';
export async function validateAvatar(data) {
  if (data === '') return '';
  if (
    typeof data !== 'string' ||
    data.length > 360000 ||
    !/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(data)
  )
    throw Error('Confira a foto: envie PNG ou JPEG de até 256 KB.');
  const buffer = Buffer.from(data.split(',')[1], 'base64');
  if (buffer.length > 256 * 1024) throw Error('Confira a foto: limite de 256 KB.');
  let width = 0,
    height = 0;
  if (
    buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
    buffer.length > 24
  ) {
    width = buffer.readUInt32BE(16);
    height = buffer.readUInt32BE(20);
  } else if (buffer[0] === 255 && buffer[1] === 216) {
    let at = 2;
    while (at + 4 < buffer.length) {
      if (buffer[at++] !== 255) break;
      let marker = buffer[at++];
      while (marker === 255) marker = buffer[at++];
      if (marker === 217 || marker === 218 || at + 2 > buffer.length) break;
      const length = buffer.readUInt16BE(at);
      if (length < 2 || at + length > buffer.length) break;
      if (
        [192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207].includes(marker) &&
        length >= 7
      ) {
        height = buffer.readUInt16BE(at + 3);
        width = buffer.readUInt16BE(at + 5);
        break;
      }
      at += length;
    }
  }
  if (width < 32 || height < 32 || width > 2048 || height > 2048)
    throw Error('Confira a foto: use uma imagem de 32 a 2048 pixels por lado.');
  try {
    const image = await loadImage(buffer);
    if (image.width !== width || image.height !== height) throw Error();
  } catch {
    throw Error('Confira a foto: não foi possível ler essa imagem.');
  }
  const mime = buffer[0] === 137 ? 'png' : 'jpeg';
  return 'data:image/' + mime + ';base64,' + buffer.toString('base64');
}
