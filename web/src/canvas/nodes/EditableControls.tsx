import { useEffect, useState, type ChangeEvent } from "react";

/**
 * 画布节点内联编辑控件。
 * 所有交互元素加 `nodrag nowheel` 类，防止 React Flow 拖拽/滚轮劫持。
 * 通过 onChange 回写 node.data（由节点组件用 useReactFlow().updateNodeData）。
 */

export function NodeSelect({
  value,
  options,
  onChange,
  ariaLabel,
}: {
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
  ariaLabel?: string;
}) {
  return (
    <select
      className="pa-edit nodrag nowheel"
      value={value}
      aria-label={ariaLabel}
      onChange={(e: ChangeEvent<HTMLSelectElement>) => onChange(e.target.value)}
      onClick={(e) => e.stopPropagation()}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function NodeNumber({
  value,
  onChange,
  step = 1,
  min,
  max,
  ariaLabel,
}: {
  value: number;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
  ariaLabel?: string;
}) {
  const [draft, setDraft] = useState(Number.isFinite(value) ? String(value) : "");
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(Number.isFinite(value) ? String(value) : "");
    }
  }, [value, focused]);

  const clamp = (n: number) => {
    let out = n;
    if (min != null && out < min) out = min;
    if (max != null && out > max) out = max;
    return out;
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      className="pa-edit pa-edit-num nodrag nowheel"
      value={draft}
      aria-label={ariaLabel}
      onFocus={() => setFocused(true)}
      onChange={(e: ChangeEvent<HTMLInputElement>) => {
        const raw = e.target.value;
        setDraft(raw);
        if (raw === "" || raw === "-" || raw.endsWith(".")) return;
        const parsed = parseFloat(raw);
        if (Number.isFinite(parsed)) {
          onChange(clamp(parsed));
        }
      }}
      onBlur={() => {
        setFocused(false);
        const parsed = parseFloat(draft);
        if (Number.isFinite(parsed)) {
          const clamped = clamp(parsed);
          onChange(clamped);
          setDraft(String(clamped));
        } else {
          setDraft(Number.isFinite(value) ? String(value) : "");
        }
      }}
      data-step={step}
      onClick={(e) => e.stopPropagation()}
    />
  );
}

export function NodeText({
  value,
  onChange,
  placeholder,
  ariaLabel,
  commitOnBlur = false,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  commitOnBlur?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setDraft(value);
  }, [value, focused]);

  return (
    <input
      type="text"
      className="pa-edit nodrag nowheel"
      value={commitOnBlur ? draft : value}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onFocus={() => setFocused(true)}
      onChange={(e: ChangeEvent<HTMLInputElement>) => {
        const v = e.target.value;
        setDraft(v);
        if (!commitOnBlur) onChange(v);
      }}
      onBlur={() => {
        setFocused(false);
        if (commitOnBlur) onChange(draft);
      }}
      onKeyDown={(e) => {
        if (commitOnBlur && e.key === "Enter" && !e.nativeEvent.isComposing) {
          (e.currentTarget as HTMLInputElement).blur();
        }
      }}
      onClick={(e) => e.stopPropagation()}
    />
  );
}

export function NodeToggle({
  checked,
  onChange,
  ariaLabel,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      className={`pa-toggle nodrag nowheel ${checked ? "is-on" : ""}`}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
    >
      <span className="pa-toggle-knob" />
    </button>
  );
}