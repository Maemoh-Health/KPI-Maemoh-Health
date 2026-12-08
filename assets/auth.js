import {supabase} from './supabase-client.js';
export async function currentUser(){try{const {data,error}=await supabase.auth.getUser();return error?null:data.user||null}catch{return null}}
export async function requireLogin(){const user=await currentUser();if(!user){location.replace('login.html?next=settings.html');return null}return user}
export async function signIn(email,password){return supabase.auth.signInWithPassword({email,password})}
export async function signOut(){await supabase.auth.signOut()}
export function settingsReturn(){const next=new URLSearchParams(location.search).get('next');return next==='settings.html'?'settings.html':'settings.html'}
