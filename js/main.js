import { start } from './core.js';
import { content, renderDoc } from './content.js';
import { placeholder } from './stages/_placeholder.js';

// Sheet order = the story, from a city block down to one transcription factor.
const SHEETS = [
  { id: 'city',    file: 'city.js',    title: 'Urban trees' },
  { id: 'nursery', file: 'nursery.js', title: 'Biochar trial' },
  { id: 'tls',     file: 'tls.js',     title: 'TLS scans' },
  { id: 'genes',   file: 'genes.js',   title: 'LBD genes in two oaks' },
];

const stages = await Promise.all(SHEETS.map(async s => {
  const meta = { id: s.id, title: s.title };
  try {
    const mod = await import(`./stages/${s.file}`);
    return { ...meta, ...mod.default };
  } catch (e) {
    if (!String(e).includes('Failed to fetch')) console.error('[load ' + s.file + ']', e);
    return placeholder(meta);
  }
}));

await document.fonts.load('500 20px "IBM Plex Mono"').catch(() => {});
renderDoc(document.getElementById('doc'));
start({ stages, content });
