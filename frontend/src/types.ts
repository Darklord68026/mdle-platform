export interface UserProfile {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  class_name: string;
  role: 'student' | 'staff' | string;
  is_adherent: boolean;
  pass_secret: string;
}

export interface AuthResponse {
  token: string;
  user: UserProfile;
}

export interface FoyerStatus {
  is_open: boolean;
  staff_note: string;
  updated_at: string;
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