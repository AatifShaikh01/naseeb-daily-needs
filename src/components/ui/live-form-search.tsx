"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";

export function LiveFormSearch({
  initialValue,
  name,
  placeholder,
  label,
}: {
  initialValue: string;
  name: string;
  placeholder: string;
  label: string;
}) {
  const [value, setValue] = useState(initialValue);
  const lastRequestedValue = useRef(initialValue.trim());
  const router = useRouter();

  useEffect(() => {
    const nextValue = value.trim();
    if (nextValue === initialValue.trim() && nextValue === lastRequestedValue.current) return;
    const timer = window.setTimeout(() => {
      const url = new URL(window.location.href);
      if (nextValue) url.searchParams.set(name, nextValue);
      else url.searchParams.delete(name);
      lastRequestedValue.current = nextValue;
      router.replace(`${url.pathname}${url.search}${url.hash}`, { scroll: false });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [initialValue, name, router, value]);

  return (
    <label className="relative block">
      <span className="sr-only">{label}</span>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <input
        type="search"
        name={name}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.preventDefault();
        }}
        placeholder={placeholder}
        aria-label={label}
        className="h-10 w-full rounded-xl border border-border bg-background pl-9 pr-3 text-sm outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring"
      />
    </label>
  );
}
