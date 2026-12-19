import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseResume } from '../src/base-resume.js';
import { parseNotes, matchTips } from '../src/video-tips.js';
import { safeContact } from '../src/resume.js';

test('reads a resume into contact, jobs, bullets, skills and certifications', () => {
  const html = '<p>Sam Doe</p><p>|555 0100|sam@example.com|linkedin.com/in/sam</p><h1>Education</h1><p><strong>State U|</strong>May 2026 BS CS</p>'
    + '<p><strong>Relevant Coursework: </strong>Networks</p><h1>Professional Experience</h1><p><strong>Shop	</strong>June 2024 - Present</p><p><em>Clerk</em></p>'
    + '<ul><li>Helped customers</li></ul><p><em>Freelance IT for offices:</em></p><ul><li>Set up PCs</li></ul>'
    + '<h1>Skills</h1><p><strong>Skills: </strong>Python, SQL</p><p><strong>Certifications:</strong> CompTIA A+; Net+</p>';
  const r = parseResume(html);
  assert.equal(r.name, 'Sam Doe');
  assert.deepEqual(r.contact, ['555 0100', 'sam@example.com', 'linkedin.com/in/sam']);
  assert.equal(r.coursework, 'Networks');
  assert.equal(r.entries.length, 2);
  assert.deepEqual([r.entries[0].org, r.entries[0].title, r.entries[0].dates, r.entries[0].bullets], ['Shop', 'Clerk', 'June 2024 - Present', ['Helped customers']]);
  assert.equal(r.entries[1].dates, '', 'undated work does not borrow the last dates');
  assert.deepEqual(r.certifications, ['CompTIA A+', 'Net+']);
});

test('never prints a home address', () => {
  assert.deepEqual(safeContact(['12 Oak Ave Apt 3', 'Miami, FL', '[City], FL', '33101', '555 0100', 'a@b.c', 'github.com/x']), ['555 0100', 'a@b.c', 'github.com/x']);
});

test('ranks every piece of every video against the job', () => {
  const md = '# Help Desk Video: what is said and shown\n\n## 0:00 to 0:30 (a.jpg)\n\nSaid [0:00]: You need troubleshooting and customer service.\n\nHis list on screen:\n> IT Support Specialist\n> Troubleshooting\n\n## 0:30 to 1:00 (b.jpg)\n\nSaid [0:00]: You need troubleshooting and customer service.\n\nSaid [0:31]: I like chess.\n';
  const v = parseNotes(md, 'abc');
  assert.equal(v.pieces.length, 2, 'a piece shown in two sections counts once');
  const r = matchTips({ wanted: ['Troubleshooting', 'Customer service'], words: ['support'], videos: [v] });
  assert.equal(r.pieces, 3);
  assert.equal(r.ranked[0].kind, 'list');
  assert.ok(!r.ranked.some(t => t.text.includes('chess')) || r.ranked.at(-1).text.includes('chess'));
});
