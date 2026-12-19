import { test } from 'node:test';
import assert from 'node:assert/strict';
import mammoth from 'mammoth';
import { buildDocx, fitToPage } from '../src/resume-docx.js';

const profile = {
  name: 'Sam Doe', contact: ['555 0100', 'sam@example.com', '12 Main Street, Miami, FL 33101'],
  education: [{ degree: 'BS Computer Science', school: 'State U', status: 'May 2026' }],
  certifications: ['CompTIA A+'], certificationsInProgress: ['CompTIA CySA+'],
};
const plan = { sections: [{ title: 'Projects', items: [{ entry: { kind: 'project', title: 'Service Desk Lab', org: 'Home lab', dates: 'Dec 2026' },
  bullets: [{ text: 'Reset passwords in Active Directory & logged each ticket.' }] }] }] };

test('the Word file has the resume as real text and bullets, and no home address', async () => {
  const file = await buildDocx(profile, { title: 'IT Help Desk' }, plan);
  const { value: html } = await mammoth.convertToHtml({ buffer: file });
  assert.match(html, /Sam Doe/);
  assert.match(html, /In progress: <\/strong>CompTIA CySA\+/);
  assert.match(html, /<li>Reset passwords in Active Directory &amp; logged each ticket\.<\/li>/);
  assert.doesNotMatch(html, /Main Street/);
});

test('a short resume gets bigger text and spacing, a long one stays as it is', () => {
  const short = fitToPage([{ kind: 'name', text: 'Sam' }, { kind: 'bullet', text: 'One bullet.' }]);
  assert.ok(short.fs > 1 && short.gap > 1);
  const long = fitToPage(Array.from({ length: 80 }, () => ({ kind: 'bullet', text: 'x'.repeat(200) })));
  assert.deepEqual(long, { fs: 1, lh: 1, gap: 1 });
});

test('a line too long to share with its date puts the date on the next line', async () => {
  const long = { ...profile, education: [{ degree: 'Master of Science in Computer Engineering (Emerging Technologies)', school: 'Florida International University', status: 'Expected May 2027' }] };
  const { value } = await mammoth.convertToHtml({ buffer: await buildDocx(long, { title: 'x' }, plan) });
  assert.match(value, /University<br \/>\s*Expected May 2027/);
});
