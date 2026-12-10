import { useId, useRef } from 'react';
import { Bold, Heading2, List, ListOrdered } from 'lucide-react';

const formats = [
  { kind: 'heading', label: '小标题', Icon: Heading2 },
  { kind: 'bold', label: '粗体', Icon: Bold },
  { kind: 'list', label: '项目列表', Icon: List },
  { kind: 'ordered', label: '编号列表', Icon: ListOrdered },
] as const;

type BodyFormat = typeof formats[number]['kind'];

export function HandbookBodyEditor({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const id = useId();
  const textarea = useRef<HTMLTextAreaElement>(null);

  function applyFormat(kind: BodyFormat) {
    const input = textarea.current;
    if (!input) return;

    const source = input.value;
    let start = input.selectionStart;
    let end = input.selectionEnd;
    let replacement: string;
    let selectionStart: number;
    let selectionEnd: number;

    if (kind === 'bold') {
      const selection = source.slice(start, end);
      const selected = selection || '粗体文字';
      replacement = selected.split('\n').map(line => line.trim() ? `**${line}**` : line).join('\n');
      selectionStart = start + (start === end ? 2 : 0);
      selectionEnd = start + replacement.length - (start === end ? 2 : 0);
    } else {
      start = start === 0 ? 0 : source.lastIndexOf('\n', start - 1) + 1;
      const lineEnd = source.indexOf('\n', end > start && source[end - 1] === '\n' ? end - 1 : end);
      end = lineEnd < 0 ? source.length : lineEnd;
      const lines = source.slice(start, end).split('\n');
      const formattedLines = lines.map((line, index) => {
        const prefix = kind === 'heading' ? '## ' : kind === 'ordered' ? `${index + 1}. ` : '- ';
        const content = line.replace(/^(?:#{2,3}|[-*]|\d{1,6}\.)[ \t]+/, '');
        return prefix + (content || (kind === 'heading' ? '小标题' : '列表内容'));
      });
      replacement = formattedLines.join('\n');
      selectionStart = start + (lines.length === 1 ? formattedLines[0].indexOf(' ') + 1 : 0);
      selectionEnd = start + replacement.length;
    }

    onChange(source.slice(0, start) + replacement + source.slice(end));
    requestAnimationFrame(() => {
      if (textarea.current !== input) return;
      input.focus();
      input.setSelectionRange(selectionStart, selectionEnd);
    });
  }

  return (
    <div className="hb-body-editor">
      <label htmlFor={id}>正文</label>
      <div className="hb-format-toolbar" role="group" aria-label="正文排版">
        {formats.map(({ kind, label, Icon }) => (
          <button key={kind} type="button" onMouseDown={event => event.preventDefault()} onClick={() => applyFormat(kind)}>
            <Icon size={17} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
      <textarea
        ref={textarea}
        id={id}
        rows={12}
        value={value}
        placeholder="输入文章正文"
        onChange={event => onChange(event.target.value)}
      />
    </div>
  );
}
