/** Tabler's icons the app has none of (MIT License, Copyright (c) Paweł
 * Kuna), drawn as Tabler draws them, and two of our own: the half-filled
 * circle of a task in progress and the bars of a priority. */
import type { ReactNode, SVGProps } from "react";
import {
  BookIcon,
  BrainIcon,
  BrowserIcon,
  BulbIcon,
  CalendarIcon,
  ChartBarIcon,
  ChatCircleIcon,
  CloudIcon,
  CodeIcon,
  CpuIcon,
  CrownIcon,
  DeviceMobileIcon,
  DiceIcon,
  EnvelopeIcon,
  EyeIcon,
  FileTextIcon,
  FlagIcon,
  FolderSimpleIcon,
  GaugeIcon,
  GearIcon,
  GitBranchIcon,
  GlobeIcon,
  HashIcon,
  HeadphonesIcon,
  HexagonIcon,
  ImageIcon,
  LightningIcon,
  LinkIcon,
  LockIcon,
  MicrophoneIcon,
  MonitorIcon,
  MoonIcon,
  NoteIcon,
  PackageIcon,
  PaletteIcon,
  PresentationIcon,
  PuzzleIcon,
  RobotIcon,
  ServerIcon,
  ShieldIcon,
  SparklesIcon,
  StorefrontIcon,
  SunIcon,
  TableIcon,
  TelescopeIcon,
  TerminalWindowIcon,
  TicketIcon,
  UsersIcon,
  VideoCameraIcon,
  WrenchIcon,
} from "../../src/shared/design-system/icons/index";
import type { Priority } from "./model";

type Props = SVGProps<SVGSVGElement> & { size?: number };

function Outline({
  size = 16,
  children,
  ...props
}: Props & { children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height={size}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2}
      viewBox="0 0 24 24"
      width={size}
      xmlns="http://www.w3.org/2000/svg"
      {...props}
    >
      {children}
    </svg>
  );
}

const Filled = (props: Props & { children: ReactNode }) => (
  <Outline fill="currentColor" stroke="none" {...props} />
);

/** Modules. */
export const BoxIcon = (props: Props) => (
  <Outline {...props}>
    <path d="M12 3l8 4.5l0 9l-8 4.5l-8 -4.5l0 -9l8 -4.5" />
    <path d="M12 12l8 -4.5" />
    <path d="M12 12l0 9" />
    <path d="M12 12l-8 -4.5" />
  </Outline>
);
export const TagIcon = (props: Props) => (
  <Outline {...props}>
    <path d="M6.5 7.5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0" />
    <path d="M3 6v5.172a2 2 0 0 0 .586 1.414l7.71 7.71a2.41 2.41 0 0 0 3.408 0l5.592 -5.592a2.41 2.41 0 0 0 0 -3.408l-7.71 -7.71a2 2 0 0 0 -1.414 -.586h-5.172a3 3 0 0 0 -3 3" />
  </Outline>
);
/** The board and its tasks. */
export const StackIcon = (props: Props) => (
  <Outline {...props}>
    <path d="M12 4l-8 4l8 4l8 -4l-8 -4" />
    <path d="M4 12l8 4l8 -4" />
    <path d="M4 16l8 4l8 -4" />
  </Outline>
);
/** Tabler's three columns, as wide as a board is. */
export const KanbanIcon = (props: Props) => (
  <Outline {...props}>
    <path d="M3 7a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2z" />
    <path d="M9 5v14M15 5v14" />
  </Outline>
);
export const ListDetailsIcon = (props: Props) => (
  <Outline {...props}>
    <path d="M13 5h8M13 9h5M13 15h8M13 19h5" />
    <path d="M3 5a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z" />
    <path d="M3 15a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z" />
  </Outline>
);
export const FilterIcon = (props: Props) => (
  <Outline {...props}>
    <path d="M4 6h16" />
    <path d="M6 12h12" />
    <path d="M9 18h6" />
  </Outline>
);
export const TaskIcon = (props: Props) => (
  <Outline {...props}>
    <path d="M3 5a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-14" />
    <path d="M9 12l2 2l4 -4" />
  </Outline>
);
export const ImprovementIcon = (props: Props) => (
  <Outline {...props}>
    <path d="M16 12l-4 -4l-4 4" />
    <path d="M12 16v-8" />
    <path d="M3 5a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-14" />
  </Outline>
);
export const BugIcon = (props: Props) => (
  <Outline {...props}>
    <path d="M9 9v-1a3 3 0 0 1 6 0v1" />
    <path d="M8 9h8a6 6 0 0 1 1 3v3a5 5 0 0 1 -10 0v-3a6 6 0 0 1 1 -3" />
    <path d="M3 13l4 0" />
    <path d="M17 13l4 0" />
    <path d="M12 20l0 -6" />
    <path d="M4 19l3.35 -2" />
    <path d="M20 19l-3.35 -2" />
    <path d="M4 7l3.75 2.4" />
    <path d="M20 7l-3.75 2.4" />
  </Outline>
);
export const OverdueIcon = (props: Props) => (
  <Outline {...props}>
    <path d="M20.986 12.502a9 9 0 1 0 -5.973 7.98" />
    <path d="M12 7v5l3 3" />
    <path d="M19 16v3" />
    <path d="M19 22v.01" />
  </Outline>
);
const UrgentIcon = (props: Props) => (
  <Filled {...props}>
    <path d="M19 2a3 3 0 0 1 2.995 2.824l.005 .176v14a3 3 0 0 1 -2.824 2.995l-.176 .005h-14a3 3 0 0 1 -2.995 -2.824l-.005 -.176v-14a3 3 0 0 1 2.824 -2.995l.176 -.005h14zm-6.99 13l-.127 .007a1 1 0 0 0 0 1.986l.117 .007l.127 -.007a1 1 0 0 0 0 -1.986l-.117 -.007zm-.01 -8a1 1 0 0 0 -.993 .883l-.007 .117v4l.007 .117a1 1 0 0 0 1.986 0l.007 -.117v-4l-.007 -.117a1 1 0 0 0 -.993 -.883z" />
  </Filled>
);
export const DoneIcon = (props: Props) => (
  <Filled {...props}>
    <path d="M17 3.34a10 10 0 1 1 -14.995 8.984l-.005 -.324l.005 -.324a10 10 0 0 1 14.995 -8.336zm-1.293 5.953a1 1 0 0 0 -1.32 -.083l-.094 .083l-3.293 3.292l-1.293 -1.292l-.094 -.083a1 1 0 0 0 -1.403 1.403l.083 .094l2 2l.094 .083a1 1 0 0 0 1.226 0l.094 -.083l4 -4l.083 -.094a1 1 0 0 0 -.083 -1.32z" />
  </Filled>
);
export const InProgressIcon = (props: Props) => (
  <Outline {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor" />
  </Outline>
);

const BARS: Record<Exclude<Priority, "urgent">, number> = {
  none: 0,
  low: 2,
  medium: 3,
  high: 4,
};
export function PriorityBars({
  priority,
  size = 16,
}: {
  priority: Priority;
  size?: number;
}) {
  if (priority === "urgent") return <UrgentIcon size={size} />;
  return (
    <svg aria-hidden="true" height={size} viewBox="0 0 16 16" width={size}>
      {[0, 1, 2, 3].map((bar) => (
        <rect
          fill="currentColor"
          height={4 + bar * 2.7}
          key={bar}
          opacity={bar < BARS[priority] ? 1 : 0.28}
          rx="1"
          width="2.6"
          x={1 + bar * 3.8}
          y={11 - bar * 2.7}
        />
      ))}
    </svg>
  );
}

/** What a project's icon can be, by the name the board keeps. */
export const PROJECT_ICONS = {
  folder: FolderSimpleIcon,
  globe: GlobeIcon,
  browser: BrowserIcon,
  monitor: MonitorIcon,
  mobile: DeviceMobileIcon,
  code: CodeIcon,
  terminal: TerminalWindowIcon,
  branch: GitBranchIcon,
  server: ServerIcon,
  cloud: CloudIcon,
  cpu: CpuIcon,
  robot: RobotIcon,
  brain: BrainIcon,
  sparkles: SparklesIcon,
  bolt: LightningIcon,
  bulb: BulbIcon,
  puzzle: PuzzleIcon,
  package: PackageIcon,
  wrench: WrenchIcon,
  gear: GearIcon,
  gauge: GaugeIcon,
  chart: ChartBarIcon,
  table: TableIcon,
  presentation: PresentationIcon,
  file: FileTextIcon,
  note: NoteIcon,
  book: BookIcon,
  link: LinkIcon,
  hash: HashIcon,
  chat: ChatCircleIcon,
  envelope: EnvelopeIcon,
  users: UsersIcon,
  calendar: CalendarIcon,
  flag: FlagIcon,
  ticket: TicketIcon,
  storefront: StorefrontIcon,
  palette: PaletteIcon,
  image: ImageIcon,
  video: VideoCameraIcon,
  microphone: MicrophoneIcon,
  headphones: HeadphonesIcon,
  dice: DiceIcon,
  crown: CrownIcon,
  shield: ShieldIcon,
  lock: LockIcon,
  eye: EyeIcon,
  telescope: TelescopeIcon,
  sun: SunIcon,
  moon: MoonIcon,
  hexagon: HexagonIcon,
} as const;
export type ProjectIcon = keyof typeof PROJECT_ICONS;
export const isProjectIcon = (name: string): name is ProjectIcon =>
  Object.hasOwn(PROJECT_ICONS, name);
