import { useId, useState, useEffect, useRef, type ChangeEvent } from "react";
import { SettingRow } from "./SettingRow";
import "./SettingPrimitives.css";

export interface SettingNumberInputProps {
  label: string;
  description?: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  onChange: (value: number) => void;
  disabled?: boolean;
  id?: string;
}

/**
 * 数値設定を行うインプットコンポーネント（単位表示対応）
 */
export function SettingNumberInput({
  label,
  description,
  value,
  min,
  max,
  step = 1,
  unit,
  onChange,
  disabled = false,
  id,
}: SettingNumberInputProps) {
  const autoId = useId();
  const inputId = id || `setting-number-${autoId}`;
  const descId = description ? `${inputId}-desc` : undefined;
  const [inputValue, setInputValue] = useState(() => String(value));
  const isFocusedRef = useRef(false);

  useEffect(() => {
    if (!isFocusedRef.current) {
      setInputValue(String(value));
    }
  }, [value]);

  const clampValue = (num: number): number => {
    let next = num;
    if (min !== undefined) next = Math.max(min, next);
    if (max !== undefined) next = Math.min(max, next);
    return next;
  };

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const rawStr = e.target.value;
    setInputValue(rawStr);
    const raw = parseFloat(rawStr);
    if (Number.isNaN(raw)) {
      if ((min === undefined || 0 >= min) && (max === undefined || 0 <= max)) {
        onChange(0);
      }
      return;
    }
    onChange(clampValue(raw));
  };

  const handleFocus = () => {
    isFocusedRef.current = true;
  };

  const handleBlur = () => {
    isFocusedRef.current = false;
    const raw = parseFloat(inputValue);
    const fallback = min !== undefined ? min : 0;
    const clamped = clampValue(Number.isNaN(raw) ? fallback : raw);
    setInputValue(String(clamped));
    if (clamped !== value) {
      onChange(clamped);
    }
  };

  return (
    <SettingRow
      label={label}
      description={description}
      htmlFor={inputId}
      descriptionId={descId}
      layout="horizontal"
    >
      <div className="setting-number-container">
        <input
          id={inputId}
          type="number"
          className="settings-input setting-number-input"
          min={min}
          max={max}
          step={step}
          value={inputValue}
          disabled={disabled}
          onChange={handleChange}
          onFocus={handleFocus}
          onBlur={handleBlur}
          aria-describedby={descId}
        />
        {unit && <span className="setting-number-unit">{unit}</span>}
      </div>
    </SettingRow>
  );
}
