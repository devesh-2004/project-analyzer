# GitViva — AI Interviewer for Your GitHub Projects

Pure JavaScript MERN application (`/server` + `/client`) powered by MongoDB Atlas, custom Email/Password JWT authentication (`httpOnly` cookies), GitHub repository & commit diff ingestion, and Google Gemini (`@google/genai`).

## Structure
- `server/` — Express, Mongoose, native `ws`, JWT cookies, AES-256-GCM PAT vault, GitHub ingestion, Gemini analysis
- `client/` — React, Vite, Tailwind CSS, React Router, Zustand

See `server/.env.example` and `client/.env.example` for environment configuration.
# project-analyzer
