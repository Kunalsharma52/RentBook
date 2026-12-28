
// Supabase connection

const SUPABASE_URL = "https://kunalsharma52.github.io/RentBook/";

const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_BzpWB26ZR-AsFgcgoS7xCw_D95ex7Hq";

// Create Supabase client
const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY
);
