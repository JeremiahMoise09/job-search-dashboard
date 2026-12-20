// Writes the tailored resume as a Word file (.docx) you can edit, in Jake's Resume layout (github.com/jakegut/resume):
// small-caps name and headings with a rule under each, bold entry lines with dates on the right, an italic second line,
// smaller bullets. One column, real text and real Word bullets, no tables or text boxes (ATS-safe). Cambria stands in for
// LaTeX's Computer Modern. A short resume gets slightly bigger text and more spacing so the page looks full.
import JSZip from 'jszip';
import { entryHead, safeContact } from './resume.js';

const xml = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const PAGE_W = 12240, PAGE_H = 15840, MARGIN = 720; // twips: letter, 0.5 in on every side
const TEXT_W = PAGE_W - 2 * MARGIN; // where the right-aligned dates sit
const FONT = 'Cambria';

// One run of text. b = bold, i = italic, sc = small caps, size in points.
const run = (text, { b, i, sc, size } = {}) => `<w:r><w:rPr>${b ? '<w:b/>' : ''}${i ? '<w:i/>' : ''}${sc ? '<w:smallCaps/>' : ''}${size ? `<w:sz w:val="${Math.round(size * 2)}"/><w:szCs w:val="${Math.round(size * 2)}"/>` : ''}</w:rPr><w:t xml:space="preserve">${xml(text)}</w:t></w:r>`;
const tab = '<w:r><w:tab/></w:r>';

// The parts of the resume as simple blocks, so both the layout and the length estimate use the same list.
//   top / sub: one line of an entry heading, { left: [[text, format]], right } (sub is the smaller italic line)
function blocks(profile, plan) {
  const out = [];
  const entry = h => { out.push({ kind: 'top', ...h.top }); if (h.bottom) out.push({ kind: 'sub', ...h.bottom }); };
  out.push({ kind: 'name', text: profile.name });
  out.push({ kind: 'contact', text: safeContact(profile.contact).join(' | ') });
  out.push({ kind: 'heading', text: 'Education' });
  for (const e of profile.education ?? []) entry(entryHead(e, 'education'));
  if (profile.certifications?.length || profile.certificationsInProgress?.length) {
    out.push({ kind: 'heading', text: 'Certifications' });
    if (profile.certifications?.length) out.push({ kind: 'label', left: [['Certifications: ', { b: true }], [profile.certifications.join(', ')]] });
    // Certifications you are working toward: always marked "In progress", never shown as earned.
    if (profile.certificationsInProgress?.length) out.push({ kind: 'label', left: [['In progress: ', { b: true }], [profile.certificationsInProgress.join(', ')]] });
  }
  for (const { title, items } of plan.sections) {
    out.push({ kind: 'heading', text: title });
    for (const { entry: e, bullets } of items) {
      entry(entryHead(e));
      for (const b of bullets) out.push({ kind: 'bullet', text: b.text });
    }
  }
  if (profile.skillsSection === true && plan.skills?.length) {
    out.push({ kind: 'heading', text: 'Technical Skills' });
    out.push({ kind: 'label', left: [['Skills: ', { b: true }], [plan.skills.join(', ')]] });
  }
  return out;
}

const SIZE = { top: 11, sub: 10, label: 10, bullet: 10 };
const textOf = b => b.text ?? b.left.map(([t]) => t).join('') + (b.right ? `    ${b.right}` : '');

// Rough height in points, from characters per line at this text size (measured: Cambria averages about 0.45 em per character).
function estimateHeight(list, { fs, lh, gap }) {
  const lines = (chars, size, indent = 0) => Math.max(1, Math.ceil(chars / Math.floor((TEXT_W / 20 - indent) / (size * 0.45))));
  let pt = 0;
  for (const b of list) {
    const size = (SIZE[b.kind] ?? 10) * fs;
    if (b.kind === 'name') pt += 24 * fs * 1.2 + 2 * gap;
    else if (b.kind === 'contact') pt += 10 * fs * 1.2 * lh + 4 * gap;
    else if (b.kind === 'heading') pt += 12 * fs * 1.2 + (8 + 3) * gap + 2;
    else if (b.kind === 'bullet') pt += lines(b.text.length, size, 18) * size * 1.2 * lh + 1.5 * gap;
    else pt += lines(textOf(b).length, size) * size * 1.2 * lh + (b.kind === 'top' ? 3 : 1) * gap;
  }
  return pt;
}

// Picks text size, line spacing and gaps so a short resume ends near the bottom of page one.
export function fitToPage(list) {
  const page = (PAGE_H - 2 * MARGIN) / 20; // points
  const at = t => ({ fs: 1 + 0.09 * t, lh: 1 + 0.15 * t, gap: 1 + 3 * t });
  // The estimate came out about 10% taller than what Word really lays out (measured on a help desk resume, 2026-12-20).
  const height = fit => estimateHeight(list, fit) * 0.9;
  if (height(at(0)) >= page * 0.9) return at(0);
  let t = 0;
  while (t < 1 && height(at(Math.min(1, t + 0.02))) <= page * 0.95) t = Math.min(1, t + 0.02);
  return at(t);
}

// When the text and the date cannot share one line, Word would push the date into the text, so the date goes on the next line.
const tooLong = (b, size) => b.left.map(([t]) => t).join('').length + b.right.length + 4 > (TEXT_W / 20) / (size * 0.47); // a little wider than measured, to be safe

function paragraph(b, { fs, lh, gap }) {
  const spacing = (before, after) => `<w:spacing w:before="${Math.round(before * 20)}" w:after="${Math.round(after * 20)}" w:line="${Math.round(240 * lh)}" w:lineRule="auto"/>`;
  const size = (SIZE[b.kind] ?? 10) * fs;
  const rightTab = `<w:tabs><w:tab w:val="right" w:pos="${TEXT_W}"/></w:tabs>`;
  switch (b.kind) {
    case 'name': return `<w:p><w:pPr><w:jc w:val="center"/>${spacing(0, 2 * gap)}</w:pPr>${run(b.text, { b: true, sc: true, size: 24 * fs })}</w:p>`;
    case 'contact': return `<w:p><w:pPr><w:jc w:val="center"/>${spacing(0, 4 * gap)}</w:pPr>${run(b.text, { size })}</w:p>`;
    case 'heading': return `<w:p><w:pPr><w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="000000"/></w:pBdr>${spacing(8 * gap, 3 * gap)}</w:pPr>${run(b.text, { sc: true, size: 12 * fs })}</w:p>`;
    case 'bullet': return `<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>${spacing(0, 1.5 * gap)}<w:ind w:left="360" w:hanging="200"/></w:pPr>${run(b.text, { size })}</w:p>`;
    default: { // 'top', 'sub' and 'label': text on the left, date or place on the right
      const keep = b.kind === 'label' ? '' : '<w:keepNext/>';
      const italic = b.kind === 'sub';
      const right = b.right ? (tooLong(b, size) ? '<w:r><w:br/></w:r>' : '') + tab + run(b.right, { size, i: italic }) : '';
      return `<w:p><w:pPr>${keep}${rightTab}${spacing(b.kind === 'top' ? 3 * gap : 0, (b.kind === 'label' ? 2 : 1) * gap)}</w:pPr>${b.left.map(([t, f]) => run(t, { ...f, i: f?.i || italic, size })).join('')}${right}</w:p>`;
    }
  }
}

export async function buildDocx(profile, lead, plan) {
  const list = blocks(profile, plan);
  const fit = fitToPage(list);
  const body = list.map(b => paragraph(b, fit)).join('');
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const zip = new JSZip();
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`);
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`);
  zip.file('word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/></Relationships>`);
  zip.file('docProps/core.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(`${profile.name} resume - ${lead.title}`)}</dc:title><dc:creator>${xml(profile.name)}</dc:creator></cp:coreProperties>`);
  zip.file('word/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:cs="${FONT}" w:eastAsia="${FONT}"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`);
  zip.file('word/numbering.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="360" w:hanging="200"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`);
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${body}<w:sectPr><w:pgSz w:w="${PAGE_W}" w:h="${PAGE_H}"/><w:pgMar w:top="${MARGIN}" w:right="${MARGIN}" w:bottom="${MARGIN}" w:left="${MARGIN}" w:header="360" w:footer="360" w:gutter="0"/></w:sectPr></w:body></w:document>`);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
