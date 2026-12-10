import type { HandbookArticle } from '../services/handbook.service';

export const handbookCategories: Record<HandbookArticle['category'], string> = {
  company_policy: '公司政策',
  system_guide: '系统使用指南',
};

type BodyBlock =
  | { kind: 'text'; lines: string[] }
  | { kind: 'heading'; level: 2 | 3; text: string }
  | { kind: 'list'; ordered: boolean; entries: { text: string; number?: number }[] };

function renderInline(text: string) {
  return text.split(/(\*\*[^*\n]+\*\*)/g).map((part, index) =>
    index % 2 ? <strong key={index}>{part.slice(2, -2)}</strong> : part,
  );
}

export function HandbookArticleBody({ body }: { body: string }) {
  const blocks: BodyBlock[] = [];

  for (const line of body.split(/\r\n?|\n/)) {
    const heading = /^(#{2,3})[ \t]+(.+)/.exec(line);
    if (heading) {
      blocks.push({ kind: 'heading', level: heading[1].length === 2 ? 2 : 3, text: heading[2] });
      continue;
    }

    const listItem = /^(?:(\d{1,6})\.|[-*])[ \t]+(.+)/.exec(line);
    const previous = blocks[blocks.length - 1];
    if (listItem) {
      const ordered = Boolean(listItem[1]);
      const entry = { text: listItem[2], number: ordered ? Number(listItem[1]) : undefined };
      if (previous?.kind === 'list' && previous.ordered === ordered) {
        previous.entries.push(entry);
      } else {
        blocks.push({ kind: 'list', ordered, entries: [entry] });
      }
    } else if (previous?.kind === 'text') {
      previous.lines.push(line);
    } else {
      blocks.push({ kind: 'text', lines: [line] });
    }
  }

  return (
    <div className="hb-body">
      {blocks.map((block, index) => {
        if (block.kind === 'text') {
          return <p key={index}>{renderInline(block.lines.join('\n'))}</p>;
        }
        if (block.kind === 'heading') {
          const Heading = block.level === 2 ? 'h3' : 'h4';
          return <Heading key={index}>{renderInline(block.text)}</Heading>;
        }
        const List = block.ordered ? 'ol' : 'ul';
        return (
          <List key={index}>
            {block.entries.map((entry, itemIndex) => (
              <li key={itemIndex} value={entry.number}>{renderInline(entry.text)}</li>
            ))}
          </List>
        );
      })}
    </div>
  );
}
