export interface UserProfile {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  class_name: string;
  role: 'student' | 'staff' | 'admin' | string;
  is_adherent: boolean;
  pass_secret: string;
}

export interface ManagedUserItem {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  class_name: string;
  role: 'student' | 'staff' | 'admin' | string;
  is_adherent: boolean;
  adherent_validated_at: number | null;
  adherent_validated_by: string | null;
  created_at: number;
}

export interface AuthResponse {
  token: string;
  user: UserProfile;
}

export interface FoyerStatus {
  is_open: boolean;
  staff_note: string;
  updated_at: string;
  server_time?: number;
}

export interface VerifyPassResponse {
  valid: boolean;
  reason: string | null;
  student: {
    id: string;
    first_name: string;
    last_name: string;
    class_name: string;
    role: string;
    is_adherent: boolean;
  } | null;
}

export interface AccessLogItem {
  id: string;
  student_first_name: string;
  student_last_name: string;
  student_class: string;
  scanned_at: number;
}

export interface AccessLogsResponse {
  today_count: number;
  logs: AccessLogItem[];
}

export interface ConsoleItem {
  id: string;
  name: string;
  games_info: string;
  is_active: boolean;
  price_per_player_cents: number;
  terms_text: string;
}

export interface OpeningWindowItem {
  id: string;
  day_of_week: number;
  start_minute: number;
  end_minute: number;
  label: string;
}

export interface PlayerOption {
  id: string;
  first_name: string;
  last_name: string;
  class_name: string;
  is_adherent: boolean;
}

export interface ConsoleBookingItem {
  id: string;
  console_id: string;
  console_name: string;
  user_id: string;
  user_first_name: string;
  user_last_name: string;
  user_class: string;
  player_count: number;
  co_player_ids: string[];
  co_players: string;
  price_cents: number;
  is_paid: boolean;
  start_at: number;
  end_at: number;
  checked_in: boolean;
}

export interface ConsoleCashboxSummary {
  today_paid_cents: number;
  today_pending_cents: number;
  today_paid_sessions: number;
  month_paid_cents: number;
}

export interface AnnouncementItem {
  id: string;
  title: string;
  body: string;
  tag: string;
  is_pinned: boolean;
  author_name: string;
  created_at: number;
}

export interface PollOptionItem {
  id: string;
  label: string;
  votes: number;
}

export interface PollItem {
  id: string;
  question: string;
  is_open: boolean;
  created_by_name: string;
  created_at: number;
  total_votes: number;
  my_option_id: string | null;
  options: PollOptionItem[];
}