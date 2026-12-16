// Builds a real Excel workbook. An .xlsx file is a ZIP of small XML files, so no extra package is needed.
import { crc32, deflateRawSync } from 'node:zlib';
import { COLUMNS, SHEETS, STAGES, cellText } from '../public/sheets.js';

const xml = value => String(value)
  .replace(/[^\t\n\r\x20-퟿-�\u{10000}-\u{10FFFF}]/gu, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';

const letter = index => (index >= 26 ? letter(Math.floor(index / 26) - 1) : '') + String.fromCharCode(65 + index % 26);
const serial = day => Date.parse(`${day}T00:00:00Z`) / 86400000 + 25569; // Excel counts days from 1900

const STYLE = { text: 0, header: 1, date: 2, link: 3, bold: 4 };
const STAGE_COLORS = { // fill, text
  to_apply: ['FFFFF2CC', 'FF7F6000'], applied: ['FFDDEBF7', 'FF1F4E78'], interview: ['FFE4DFEC', 'FF403151'],
  offer: ['FFE2EFDA', 'FF375623'], closed: ['FFEDEDED', 'FF7B7B7B'],
};

const textCell = (ref, value, style = STYLE.text) =>
  `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(String(value).slice(0, 32000))}</t></is></c>`;

function listSheet(sheet, leads) {
  const links = [];
  const rows = leads.filter(sheet.has).sort(sheet.order).map((lead, r) => {
    const cells = sheet.columns.map((key, c) => {
      const ref = letter(c) + (r + 2);
      const value = cellText(lead, key);
      if (value === '') return '';
      if (COLUMNS[key].type === 'date') return `<c r="${ref}" s="${STYLE.date}"><v>${serial(value)}</v></c>`;
      if (COLUMNS[key].type === 'link') {
        if (value.length > 2000) return textCell(ref, value.slice(0, 2000)); // Excel's limit for links
        links.push({ ref, url: value });
        return textCell(ref, 'Open', STYLE.link);
      }
      return textCell(ref, value);
    });
    return `<row r="${r + 2}">${cells.join('')}</row>`;
  });
  const last = rows.length + 1;
  const end = letter(sheet.columns.length - 1);
  const header = sheet.columns.map((key, c) => textCell(letter(c) + 1, COLUMNS[key].name, STYLE.header)).join('');
  const colors = Object.keys(STAGE_COLORS).map((stage, i) =>
    `<cfRule type="cellIs" dxfId="${i}" priority="${i + 1}" operator="equal"><formula>"${STAGES[stage]}"</formula></cfRule>`).join('');
  return {
    links,
    body: `${HEAD}<worksheet xmlns="${MAIN}" xmlns:r="${REL}">`
      + '<sheetViews><sheetView workbookViewId="0"><pane xSplit="2" ySplit="1" topLeftCell="C2" activePane="bottomRight" state="frozen"/><selection pane="bottomRight" activeCell="C2" sqref="C2"/></sheetView></sheetViews>'
      + `<cols>${sheet.columns.map((key, c) => `<col min="${c + 1}" max="${c + 1}" width="${COLUMNS[key].width / 7}" customWidth="1"/>`).join('')}</cols>`
      + `<sheetData><row r="1" ht="20" customHeight="1">${header}</row>${rows.join('')}</sheetData>`
      + `<autoFilter ref="A1:${end}${last}"/>`
      + (rows.length ? `<conditionalFormatting sqref="A2:A${last}">${colors}</conditionalFormatting>`
        + `<conditionalFormatting sqref="B2:${end}${last}"><cfRule type="expression" dxfId="5" priority="9"><formula>LEN($${letter(sheet.columns.indexOf('project'))}2)&gt;0</formula></cfRule></conditionalFormatting>`
        + `<dataValidations count="1"><dataValidation type="list" allowBlank="1" showErrorMessage="1" sqref="A2:A${last}"><formula1>"${Object.values(STAGES).join(',')}"</formula1></dataValidation></dataValidations>` : '')
      + (links.length ? `<hyperlinks>${links.map((l, i) => `<hyperlink ref="${l.ref}" r:id="rId${i + 1}"/>`).join('')}</hyperlinks>` : '')
      + '</worksheet>',
  };
}

// Counts by status. These are live formulas, so they follow changes made in Excel.
function summarySheet(leads) {
  const kinds = [['Jobs', 'job'], ['Internships', 'internship']];
  const count = (kind, stage) => leads.filter(l => l.kind === kind && l.status === stage).length;
  const rows = Object.entries(STAGES).map(([stage, name], i) => {
    const r = i + 2;
    return `<row r="${r}">${textCell(`A${r}`, name)}${kinds.map(([sheet, kind], k) =>
      `<c r="${'BC'[k]}${r}"><f>COUNTIF(${sheet}!A:A,A${r})</f><v>${count(kind, stage)}</v></c>`).join('')}</row>`;
  });
  const t = rows.length + 2;
  const total = `<row r="${t}">${textCell(`A${t}`, 'Total', STYLE.bold)}${kinds.map(([, kind], k) =>
    `<c r="${'BC'[k]}${t}" s="${STYLE.bold}"><f>SUM(${'BC'[k]}2:${'BC'[k]}${t - 1})</f><v>${leads.filter(l => l.kind === kind).length}</v></c>`).join('')}</row>`;
  return `${HEAD}<worksheet xmlns="${MAIN}"><cols><col min="1" max="3" width="16" customWidth="1"/></cols>`
    + `<sheetData><row r="1" ht="20" customHeight="1">${['Status', 'Jobs', 'Internships'].map((h, i) => textCell('ABC'[i] + 1, h, STYLE.header)).join('')}</row>${rows.join('')}${total}</sheetData></worksheet>`;
}

const font = (color, extra = '') => `<font>${extra}<sz val="11"/><color rgb="${color}"/><name val="Calibri"/></font>`;
const STYLES = `${HEAD}<styleSheet xmlns="${MAIN}">`
  + '<numFmts count="1"><numFmt numFmtId="164" formatCode="mmm\\ d\\,\\ yyyy"/></numFmts>'
  + `<fonts count="4">${font('FF000000')}${font('FFFFFFFF', '<b/>')}${font('FF0563C1', '<u/>')}${font('FF000000', '<b/>')}</fonts>`
  + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0F5C4C"/></patternFill></fill></fills>'
  + '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs>'
  + '<cellXfs count="5"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>'
  + '<xf numFmtId="164" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="left"/></xf><xf fontId="2" applyFont="1"/><xf fontId="3" applyFont="1"/></cellXfs>'
  + `<dxfs count="${Object.keys(STAGE_COLORS).length + 1}">${Object.values(STAGE_COLORS).map(([fill, text]) =>
    `<dxf><font><color rgb="${text}"/></font><fill><patternFill><bgColor rgb="${fill}"/></patternFill></fill></dxf>`).join('')}<dxf><fill><patternFill><bgColor rgb="FFD3F0E2"/></patternFill></fill></dxf></dxfs></styleSheet>`;

const relations = items => `${HEAD}<Relationships xmlns="${PACKAGE_REL}">${items.map(([type, target, external], i) =>
  `<Relationship Id="rId${i + 1}" Type="${REL}/${type}" Target="${xml(target)}"${external ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`;

function zip(files) {
  const parts = [];
  const directory = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text, 'utf8');
    const packed = deflateRawSync(data);
    const fileName = Buffer.from(name);
    const info = Buffer.alloc(26); // the fields both headers share
    info.writeUInt16LE(20, 0); // version needed
    info.writeUInt16LE(8, 4); // deflate
    info.writeUInt16LE(0x21, 8); // a fixed date: Jan 1, 1980
    info.writeUInt32LE(crc32(data), 10);
    info.writeUInt32LE(packed.length, 14);
    info.writeUInt32LE(data.length, 18);
    info.writeUInt16LE(fileName.length, 22);
    const local = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), info, fileName, packed]);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    directory.push(Buffer.concat([Buffer.from('PK\x01\x02\x14\x00', 'latin1'), info, tail, fileName]));
    parts.push(local);
    offset += local.length;
  }
  const central = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1');
  end.writeUInt16LE(directory.length, 8);
  end.writeUInt16LE(directory.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, central, end]);
}

export function buildWorkbook(leads) {
  const lists = SHEETS.filter(s => s.id !== 'mine').map(s => ({ name: s.name, ...listSheet(s, leads) }));
  const names = [...lists.map(l => l.name), 'Summary'];
  const files = {
    '[Content_Types].xml': `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
      + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
      + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
      + names.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
      + '</Types>',
    '_rels/.rels': relations([['officeDocument', 'xl/workbook.xml']]),
    'xl/workbook.xml': `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${names.map((name, i) =>
      `<sheet name="${name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><calcPr fullCalcOnLoad="1"/></workbook>`,
    'xl/_rels/workbook.xml.rels': relations([...names.map((_, i) => ['worksheet', `worksheets/sheet${i + 1}.xml`]), ['styles', 'styles.xml']]),
    'xl/styles.xml': STYLES,
  };
  lists.forEach((list, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = list.body;
    if (list.links.length) files[`xl/worksheets/_rels/sheet${i + 1}.xml.rels`] = relations(list.links.map(l => ['hyperlink', l.url, true]));
  });
  files[`xl/worksheets/sheet${names.length}.xml`] = summarySheet(leads);
  return zip(files);
}
