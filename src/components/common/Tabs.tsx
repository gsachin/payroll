"use client";

import type { ReactNode } from "react";

export type TabItem = {
  id: string;
  label: ReactNode;
};

type TabsProps = {
  tabs: TabItem[];
  activeTab: string;
  onChange: (tabId: string) => void;
  children?: ReactNode;
  className?: string;
};

export default function Tabs({
  tabs,
  activeTab,
  onChange,
  children,
  className = "",
}: TabsProps) {
  return (
    <div className={className}>
      <div className="flex items-center gap-6 overflow-x-auto border-b border-slate-200">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            aria-selected={activeTab === tab.id}
            role="tab"
            className={`shrink-0 border-b-2 px-1 pb-3 text-sm font-semibold transition ${activeTab === tab.id ? "border-blue-600 text-blue-700" : "border-transparent text-slate-600 hover:text-slate-900"}`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {children}
    </div>
  );
}
