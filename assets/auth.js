import {supabase} from './supabase-client.js?v=3';
export const ALLOWED_EMAIL='nukoonnusuk15@gmail.com';
export async function currentUser(){try{const {data,error}=await supabase.auth.getUser();if(error||!data.user)return null;if((data.user.email||'').toLowerCase()!==ALLOWED_EMAIL){await supabase.auth.signOut();return null}return data.user}catch{return null}}
export async function requireLogin(){const user=await currentUser();if(!user){location.replace('login.html?next=settings.html');return null}return user}
export async function signIn(email,password){const result=await supabase.auth.signInWithPassword({email,password});if(!result.error&&(result.data.user?.email||'').toLowerCase()!==ALLOWED_EMAIL){await supabase.auth.signOut();return {data:null,error:new Error('บัญชีนี้ไม่มีสิทธิ์เข้าถึงเมนูตั้งค่า')}}return result}
export async function requestPasswordReset(){return supabase.auth.resetPasswordForEmail(ALLOWED_EMAIL,{redirectTo:new URL('set-password.html',location.href).href})}
export async function signOut(){await supabase.auth.signOut()}
