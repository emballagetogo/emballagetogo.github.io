// Supabase connection for Emballage To Go Library.
// The publishable key is meant to be public: access is protected by the
// team password (Supabase Auth) and the row-level security rules in supabase/schema.sql.
window.ETG_CONFIG = {
  SUPABASE_URL: "https://kglkmdrzrwrjuenmohbj.supabase.co",
  SUPABASE_KEY: "sb_publishable_YijMFoAH2ZfpH5LBoiVH2g_L5sMNQhQ",
  TEAM_EMAIL: "team@emballagetogo.app",
  // Commercial team shown on every client page ("اتصل بالقسم التجاري").
  COMMERCIALS: [
    { name: "المسؤولة التجارية 1", phone: "" },
    { name: "المسؤولة التجارية 2", phone: "" },
    { name: "المسؤولة التجارية 3", phone: "" }
  ]
};
