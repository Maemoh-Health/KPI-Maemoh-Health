import {ALLOWED_EMAIL,currentUser,signIn} from './auth.js?v=2';
const form=document.getElementById('loginForm'),msg=document.getElementById('loginMessage'),button=document.getElementById('loginButton');
form.email.value=ALLOWED_EMAIL;
const next=new URLSearchParams(location.search).get('next')==='settings.html'?'settings.html':'settings.html';
const existing=await currentUser();if(existing)location.replace(next);
form.addEventListener('submit',async event=>{event.preventDefault();msg.textContent='';button.disabled=true;button.textContent='กำลังเข้าสู่ระบบ…';try{const {error}=await signIn(form.email.value.trim(),form.password.value);if(error)throw error;location.replace(next)}catch(error){msg.textContent=/invalid login credentials/i.test(error.message)?'อีเมลหรือรหัสผ่านไม่ถูกต้อง':(/ไม่มีสิทธิ์เข้าถึง/.test(error.message)?error.message:(error.message||'เข้าสู่ระบบไม่สำเร็จ'));button.disabled=false;button.textContent='เข้าสู่ระบบ'}});
