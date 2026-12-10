import { useRef } from 'react';
import { Search, X } from 'lucide-react';

type HandbookSearchProps = {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
};

export function HandbookSearch({ label, placeholder, value, onChange }: HandbookSearchProps) {
  const input = useRef<HTMLInputElement>(null);

  return (
    <div className="hb-search">
      <Search size={19} aria-hidden="true" />
      <input
        ref={input}
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={event => onChange(event.target.value)}
      />
      {value && (
        <button
          type="button"
          className="hb-search-clear"
          aria-label="清除搜索"
          onClick={() => { onChange(''); input.current?.focus(); }}
        >
          <X size={18} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
