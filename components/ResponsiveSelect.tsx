"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { ChevronDown } from "lucide-react";

type SelectOption = {
  value: string;
  label: string;
  group?: string;
};

type ResponsiveSelectProps = {
  id?: string;
  name?: string;
  value: string | number | null | undefined;
  options?: SelectOption[];
  onChange: (value: string) => void;
  className?: string;
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  required?: boolean;
  searchable?: boolean;
  allowCustom?: boolean;
  maxLength?: number;
};

type MenuPosition = {
  left: number;
  top: number;
  width: number;
  maxHeight: number;
};

export default function ResponsiveSelect({
  id,
  name,
  value,
  options = [],
  onChange,
  className = "",
  placeholder = "Select an option",
  ariaLabel,
  disabled = false,
  required = false,
  searchable,
  allowCustom = false,
  maxLength,
}: ResponsiveSelectProps) {
  const generatedId = useId();
  const controlId = id || generatedId;
  const listboxId = `${controlId}-options`;
  const searchId = `${controlId}-search`;
  const inputRef = useRef<HTMLInputElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeIndexRef = useRef(0);
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [position, setPosition] = useState<MenuPosition | null>(null);
  const canSearch = searchable ?? options.length > 8;
  const showSearch = canSearch && !allowCustom;
  const trigger = () => allowCustom ? inputRef.current : buttonRef.current;

  const selectedOption = options.find((option) => String(option.value ?? "") === String(value ?? ""));
  const filteredOptions = useMemo(() => {
    const search = query.trim().toLocaleLowerCase();
    return search
      ? options.filter((option) => `${option.group || ""} ${option.label}`.toLocaleLowerCase().includes(search))
      : options;
  }, [options, query]);

  useEffect(() => setMounted(true), []);
  useEffect(() => { activeIndexRef.current = activeIndex; }, [activeIndex]);

  useEffect(() => {
    if (!open) return undefined;

    const updatePosition = () => {
      const rect = trigger()?.getBoundingClientRect();
      if (!rect) return;

      const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
      const viewport = window.visualViewport;
      const viewportHeight = viewport?.height || window.innerHeight;
      const viewportTop = viewport?.offsetTop || 0;
      const maxWidth = Math.max(0, viewportWidth - 16);
      const width = Math.min(Math.max(rect.width, Math.min(320, maxWidth)), maxWidth, 440);
      const below = Math.max(0, viewportTop + viewportHeight - rect.bottom - 8);
      const above = Math.max(0, rect.top - viewportTop - 8);
      const maxHeight = Math.min(360, Math.max(0, viewportHeight - 16));
      const placeAbove = below < Math.min(maxHeight, 240) && above > below;
      const height = Math.min(maxHeight, placeAbove ? above : below);

      setPosition({
        left: Math.max(8, Math.min(rect.left, viewportWidth - width - 8)),
        top: Math.max(viewportTop + 8, placeAbove ? rect.top - height - 4 : rect.bottom + 4),
        width,
        maxHeight: height,
      });
    };

    const closeOnOutsideClick = (event) => {
      if (!trigger()?.contains(event.target as Node) && !menuRef.current?.contains(event.target as Node)) {
        setOpen(false);
        setQuery("");
      }
    };

    updatePosition();
    const frame = window.requestAnimationFrame(() => {
      if (showSearch) searchRef.current?.focus();
      else if (!allowCustom) optionRefs.current[activeIndexRef.current]?.focus();
    });
    window.visualViewport?.addEventListener("resize", updatePosition);
    window.visualViewport?.addEventListener("scroll", updatePosition);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    document.addEventListener("pointerdown", closeOnOutsideClick);

    return () => {
      window.cancelAnimationFrame(frame);
      window.visualViewport?.removeEventListener("resize", updatePosition);
      window.visualViewport?.removeEventListener("scroll", updatePosition);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      document.removeEventListener("pointerdown", closeOnOutsideClick);
    };
  }, [allowCustom, open, showSearch]);

  useEffect(() => {
    if (open && query) setActiveIndex(0);
  }, [open, query]);

  const close = (returnFocus = false) => {
    setOpen(false);
    setQuery("");
    if (returnFocus) window.requestAnimationFrame(() => trigger()?.focus());
  };

  const choose = (option: SelectOption) => {
    onChange(option.value);
    close(true);
  };

  const openMenu = () => {
    if (disabled) return;
    const selectedIndex = options.findIndex((option) => String(option.value ?? "") === String(value ?? ""));
    setActiveIndex(Math.max(0, selectedIndex));
    setQuery(allowCustom ? String(value ?? "") : "");
    setOpen(true);
  };

  const moveFocus = (index: number) => {
    if (!filteredOptions.length) return;
    const nextIndex = Math.max(0, Math.min(index, filteredOptions.length - 1));
    activeIndexRef.current = nextIndex;
    setActiveIndex(nextIndex);
    optionRefs.current[nextIndex]?.focus();
  };

  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement | HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) openMenu();
      else if (allowCustom) moveFocus(activeIndex);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      close();
    } else if (allowCustom && event.key === "Enter" && open) {
      if (filteredOptions[activeIndex]) {
        event.preventDefault();
        choose(filteredOptions[activeIndex]);
      }
    }
  };

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      moveFocus(activeIndex);
    } else if (event.key === "Escape") {
      event.preventDefault();
      close(true);
    } else if (event.key === "Enter" && filteredOptions[activeIndex]) {
      event.preventDefault();
      choose(filteredOptions[activeIndex]);
    }
  };

  const handleOptionKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      moveFocus(index + 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (index === 0 && showSearch) searchRef.current?.focus();
      else if (index === 0 && allowCustom) trigger()?.focus();
      else moveFocus(index - 1);
    } else if (event.key === "Escape") {
      event.preventDefault();
      close(true);
    } else if (event.key === "Home") {
      event.preventDefault();
      moveFocus(0);
    } else if (event.key === "End") {
      event.preventDefault();
      moveFocus(filteredOptions.length - 1);
    }
  };

  return (
    <>
      {name && !allowCustom && <input type="hidden" name={name} value={value ?? ""} />}
      {allowCustom ? (
        <input
          ref={inputRef}
          id={controlId}
          name={name}
          type="text"
          role="combobox"
          aria-label={ariaLabel}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listboxId : undefined}
          aria-activedescendant={open && filteredOptions[activeIndex] ? `${listboxId}-${activeIndex}` : undefined}
          aria-autocomplete="list"
          aria-required={required || undefined}
          disabled={disabled}
          required={required}
          maxLength={maxLength}
          value={value ?? ""}
          placeholder={placeholder}
          autoComplete="off"
          onClick={() => { if (!open) openMenu(); }}
          onChange={(event) => {
            onChange(event.target.value);
            setQuery(event.target.value);
            setOpen(true);
          }}
          onKeyDown={handleTriggerKeyDown}
          className={`block min-h-10 w-full min-w-0 rounded-xl border border-[#dfe5ef] bg-[#fafbfe] px-3 py-2 text-sm font-normal text-[#18223c] outline-none transition focus-visible:border-[#6366f1] focus-visible:ring-2 focus-visible:ring-[#6366f1]/20 disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
        />
      ) : (
        <button
          ref={buttonRef}
          id={controlId}
          type="button"
          role="combobox"
          aria-label={ariaLabel}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listboxId : undefined}
          aria-activedescendant={open && filteredOptions[activeIndex] ? `${listboxId}-${activeIndex}` : undefined}
          aria-required={required || undefined}
          disabled={disabled}
          onClick={() => open ? close() : openMenu()}
          onKeyDown={handleTriggerKeyDown}
          className={`flex min-h-10 w-full min-w-0 items-center justify-between gap-2 rounded-xl border border-[#dfe5ef] bg-[#fafbfe] px-3 py-2 text-left text-sm font-normal text-[#18223c] outline-none transition focus-visible:border-[#6366f1] focus-visible:ring-2 focus-visible:ring-[#6366f1]/20 disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
        >
          <span className="min-w-0 flex-1 whitespace-normal break-words leading-5">
            {selectedOption?.label || placeholder}
          </span>
          <ChevronDown size={16} aria-hidden="true" className={`shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      )}
      {open && mounted && position && createPortal(
        <div
          ref={menuRef}
          className="fixed z-[110] overflow-hidden rounded-xl border border-[#dfe5ef] bg-white text-[#18223c] shadow-xl"
          style={{ left: position.left, top: position.top, width: position.width, maxHeight: position.maxHeight }}
          onBlur={(event) => {
            if (!menuRef.current?.contains(event.relatedTarget as Node) && !trigger()?.contains(event.relatedTarget as Node)) close();
          }}
        >
          {showSearch && (
            <div className="border-b border-[#edf0f5] p-2">
              <input
                ref={searchRef}
                id={searchId}
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={handleSearchKeyDown}
                placeholder="Search options"
                aria-label={`Search ${ariaLabel || "options"}`}
                autoComplete="off"
                className="w-full rounded-lg border border-[#dfe5ef] bg-[#fafbfe] px-3 py-2 text-sm outline-none focus:border-[#6366f1]"
              />
            </div>
          )}
          <div
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel || "Options"}
            className="overflow-y-auto overscroll-contain p-1"
            style={{ maxHeight: Math.max(0, position.maxHeight - (showSearch ? 58 : 0)) }}
          >
            {filteredOptions.length ? filteredOptions.map((option, index) => (
              <button
                key={`${option.value}-${index}`}
                ref={(element) => { optionRefs.current[index] = element; }}
                id={`${listboxId}-${index}`}
                type="button"
                role="option"
                aria-selected={String(option.value ?? "") === String(value ?? "")}
                onFocus={() => setActiveIndex(index)}
                onClick={() => choose(option)}
                onKeyDown={(event) => handleOptionKeyDown(event, index)}
                className={`block w-full rounded-lg px-3 py-2 text-left text-sm leading-5 whitespace-normal break-words hover:bg-[#f5f3ff] focus:bg-[#f5f3ff] focus:outline-none ${String(option.value ?? "") === String(value ?? "") ? "font-bold text-[#5e4bc1]" : "text-[#46516b]"}`}
              >
                {option.group && <span className="mb-0.5 block text-[10px] font-bold uppercase tracking-wide text-[#8993ac]">{option.group}</span>}
                <span className="block">{option.label}</span>
              </button>
            )) : (
              <p className="px-3 py-3 text-sm text-[#73809b]">
                {allowCustom ? "No suggestions. Your text will be kept." : "No options found."}
              </p>
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
