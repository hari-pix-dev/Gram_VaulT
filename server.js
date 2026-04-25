require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const fetch = require('node-fetch');
const { createClient } = require('@supabase/supabase-js');

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_ANON_KEY
);

const CATEGORIES = [
  { id: 'food',    label: 'Food & Drink',  emoji: '🍜', keywords: ['food','eat','recipe','restaurant','cafe','coffee','cook','dish','meal','taste','hungry','drink','bake','chef','cuisine','delicious','yummy','brunch','dinner','lunch','breakfast','snack','dessert','sweet','spicy'] },
  { id: 'travel',  label: 'Travel',        emoji: '✈️', keywords: ['travel','trip','vacation','explore','adventure','journey','destination','hotel','flight','beach','mountain','city','culture','wanderlust','tourism','holiday','visit','discover','passport','abroad','backpack','road'] },
  { id: 'fashion', label: 'Fashion',       emoji: '👗', keywords: ['fashion','style','outfit','ootd','clothing','wear','dress','shoes','bag','accessories','trend','look','model','brand','collection','luxury','streetwear','vintage','aesthetic','fit','saree','kurta'] },
  { id: 'art',     label: 'Art & Design',  emoji: '🎨', keywords: ['art','design','illustration','drawing','painting','photography','creative','aesthetic','graphic','typography','color','visual','sketch','digital','artwork','poster','architecture','interior','decor','craft'] },
  { id: 'fitness', label: 'Fitness',       emoji: '💪', keywords: ['fitness','gym','workout','exercise','yoga','run','health','muscle','training','sport','body','weight','cardio','strength','meditation','wellness','diet','nutrition','protein','crossfit'] },
  { id: 'tech',    label: 'Tech',          emoji: '💻', keywords: ['tech','technology','code','programming','app','software','hardware','ai','startup','developer','gadget','phone','laptop','innovation','digital','data','science','engineering','product'] },
  { id: 'quotes',  label: 'Quotes',        emoji: '💬', keywords: ['quote','motivation','inspiration','mindset','life','wisdom','words','thought','positive','mindful','affirmation','poem','story','writing','caption','journal'] },
  { id: 'other',   label: 'Other',         emoji: '📌', keywords: [] },
];

// ─── AI CATEGORIZATION ───────────────────────────────────────────────
async function categorizeWithAI(caption, username) {
  if (!process.env.ANTHROPIC_API_KEY) return smartCategorize(caption);
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 100,
        system: `You categorize Instagram posts into exactly one category. Reply with ONLY the category id, nothing else.
Categories: food, travel, fashion, art, fitness, tech, quotes, other`,
        messages: [{
          role: 'user',
          content: `Username: ${username}\nCaption: ${caption}\n\nWhat category? Reply with only the category id.`
        }]
      })
    });
    const data = await res.json();
    const cat = data.content?.[0]?.text?.trim().toLowerCase();
    const valid = CATEGORIES.find(c => c.id === cat);
    return valid ? cat : smartCategorize(caption);
  } catch {
    return smartCategorize(caption);
  }
}

function smartCategorize(text) {
  if (!text) return 'other';
  const lower = text.toLowerCase();
  let best = { id: 'other', score: 0 };
  for (const cat of CATEGORIES) {
    const score = cat.keywords.filter(k => lower.includes(k)).length;
    if (score > best.score) best = { id: cat.id, score };
  }
  return best.id;
}

// ─── SUPABASE SETUP CHECK ────────────────────────────────────────────
async function ensureTable() {
  try {
    const { error } = await supabase.from('posts').select('id').limit(1);
    if (error && error.code === '42P01') {
      await supabase.rpc('create_posts_table');
    }
  } catch {}
}

// ─── API ROUTES ───────────────────────────────────────────────────────

// GET all posts
app.get('/api/posts', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('posts')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw error;
    res.json({ posts: data || [] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST add new post
app.post('/api/posts', async (req, res) => {
  try {
    const { url, username, caption, tags, category: manualCat } = req.body;
    const category = manualCat || await categorizeWithAI(caption, username);
    const cat = CATEGORIES.find(c => c.id === category) || CATEGORIES[7];

    const post = {
      url: url || '',
      username: username || '@unknown',
      caption: caption || '',
      category,
      emoji: cat.emoji,
      tags: tags || [],
      created_at: new Date().toISOString()
    };

    const { data, error } = await supabase.from('posts').insert([post]).select();
    if (error) throw error;
    res.json({ post: data[0], category, ai_suggested: !manualCat });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE post
app.delete('/api/posts/:id', async (req, res) => {
  try {
    const { error } = await supabase.from('posts').delete().eq('id', req.params.id);
    if (error) throw error;
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH update post category/tags
app.patch('/api/posts/:id', async (req, res) => {
  try {
    const { category, tags } = req.body;
    const cat = CATEGORIES.find(c => c.id === category);
    const updates = {};
    if (category) { updates.category = category; updates.emoji = cat?.emoji; }
    if (tags) updates.tags = tags;

    const { data, error } = await supabase
      .from('posts').update(updates).eq('id', req.params.id).select();
    if (error) throw error;
    res.json({ post: data[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// SHARE TARGET — Android share sheet lands here
app.get('/share-target', (req, res) => {
  const { url, text, title } = req.query;
  const shareData = encodeURIComponent(JSON.stringify({ url, text, title }));
  res.redirect(`/?share=${shareData}`);
});

// POST import from IG data export JSON
app.post('/api/import', async (req, res) => {
  try {
    const { saved_media } = req.body;
    if (!saved_media || !Array.isArray(saved_media)) {
      return res.status(400).json({ error: 'Invalid Instagram export format' });
    }

    const results = [];
    for (const item of saved_media.slice(0, 500)) {
      const media = item.media?.[0] || item;
      const caption = media.title || media.caption || '';
      const username = media.media_metadata?.photo_metadata?.exif_data?.[0]?.upload_ip || '';
      const category = await categorizeWithAI(caption, username);
      const cat = CATEGORIES.find(c => c.id === category) || CATEGORIES[7];

      const post = {
        url: media.uri || '',
        username: '@imported',
        caption: caption || 'No caption',
        category,
        emoji: cat.emoji,
        tags: ['imported'],
        created_at: new Date(media.creation_timestamp * 1000 || Date.now()).toISOString()
      };
      results.push(post);
    }

    const { data, error } = await supabase.from('posts').insert(results).select();
    if (error) throw error;
    res.json({ imported: data.length, posts: data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// AI suggest category for a caption
app.post('/api/categorize', async (req, res) => {
  try {
    const { caption, username } = req.body;
    const category = await categorizeWithAI(caption, username);
    const cat = CATEGORIES.find(c => c.id === category);
    res.json({ category, emoji: cat?.emoji, label: cat?.label });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── SERVE APP ────────────────────────────────────────────────────────
app.get('*', (req, res) => {
  res.send(getHTML());
});

function getHTML() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/>
<meta name="theme-color" content="#0a0a0a"/>
<meta name="apple-mobile-web-app-capable" content="yes"/>
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"/>
<meta name="apple-mobile-web-app-title" content="GramVault"/>
<title>GramVault</title>
<link rel="manifest" href="/manifest.json"/>
<link rel="preconnect" href="https://fonts.googleapis.com"/>
<link href="https://fonts.googleapis.com/css2?family=Syne:wght@400;600;700;800&family=DM+Sans:ital,wght@0,300;0,400;0,500;1,300&display=swap" rel="stylesheet"/>
<style>
:root{--bg:#0a0a0a;--s1:#141414;--s2:#1c1c1c;--s3:#242424;--border:rgba(255,255,255,0.07);--border2:rgba(255,255,255,0.13);--accent:#FF6B35;--accent2:#FFD166;--accent3:#06D6A0;--text:#f0f0f0;--muted:#777;--muted2:#444;--fd:'Syne',sans-serif;--fb:'DM Sans',sans-serif;--r:16px;--rs:10px;--safe:env(safe-area-inset-bottom,0px)}
*{box-sizing:border-box;margin:0;padding:0;-webkit-tap-highlight-color:transparent}
html{background:var(--bg);color:var(--text);font-family:var(--fb);font-size:16px;height:100%}
body{min-height:100vh;overflow-x:hidden}

/* LOADING */
#loading{position:fixed;inset:0;background:var(--bg);display:flex;flex-direction:column;align-items:center;justify-content:center;z-index:999}
.load-logo{width:80px;height:80px;border-radius:24px;background:linear-gradient(135deg,var(--accent),var(--accent2));display:flex;align-items:center;justify-content:center;font-size:36px;animation:pulse 1.5s ease-in-out infinite}
@keyframes pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.08)}}
.load-text{font-family:var(--fd);font-size:1.8rem;font-weight:800;margin-top:1.25rem;letter-spacing:-0.03em}
.load-text span{color:var(--accent)}
.load-sub{color:var(--muted);font-size:0.82rem;margin-top:0.4rem}
.load-bar{width:120px;height:3px;background:var(--s3);border-radius:2px;margin-top:1.5rem;overflow:hidden}
.load-bar-fill{height:100%;background:var(--accent);border-radius:2px;animation:loadbar 1.8s ease-in-out infinite}
@keyframes loadbar{0%{width:0;margin-left:0}50%{width:100%;margin-left:0}100%{width:0;margin-left:100%}}

/* HEADER */
header{padding:1.1rem 1.1rem 0;position:sticky;top:0;z-index:50;background:rgba(10,10,10,0.95);backdrop-filter:blur(12px);border-bottom:1px solid var(--border);padding-bottom:0.9rem}
.h-top{display:flex;align-items:center;justify-content:space-between;margin-bottom:0.9rem}
.logo{display:flex;align-items:center;gap:0.5rem}
.logo-icon{width:34px;height:34px;border-radius:10px;background:linear-gradient(135deg,var(--accent),var(--accent2));display:flex;align-items:center;justify-content:center;font-size:17px}
.logo-txt{font-family:var(--fd);font-weight:800;font-size:1.15rem;letter-spacing:-0.03em}
.logo-txt em{color:var(--accent);font-style:normal}
.h-actions{display:flex;gap:0.4rem}
.ibtn{width:36px;height:36px;border-radius:50%;border:1px solid var(--border);background:var(--s1);display:flex;align-items:center;justify-content:center;cursor:pointer;font-size:15px;transition:all 0.15s;color:var(--text)}
.ibtn:active{background:var(--s2)}
.search-wrap{position:relative}
.search-input{width:100%;padding:0.65rem 1rem 0.65rem 2.4rem;background:var(--s1);border:1px solid var(--border);border-radius:50px;color:var(--text);font-family:var(--fb);font-size:0.88rem;outline:none;transition:border-color 0.2s}
.search-input:focus{border-color:var(--accent)}
.search-input::placeholder{color:var(--muted2)}
.s-icon{position:absolute;left:0.8rem;top:50%;transform:translateY(-50%);color:var(--muted);font-size:13px;pointer-events:none}

/* STATS */
.stats{display:flex;gap:0.6rem;padding:0.9rem 1.1rem;overflow-x:auto;scrollbar-width:none}
.stats::-webkit-scrollbar{display:none}
.stat{flex-shrink:0;display:flex;align-items:center;gap:0.35rem;background:var(--s1);border:1px solid var(--border);border-radius:50px;padding:0.35rem 0.8rem;font-size:0.75rem;color:var(--muted)}
.stat b{font-family:var(--fd);font-weight:700;font-size:0.88rem;color:var(--text)}
.dot{width:7px;height:7px;border-radius:50%}

/* TABS */
.tabs{display:flex;gap:0.4rem;padding:0 1.1rem 0.9rem;overflow-x:auto;scrollbar-width:none}
.tabs::-webkit-scrollbar{display:none}
.tab{flex-shrink:0;padding:0.4rem 0.9rem;border-radius:50px;border:1px solid var(--border);background:transparent;color:var(--muted);font-family:var(--fb);font-size:0.8rem;font-weight:500;cursor:pointer;transition:all 0.18s;display:flex;align-items:center;gap:0.3rem}
.tab.active{background:var(--accent);border-color:var(--accent);color:#fff}

/* MAIN */
main{flex:1;padding:0 0.9rem 7rem}
.sec-hdr{display:flex;align-items:center;justify-content:space-between;padding:0.9rem 0.2rem 0.7rem}
.sec-title{font-family:var(--fd);font-size:0.95rem;font-weight:700}
.sec-cnt{font-size:0.72rem;color:var(--muted);background:var(--s2);padding:0.18rem 0.55rem;border-radius:50px}

/* GRID */
.grid{display:grid;grid-template-columns:1fr 1fr;gap:0.65rem}
.card{background:var(--s1);border:1px solid var(--border);border-radius:var(--r);overflow:hidden;cursor:pointer;transition:transform 0.18s,border-color 0.18s;animation:cin 0.3s ease both}
@keyframes cin{from{opacity:0;transform:scale(0.94) translateY(6px)}to{opacity:1;transform:none}}
.card:active{transform:scale(0.96)}
.card:hover{border-color:var(--border2)}
.thumb{width:100%;aspect-ratio:1;display:flex;align-items:center;justify-content:center;font-size:2.2rem;background:var(--s2);position:relative}
.thumb img{width:100%;height:100%;object-fit:cover;position:absolute;inset:0}
.type-badge{position:absolute;top:7px;right:7px;background:rgba(0,0,0,0.65);backdrop-filter:blur(4px);border-radius:50px;padding:3px 7px;font-size:9px;color:#fff;font-weight:500;border:1px solid rgba(255,255,255,0.1)}
.ai-badge{position:absolute;top:7px;left:7px;background:rgba(255,107,53,0.85);border-radius:50px;padding:2px 7px;font-size:9px;color:#fff;font-weight:600}
.cinfo{padding:0.6rem 0.7rem}
.cuser{font-size:0.72rem;font-weight:500;color:var(--accent);margin-bottom:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ccap{font-size:0.7rem;color:var(--muted);line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.ctags{display:flex;gap:3px;flex-wrap:wrap;margin-top:5px}
.ctag{font-size:0.62rem;padding:2px 6px;border-radius:50px;font-weight:500}

/* CAT COLORS */
.cc-food .ctag,.cc-food .cuser{color:var(--accent)}
.cc-food .ctag{background:rgba(255,107,53,0.12)}
.cc-travel .ctag{background:rgba(6,214,160,0.12);color:var(--accent3)}
.cc-travel .cuser{color:var(--accent3)}
.cc-fashion .ctag{background:rgba(255,209,102,0.12);color:var(--accent2)}
.cc-fashion .cuser{color:var(--accent2)}
.cc-art .ctag{background:rgba(176,108,232,0.12);color:#c47ff0}
.cc-art .cuser{color:#c47ff0}
.cc-fitness .ctag{background:rgba(72,199,142,0.12);color:#48c78e}
.cc-fitness .cuser{color:#48c78e}
.cc-tech .ctag{background:rgba(62,142,208,0.12);color:#5ba3e0}
.cc-tech .cuser{color:#5ba3e0}
.cc-quotes .ctag{background:rgba(240,180,100,0.12);color:#f0b464}
.cc-quotes .cuser{color:#f0b464}
.cc-other .ctag{background:rgba(120,120,120,0.12);color:var(--muted)}
.cc-other .cuser{color:var(--muted)}

/* EMPTY */
.empty{text-align:center;padding:3.5rem 1rem}
.empty-icon{font-size:3rem;margin-bottom:1rem}
.empty-title{font-family:var(--fd);font-weight:700;font-size:1.1rem;margin-bottom:0.4rem}
.empty-sub{color:var(--muted);font-size:0.82rem;line-height:1.6}

/* FAB */
.fab{position:fixed;bottom:calc(1.5rem + var(--safe));right:1.1rem;z-index:60;width:56px;height:56px;border-radius:50%;background:var(--accent);border:none;color:#fff;font-size:26px;cursor:pointer;box-shadow:0 4px 24px rgba(255,107,53,0.45);display:flex;align-items:center;justify-content:center;transition:transform 0.15s,box-shadow 0.15s;line-height:1}
.fab:active{transform:scale(0.92);box-shadow:0 2px 12px rgba(255,107,53,0.3)}

/* MODALS */
.overlay{position:fixed;inset:0;background:rgba(0,0,0,0.75);backdrop-filter:blur(8px);z-index:200;display:flex;align-items:flex-end;justify-content:center;opacity:0;pointer-events:none;transition:opacity 0.22s}
.overlay.open{opacity:1;pointer-events:all}
.modal{width:100%;max-width:500px;background:var(--s1);border-radius:22px 22px 0 0;padding:1.4rem 1.2rem calc(1.4rem + var(--safe));transform:translateY(100%);transition:transform 0.32s cubic-bezier(0.4,0,0.2,1);max-height:92vh;overflow-y:auto}
.overlay.open .modal{transform:none}
.handle{width:36px;height:4px;background:var(--muted2);border-radius:2px;margin:0 auto 1.4rem}
.mtitle{font-family:var(--fd);font-size:1.25rem;font-weight:800;margin-bottom:1.2rem}
.flabel{font-size:0.72rem;color:var(--muted);font-weight:500;margin-bottom:0.35rem;display:block;text-transform:uppercase;letter-spacing:0.05em}
.fgroup{margin-bottom:0.9rem}
.finput{width:100%;padding:0.75rem 0.95rem;background:var(--s2);border:1px solid var(--border);border-radius:var(--rs);color:var(--text);font-family:var(--fb);font-size:0.88rem;outline:none;transition:border-color 0.18s}
.finput:focus{border-color:var(--accent)}
.finput::placeholder{color:var(--muted2)}
textarea.finput{resize:vertical;min-height:72px}

/* AI THINKING */
.ai-thinking{display:none;align-items:center;gap:0.5rem;padding:0.6rem 0.9rem;background:rgba(255,107,53,0.08);border:1px solid rgba(255,107,53,0.2);border-radius:var(--rs);margin-bottom:0.9rem;font-size:0.82rem;color:var(--accent)}
.ai-thinking.show{display:flex}
.ai-dot{width:6px;height:6px;border-radius:50%;background:var(--accent);animation:aidot 1.2s ease-in-out infinite}
.ai-dot:nth-child(2){animation-delay:0.2s}
.ai-dot:nth-child(3){animation-delay:0.4s}
@keyframes aidot{0%,100%{opacity:0.3;transform:scale(0.8)}50%{opacity:1;transform:scale(1.2)}}

/* AI RESULT */
.ai-result{display:none;align-items:center;gap:0.5rem;padding:0.6rem 0.9rem;background:rgba(6,214,160,0.08);border:1px solid rgba(6,214,160,0.2);border-radius:var(--rs);margin-bottom:0.9rem;font-size:0.82rem;color:var(--accent3)}
.ai-result.show{display:flex}

/* CAT GRID */
.cg{display:grid;grid-template-columns:1fr 1fr;gap:0.45rem}
.cgbtn{padding:0.55rem 0.45rem;border-radius:var(--rs);border:1px solid var(--border);background:var(--s2);color:var(--muted);font-family:var(--fb);font-size:0.78rem;cursor:pointer;transition:all 0.15s;display:flex;align-items:center;gap:0.35rem;justify-content:center}
.cgbtn.sel{border-color:var(--accent);background:rgba(255,107,53,0.1);color:var(--accent)}

/* TAGS */
.tag-row{display:flex;gap:0.45rem}
.tag-row .finput{flex:1}
.tadd{padding:0 0.9rem;background:var(--accent);border:none;border-radius:var(--rs);color:#fff;font-size:1.1rem;cursor:pointer;transition:background 0.15s;flex-shrink:0}
.tadd:active{background:#e55a25}
.tlist{display:flex;flex-wrap:wrap;gap:0.35rem;margin-top:0.45rem}
.tchip{display:flex;align-items:center;gap:4px;padding:3px 9px;background:rgba(255,107,53,0.12);border-radius:50px;color:var(--accent);font-size:0.74rem;font-weight:500}
.trm{cursor:pointer;font-size:11px;color:var(--muted)}

/* SAVE BTN */
.sbtn{width:100%;padding:0.95rem;border:none;border-radius:var(--rs);background:var(--accent);color:#fff;font-family:var(--fd);font-weight:700;font-size:0.95rem;cursor:pointer;margin-top:0.45rem;transition:all 0.15s}
.sbtn:active{background:#e55a25;transform:scale(0.98)}
.sbtn:disabled{opacity:0.5;cursor:not-allowed}

/* URL PREVIEW */
.uprev{display:none;align-items:center;gap:0.7rem;padding:0.65rem 0.9rem;background:var(--s2);border:1px solid var(--border);border-radius:var(--rs);margin-top:0.45rem}
.uprev.show{display:flex}
.uprev-icon{font-size:1.4rem}
.uprev-info{flex:1;min-width:0}
.uprev-user{font-size:0.78rem;font-weight:500;color:var(--accent)}
.uprev-txt{font-size:0.7rem;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

/* SHARE GUIDE */
.sguide{background:var(--s2);border:1px solid var(--border);border-radius:var(--rs);padding:0.9rem;margin-bottom:0.9rem}
.sguide-title{font-size:0.76rem;font-weight:600;color:var(--accent2);margin-bottom:0.5rem;display:flex;align-items:center;gap:0.3rem}
.sguide-step{font-size:0.75rem;color:var(--muted);display:flex;gap:0.45rem;align-items:flex-start;margin-bottom:0.25rem}
.sguide-step b{color:var(--accent);font-weight:600;flex-shrink:0}

/* DETAIL */
.det-img{width:100%;aspect-ratio:1;display:flex;align-items:center;justify-content:center;font-size:5rem;background:var(--s2);position:relative}
.det-img img{width:100%;height:100%;object-fit:cover;position:absolute;inset:0}
.det-close{position:absolute;top:12px;right:12px;width:30px;height:30px;border-radius:50%;background:rgba(0,0,0,0.6);border:none;color:#fff;font-size:14px;cursor:pointer;display:flex;align-items:center;justify-content:center}
.det-cat{position:absolute;bottom:12px;left:12px;border-radius:50px;padding:4px 12px;font-size:11px;font-weight:500}
.det-body{padding:1.1rem}
.det-user{font-weight:600;font-size:0.92rem;margin-bottom:0.4rem}
.det-cap{color:var(--muted);font-size:0.85rem;line-height:1.6;margin-bottom:0.9rem}
.det-meta{display:flex;align-items:center;justify-content:space-between;margin-bottom:0.9rem;font-size:0.72rem;color:var(--muted2)}
.det-actions{display:flex;gap:0.45rem}
.dbtn{flex:1;padding:0.7rem;border-radius:var(--rs);border:1px solid var(--border);background:var(--s2);color:var(--text);font-family:var(--fb);font-size:0.82rem;cursor:pointer;transition:all 0.15s;display:flex;align-items:center;justify-content:center;gap:0.35rem}
.dbtn.pri{background:var(--accent);border-color:var(--accent);color:#fff}
.dbtn:active{opacity:0.75}

/* IMPORT */
.import-zone{border:2px dashed var(--border2);border-radius:var(--r);padding:2rem 1rem;text-align:center;cursor:pointer;transition:border-color 0.2s;margin-bottom:0.9rem}
.import-zone:hover{border-color:var(--accent)}
.import-zone.drag{border-color:var(--accent);background:rgba(255,107,53,0.05)}
.import-icon{font-size:2.5rem;margin-bottom:0.75rem}
.import-title{font-family:var(--fd);font-weight:700;font-size:1rem;margin-bottom:0.35rem}
.import-sub{color:var(--muted);font-size:0.8rem;line-height:1.5}
.import-steps{display:flex;flex-direction:column;gap:0.6rem;margin-bottom:0.9rem}
.imp-step{display:flex;align-items:flex-start;gap:0.75rem;background:var(--s2);padding:0.7rem 0.8rem;border-radius:var(--rs)}
.imp-num{width:24px;height:24px;border-radius:50%;background:var(--accent);color:#fff;font-family:var(--fd);font-weight:700;font-size:0.75rem;display:flex;align-items:center;justify-content:center;flex-shrink:0;margin-top:1px}
.imp-txt{font-size:0.8rem;color:var(--muted);line-height:1.4}
.imp-txt strong{color:var(--text);display:block;margin-bottom:2px}
.prog{width:100%;height:6px;background:var(--s3);border-radius:3px;overflow:hidden;display:none;margin-bottom:0.9rem}
.prog.show{display:block}
.prog-fill{height:100%;background:var(--accent);border-radius:3px;transition:width 0.3s}

/* TOAST */
.toast{position:fixed;bottom:calc(5.5rem + var(--safe));left:50%;transform:translateX(-50%) translateY(16px);background:var(--s2);border:1px solid var(--border2);border-radius:50px;padding:0.55rem 1.1rem;font-size:0.82rem;color:var(--text);opacity:0;transition:opacity 0.2s,transform 0.2s;z-index:500;white-space:nowrap;pointer-events:none}
.toast.show{opacity:1;transform:translateX(-50%) translateY(0)}

/* NETWORK STATUS */
.net-banner{background:rgba(255,107,53,0.15);border-bottom:1px solid rgba(255,107,53,0.2);padding:0.4rem;text-align:center;font-size:0.75rem;color:var(--accent);display:none}
.net-banner.show{display:block}
</style>
</head>
<body>

<div id="loading">
  <div class="load-logo">📌</div>
  <div class="load-text">Gram<span>Vault</span></div>
  <div class="load-sub">Loading your saves...</div>
  <div class="load-bar"><div class="load-bar-fill"></div></div>
</div>

<div id="net-banner" class="net-banner">You're offline — showing cached saves</div>

<header>
  <div class="h-top">
    <div class="logo">
      <div class="logo-icon">📌</div>
      <div class="logo-txt">Gram<em>Vault</em></div>
    </div>
    <div class="h-actions">
      <button class="ibtn" onclick="openModal('import-modal')" title="Import IG data">📦</button>
      <button class="ibtn" onclick="openModal('guide-modal')" title="How to share">💡</button>
    </div>
  </div>
  <div class="search-wrap">
    <span class="s-icon">🔍</span>
    <input class="search-input" id="searchInput" placeholder="Search saves..." oninput="filterPosts()"/>
  </div>
</header>

<div class="stats" id="statsBar"></div>
<div class="tabs" id="catTabs"></div>

<main>
  <div class="sec-hdr">
    <span class="sec-title" id="secTitle">All Saves</span>
    <span class="sec-cnt" id="secCnt">0 posts</span>
  </div>
  <div class="grid" id="postsGrid"></div>
  <div class="empty" id="emptyState" style="display:none">
    <div class="empty-icon">✨</div>
    <div class="empty-title">Your vault is empty</div>
    <div class="empty-sub">Tap <strong style="color:var(--accent)">+</strong> to add your first save.<br/>Or tap 📦 to import from Instagram.</div>
  </div>
</main>

<button class="fab" onclick="openAddModal()">+</button>

<!-- ADD MODAL -->
<div class="overlay" id="add-modal" onclick="overlayClose(event,'add-modal')">
  <div class="modal">
    <div class="handle"></div>
    <div class="mtitle">Add to Vault</div>

    <div class="sguide">
      <div class="sguide-title">💡 From Instagram</div>
      <div class="sguide-step"><b>1.</b> Open any Instagram post</div>
      <div class="sguide-step"><b>2.</b> Tap Share → Copy Link</div>
      <div class="sguide-step"><b>3.</b> Paste below — AI will categorize it</div>
    </div>

    <div class="fgroup">
      <label class="flabel">Instagram Post URL</label>
      <input class="finput" id="urlInput" placeholder="https://www.instagram.com/p/..." oninput="handleUrl()"/>
      <div class="uprev" id="urlPrev">
        <div class="uprev-icon">📸</div>
        <div class="uprev-info">
          <div class="uprev-user" id="prevUser">@username</div>
          <div class="uprev-txt">Instagram post detected</div>
        </div>
      </div>
    </div>

    <div class="fgroup">
      <label class="flabel">Username</label>
      <input class="finput" id="usernameInput" placeholder="@username" oninput="debounceAI()"/>
    </div>

    <div class="fgroup">
      <label class="flabel">Caption / Notes</label>
      <textarea class="finput" id="captionInput" placeholder="What's this post about?" oninput="debounceAI()"></textarea>
    </div>

    <div class="ai-thinking" id="aiThinking">
      <div class="ai-dot"></div><div class="ai-dot"></div><div class="ai-dot"></div>
      <span>AI is categorizing...</span>
    </div>
    <div class="ai-result" id="aiResult">
      <span id="aiResultText">✦ AI suggested: Food & Drink</span>
      <span style="color:var(--muted);font-size:0.75rem;margin-left:auto">override below</span>
    </div>

    <div class="fgroup">
      <label class="flabel">Category</label>
      <div class="cg" id="catGrid"></div>
    </div>

    <div class="fgroup">
      <label class="flabel">Custom Tags</label>
      <div class="tag-row">
        <input class="finput" id="tagInput" placeholder="Add tag..." onkeydown="if(event.key==='Enter')addTag()"/>
        <button class="tadd" onclick="addTag()">+</button>
      </div>
      <div class="tlist" id="tagsList"></div>
    </div>

    <button class="sbtn" id="saveBtn" onclick="savePost()">Save to Vault ✦</button>
  </div>
</div>

<!-- DETAIL MODAL -->
<div class="overlay" id="detail-modal" onclick="overlayClose(event,'detail-modal')">
  <div class="modal" id="detailContent" style="padding:0 0 calc(1.4rem + var(--safe))"></div>
</div>

<!-- IMPORT MODAL -->
<div class="overlay" id="import-modal" onclick="overlayClose(event,'import-modal')">
  <div class="modal">
    <div class="handle"></div>
    <div class="mtitle">Import from Instagram</div>
    <div class="import-steps">
      <div class="imp-step"><div class="imp-num">1</div><div class="imp-txt"><strong>Request your data from Instagram</strong>Settings → Your Activity → Download Your Information → Select "Saved posts" → JSON format</div></div>
      <div class="imp-step"><div class="imp-num">2</div><div class="imp-txt"><strong>Wait for the email</strong>Instagram emails you a ZIP file (takes a few hours to a day)</div></div>
      <div class="imp-step"><div class="imp-num">3</div><div class="imp-txt"><strong>Upload the JSON file here</strong>Open the ZIP → find saved_posts.json → upload it below</div></div>
    </div>
    <div class="import-zone" id="importZone" onclick="document.getElementById('fileInput').click()" ondragover="handleDrag(event)" ondrop="handleDrop(event)">
      <div class="import-icon">📂</div>
      <div class="import-title">Tap to upload saved_posts.json</div>
      <div class="import-sub">Or drag and drop the file here.<br/>AI will categorize everything automatically.</div>
    </div>
    <input type="file" id="fileInput" accept=".json" style="display:none" onchange="handleFile(event)"/>
    <div class="prog" id="importProg"><div class="prog-fill" id="importProgFill" style="width:0%"></div></div>
    <div id="importStatus" style="font-size:0.82rem;color:var(--muted);text-align:center;margin-bottom:0.9rem"></div>
  </div>
</div>

<!-- SHARE GUIDE MODAL -->
<div class="overlay" id="guide-modal" onclick="overlayClose(event,'guide-modal')">
  <div class="modal">
    <div class="handle"></div>
    <div class="mtitle">How to Share from Instagram</div>
    <div style="display:flex;flex-direction:column;gap:0.75rem;margin-bottom:1.5rem">
      <div class="imp-step"><div class="imp-num" style="font-size:1rem;background:transparent;border:1px solid var(--border)">📱</div><div class="imp-txt"><strong>Open Instagram</strong>Find any post, reel, or story you want to save</div></div>
      <div class="imp-step"><div class="imp-num" style="font-size:1rem;background:transparent;border:1px solid var(--border)">↗️</div><div class="imp-txt"><strong>Tap Share (paper plane icon)</strong>Then tap "Copy Link" from the options</div></div>
      <div class="imp-step"><div class="imp-num" style="font-size:1rem;background:transparent;border:1px solid var(--border)">📌</div><div class="imp-txt"><strong>Open GramVault → tap +</strong>Paste the link. AI categorizes it instantly.</div></div>
      <div class="imp-step" style="background:rgba(255,107,53,0.06);border:1px solid rgba(255,107,53,0.2)"><div class="imp-num" style="font-size:1rem;background:transparent;border:1px solid rgba(255,107,53,0.3)">🤖</div><div class="imp-txt" style="color:var(--accent)"><strong style="color:var(--accent)">Android bonus tip</strong>Once installed as app, Instagram's Share sheet will show GramVault directly — no copy-paste needed!</div></div>
    </div>
    <button class="sbtn" onclick="closeModal('guide-modal')">Got it!</button>
  </div>
</div>

<div class="toast" id="toast"></div>

<script>
const CATS=[
  {id:'food',label:'Food & Drink',emoji:'🍜',color:'#FF6B35'},
  {id:'travel',label:'Travel',emoji:'✈️',color:'#06D6A0'},
  {id:'fashion',label:'Fashion',emoji:'👗',color:'#FFD166'},
  {id:'art',label:'Art & Design',emoji:'🎨',color:'#c47ff0'},
  {id:'fitness',label:'Fitness',emoji:'💪',color:'#48c78e'},
  {id:'tech',label:'Tech',emoji:'💻',color:'#5ba3e0'},
  {id:'quotes',label:'Quotes',emoji:'💬',color:'#f0b464'},
  {id:'other',label:'Other',emoji:'📌',color:'#888'},
];

let posts=[];
let currentCat='all';
let selCat='other';
let curTags=[];
let aiTimer=null;

// ── INIT ──
window.addEventListener('DOMContentLoaded',()=>{
  if('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
  window.addEventListener('online',()=>document.getElementById('net-banner').classList.remove('show'));
  window.addEventListener('offline',()=>document.getElementById('net-banner').classList.add('show'));
  loadPosts();
  checkShareTarget();
});

async function loadPosts(){
  try{
    const r=await fetch('/api/posts');
    const d=await r.json();
    posts=d.posts||[];
  }catch{
    posts=JSON.parse(localStorage.getItem('gv_posts')||'[]');
  }
  renderAll();
  setTimeout(()=>{
    document.getElementById('loading').style.opacity='0';
    setTimeout(()=>document.getElementById('loading').style.display='none',300);
  },800);
}

function checkShareTarget(){
  const params=new URLSearchParams(window.location.search);
  const share=params.get('share');
  if(share){
    try{
      const d=JSON.parse(decodeURIComponent(share));
      window.history.replaceState({},'','/');
      openAddModal();
      setTimeout(()=>{
        if(d.url) document.getElementById('urlInput').value=d.url, handleUrl();
        if(d.text) document.getElementById('captionInput').value=d.text;
        if(d.title) document.getElementById('captionInput').value=d.title;
        debounceAI();
      },400);
    }catch{}
  }
}

// ── RENDER ──
function renderAll(){renderStats();renderTabs();renderPosts();}

function renderStats(){
  const bar=document.getElementById('statsBar');
  const cc={};
  posts.forEach(p=>cc[p.category]=(cc[p.category]||0)+1);
  let h=\`<div class="stat"><b>\${posts.length}</b> total</div>\`;
  CATS.forEach(c=>{if(cc[c.id]) h+=\`<div class="stat"><span class="dot" style="background:\${c.color}"></span>\${c.emoji}<b>\${cc[c.id]}</b></div>\`;});
  bar.innerHTML=h;
}

function renderTabs(){
  const tabs=document.getElementById('catTabs');
  const used=new Set(posts.map(p=>p.category));
  let h=\`<button class="tab \${currentCat==='all'?'active':''}" onclick="setCat('all')">All ✦</button>\`;
  CATS.forEach(c=>{
    if(used.has(c.id)) h+=\`<button class="tab \${currentCat===c.id?'active':''}" onclick="setCat('\${c.id}')">\${c.emoji} \${c.label}</button>\`;
  });
  tabs.innerHTML=h;
}

function setCat(c){currentCat=c;renderTabs();renderPosts();}

function filterPosts(){renderPosts();}

function getFiltered(){
  const q=document.getElementById('searchInput').value.toLowerCase();
  return posts.filter(p=>{
    const mc=currentCat==='all'||p.category===currentCat;
    const mq=!q||p.username.toLowerCase().includes(q)||p.caption.toLowerCase().includes(q)||(p.tags||[]).some(t=>t.toLowerCase().includes(q));
    return mc&&mq;
  });
}

function renderPosts(){
  const f=getFiltered();
  const grid=document.getElementById('postsGrid');
  const empty=document.getElementById('emptyState');
  const cat=CATS.find(c=>c.id===currentCat);
  document.getElementById('secTitle').textContent=currentCat==='all'?'All Saves':\`\${cat.emoji} \${cat.label}\`;
  document.getElementById('secCnt').textContent=\`\${f.length} post\${f.length!==1?'s':''}\`;
  if(!f.length){grid.style.display='none';empty.style.display='block';return;}
  grid.style.display='grid';empty.style.display='none';
  grid.innerHTML=f.map((p,i)=>{
    const c=CATS.find(x=>x.id===p.category)||CATS[7];
    const tags=(p.tags||[]).slice(0,2).map(t=>\`<span class="ctag">✦ \${t}</span>\`).join('');
    const ai=p.ai_categorized?\`<div class="ai-badge">AI</div>\`:'';
    return \`<div class="card cc-\${p.category}" onclick="openDetail('\${p.id}')" style="animation-delay:\${i*0.04}s">
      <div class="thumb">\${p.image_url?'':'<span style="font-size:2.2rem">'+p.emoji+'</span>'}
        \${ai}
        <div class="type-badge">\${c.emoji}</div>
      </div>
      <div class="cinfo">
        <div class="cuser">\${p.username}</div>
        <div class="ccap">\${p.caption||'No caption'}</div>
        <div class="ctags">\${tags}</div>
      </div>
    </div>\`;
  }).join('');
}

// ── ADD MODAL ──
function openAddModal(){
  curTags=[];selCat='other';
  ['urlInput','usernameInput','captionInput','tagInput'].forEach(id=>document.getElementById(id).value='');
  document.getElementById('tagsList').innerHTML='';
  document.getElementById('urlPrev').classList.remove('show');
  document.getElementById('aiThinking').classList.remove('show');
  document.getElementById('aiResult').classList.remove('show');
  selCat='other';
  renderCatGrid();
  openModal('add-modal');
}

function renderCatGrid(){
  document.getElementById('catGrid').innerHTML=CATS.map(c=>
    \`<button class="cgbtn \${selCat===c.id?'sel':''}" onclick="selCategory('\${c.id}')">\${c.emoji} \${c.label}</button>\`
  ).join('');
}

function selCategory(id){selCat=id;renderCatGrid();}

function handleUrl(){
  const v=document.getElementById('urlInput').value.trim();
  const prev=document.getElementById('urlPrev');
  if(v.includes('instagram.com')){
    const um=v.match(/instagram\.com\/([^\/\?]+)/);
    if(um&&!['p','reel','tv','stories','explore'].includes(um[1])){
      document.getElementById('usernameInput').value='@'+um[1];
      document.getElementById('prevUser').textContent='@'+um[1];
    }
    prev.classList.add('show');
    debounceAI();
  } else prev.classList.remove('show');
}

function debounceAI(){
  clearTimeout(aiTimer);
  const cap=document.getElementById('captionInput').value.trim();
  const user=document.getElementById('usernameInput').value.trim();
  if(!cap&&!user) return;
  document.getElementById('aiThinking').classList.add('show');
  document.getElementById('aiResult').classList.remove('show');
  aiTimer=setTimeout(()=>runAI(cap,user),1200);
}

async function runAI(caption,username){
  try{
    const r=await fetch('/api/categorize',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({caption,username})});
    const d=await r.json();
    if(d.category){
      selCat=d.category;
      renderCatGrid();
      document.getElementById('aiThinking').classList.remove('show');
      document.getElementById('aiResultText').textContent=\`✦ AI suggested: \${d.emoji} \${d.label}\`;
      document.getElementById('aiResult').classList.add('show');
    }
  }catch{
    document.getElementById('aiThinking').classList.remove('show');
  }
}

function addTag(){
  const inp=document.getElementById('tagInput');
  const t=inp.value.trim().toLowerCase().replace(/\\s+/g,'-').replace(/[^a-z0-9-]/g,'');
  if(!t||curTags.includes(t)){inp.value='';return;}
  curTags.push(t);inp.value='';renderTags();
}
function removeTag(t){curTags=curTags.filter(x=>x!==t);renderTags();}
function renderTags(){
  document.getElementById('tagsList').innerHTML=curTags.map(t=>
    \`<span class="tchip">✦ \${t} <span class="trm" onclick="removeTag('\${t}')">✕</span></span>\`
  ).join('');
}

async function savePost(){
  const url=document.getElementById('urlInput').value.trim();
  const caption=document.getElementById('captionInput').value.trim();
  const username=document.getElementById('usernameInput').value.trim();
  if(!caption&&!url){showToast('Add a caption or URL');return;}
  const btn=document.getElementById('saveBtn');
  btn.disabled=true;btn.textContent='Saving...';
  try{
    const r=await fetch('/api/posts',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({url,caption,username,category:selCat,tags:curTags})});
    const d=await r.json();
    if(d.post){
      posts.unshift({...d.post,ai_categorized:d.ai_suggested});
      localStorage.setItem('gv_posts',JSON.stringify(posts));
      renderAll();
      closeModal('add-modal');
      const cat=CATS.find(c=>c.id===d.category);
      showToast(\`Saved to \${cat?.emoji} \${cat?.label}!\`);
    } else showToast('Error saving — try again');
  }catch{showToast('Offline — saved locally');const fake={id:Date.now(),url,caption,username,category:selCat,tags:curTags,emoji:CATS.find(c=>c.id===selCat)?.emoji||'📌',created_at:new Date().toISOString()};posts.unshift(fake);localStorage.setItem('gv_posts',JSON.stringify(posts));renderAll();closeModal('add-modal');}
  btn.disabled=false;btn.textContent='Save to Vault ✦';
}

// ── DETAIL ──
function openDetail(id){
  const p=posts.find(x=>String(x.id)===String(id));
  if(!p) return;
  const cat=CATS.find(c=>c.id===p.category)||CATS[7];
  const date=new Date(p.created_at).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'});
  const tags=(p.tags||[]).map(t=>\`<span class="ctag cc-\${p.category}" style="font-size:0.76rem;padding:3px 9px">✦ \${t}</span>\`).join('');
  document.getElementById('detailContent').innerHTML=\`
    <div class="det-img">
      <span style="font-size:5rem">\${p.emoji||cat.emoji}</span>
      <button class="det-close" onclick="closeModal('detail-modal')">✕</button>
      <div class="det-cat" style="background:rgba(0,0,0,0.65);color:\${cat.color}">\${cat.emoji} \${cat.label}</div>
    </div>
    <div class="det-body">
      <div class="det-user cc-\${p.category}" style="color:\${cat.color}">\${p.username}</div>
      <div class="det-cap">\${p.caption||'No caption'}</div>
      \${tags?'<div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:0.9rem">'+tags+'</div>':''}
      <div class="det-meta"><span>Saved \${date}</span>\${p.ai_categorized?'<span style="color:var(--accent);font-size:0.72rem">✦ AI categorized</span>':''}</div>
      <div class="det-actions">
        \${p.url?\`<button class="dbtn pri" onclick="window.open('\${p.url}','_blank')">↗ Open in Instagram</button>\`:'<button class="dbtn" disabled style="opacity:0.4">No URL</button>'}
        <button class="dbtn" onclick="deletePost('\${p.id}')">🗑 Delete</button>
      </div>
    </div>\`;
  openModal('detail-modal');
}

async function deletePost(id){
  try{await fetch(\`/api/posts/\${id}\`,{method:'DELETE'});}catch{}
  posts=posts.filter(p=>String(p.id)!==String(id));
  localStorage.setItem('gv_posts',JSON.stringify(posts));
  renderAll();closeModal('detail-modal');showToast('Removed from vault');
}

// ── IMPORT ──
function handleDrag(e){e.preventDefault();document.getElementById('importZone').classList.add('drag');}
function handleDrop(e){e.preventDefault();document.getElementById('importZone').classList.remove('drag');const f=e.dataTransfer.files[0];if(f) processFile(f);}
function handleFile(e){const f=e.target.files[0];if(f) processFile(f);}

async function processFile(file){
  const prog=document.getElementById('importProg');
  const fill=document.getElementById('importProgFill');
  const status=document.getElementById('importStatus');
  prog.classList.add('show');fill.style.width='10%';
  status.textContent='Reading file...';
  try{
    const text=await file.text();
    const json=JSON.parse(text);
    fill.style.width='30%';status.textContent='Sending to AI for categorization...';
    const r=await fetch('/api/import',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(json)});
    fill.style.width='80%';
    const d=await r.json();
    fill.style.width='100%';
    status.textContent=\`✦ Imported \${d.imported} posts successfully!\`;
    if(d.posts) posts=[...d.posts,...posts];
    localStorage.setItem('gv_posts',JSON.stringify(posts));
    renderAll();
    setTimeout(()=>{closeModal('import-modal');showToast(\`\${d.imported} posts imported!\`);},1500);
  }catch(err){
    status.textContent='Error: '+err.message;fill.style.width='0%';
  }
}

// ── MODALS ──
function openModal(id){document.getElementById(id).classList.add('open');}
function closeModal(id){document.getElementById(id).classList.remove('open');}
function overlayClose(e,id){if(e.target===document.getElementById(id)) closeModal(id);}

// ── TOAST ──
function showToast(msg){
  const t=document.getElementById('toast');
  t.textContent=msg;t.classList.add('show');
  setTimeout(()=>t.classList.remove('show'),2800);
}
</script>
</body>
</html>`;
}

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`GramVault running on port ${PORT}`));
module.exports = app;
