import {createClient} from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm';
export const supabase=createClient('https://xhhgxkwkmfyeukfaiitk.supabase.co','sb_publishable_2KO5FX-RY9gxMGDxg_I9Hg__TI6xA4B',{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,storage:sessionStorage,storageKey:'maemoh-dashboard-auth'}});
