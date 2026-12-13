import { NavLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { X, ChevronLeft, ChevronRight } from 'lucide-react';
import { useState, useEffect } from 'react';
import { navItems, filterNavItems } from '../lib/navPermissions';
import { useAuthStore } from '../store/authStore';
import { useSettingsStore } from '../store/settingsStore';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

/** Menu labels always start with a capital letter, in every language. */
const capitalizeLabel = (text: string) => (text ? text.charAt(0).toLocaleUpperCase() + text.slice(1) : text);

export default function Sidebar({ isOpen, onClose }: SidebarProps) {
  const { t } = useTranslation();
  const { user } = useAuthStore();
  const { company } = useSettingsStore();

  const [isCollapsed, setIsCollapsed] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('sidebarCollapsed') === 'true';
    }
    return false;
  });

  useEffect(() => {
    localStorage.setItem('sidebarCollapsed', isCollapsed.toString());
  }, [isCollapsed]);

  const filteredNavItems = filterNavItems(user, navItems);

  return (
    <>
      {/* Mobile overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 md:hidden"
          onClick={onClose}
        />
      )}

      {/* Sidebar */}
      <aside className={`fixed inset-y-0 left-0 z-50 ${isCollapsed ? 'w-16' : 'w-64 md:w-56'} bg-card border-r border-border flex flex-col h-full transform transition-all duration-300 ease-in-out md:relative md:translate-x-0 ${isOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className={`px-4 py-5 border-b border-border flex items-center relative ${isCollapsed ? 'justify-center pl-1' : 'justify-between'}`}>
          <div className={`flex items-center justify-start gap-2 overflow-hidden whitespace-nowrap transition-all duration-300 ${isCollapsed ? 'w-11' : 'w-full'}`}>
            {company?.logo ? (
              <img src={company.logo} alt="Logo" className="h-8 w-auto max-w-none object-left object-contain" />
            ) : null}
          </div>

          <button
            className="hidden md:flex absolute -right-3 top-1/2 -translate-y-1/2 w-6 h-6 bg-card border border-border rounded-full items-center justify-center text-text-secondary hover:text-primary hover:border-primary transition-colors z-10"
            onClick={() => setIsCollapsed(!isCollapsed)}
            title={isCollapsed ? t('expand', 'Expand') : t('collapse', 'Collapse')}
          >
            {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>

          <button className="md:hidden text-text-secondary hover:bg-surface p-1 rounded-md" onClick={onClose}>
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1 overflow-x-hidden">
          {filteredNavItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              title={isCollapsed ? (item.labelKey ? t(item.labelKey, 'Payroll & Settlements') : t(item.key)) : undefined}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all group ${
                  isActive
                    ? 'bg-primary text-white font-semibold shadow-md shadow-primary/20'
                    : 'text-text-secondary hover:bg-surface hover:text-primary'
                } ${isCollapsed ? 'justify-center' : 'justify-start'}`
              }
              onClick={() => {
                if (window.innerWidth < 768) {
                  onClose();
                }
              }}
            >
              {({ isActive }) => (
                <>
                  <item.icon className={`w-5 h-5 flex-shrink-0 transition-transform duration-300 ${isActive ? 'scale-110 text-white' : 'group-hover:scale-110'}`} strokeWidth={isActive ? 2.5 : 2} />
                  {!isCollapsed && (
                    <span className={`truncate text-sm capitalize transition-colors ${isActive ? 'text-white' : ''}`}>
                      {capitalizeLabel(item.labelKey ? t(item.labelKey, 'Payroll & Settlements') : t(item.key))}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          ))}
        </nav>
      </aside>
    </>
  );
}
