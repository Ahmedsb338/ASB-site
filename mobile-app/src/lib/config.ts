const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anon = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
if (!url || !anon) {
  throw new Error('Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY (see .env.example). Never use a service-role key here.');
}
export const SUPABASE_URL: string = url;
export const SUPABASE_ANON_KEY: string = anon;
export const FUNCTIONS_URL = `${SUPABASE_URL}/functions/v1`;
