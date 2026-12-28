import { useTranslation } from "react-i18next";
import { FavoriteFilter } from "../types";
import "./FavoriteFilterBar.css";

interface FavoriteFilterBarProps {
  value: FavoriteFilter;
  onChange: (filter: FavoriteFilter) => void;
  className?: string;
}

const FILTER_OPTIONS: { value: FavoriteFilter; labelKey: string }[] = [
  { value: "all", labelKey: "favorites.filter_all" },
  { value: "folder", labelKey: "favorites.filter_folder" },
  { value: "image", labelKey: "favorites.filter_image" },
];

export function FavoriteFilterBar({ value, onChange, className = "" }: FavoriteFilterBarProps) {
  const { t } = useTranslation();

  return (
    <div className={`favorite-filter-bar ${className}`.trim()} role="tablist">
      {FILTER_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          role="tab"
          aria-selected={value === option.value}
          className={`favorite-filter-btn ${value === option.value ? "active" : ""}`}
          onClick={() => onChange(option.value)}
        >
          {t(option.labelKey)}
        </button>
      ))}
    </div>
  );
}
