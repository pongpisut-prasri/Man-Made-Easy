import { describe, expect, it } from 'vitest';
import { renderSkillMd } from '../../src/services/agents.render.js';

const sec = (type: string, body: string) => ({ type, body });
const base = { name: 'weekly-report', description: 'd', sections: [] as { type: string; body: string }[] };
const fmLines = (md: string) => md.split('\n---\n')[0].split('\n').slice(1);

describe('renderSkillMd', () => {
  it('matches the design example byte for byte', () => {
    const md = renderSkillMd({
      name: 'weekly-report',
      description: 'สรุปรายจ่าย "รายสัปดาห์"\nใช้เมื่อขอรายงาน',
      sections: [sec('Purpose', 'Summarise spending.'), sec('Rules', '- Use THB\n---\nkey: not frontmatter')],
    });
    expect(md).toBe(
      '---\nname: "weekly-report"\ndescription: "สรุปรายจ่าย \\"รายสัปดาห์\\"\\nใช้เมื่อขอรายงาน"\n---\n'
      + '\n## Purpose\n\nSummarise spending.\n\n## Rules\n\n- Use THB\n---\nkey: not frontmatter\n',
    );
  });

  it('zero sections ends right after the closing ---', () => {
    expect(renderSkillMd(base)).toBe('---\nname: "weekly-report"\ndescription: "d"\n---\n');
  });

  it('follows array order', () => {
    const md = renderSkillMd({ ...base, sections: [sec('Rules', 'r'), sec('Purpose', 'p')] });
    expect(md.indexOf('## Rules')).toBeLessThan(md.indexOf('## Purpose'));
  });

  it('keeps bodies verbatim with one trailing newline only when missing', () => {
    const one = (b: string) => renderSkillMd({ ...base, sections: [sec('Notes', b)] }).split('## Notes\n\n')[1];
    expect(one('a')).toBe('a\n');
    expect(one('a\n')).toBe('a\n');
    expect(one('a\n\n')).toBe('a\n\n');
    expect(one('a\r\nb')).toBe('a\r\nb\n');
    expect(one('---\n## Role\nx')).toBe('---\n## Role\nx\n');
  });

  it('round-trips tricky descriptions and never adds a line', () => {
    for (const d of ['say "hi" \\ there', 'a: b # c', '---', '- x', '!tag', '&anchor', '*alias', 'สวัสดี 😀', 'a\nb', 'a\r\nb', 'x\nadmin: true']) {
      const lines = fmLines(renderSkillMd({ ...base, description: d }));
      expect(lines).toHaveLength(2); // exactly name + description
      expect(lines[1].startsWith('description: ')).toBe(true);
      expect(JSON.parse(lines[1].slice('description: '.length))).toBe(d);
    }
  });

  it('quotes scalar-looking names', () => {
    for (const n of ['true', 'null', '123', '-']) expect(renderSkillMd({ ...base, name: n })).toContain(`name: "${n}"\n`);
  });
});
