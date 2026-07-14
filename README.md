# SmartFocus AI

SmartFocus AI is a personal productivity planner that combines task management, habit tracking, and AI-powered scheduling. It helps users organize their day around their energy patterns, priorities, and goals.

## What the app does

- Lets users register, log in, and manage a personal profile
- Supports creating, completing, and deleting tasks with priorities and due dates
- Tracks habits and daily streaks
- Provides a daily schedule view for planned work blocks
- Uses Gemini AI to prioritize tasks and suggest an optimized daily plan

## Tech stack

- Backend: Flask (Python)
- Database: SQLite by default, with model layers prepared for MySQL-style expansion
- Frontend: Flask templates + JavaScript
- Local dev proxy: Node.js + Express

## Project structure

- app.py: Flask application and API routes
- models/: database models for users, tasks, habits, profiles, and AI tips
- templates/ and static/: UI and frontend assets
- server.ts: local development proxy that runs the Flask app

## Prerequisites

- Python 3.10+
- Node.js 18+

## Setup locally

1. Create and activate a Python virtual environment (recommended)
2. Install Python dependencies:
   ```bash
   pip install -r requirements.txt
   ```
3. Install Node dependencies:
   ```bash
   npm install
   ```
4. Create a .env.local file in the project root and add your API key:
   ```env
   GEMINI_API_KEY=your_google_gemini_api_key
   FLASK_SECRET_KEY=change-this-secret
   ```
5. Start the app:
   ```bash
   npm run dev
   ```

The app will be available at http://localhost:3000.

## Available scripts

- npm run dev: starts the local development server
- npm run build: builds the Node proxy bundle
- npm run start: runs the built production bundle
- npm run lint: runs TypeScript checks

## Notes

- The Flask backend runs on port 5000 internally.
- The Node proxy exposes the app on port 3000 for local development.
- If the Gemini API key is missing, the AI planning features will not work until it is configured.
