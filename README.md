# GramVault — Deployment Guide
## Zero coding required. Follow each step exactly.

---

## STEP 1 — Create Accounts (10 minutes)
Sign up with Google at all four sites:
- https://github.com — your code storage
- https://vercel.com — your app hosting
- https://supabase.com — your database
- https://console.anthropic.com — AI categorization

---

## STEP 2 — Upload Code to GitHub (5 minutes)

1. Go to https://github.com
2. Click the green "New" button (top left)
3. Repository name: `gramvault`
4. Click "Create repository"
5. You'll see a page with upload options
6. Click "uploading an existing file"
7. Drag ALL the files from this folder into the upload area
8. Click "Commit changes"

---

## STEP 3 — Set Up Supabase Database (5 minutes)

1. Go to https://supabase.com → "New Project"
2. Name: `gramvault`, set a password (save it!), choose region: Southeast Asia (Singapore)
3. Wait ~2 minutes for project to create
4. Go to: Database → SQL Editor → New Query
5. Open the file `supabase_setup.sql` from this folder
6. Copy ALL the text and paste into the SQL editor
7. Click "Run"
8. You should see "Success" message

**Get your keys:**
- Go to: Settings → API
- Copy "Project URL" → save it (this is your SUPABASE_URL)
- Copy "anon public" key → save it (this is your SUPABASE_ANON_KEY)

---

## STEP 4 — Get Anthropic API Key (3 minutes)

1. Go to https://console.anthropic.com
2. Click "Get API Keys" → "Create Key"
3. Name it "gramvault"
4. Copy the key → save it (this is your ANTHROPIC_API_KEY)
5. You get free credits — enough for thousands of categorizations

---

## STEP 5 — Deploy on Vercel (5 minutes)

1. Go to https://vercel.com → "Add New Project"
2. Click "Import" next to your `gramvault` GitHub repo
3. Before clicking Deploy, click "Environment Variables"
4. Add these three variables one by one:

   | Name | Value |
   |------|-------|
   | SUPABASE_URL | (paste your Supabase URL) |
   | SUPABASE_ANON_KEY | (paste your Supabase anon key) |
   | ANTHROPIC_API_KEY | (paste your Anthropic key) |

5. Click "Deploy"
6. Wait ~1 minute
7. You'll get a URL like: `gramvault.vercel.app` — that's your app!

---

## STEP 6 — Install on Your Android Phone (2 minutes)

1. Open Chrome on your Android phone
2. Go to your Vercel URL (e.g. gramvault.vercel.app)
3. Tap the three-dot menu (⋮) in Chrome
4. Tap "Add to Home Screen"
5. Tap "Add"
6. GramVault icon now appears on your home screen!

---

## STEP 7 — Enable Instagram Share Target (Android)

Once installed as an app:
1. Open Instagram
2. Find any post → tap Share (paper plane)
3. Scroll through share options
4. You should see "GramVault" in the list
5. Tap it → GramVault opens with the post ready to save!

If GramVault doesn't appear in share list yet:
- Open GramVault app once from home screen
- Try sharing again from Instagram

---

## You're Done! 🎉

Your GramVault is now:
✅ Live on the internet
✅ Installed on your phone
✅ Syncing to a real database
✅ AI-categorizing your saves
✅ Receivable from Instagram's share sheet

---

## Troubleshooting

**App not loading?**
- Check Vercel dashboard for error logs
- Make sure all 3 environment variables are set correctly

**AI not categorizing?**
- Check your Anthropic API key is correct
- The app falls back to keyword matching if AI fails

**Share target not showing?**
- You must "Add to Home Screen" first
- Uninstall and reinstall the PWA

**Database errors?**
- Re-run the SQL from supabase_setup.sql
- Check your Supabase URL and key are correct
