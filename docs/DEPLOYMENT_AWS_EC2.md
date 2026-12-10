# Sneaks — AWS EC2 Production Deployment Guide

This guide covers deploying Sneaks on an **AWS EC2 Linux** instance using **PostgreSQL**, **Gunicorn**, **systemd**, **Nginx** (same-origin reverse proxy), and **Certbot** (HTTPS).

---

## 1. Prerequisites & Sizing
- **Recommended EC2 Instance:** Ubuntu 24.04 LTS (or 22.04 LTS), `t3.small` or `t3.medium` (2+ vCPU, 2–4 GB RAM) with 20+ GB gp3 EBS volume.
- **Security Group (Firewall):**
  - Inbound `22` (SSH) restricted to your admin IP (`My IP`).
  - Inbound `80` (HTTP) from `0.0.0.0/0` (for Let's Encrypt & HTTP->HTTPS redirect).
  - Inbound `443` (HTTPS) from `0.0.0.0/0`.
  - Do **not** expose PostgreSQL (`5432`) or Gunicorn (`8000`) publicly.
- **SSH Key Protection:** `chmod 400 sneaks-key.pem` and connect via `ssh -i sneaks-key.pem ubuntu@<EC2_PUBLIC_IP>`.

## 2. Server Packages Installation
```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y python3-venv python3-dev libpq-dev postgresql postgresql-contrib nginx redis-server certbot python3-certbot-nginx git
```

## 3. PostgreSQL Setup
```bash
sudo -u postgres psql
```
```sql
CREATE DATABASE sneaks_db;
CREATE USER sneaks_user WITH PASSWORD 'STRONG_DB_PASSWORD';
ALTER ROLE sneaks_user SET client_encoding TO 'utf8';
ALTER ROLE sneaks_user SET default_transaction_isolation TO 'read committed';
ALTER ROLE sneaks_user SET timezone TO 'UTC';
GRANT ALL PRIVILEGES ON DATABASE sneaks_db TO sneaks_user;
\q
```

## 4. Application Setup (`/var/www/sneaks`)
```bash
sudo mkdir -p /var/www/sneaks /etc/sneaks
sudo chown -R $USER:$USER /var/www/sneaks
cd /var/www/sneaks
# Clone your repository here
```

### Backend Virtualenv, Dependencies, Migrations & Static Files
```bash
cd /var/www/sneaks/backend
python3 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt
pip install gunicorn
```

Create `/etc/sneaks/backend.env` (readable only by root and `www-data`, `chmod 640`):
- `DEBUG=False`
- `SECRET_KEY=<strong-random-key>`
- `ALLOWED_HOSTS=your-domain.com,www.your-domain.com`
- `CSRF_TRUSTED_ORIGINS=https://your-domain.com,https://www.your-domain.com`
- `FRONTEND_URL=https://your-domain.com`
- `DB_NAME=sneaks_db`, `DB_USER=sneaks_user`, `DB_PASSWORD=...`, `DB_HOST=127.0.0.1`, `DB_PORT=5432`
- `CACHE_URL=redis://127.0.0.1:6379/1` (recommended for shared multi-worker rate limiting)
- `CSRF_COOKIE_SECURE=True`, `SESSION_COOKIE_SECURE=True`, `SECURE_SSL_REDIRECT=True`
- `ENABLE_PROXY_SSL_HEADER=True`, `TRUST_PROXY_IP_HEADERS=True`
- `SECURE_HSTS_SECONDS=31536000` (set only after HTTPS is verified)
- `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_OAUTH_REDIRECT_URI=https://your-domain.com`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`

Run migrations and collect static files:
```bash
set -a; source /etc/sneaks/backend.env; set +a
python manage.py check --deploy
python manage.py migrate
python manage.py collectstatic --noinput
```

### Frontend Production Build
```bash
cd /var/www/sneaks/frontend
cp .env.example .env
# Ensure VITE_API_BASE_URL=/api/ for same-origin Nginx
npm ci
npm run build
```

Ensure `www-data` owns `backend/media` and `backend/staticfiles`:
```bash
sudo chown -R www-data:www-data /var/www/sneaks/backend/media /var/www/sneaks/backend/staticfiles
```

## 5. Gunicorn systemd Service
```bash
sudo cp /var/www/sneaks/deploy/sneaks.service /etc/systemd/system/sneaks.service
sudo systemctl daemon-reload
sudo systemctl enable sneaks
sudo systemctl start sneaks
sudo systemctl status sneaks
```

## 6. Nginx & HTTPS (Certbot)
1. Copy `deploy/nginx-sneaks.conf` to `/etc/nginx/sites-available/sneaks` and update `server_name` with your domain.
2. Enable and reload Nginx:
```bash
sudo ln -s /etc/nginx/sites-available/sneaks /etc/nginx/sites-enabled/sneaks
sudo nginx -t
sudo systemctl reload nginx
```
3. Point your domain's DNS `A` record to the EC2 public IP.
4. Issue SSL certificate via Certbot:
```bash
sudo certbot --nginx -d your-domain.com -d www.your-domain.com
```

## 7. Scheduled Abandoned Razorpay Order Expiry
Add a cron job (`sudo crontab -u www-data -e`) running every minute:
```cron
* * * * * cd /var/www/sneaks/backend && /var/www/sneaks/backend/.venv/bin/python manage.py cancel_expired_razorpay_orders >> /var/log/sneaks-expiry.log 2>&1
```

## 8. Backup & Restore
- **Backup PostgreSQL:**
  ```bash
  pg_dump -U sneaks_user -h 127.0.0.1 -F c sneaks_db > /var/backups/sneaks_$(date +%F).dump
  ```
- **Restore PostgreSQL:**
  ```bash
  pg_restore -U sneaks_user -h 127.0.0.1 -d sneaks_db --clean --if-exists /var/backups/sneaks_YYYY-MM-DD.dump
  ```

## 9. Logs, Restart & Troubleshooting
- **Gunicorn logs:** `sudo journalctl -u sneaks -n 100 --no-pager`
- **Nginx logs:** `sudo tail -n 100 /var/log/nginx/error.log`
- **Restart backend after deploy:** `sudo systemctl restart sneaks`
- **502 Bad Gateway:** Verify `sudo systemctl status sneaks` and that Gunicorn is listening on `127.0.0.1:8000`.
- **403 CSRF error:** Verify `CSRF_TRUSTED_ORIGINS` includes `https://your-domain.com` and Nginx passes `X-Forwarded-Proto $scheme`.
