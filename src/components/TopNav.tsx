import type { User } from 'firebase/auth';

export type WorkspaceTab = 'workbench' | 'hitl' | 'knowledge' | 'eval';

interface TopNavProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  pendingHitlCount: number;
  user: User | null;
  authLoading: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function TopNav({
  activeTab,
  onSelectTab,
  pendingHitlCount,
  user,
  authLoading,
  onSignIn,
  onSignOut,
}: TopNavProps) {
  const navItems: { id: WorkspaceTab; label: string }[] = [
    { id: 'workbench', label: 'Triage Workbench' },
    {
      id: 'hitl',
      label: pendingHitlCount > 0 ? `HITL Queue (${pendingHitlCount})` : 'HITL Queue',
    },
    { id: 'knowledge', label: 'Context & SOPs' },
    { id: 'eval', label: 'Eval & Audit' },
  ];

  return (
    <header className="bg-white border-b border-slate-200">
      <div className="max-w-[1440px] mx-auto px-4 md:px-6 py-2.5 md:py-0 md:h-16 flex flex-wrap md:flex-nowrap items-center justify-between gap-x-4 gap-y-2 md:gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            onSelectTab('workbench');
          }}
          className="order-1 text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          AegisOps Triage
        </a>

        {/* Zone 2: Concise single-line navigation links */}
        <nav
          aria-label="Primary"
          className="order-3 md:order-2 w-full md:w-auto border-t md:border-t-0 border-slate-100 pt-1.5 md:pt-0 flex items-center gap-5 md:gap-6 overflow-x-auto"
        >
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`py-2 text-xs md:text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                  isActive
                    ? 'border-blue-700 text-slate-900'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="order-2 md:order-3 shrink-0">
          {authLoading ? (
            <span className="text-xs text-slate-500 whitespace-nowrap">Checking session...</span>
          ) : user ? (
            <button
              type="button"
              onClick={onSignOut}
              className="px-3 md:px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
              title={`Signed in as ${user.email ?? 'Operator'}`}
            >
              Sign out ({user.displayName?.split(' ')[0] || 'Operator'})
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="px-3 md:px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
            >
              Sign in with Google
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
