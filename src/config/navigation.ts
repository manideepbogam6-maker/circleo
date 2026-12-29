import {
  Bell,
  CalendarHeart,
  CheckSquare,
  FolderKanban,
  Home,
  Hourglass,
  Images,
  Lightbulb,
  MessageCircle,
  Settings,
  User,
  UserPlus,
  Users,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
}

export const primaryNavItems: NavItem[] = [
  { label: 'Dashboard', to: '/', icon: Home },
  { label: 'My Circles', to: '/circles', icon: Users },
  { label: 'Friends', to: '/friends', icon: UserPlus },
  { label: 'Memory Wall', to: '/memories', icon: Images },
  { label: 'Messages', to: '/messages', icon: MessageCircle },
  { label: 'Notifications', to: '/notifications', icon: Bell },
];

export const spaceNavItems: NavItem[] = [
  { label: 'Idea Space', to: '/ideas', icon: Lightbulb },
  { label: 'Projects', to: '/projects', icon: FolderKanban },
  { label: 'Tasks', to: '/tasks', icon: CheckSquare },
  { label: 'Time Capsule', to: '/capsules', icon: Hourglass },
  { label: 'Events & Polls', to: '/events', icon: CalendarHeart },
];

export const secondaryNavItems: NavItem[] = [
  { label: 'Profile', to: '/profile', icon: User },
  { label: 'Privacy & Security', to: '/settings', icon: Settings },
];

export const mobileNavItems: NavItem[] = [
  { label: 'Home', to: '/', icon: Home },
  { label: 'Circles', to: '/circles', icon: Users },
  { label: 'Friends', to: '/friends', icon: UserPlus },
  { label: 'Messages', to: '/messages', icon: MessageCircle },
  { label: 'Profile', to: '/profile', icon: User },
];
