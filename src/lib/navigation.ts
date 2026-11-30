import {
  ChartColumn,
  Clock,
  FileText,
  Home,
  MoreHorizontal,
  Package,
  Receipt,
  Settings,
  ShoppingCart,
  UsersRound,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  title: string;
  href: string;
  icon: LucideIcon;
  /** Bottom nav ke liye chhota label (mobile) */
  shortLabel?: string;
};

/**
 * Mobile bottom bar — sirf 5 fixed items.
 */
export const NAV_ITEMS: NavItem[] = [
  { title: "Home", href: "/", icon: Home },
  { title: "Stock", href: "/stock", icon: Package, shortLabel: "Stock" },
  { title: "Sale", href: "/sale", icon: ShoppingCart, shortLabel: "Sale" },
  { title: "Pending", href: "/pending", icon: Clock, shortLabel: "Pending" },
  { title: "More", href: "/more", icon: MoreHorizontal, shortLabel: "More" },
];

/**
 * Desktop sidebar — bottom bar items + Products + Settings.
 */
export const SIDEBAR_ITEMS: NavItem[] = [
  NAV_ITEMS[0],
  NAV_ITEMS[1],
  NAV_ITEMS[2],
  { title: "Sales", href: "/sales", icon: Receipt },
  { title: "Total Business", href: "/business", icon: ChartColumn },
  { title: "Staff Sales", href: "/staff", icon: UsersRound },
  { title: "Products", href: "/products", icon: Package },
  { title: "Reports", href: "/reports", icon: FileText },
  NAV_ITEMS[3],
  { title: "Settings", href: "/settings", icon: Settings },
  NAV_ITEMS[4],
];

export const APP_NAME = "CODRENIX AGENCY ERP";
export const APP_SHORT_NAME = "CODRENIX";
