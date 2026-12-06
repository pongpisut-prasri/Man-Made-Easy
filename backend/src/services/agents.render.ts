export interface SkillInput {
  name: string;
  description: string;
  sections: { type: string; body: string }[];
}

const j = JSON.stringify; // a JSON string is a valid YAML double-quoted scalar; inputs are pre-validated (design 3.1)

/** Renders SKILL.md. Pure: frontmatter values are JSON-quoted, section bodies are verbatim. */
export function renderSkillMd(a: SkillInput): string {
  let out = `---\nname: ${j(a.name)}\ndescription: ${j(a.description)}\n---\n`;
  for (const s of a.sections) out += `\n## ${s.type}\n\n${s.body}${s.body.endsWith('\n') ? '' : '\n'}`;
  return out;
}
