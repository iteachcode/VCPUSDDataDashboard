# Feeds — RSS reader web app for iPhone

## What's in the folder

| File | What it does |
|---|---|
| `index.html`, `styles.css`, `app.js` | The app |
| `fetch.php` | Fetches feeds and articles for the app (browsers can't fetch most of them directly) |
| `sw.js`, `manifest.webmanifest`, `icons/` | Let the app install to your Home Screen and open offline |
| `vendor/` | Mozilla Readability (pulls the article text out of a page) and DOMPurify (makes that text safe to show) |
| `.htaccess` | Optional settings for Apache hosts |

## 1. Check your server

You need **PHP 7.4 or newer with the curl extension**. Almost every shared host (cPanel, SiteGround, Bluehost, DreamHost, Hostinger, etc.) has this. Your site also needs **HTTPS**, which iPhone home-screen apps require.

To check, upload a file named `info.php` that contains `<?php phpinfo();`, open it in a browser, and search the page for "curl". Delete the file afterwards.

## 2. Upload

Upload the whole folder (including `.htaccess`, `vendor/` and `icons/`) to your site, for example to `https://yoursite.com/feeds/`. It works in a subfolder.

Test the helper by opening:
`https://yoursite.com/feeds/fetch.php?url=https://www.npr.org/rss/rss.php?id=1001`
You should see XML text. If you see PHP code instead, the server isn't running PHP.

## 3. Install on your iPhone

1. Open the address in **Safari**.
2. Tap **Share**, then **Add to Home Screen**.
3. Open it from the Home Screen icon. It runs full screen, like a normal app.

Your feeds are saved inside the home-screen app. They're kept separately from Safari's copy, so add your feeds from the home-screen app.

## Using it

- **Leaf**: the timeline of all your feeds. Pull down or tap ↻ to refresh. The app also refreshes by itself every 15 minutes while it's open.
- **Search**: searches the headlines and summaries of downloaded articles.
- **Books**: your Reading List. Swipe left on an article, or tap the bookmark while reading, to save it. Saved articles are stored so you can read them offline.
- **Lines**: your feeds. Tap **+** to add one. Swipe left on a feed to edit or delete it. The gear opens Settings.

**Adding feeds:** paste a website, a feed link, a YouTube channel, a Substack, an Apple Podcasts link, a subreddit, or a Bluesky or Mastodon profile. The app finds the feed for you.

**Bringing your feeds over:** if your current reader can export **OPML**, use Settings → *Import OPML*.

## About Safari's Reader mode

Apple doesn't let a website turn on Safari's Reader by code, so the app gives you both options:

- **Built-in reader (the default):** the app pulls out the article text using the same open-source technique as Firefox's Reader View. It shows the text with adjustable size and a sans or serif font. If a site blocks it, you'll see the feed's summary and a note.
- **Safari:** every article has an **Open in Safari** button (the compass icon). To make Safari use its own Reader for a site every time, open an article from that site in Safari, tap the page menu at the left of the address bar, choose **Website Settings**, and turn on **Use Reader Automatically**. You only do this once per site.

If you'd rather go straight to Safari every time, change it in Settings → *Open articles in → Safari*.

## Keeping it private (recommended)

Anyone who finds your `fetch.php` link could use your server to fetch pages. It already refuses requests from other websites and from private network addresses. To be safe, password-protect the folder: use your host's **Password Protect Directories** feature, or uncomment the lines at the bottom of `.htaccess`. Safari remembers the password.

## Updating the app later

After you change any file, open `sw.js`, raise the version number (`feeds-v1` → `feeds-v2`), and upload again. The phone picks up the new version the next time you open the app or the time after.

## Backups

Everything is stored on your iPhone only. iOS can clear the data of a home-screen app you haven't opened for many weeks. Use **Settings → Export OPML** now and then to keep a copy of your feed list.

## Troubleshooting

- **"Couldn't reach your server"**: check that `fetch.php` was uploaded next to `index.html`.
- **One feed says "Not updating"**: swipe left on it and choose Edit to see the error. Some sites block servers. Reddit often does.
- **SSL errors from fetch.php**: ask your host to update the CA certificates used by PHP curl.
