# Socialbook

A simple social feed with login and sign-up. Plain HTML, CSS and JavaScript. No build step, no dependencies.

## Run it
Open `login.html` in a browser (or use any static server, e.g. `npx serve`).
Demo account: **demo@socialbook.com** / **demo1234**

## On a phone
- The layout is mobile-first: a bottom bar (Home, Friends, Groups, Pages, Profile), full-screen chat and bottom-sheet menus. Styles are in `assets/css/mobile.css`.
- **Try it on your phone:** run Live Server, then open `http://YOUR-COMPUTER-IP:5500/login.html` on a phone connected to the same Wi-Fi.
- **Install it like an app:** when the site is on HTTPS (or localhost), choose "Add to Home screen" in Chrome (menu) or Safari (Share). The icon and color come from `manifest.webmanifest`.

## Offline and updates (service worker)
- `sw.js` saves the app's code and images on the device, so Socialbook opens without internet. In local demo mode everything works offline. With Supabase, saved pages open offline but posts, chat and uploads need a connection.
- Code files use "network first" (you always get your latest edits when online). Supabase data, uploads and videos are never saved.
- **When you release a new version, change `VERSION` at the top of `sw.js`.** People then see "A new version is ready. Reload".
- It only runs on HTTPS or localhost (Live Server works). While developing, open DevTools > Application > Service Workers and tick **Update on reload**, or click **Unregister** to turn it off.

## Two modes
- **Local demo (default):** `assets/js/config.js` is empty. Everything is saved in your own browser. Good for trying the design.
- **Supabase (shared, real accounts):** fill in `config.js`. Everyone sees the same posts, and photos and videos are stored online.

## Connect Supabase (about 10 minutes, free plan)
1. Create an account at supabase.com and click **New project**. Save the database password somewhere safe.
2. Open **SQL Editor > New query**, paste all of `supabase/schema.sql`, and click **Run**. This creates the tables, security rules and the `media` storage bucket.
3. Open **Project Settings > API**. Copy the **Project URL** and the **anon public** key into `assets/js/config.js`.
3b. **Profiles and comments:** in the SQL Editor, also run `supabase/upgrade_profile_comments.sql` (once). Without it the feed will show an error.
3c. **Friends, follows, notifications:** also run `supabase/upgrade_social.sql` (once).
3d. **Messages and reactions:** also run `supabase/upgrade_messages_reactions.sql` (once).
3e. **Chat files, stickers, delete:** also run `supabase/upgrade_chat_media.sql` (once).
3f. **Groups:** also run `supabase/upgrade_groups.sql` (once).
3g. **Pages, dashboard, privacy settings:** also run `supabase/upgrade_pages_settings.sql` (once).
3h. **Stories:** also run `supabase/upgrade_stories.sql` (once).
3i. **Post options (edit, privacy, archive, save...):** also run `supabase/upgrade_post_options.sql` (once).
4. For easy testing, open **Authentication > Providers > Email** and turn **Confirm email** off. If you leave it on, new users must click a link in their email before logging in.
5. Open the site with Live Server, create an account and post.

Never put the `service_role` key in this project. The `anon` key is designed to be public, because the security rules in `schema.sql` decide what each person can do.

## Structure
```
index.html          Feed page (requires login)
sw.js               Service worker (offline support)
manifest.webmanifest  Install-as-app settings
login.html          Log in / Create account
supabase/
  schema.sql       Database setup, run once in Supabase
  upgrade_post_options.sql       Adds post edit, privacy, archive, saved, muted
  upgrade_stories.sql            Adds stories and story views
  upgrade_pages_settings.sql     Adds pages, page posts and message privacy
  upgrade_groups.sql             Adds groups and group posts
  upgrade_chat_media.sql         Adds chat images, files, stickers, delete
  upgrade_messages_reactions.sql Adds messages and reaction types
  upgrade_social.sql             Adds friend requests, follows (run after the file below)
  upgrade_profile_comments.sql   Adds profiles (bio, photos) and comments; run after schema.sql
assets/
  css/
    variables.css   Colors, fonts, sizes (light + dark). Start here to restyle.
    base.css        Reset, buttons, avatars, icons
    layout.css      Top bar and 3-column grid
    pwa.js          Registers sw.js, offline notice, update button
    mobile.css      Phone and tablet layout (loaded last)
    components.css  Cards, stories, posts, menus, sidebars
    auth.css        Login page
  js/
    data.js         All content: posts, people, events, settings
    auth.js         Login logic (browser storage demo)
    theme.js        Light / dark mode
    icons.js        SVG icons
    postops.js      Post menu actions: edit, privacy, archive, save, mute
    stories.js      Stories: add, view full screen, who viewed
    pages.js        Pages: create, follow, post as page, dashboard
    account.js      Friends list and Settings and privacy
    groups.js       Groups: create, join, leave, delete
    chat.js         Direct messages (dropdown + chat window)
    social.js       Friend requests, follow, notifications
    config.js       Supabase URL and key (empty = local demo)
    api.js          Supabase posts, likes, uploads
    lightbox.js     Click-to-enlarge photo viewer
    mobile.css      Phone and tablet layout
    app.js          Feed page behavior
    login.js        Login page behavior
  images/           Optimized WebP images (avatars, feed, stories)
  videos/           Your video files (.mp4 / .webm) for posts
```

## Common edits
| I want to...                | Edit                                      |
|-----------------------------|-------------------------------------------|
| Change brand color or font  | `assets/css/variables.css`                |
| Add or change a post        | `POSTS` in `assets/js/data.js`            |
| Add a photo to a post       | Put `name.webp` in `assets/images/feed/`, then set `image: "name"` |
| Add a video to a post       | Put `clip.mp4` in `assets/videos/`, then set `video: "clip.mp4"` instead of `image` |
| Change posts per page       | `postsPerPage` in `assets/js/data.js`     |
| Add an icon                 | `ICONS` in `assets/js/icons.js`           |

## Before going live
Local demo mode is not secure (accounts live in the browser). Use Supabase mode for anything public.
Also check: Authentication > URL Configuration (add your site address) and turn email confirmation back on.
