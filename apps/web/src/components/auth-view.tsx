"use client";
import { FormEvent, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowLeft, ArrowRight, LockKeyhole, Mail, UserRound } from "lucide-react";
import { isDemoTransport, login, register } from "../lib/api";

export default function AuthView() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [pending, setPending] = useState(false); const [message, setMessage] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setPending(true); setMessage("");
    const data = new FormData(event.currentTarget);
    try {
      if (mode === "login") await login(String(data.get("email")), String(data.get("password")));
      else await register(String(data.get("name")), String(data.get("email")), String(data.get("password")));
      window.location.href = "/";
    } catch (error) { setMessage(error instanceof Error ? error.message : "Authentication failed"); }
    finally { setPending(false); }
  }
  return <main className="auth-page">
    <div className="auth-paper"><Link href="/" className="back-link"><ArrowLeft size={16} /> Back to notebook</Link>
      <div className="brand-mark large">SG</div><p className="eyebrow">YOUR SEMESTER, SAVED</p>
      <h1>{mode === "login" ? "Welcome back to the margin." : "Start your visual notebook."}</h1>
      <p className="auth-intro">Keep boards, syllabus progress, and revision packs together across every study session.</p>
      {isDemoTransport && <div className="demo-notice"><LockKeyhole size={18} /><div><strong>Hosted preview uses a guest notebook.</strong><span>Credential login is available when the app runs without NEXT_PUBLIC_DEMO_TRANSPORT and the included FastAPI service is reachable. No simulated authentication is used here.</span></div></div>}
      <form onSubmit={submit} className="auth-form">
        {mode === "register" && <label>Full name<div className="input-with-icon"><UserRound size={17} /><input name="name" minLength={2} maxLength={80} required autoComplete="name" placeholder="Aarav Sharma" /></div></label>}
        <label>University email<div className="input-with-icon"><Mail size={17} /><input name="email" type="email" required autoComplete="email" placeholder="you@college.ac.in" /></div></label>
        <label>Password<div className="input-with-icon"><LockKeyhole size={17} /><input name="password" type="password" minLength={mode === "register" ? 10 : 1} maxLength={128} required autoComplete={mode === "login" ? "current-password" : "new-password"} placeholder={mode === "register" ? "At least 10 characters" : "Your password"} /></div></label>
        {message && <p className="form-error" role="alert">{message}</p>}
        <button className="button button-primary" disabled={pending || isDemoTransport}>{pending ? "Opening notebook…" : mode === "login" ? "Sign in securely" : "Create my notebook"}<ArrowRight size={17} /></button>
      </form>
      <button className="auth-switch" onClick={() => { setMode(mode === "login" ? "register" : "login"); setMessage(""); }}>{mode === "login" ? "New here? Create an account" : "Already have an account? Sign in"}</button>
      <div className="security-notes"><span>Argon2 password hashes</span><span>Rotating refresh sessions</span><span>HttpOnly cookies + CSRF</span></div>
    </div>
    <motion.aside className="auth-aside" initial={{ opacity: 0 }} animate={{ opacity: 1 }}><blockquote>“The best notes don’t just tell you what to remember. They show you how the idea moves.”</blockquote><span>SKETCHGURU PRINCIPLE / 01</span></motion.aside>
  </main>;
}
