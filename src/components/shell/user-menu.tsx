"use client";

import { useRouter } from "next/navigation";
import { LogOut, Monitor, Moon, Repeat, Sun } from "lucide-react";
import { useSignedIn } from "@/components/session-provider";
import { useTheme, type ThemeChoice } from "@/components/theme";
import { Avatar } from "@/components/ui/avatar";
import { MenuItem, Popover } from "@/components/ui/popover";
import { ROLE_LABELS } from "@/lib/auth/permissions";
import { cn } from "@/lib/utils";

const THEMES: { value: ThemeChoice; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

export function UserMenu() {
  const { user, signOut } = useSignedIn();
  const [theme, setTheme] = useTheme();
  const router = useRouter();

  return (
    <Popover
      className="w-64"
      trigger={(open, toggle) => (
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-label="Account menu"
          className="flex items-center gap-2 rounded-md p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          <Avatar name={user.name} />
          <span className="hidden text-left lg:block">
            <span className="block text-sm leading-tight font-medium">{user.name}</span>
            <span className="block text-xs leading-tight text-zinc-500">{ROLE_LABELS[user.role]}</span>
          </span>
        </button>
      )}
    >
      {(close) => (
        <div>
          <div className="px-2 py-2">
            <p className="text-sm font-medium">{user.name}</p>
            <p className="truncate text-xs text-zinc-500">{user.email}</p>
          </div>
          <div className="my-1 border-t border-zinc-100 dark:border-zinc-800" />
          <p className="px-2 pt-1 pb-1.5 text-xs font-medium text-zinc-500">Theme</p>
          <div className="grid grid-cols-3 gap-1 px-1 pb-1" role="radiogroup" aria-label="Theme">
            {THEMES.map(({ value, label, icon: Icon }) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={theme === value}
                onClick={() => setTheme(value)}
                className={cn(
                  "flex flex-col items-center gap-1 rounded-md py-1.5 text-xs",
                  theme === value
                    ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-200"
                    : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800",
                )}
              >
                <Icon className="h-4 w-4" aria-hidden />
                {label}
              </button>
            ))}
          </div>
          <div className="my-1 border-t border-zinc-100 dark:border-zinc-800" />
          <MenuItem
            onClick={() => {
              close();
              router.push("/login/?switch=1");
            }}
          >
            <Repeat className="h-4 w-4" aria-hidden /> Switch user
          </MenuItem>
          <MenuItem
            onClick={() => {
              close();
              signOut();
            }}
          >
            <LogOut className="h-4 w-4" aria-hidden /> Sign out
          </MenuItem>
        </div>
      )}
    </Popover>
  );
}
