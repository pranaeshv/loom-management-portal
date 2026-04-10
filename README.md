# Employee Portal Deployment

This repo contains:
- `backend`: FastAPI API server
- `frontend`: Expo (React Native) app with web export

## Prerequisites

- Docker Desktop (recommended for deployment-style local runs)
- Or local runtimes:
  - Python 3.12+
  - Node.js 20+
  - MongoDB

## 1) Configure environment

Create these files from examples:

- `backend/.env` from `backend/.env.example`
- `frontend/.env` from `frontend/.env.example`
- Optional root `.env` from `.env.example` for docker-compose overrides

Minimum required values:

- `MONGO_URL` (backend DB connection)
- `JWT_SECRET` (backend auth secret)
- `EXPO_PUBLIC_BACKEND_URL` (frontend API URL)

## 2) Deploy with Docker Compose (recommended)

From repo root:

```bash
docker compose up --build -d
```

Services:
- Frontend: `http://localhost:8080`
- Backend API: `http://localhost:8001`
- MongoDB: `mongodb://localhost:27017`

Stop services:

```bash
docker compose down
```

## 3) Manual build/run (without Docker)

Backend:

```bash
cd backend
pip install -r requirements.txt
python server.py
```

Frontend web build:

```bash
cd frontend
npm install
npm run build:web
```

The web static output is generated in `frontend/dist`.
