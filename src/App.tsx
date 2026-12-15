import { useEffect, useRef, useState } from "react";
import { Bot, Plus, Send, Paperclip, Image as ImageIcon, FileText, Menu, X, Trash2, Sparkles, Zap, ShieldCheck, ChevronDown } from "lucide-react";

type Message = { role: "user" | "assistant"; content: string; provider?: string; files?: string[] };
type Chat = { id: string; title: string; messages: Message[] };

const starter: Chat = { id: crypto.randomUUID(), title: "Yangi suhbat", messages: [] };

export default function App() {
  const [chats, setChats] = useState<Chat[]>([starter]);
  const [activeId, setActiveId] = useState(starter.id);
  const [input, setInput] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const [health, setHealth] = useState<{gemini:boolean;openrouter:boolean;groq:boolean} | null>(null);
  const [settings, setSettings] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const active = chats.find(c => c.id === activeId) || chats[0];

  useEffect(() => {
    fetch(`${import.meta.env.VITE_API_BASE_URL || ""}/api/health`).then(r => r.json()).then(d => setHealth(d.providers)).catch(() => setHealth(null));
  }, []);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [active?.messages, busy]);

  function updateMessages(next: Message[]) {
    setChats(prev => prev.map(c => c.id === activeId ? {
      ...c, messages: next, title: c.messages.length ? c.title : (next[0]?.content.slice(0, 34) || "Yangi suhbat")
    } : c));
  }
  function newChat() {
    const c = { id: crypto.randomUUID(), title: "Yangi suhbat", messages: [] as Message[] };
    setChats(p => [c, ...p]); setActiveId(c.id); setInput(""); setFiles([]); setMenu(false);
  }
  async function send() {
    if (busy || (!input.trim() && !files.length)) return;
    const userMessage: Message = { role: "user", content: input.trim() || "Yuklangan faylni tahlil qil.", files: files.map(f => f.name) };
    const next = [...active.messages, userMessage];
    updateMessages(next); setInput(""); setBusy(true);
    const sendFiles = [...files]; setFiles([]);
    try {
      const form = new FormData();
      form.append("messages", JSON.stringify(next.map(({role,content}) => ({role,content}))));
      sendFiles.forEach(f => form.append("files", f));
      const response = await fetch(`${import.meta.env.VITE_API_BASE_URL || ""}/api/chat`, { method: "POST", body: form });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "So'rov bajarilmadi.");
      updateMessages([...next, { role: "assistant", content: data.answer, provider: data.provider }]);
    } catch (e: any) {
      updateMessages([...next, { role: "assistant", content: `Xatolik: ${e.message}\n\nAPI kalitlari server/.env faylida sozlanganini tekshiring.` }]);
    } finally { setBusy(false); }
  }
  function addFiles(list: FileList | null) {
    if (!list) return;
    const chosen = Array.from(list);
    const accepted = chosen.filter(f => f.size <= 12 * 1024 * 1024);
    setFiles(p => [...p, ...accepted].slice(0, 5));
  }

  return <div className="app-shell">
    <aside className={`sidebar ${menu ? "show" : ""}`}>
      <div className="brand"><div className="brand-icon"><Sparkles size={19}/></div><div><b>jonimga</b><span>AI assistant</span></div><button className="mobile-close" onClick={()=>setMenu(false)}><X/></button></div>
      <button className="new-chat" onClick={newChat}><Plus size={17}/> Yangi suhbat</button>
      <div className="side-label">SO'NGGI SUHBATLAR</div>
      <div className="chat-list">{chats.map(c=><button key={c.id} className={`chat-link ${c.id===activeId?"selected":""}`} onClick={()=>{setActiveId(c.id);setMenu(false)}}><span>{c.title}</span></button>)}</div>
      <div className="side-bottom">
        <div className="provider-box"><div className="provider-title"><span className="pulse"></span> AI provayderlar</div>
          {(["gemini","openrouter","groq"] as const).map(p=><div className="provider-row" key={p}><span>{p==="gemini"?"Google Gemini":p==="openrouter"?"OpenRouter":"Groq"}</span><i className={health?.[p]?"online":"offline"}>{health?.[p]?"Ulangan":"Tekshiring"}</i></div>)}
        </div>
        <button className="settings-link" onClick={()=>setSettings(true)}><ShieldCheck size={16}/> API sozlamalari</button>
        <div className="profile"><div className="avatar">J</div><div><b>Jonimga AI</b><span>Shaxsiy yordamchi</span></div><Zap size={16} className="profile-zap"/></div>
      </div>
    </aside>
    {menu && <div className="scrim" onClick={()=>setMenu(false)} />}
    <main className="main">
      <header className="topbar"><button className="mobile-menu" onClick={()=>setMenu(true)}><Menu/></button><div className="top-title"><span className="live-dot"></span> Jonimga AI <span className="beta">BETA</span></div><button className="top-action" onClick={()=>setSettings(true)}><ShieldCheck size={16}/> <span>API holati</span><ChevronDown size={14}/></button></header>
      <section className="conversation">
        {active.messages.length===0 ? <div className="welcome">
          <div className="welcome-orb"><Sparkles size={29}/></div>
          <div className="eyebrow">SIZNING AI YORDAMCHINGIZ</div>
          <h1>Bugun nimani<br/><em>o'rganamiz?</em></h1>
          <p>Matn yozing, rasm yuboring yoki hujjat yuklang.<br/>Jonimga AI yordam berishga tayyor.</p>
          <div className="suggestions">
            {["Menga React'ni sodda tushuntir","Ushbu rasmni tahlil qil","PDF faylimni qisqacha xulosa qil"].map((s,i)=><button key={s} onClick={()=>setInput(s)}><span>{i===0?"⌘":i===1?"▧":"▤"}</span>{s}<b>↗</b></button>)}
          </div>
        </div> : <div className="messages">{active.messages.map((m,i)=><div className={`message ${m.role}`} key={i}><div className="message-avatar">{m.role==="assistant"?<Sparkles size={16}/>:<span>J</span>}</div><div className="message-body"><div className="message-meta">{m.role==="assistant"?"Jonimga AI":"Siz"}{m.provider&&<span className="provider-tag">{m.provider}</span>}</div><div className="message-text">{m.content.split(/```/).map((part,j)=>j%2===1?<pre key={j}><code>{part.replace(/^[a-z]+\n/i,"")}</code></pre>:<p key={j}>{part}</p>)}</div>{m.files?.length ? <div className="attached-inline">{m.files.map(f=><span key={f}><FileText size={13}/>{f}</span>)}</div>:null}</div></div>)}
          {busy&&<div className="message assistant"><div className="message-avatar"><Sparkles size={16}/></div><div className="message-body"><div className="message-meta">Jonimga AI</div><div className="typing"><i/><i/><i/> <span>Javob tayyorlanmoqda...</span></div></div></div>}
          <div ref={endRef}/></div>}
      </section>
      <div className="composer-wrap">
        {files.length>0&&<div className="file-tray">{files.map((f,i)=><div className="file-chip" key={`${f.name}-${i}`}><FileText size={14}/><span>{f.name}</span><button onClick={()=>setFiles(p=>p.filter((_,n)=>n!==i))}>×</button></div>)}</div>}
        <div className="composer">
          <input ref={fileRef} type="file" multiple accept="image/*,.pdf,.docx,.txt,.md,.csv" hidden onChange={e=>addFiles(e.target.files)}/>
          <button className="attach-btn" title="Rasm yoki fayl biriktirish" onClick={()=>fileRef.current?.click()}><Paperclip size={19}/></button>
          <textarea value={input} onChange={e=>setInput(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();send()}}} placeholder="Jonimga AI'ga xabar yozing..." rows={1}/>
          <button className={`send-btn ${busy?"disabled":""}`} disabled={busy||(!input.trim()&&!files.length)} onClick={send}><Send size={17}/></button>
        </div>
        <div className="composer-note"><span><ShieldCheck size={12}/> API kalitlaringiz serverda saqlanadi</span><span>Enter — yuborish · Shift + Enter — yangi qator</span></div>
      </div>
      <footer>Jonimga AI javoblarida xatolar bo'lishi mumkin. Muhim ma'lumotlarni tekshiring.</footer>
    </main>
    {settings&&<div className="modal-backdrop" onClick={()=>setSettings(false)}><div className="modal" onClick={e=>e.stopPropagation()}><div className="modal-head"><div><span className="eyebrow">SOZLAMALAR</span><h2>API provayderlar</h2></div><button onClick={()=>setSettings(false)}><X/></button></div><p className="modal-desc">Kalitlar brauzerga emas, serverdagi <code>.env</code> fayliga yoziladi. Holatni o'zgartirish uchun serverni qayta ishga tushiring.</p>{(["gemini","openrouter","groq"] as const).map(p=><div className="modal-provider" key={p}><div><b>{p==="gemini"?"Google Gemini":p==="openrouter"?"OpenRouter":"Groq"}</b><span>{p==="gemini"?"aistudio.google.com/app/apikey":p==="openrouter"?"openrouter.ai/settings/keys":"console.groq.com/keys"}</span></div><i className={health?.[p]?"online":"offline"}>{health?.[p]?"API key ulangan":"API key yo'q"}</i></div>)}<div className="secure-note"><ShieldCheck size={17}/> Hech qachon API key'ni chatga, screenshotga yoki GitHub'ga joylamang.</div><button className="modal-done" onClick={()=>setSettings(false)}>Tushunarli</button></div></div>}
  </div>;
}
