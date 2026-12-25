// Размеры, числа и имена файлов для показа

export function formatSize(bytes) {
  const units = ['Б', 'КБ', 'МБ', 'ГБ'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = unit > 1 && value < 10 ? 1 : 0;
  return `${value.toFixed(digits).replace(/\.0$/, '').replace('.', ',')} ${units[unit]}`;
}

/** plural(5, ['файл', 'файла', 'файлов']) → «5 файлов» */
export function plural(count, forms) {
  const tens = count % 100;
  const ones = count % 10;
  const form = tens > 10 && tens < 20 ? 2 : ones === 1 ? 0 : ones > 1 && ones < 5 ? 1 : 2;
  return `${count} ${forms[form]}`;
}

export const countFiles = (count) => plural(count, ['файл', 'файла', 'файлов']);

export function getExtension(name) {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase();
}

export function getSavedPercent(before, after) {
  return before > after && before > 0 ? Math.round(100 - (after * 100) / before) : 0;
}

const FORMAT_NAMES = { webp: 'WebP', avif: 'AVIF', jpg: 'JPEG', jpeg: 'JPEG', png: 'PNG', gif: 'GIF' };

export const formatName = (format) => FORMAT_NAMES[format] || String(format || '').toUpperCase();
