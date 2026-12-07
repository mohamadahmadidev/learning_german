# German Words

A small web app for learning German vocabulary level by level with flip cards,
example sentences, translations (English and Persian) and audio. Progress is
saved on the server, so a learner can continue on any device with a short code.

- Frontend: HTML, Tailwind CSS, vanilla JavaScript ES modules. No framework.
- Backend: Node.js, Express, SQLite (better-sqlite3). One process serves the
  static frontend and a small JSON API.
- A1 (682 words, 23 lessons) is active. A2 and B1 ship with the app but stay
  disabled until their Persian translations are done.

## Quick start

```bash
cp .env.example .env
npm install
npm run build        # copies the self-hosted fonts and builds Tailwind CSS
npm start            # http://localhost:3000
```

For development, `npm run dev` restarts the server on changes and
`npm run css:watch` rebuilds the CSS. `npm run check` verifies the lesson split
and the unlock rules.

## Layout

```
data/           levels.json plus the A1/A2/B1 vocabulary files and app.db
shared/         lesson splitter, imported by both the server and the browser
server/         Express app, SQLite access, JSON API
public/         index.html, js/, css/app.css (built), fonts/, i18n/
src/css/        Tailwind input file
scripts/        font copy and the lesson split check
```

## Configuration

`.env` (never committed; see `.env.example`):

| Variable      | Meaning                                                       |
| ------------- | ------------------------------------------------------------- |
| `PORT`        | Port the server listens on                                    |
| `HOST`        | Interface to bind; `127.0.0.1` behind a proxy                 |
| `DB_PATH`     | SQLite file, created on first run                             |
| `NODE_ENV`    | `production` on the server                                    |
| `TRUST_PROXY` | `1` behind a proxy, so rate limits see the real client IP      |
| `BASE_PATH`   | URL prefix when not served from the domain root, e.g. `deutsch` |

Every URL in the frontend is relative and resolves against a `<base href>` that
the server rewrites from `BASE_PATH`, so the same build runs at `/` or under a
prefix. The proxy must strip the prefix before forwarding (Caddy's
`handle_path`, Nginx's `proxy_pass` with a trailing slash).

Levels are configured in `data/levels.json`:

```json
{ "id": "a1", "name": "A1", "file": "a1_vocabulary.json", "enabled": true, "lessonSize": 30, "translations": ["en", "fa"] }
```

Lessons are `ceil(total / lessonSize)` and the words are spread evenly, so A1
becomes 23 lessons of 29 or 30 words. The split is a pure function of the file
order and `lessonSize`, so saved progress never shifts between lessons. Changing
`lessonSize` for a level that people are already learning would move words
between lessons, so avoid it.

## API

| Method        | Path                                     | Purpose                     |
| ------------- | ---------------------------------------- | --------------------------- |
| `POST`        | `/api/users`                             | Create a user, returns code |
| `GET`         | `/api/users/:id`                         | Profile, progress, lessons  |
| `PATCH`       | `/api/users/:id`                         | Language, level, settings   |
| `PUT/DELETE`  | `/api/users/:id/progress/:level/:wordId` | Mark / unmark learned       |
| `GET`         | `/api/levels`                            | Level config                |

Vocabulary files are served statically from `/data/*.json`. User creation is
rate limited, all input is validated and every query uses prepared statements.

Tables: `users(id, lang, level, created_at, settings_json)`,
`progress(user_id, level, word_id, learned_at)` and
`level_unlocks(user_id, level, max_lesson, updated_at)`. The last one records the
furthest lesson a user ever unlocked, so unticking a word can never take a
lesson away again; everything else about lock state is derived from `progress`.

## Deploying to a Linux VPS

The steps below assume Ubuntu or Debian, a domain pointing at the server and a
non-root user with sudo.

### 1. Node LTS

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs build-essential
node -v
```

`build-essential` is needed because better-sqlite3 compiles a native module.

### 2. Application

```bash
sudo mkdir -p /var/www/german-words
sudo chown "$USER":"$USER" /var/www/german-words
git clone <your-repo> /var/www/german-words
cd /var/www/german-words

npm ci
npm run build

cp .env.example .env
```

Edit `.env`:

```ini
PORT=3000
DB_PATH=/var/lib/german-words/app.db
NODE_ENV=production
TRUST_PROXY=1
```

Keep the database outside the repository so deployments never touch it:

```bash
sudo mkdir -p /var/lib/german-words
sudo chown "$USER":"$USER" /var/lib/german-words
```

### 3. Run it as a service

Either systemd (recommended, no extra dependency):

```ini
# /etc/systemd/system/german-words.service
[Unit]
Description=German Words
After=network.target

[Service]
Type=simple
User=www-data
WorkingDirectory=/var/www/german-words
EnvironmentFile=/var/www/german-words/.env
ExecStart=/usr/bin/node server/index.js
Restart=on-failure
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ReadWritePaths=/var/lib/german-words

[Install]
WantedBy=multi-user.target
```

```bash
sudo chown -R www-data:www-data /var/www/german-words /var/lib/german-words
sudo systemctl daemon-reload
sudo systemctl enable --now german-words
sudo systemctl status german-words
journalctl -u german-words -f
```

Or pm2:

```bash
sudo npm install -g pm2
pm2 start server/index.js --name german-words
pm2 save
pm2 startup          # run the command it prints
pm2 logs german-words
```

### 4. Nginx reverse proxy

```nginx
# /etc/nginx/sites-available/german-words
server {
    listen 80;
    listen [::]:80;
    server_name example.com www.example.com;

    client_max_body_size 1m;
    gzip on;
    gzip_types application/json application/javascript text/css image/svg+xml;
    gzip_min_length 1024;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # Vocabulary and fonts are stable content; let browsers keep them. CSS and
    # JS deliberately revalidate, so they are left to the app's own headers.
    location ~* ^/(data|fonts)/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        expires 7d;
        add_header Cache-Control "public";
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/german-words /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

### 4b. Caddy, under a sub-path

To serve the app at `https://example.com/deutsch/` from a Caddy site that also
hosts other things, add this inside the existing site block. `handle_path`
strips the prefix, which is what `BASE_PATH=deutsch` in `.env` expects:

```caddy
redir /deutsch /deutsch/ 308
handle_path /deutsch/* {
    request_body {
        max_size 64KB
    }
    # Vocabulary and fonts are stable content. CSS and JS are left alone so the
    # app's own no-cache headers survive; see "Caching" below.
    @static path_regexp ^/(data|fonts)/
    header @static Cache-Control "public, max-age=604800"
    reverse_proxy 127.0.0.1:3100
}
```

Caddy obtains and renews the certificate itself, so section 5 does not apply.

### 5. HTTPS with Let's Encrypt

```bash
sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d example.com -d www.example.com
sudo systemctl status certbot.timer     # renewal is automatic
sudo certbot renew --dry-run
```

### 6. Backups

SQLite must be copied with the `.backup` command, not `cp`, so a write in
flight cannot corrupt the copy:

```bash
sudo apt-get install -y sqlite3
sudo mkdir -p /var/backups/german-words
```

```bash
# /usr/local/bin/german-words-backup.sh
#!/usr/bin/env bash
set -euo pipefail
stamp=$(date +%F-%H%M)
sqlite3 /var/lib/german-words/app.db ".backup '/var/backups/german-words/app-$stamp.db'"
gzip -f "/var/backups/german-words/app-$stamp.db"
find /var/backups/german-words -name 'app-*.db.gz' -mtime +30 -delete
```

```bash
sudo chmod +x /usr/local/bin/german-words-backup.sh
sudo crontab -e
# 15 3 * * * /usr/local/bin/german-words-backup.sh
```

Copy the archives off the machine as well, for example with `rsync` or
`restic`. To restore, stop the service, put the file at `DB_PATH` and start
again.

### 7. Updating

```bash
cd /var/www/german-words
git pull
npm ci
npm run build
sudo systemctl restart german-words     # or: pm2 restart german-words
```

## Caching

The frontend ships as an unbundled ES module graph, so a browser can only run
it if every file in that graph came from the same deploy. One stale module makes
the import fail and the page renders empty, which is why JS and CSS are served
with `Cache-Control: no-cache`: the browser still stores them but revalidates,
so an unchanged file costs a 304 and a changed one is picked up immediately.

Fonts and vocabulary JSON are content rather than code, keep a long cache, and
are safe to serve stale. A reverse proxy must not widen the cache on JS or CSS,
which is why the proxy configs above match only `data` and `fonts`.

## Browser support and audio

Audio uses the browser's own speech synthesis (`speechSynthesis`) with a
`de-DE` voice, preferring a locally installed one. Chrome, Edge and Safari
(including iOS) ship German voices. If a device has none, the speaker buttons
are hidden and a one-line hint is shown once. There is nothing to configure and
no audio files to host.

## Accessibility

Keyboard: `Space` flips the card, `←` and `→` move between words (mirrored in
right-to-left mode), and every control is reachable by `Tab` with a visible
focus ring. Icon buttons carry `aria-label`s, progress bars expose their values,
and `prefers-reduced-motion` disables the flip and confetti animations.
