# SNEAKS — Step Into Style

Full-stack e-commerce application built with **React + Vite + Tailwind CSS** and **Django + Django REST Framework + PostgreSQL**.

## Tech Stack
- **Frontend:** React, Vite, Tailwind CSS
- **Backend:** Python 3, Django 5.2, Django REST Framework, Simple JWT (HttpOnly cookies)
- **Database:** PostgreSQL
- **Payments:** Razorpay, Cash on Delivery (COD), Sneaks Wallet (full & partial)
- **Hosting Target:** AWS EC2 (Linux) with Gunicorn + Nginx reverse proxy (same-origin)

## Repository Structure
```
SNEAKS/
├── backend/                # Django + DRF project (config/, apps/, manage.py)
├── frontend/               # React + Vite storefront & admin panel
├── deploy/                 # Gunicorn, systemd, and Nginx production configs
├── docs/                   # AWS EC2 deployment, backup & troubleshooting guides
└── .gitignore
```

## Local Development Setup

### 1. Backend
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate
# Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Edit .env with your local PostgreSQL, SMTP, Google OAuth, and Razorpay test keys
python manage.py migrate
python manage.py runserver
```

### 2. Frontend
```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

## Running Tests & Checks
```bash
# Backend (PostgreSQL required)
cd backend
python manage.py check
python manage.py makemigrations --check --dry-run
python manage.py test

# Frontend
cd frontend
npm run lint
npm run build
```

## Git Workflow
1. Never commit `.env`, `db.sqlite3`, `.venv/`, `node_modules/`, `frontend/dist/`, `backend/staticfiles/`, or `backend/media/`.
2. Create feature branches from `main` (`git checkout -b feat/<name>`), test locally against PostgreSQL, and open a PR for review before merging to `main`.

## Production Deployment
See [docs/DEPLOYMENT_AWS_EC2.md](docs/DEPLOYMENT_AWS_EC2.md) for the complete AWS EC2 + PostgreSQL + Gunicorn + Nginx + Certbot deployment guide.
