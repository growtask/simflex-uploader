import { el, icon } from '../../resources/js/dom.js';
import { countFiles } from '../../resources/js/format.js';
import { badge } from '../file/file.js';

/** Строка папки в библиотеке */
export function createFolder(folder, onOpen) {
  return el('li.su-folder', {}, el('button.su-folder__open', { type: 'button', onclick: () => onOpen(folder.path) }, [
    el('span.su-thumb', {}, icon('folder')),
    el('span.su-folder__name', { title: folder.path }, folder.name),
    badge('', countFiles(folder.count), true),
    icon('chevron-right'),
  ]));
}
