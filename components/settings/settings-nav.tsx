"use client";

import {
  BracketsAngle,
  ChatCircleDots,
  EnvelopeSimple,
  HardDrives,
  Key,
  Lightning,
  Robot,
  SlidersHorizontal,
  Tag,
  UserCircle,
  UsersThree,
} from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const SECTIONS = [
  { href: "/settings/ai", label: "AI Setup", icon: Robot, admin: true },
  { href: "/settings/mail", label: "Mail", icon: EnvelopeSimple, admin: true },
  { href: "/settings/telegram", label: "Telegram", icon: ChatCircleDots, admin: true },
  { href: "/settings/storage", label: "Storage", icon: HardDrives, admin: true },
  { href: "/settings/taxonomy", label: "Taxonomy", icon: Tag, admin: false },
  { href: "/settings/rules", label: "Rules", icon: Lightning, admin: true },
  { href: "/settings/users", label: "Users", icon: UsersThree, admin: true },
  { href: "/settings/agents", label: "AI Agents", icon: Key, admin: true },
  { href: "/settings/apis", label: "APIs", icon: BracketsAngle, admin: true },
  { href: "/settings/preferences", label: "Preferences", icon: SlidersHorizontal, admin: false },
  { href: "/settings/account", label: "Account", icon: UserCircle, admin: false },
];

export function SettingsNav({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname();
  return (
    <nav className="settings-nav" aria-label="Settings">
      {SECTIONS.filter((s) => isAdmin || !s.admin).map((s) => (
        <Link
          key={s.href}
          href={s.href}
          className={`settings-navitem${pathname.startsWith(s.href) ? " is-active" : ""}`}
          aria-current={pathname.startsWith(s.href) ? "page" : undefined}
        >
          <s.icon size={18} />
          {s.label}
        </Link>
      ))}
    </nav>
  );
}
