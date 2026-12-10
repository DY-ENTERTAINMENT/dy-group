import type { LucideIcon } from 'lucide-react';
import type { RegionFeaturePermissionKey } from '../services/permission-runtime.service';
import {
  BookOpen,
  Brush,
  CalendarCheck2,
  CalendarDays,
  ClipboardList,
  ClipboardCheck,
  Clock3,
  BarChart3,
  Database,
  FileClock,
  Home,
  ListChecks,
  MapPin,
  MonitorDot,
  Palette,
  Route,
  Settings,
  Sparkles,
  UserCheck,
  UserRound,
  UsersRound,
} from 'lucide-react';

export type MenuItem = {
  key: string;
  label: string;
  path: string;
  icon: LucideIcon;
  section?: string;
  group?: string;
  disabled?: boolean;
  permissionKey?: string;
  regionFeaturePermissionKey?: RegionFeaturePermissionKey;
};

export const employeeHandbookEnabled = import.meta.env.PROD || import.meta.env.VITE_EMPLOYEE_HANDBOOK_ENABLED === 'true';

export const menuItems: MenuItem[] = [
  {
    key: 'dashboard',
    label: '首页',
    path: '/dashboard',
    icon: Home,
  },
  ...(employeeHandbookEnabled ? [{
    key: 'employee-handbook',
    label: '员工手册',
    path: '/employee-handbook',
    icon: BookOpen,
  }] : []),
  {
    key: 'schedule',
    label: '休假日历',
    path: '/schedule',
    icon: CalendarDays,
  },
  {
    key: 'attendance',
    label: '打卡',
    path: '/attendance',
    icon: Clock3,
  },
  {
    key: 'leave',
    label: '请假',
    path: '/leave',
    icon: FileClock,
  },
  {
    key: 'work-time-adjustment-employee',
    label: '工时调整',
    path: '/work-time-adjustment',
    icon: Clock3,
    regionFeaturePermissionKey: 'work-time-adjustment-employee',
  },
  {
    key: 'itinerary',
    label: '行程表',
    path: '/itinerary',
    icon: Route,
  },
  {
    key: 'scout-recruiting-data',
    label: '招募数据',
    path: '/tools/scout/recruiting-data',
    icon: Sparkles,
    section: '工作工具',
    group: '星探',
  },
  {
    key: 'scout-recruit-list',
    label: '名单',
    path: '/tools/scout/recruit-list',
    icon: ListChecks,
    section: '工作工具',
    group: '星探',
  },
  {
    key: 'scout-onboarding',
    label: '入公会登记管理',
    path: '/tools/scout/onboarding',
    icon: UserCheck,
    section: '工作工具',
    group: '星探',
  },
  {
    key: 'scout-streamer-stats',
    label: '主播统计',
    path: '/tools/scout/streamer-stats',
    icon: Database,
    section: '工作工具',
    group: '星探',
  },
  {
    key: 'agent-revenue-data',
    label: '流水数据',
    path: '/tools/agent/revenue-data',
    icon: BarChart3,
    section: '工作工具',
    group: '经纪人',
  },
  {
    key: 'agent-creator-data',
    label: '主播数据',
    path: '/tools/agent/creator-data',
    icon: Database,
    section: '工作工具',
    group: '经纪人',
  },
  {
    key: 'agent-monthly-kpi',
    label: '主播月度 KPI',
    path: '/tools/agent/monthly-kpi',
    icon: BarChart3,
    section: '工作工具',
    group: '经纪人',
  },
  {
    key: 'agent-creator-activity-calendar',
    label: '主播活动总日历',
    path: '/tools/agent/activity-calendar',
    icon: CalendarDays,
    section: '工作工具',
    group: '经纪人',
  },
  {
    key: 'agent-adjustment-requests',
    label: '主播资料调整申请',
    path: '/tools/agent/adjustment-requests',
    icon: ClipboardList,
    section: '工作工具',
    group: '经纪人',
  },
  {
    key: 'agent-design-requests',
    label: '美工申请',
    path: '/tools/agent/design-requests',
    icon: Brush,
    section: '工作工具',
    group: '经纪人',
  },
  {
    key: 'designer-intake',
    label: '接单',
    path: '/tools/designer/intake',
    icon: Brush,
    section: '工作工具',
    group: '美工',
  },
  {
    key: 'designer-progress',
    label: '进度',
    path: '/tools/designer/progress',
    icon: ClipboardList,
    section: '工作工具',
    group: '美工',
  },
  { key: 'designer-production', label: '制作进度', path: '/tools/designer/production', icon: ClipboardList, section: '工作工具', group: '美工' },
  {
    key: 'staff',
    label: '工作人员',
    path: '/staff',
    icon: UsersRound,
    section: '工作工具',
    group: '人事部',
  },
  {
    key: 'registration-review',
    label: '注册审核',
    path: '/hr/registration-reviews',
    icon: ClipboardCheck,
    section: '工作工具',
    group: '人事部',
  },
  {
    key: 'leave-balance-management',
    label: '假期管理',
    path: '/hr/leave-balances?tab=leave',
    icon: CalendarDays,
    section: '工作工具',
    group: '人事部',
  },
  {
    key: 'attendance-management',
    label: '考勤',
    path: '/hr/attendance',
    icon: ClipboardCheck,
    section: '工作工具',
    group: '人事部',
  },
  {
    key: 'public-holidays',
    label: '公共假期',
    path: '/hr/public-holidays',
    icon: CalendarCheck2,
    section: '工作工具',
    group: '人事部',
  },
  {
    key: 'attendance-locations',
    label: '打卡地点',
    path: '/hr/attendance-locations',
    icon: MapPin,
    section: '工作工具',
    group: '人事部',
  },
  {
    key: 'management-revenue-data',
    label: '总流水数据',
    path: '/management/revenue-data',
    icon: BarChart3,
    section: '管理',
    group: '管理',
  },
  {
    key: 'management-offline-live-rooms',
    label: '线下直播间管理',
    path: '/management/offline-live-rooms',
    icon: MonitorDot,
    section: '管理',
    group: '管理',
  },
  {
    key: 'management-streamer-stats',
    label: '总主播统计',
    path: '/management/streamer-stats',
    icon: Database,
    section: '管理',
    group: '管理',
  },
  {
    key: 'management-creator-adjustment-reviews',
    label: '主播资料调整审批',
    path: '/management/creator-adjustment-reviews',
    icon: ClipboardCheck,
    section: '管理',
    group: '管理',
    permissionKey: 'creator-adjustment-review',
  },
  {
    key: 'management-recruiting-data',
    label: '总招募数据',
    path: '/management/recruiting-data',
    icon: Sparkles,
    section: '管理',
    group: '管理',
  },
  {
    key: 'management-designer', label: '美工管理', path: '/management/designer', icon: Palette,
    section: '管理', group: '管理', permissionKey: 'management-designer',
  },
  ...(employeeHandbookEnabled ? [{
    key: 'management-handbook',
    label: '手册管理',
    path: '/management/handbook',
    icon: BookOpen,
    section: '管理',
    group: '管理',
    permissionKey: 'management-handbook',
  }] : []),
  {
    key: 'settings',
    label: '系统设置',
    path: '/settings',
    icon: Settings,
    section: '管理',
    group: '管理',
  },
];

export const toolGroupOrder = ['星探', '经纪人', '美工', '人事部', '管理'];

export function getMenuPath(key: MenuItem['key']) {
  const item = menuItems.find((menuItem) => menuItem.key === key);

  if (!item) {
    throw new Error(`菜单配置不存在：${key}`);
  }

  return item.path.replace(/^\//, '');
}


