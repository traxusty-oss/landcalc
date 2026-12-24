// Print preview: the same pages as the PDF, shown on screen and sent to the printer as they are.
import { loadFonts } from './render.js';
import { layout, drawPage } from './pages.js';
import { toBlob } from './pdf.js';
import { checkAbort, pause } from './util.js';

export async function openPrintView(input, { orientation = 'portrait', signal, progress = () => {} } = {}) {
  await loadFonts();
  const canvas = document.createElement('canvas'), urls = [];
  const root = document.createElement('div'), style = document.createElement('style');
  root.id = 'printView';
  const behind = () => document.querySelectorAll('header, nav, main, aside');
  const keys = e => { if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'p') e.stopImmediatePropagation(); };
  const close = () => { removeEventListener('keydown', keys, true); behind().forEach(n => { n.inert = false; }); urls.forEach(URL.revokeObjectURL); root.remove(); style.remove(); document.body.classList.remove('printing'); };
  try {
    const pages = layout({ ...input, orientation }, canvas.getContext('2d')), images = [];
    for (let i = 0; i < pages.length; i++) {
      checkAbort(signal); progress(i / pages.length, `পৃষ্ঠা ${i + 1} / ${pages.length}`); await pause();
      drawPage(canvas, pages, i, input.report, orientation);
      const url = URL.createObjectURL(await toBlob(canvas, pages[i].photo ? 'image/jpeg' : 'image/png', 0.9));
      urls.push(url);
      images.push(Object.assign(document.createElement('img'), { src: url, alt: `পৃষ্ঠা ${i + 1}` }));
    }
    await Promise.all(images.map(i => i.decode()));
    style.textContent = `@page{size:A4 ${orientation};margin:0}`;
    const bar = document.createElement('div'); bar.className = 'printBar';
    const button = (text, onclick) => Object.assign(document.createElement('button'), { type: 'button', textContent: text, onclick });
    bar.append(button('প্রিন্ট করুন', () => window.print()), button('প্রিভিউ বন্ধ করুন', close), Object.assign(document.createElement('span'), { textContent: `মোট ${pages.length.toLocaleString('bn-BD')} পৃষ্ঠা, A4 ${orientation === 'portrait' ? 'লম্বালম্বি' : 'আড়াআড়ি'}` }));
    root.className = orientation;
    root.append(bar, ...images);
    document.head.append(style); document.body.append(root); document.body.classList.add('printing');
    behind().forEach(n => { n.inert = true; }); addEventListener('keydown', keys, true);
    return { pages: pages.length, close };
  } catch (e) { urls.forEach(URL.revokeObjectURL); throw e; }
  finally { canvas.width = canvas.height = 0; }
}
