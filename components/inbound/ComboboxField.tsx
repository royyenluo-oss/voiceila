"use client";

import { parseOptionPool } from "@/lib/inbound-field-dict";

type Props = {
  id: string;
  label: string;
  value: string;
  optionPool: string;
  dataType: "text" | "number";
  onChange: (value: string) => void;
  error?: string | null;
};

export function ComboboxField({ id, label, value, optionPool, dataType, onChange, error }: Props) {
  const listId = `${id}-datalist`;
  const options = parseOptionPool(optionPool);

  return (
    <label className="block text-xs text-gray-600">
      {label}
      <input
        list={listId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        inputMode={dataType === "number" ? "decimal" : "text"}
        className={`mt-1 w-full rounded-lg border px-2 py-1.5 text-sm ${
          error ? "border-red-400" : "border-gray-300"
        }`}
      />
      <datalist id={listId}>
        {options.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
      {error ? <span className="mt-0.5 text-[11px] text-red-600">{error}</span> : null}
    </label>
  );
}
