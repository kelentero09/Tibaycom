'use client';

import { useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { cn } from '@/lib/utils';

type Props = {
  id: string;
  /** The chosen option, or '' for none. */
  value: string;
  options: string[];
  onChange: (value: string) => void;
  /** Shown in the empty field. */
  placeholder: string;
  /** Text of a first row that clears the choice (e.g. "Anywhere"). Leave out when a choice is required. */
  clearLabel?: string;
  disabled?: boolean;
  className?: string;
  /** Extra classes for the text field itself, e.g. to sit borderless inside a larger search bar. */
  inputClassName?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean | 'true' | 'false';
  'aria-required'?: boolean | 'true' | 'false';
};

const MAX_SHOWN = 100;

/**
 * A dropdown you can type in: the list narrows as you type, so one of 80-odd provinces or a long list of towns is
 * found in a few letters. Follows the ARIA combobox pattern (arrow keys, Enter, Escape).
 */
export function Combobox({ id, value, options, onChange, placeholder, clearLabel, disabled, className, inputClassName, ...aria }: Props) {
  const listId = `${useId()}-list`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  /** `null` while the field just shows the chosen value; a string once the person starts typing. */
  const [typed, setTyped] = useState<string | null>(null);
  const [active, setActive] = useState(0);

  const matches = useMemo(() => {
    const needle = (typed ?? '').trim().toLowerCase();
    if (!needle) return options.slice(0, MAX_SHOWN);
    // Every typed word must appear, in any order: "cebu city" finds "City of Cebu, Cebu".
    const words = needle.split(/[\s,]+/).filter(Boolean);
    const found = options.filter((o) => {
      const text = o.toLowerCase();
      return words.every((w) => text.includes(w));
    });
    // Best first: the name starts with what was typed; then every word is in the name itself (the part before the
    // comma), so "cebu city" puts "City of Cebu, Cebu" ahead of other cities in Cebu; then the rest.
    const rank = (o: string) => {
      const text = o.toLowerCase();
      if (text.startsWith(needle)) return 0;
      const name = text.split(',')[0]!;
      return words.every((w) => name.includes(w)) ? 1 : 2;
    };
    return found
      .map((o, i) => ({ o, i, rank: rank(o) }))
      .sort((a, b) => a.rank - b.rank || a.i - b.i)
      .slice(0, MAX_SHOWN)
      .map((x) => x.o);
  }, [options, typed]);
  // The clearing row is hidden while typing so the first match is one Enter away.
  const rows = typed?.trim() || !clearLabel ? matches : ['', ...matches];

  const close = () => {
    setOpen(false);
    setTyped(null);
  };
  const choose = (next: string) => {
    close();
    if (next !== value) onChange(next);
  };

  return (
    <div className={cn('relative', className)}>
      <input
        ref={inputRef}
        id={id}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && rows.length ? `${listId}-${active}` : undefined}
        autoComplete="off"
        disabled={disabled}
        placeholder={placeholder}
        value={typed ?? value}
        className={cn('h-11 w-full rounded-md border border-input bg-background pl-3 pr-16 text-base placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive sm:text-sm', inputClassName)}
        onFocus={(e) => {
          setOpen(true);
          setActive(0);
          e.currentTarget.select();
        }}
        onBlur={close}
        onChange={(e) => {
          setTyped(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (!open) return setOpen(true);
            const step = e.key === 'ArrowDown' ? 1 : -1;
            setActive((i) => (rows.length ? (i + step + rows.length) % rows.length : 0));
          } else if (e.key === 'Enter' && open) {
            // Enter picks the highlighted row instead of submitting the form around it.
            e.preventDefault();
            if (rows.length) choose(rows[active] ?? '');
          } else if (e.key === 'Escape' && open) {
            e.preventDefault();
            close();
          }
        }}
        {...aria}
      />
      {value && !disabled && clearLabel && (
        <button
          type="button"
          aria-label={`Clear ${value}`}
          className="absolute right-8 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
          // mousedown, not click: the field must not lose focus (and close) before the choice is cleared.
          onMouseDown={(e) => {
            e.preventDefault();
            choose('');
            inputRef.current?.focus();
          }}
        >
          <X className="size-4" aria-hidden />
        </button>
      )}
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      {open && !disabled && (
        <ul id={listId} role="listbox" aria-label={placeholder} className="absolute inset-x-0 top-full z-30 mt-1 max-h-64 overflow-y-auto rounded-md border bg-background py-1 text-sm shadow-lift">
          {rows.length === 0 && <li className="px-3 py-2 text-muted-foreground">{options.length ? 'No place matches. Check the spelling.' : 'Loading…'}</li>}
          {rows.map((option, i) => (
            <li
              key={option || '__any'}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={option === value}
              className={cn('flex min-h-10 cursor-pointer items-center justify-between gap-2 px-3', i === active && 'bg-muted', !option && 'text-muted-foreground')}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(option);
                inputRef.current?.blur();
              }}
            >
              {option || clearLabel}
              {option && option === value && <Check className="size-4 shrink-0 text-accent" aria-hidden />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
