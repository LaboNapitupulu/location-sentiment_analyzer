# GeoSentiment Analyzer: Real-Time Google Maps Review Analytics

[Bahasa Indonesia](README.md) | English

A full-stack, real-time analytics dashboard engineered to extract, process, and analyze Google Maps reviews using state-of-the-art NLP models.

![Python](https://img.shields.io/badge/Python-3.11-blue?style=flat-square&logo=python)
![FastAPI](https://img.shields.io/badge/FastAPI-0.170-009688?style=flat-square&logo=fastapi)
![React](https://img.shields.io/badge/React-Vite-61DAFB?style=flat-square&logo=react)
![Playwright](https://img.shields.io/badge/Playwright-Scraping-2EAD33?style=flat-square&logo=playwright)
![Transformers](https://img.shields.io/badge/HuggingFace-Transformers-FFD21E?style=flat-square&logo=huggingface)

![Sample analysis showing the conclusion, sentiment split and keywords](docs/demo.png)

---

## Project Overview

GeoSentiment Analyzer provides an interactive, live look at public sentiment for any location on Google Maps. Users can search for a place or paste an official Maps link. A custom headless browser scraper extracts up to 100 reviews in real time, routes Indonesian and non-Indonesian text to appropriate sentiment models, and translates featured Indonesian reviews to English locally.

To look around without a backend, open the [live site](https://location-sentiment-analyzer.vercel.app) and switch to English with the **EN** button and choose **See a sample analysis**. It shows invented reviews that were scored by the real models.

---

## Core Features

- **Real-Time Scraping:** A Playwright scraper reads reviews from the rendered page and falls back to the page structure when Google changes its markup.
- **Multilingual NLP Routing:** Uses IndoBERT for Indonesian reviews and lazily loads an XLM-R model for English or other languages.
- **On-the-fly Translation:** Employs a local translation model (`Helsinki-NLP/opus-mt-id-en`) to translate featured Indonesian reviews into English without relying on paid APIs.
- **Place Search:** Autocomplete is powered by Google Places when configured, with a Photon/OpenStreetMap fallback.
- **Praise and Complaints as Phrases:** Reports "pelayanan lambat" (slow service) instead of the bare word "pelayanan" (service).
- **Highlighted Reviews:** Praise is marked green and complaints orange in the review text, so the reasons behind the conclusion are visible.
- **Two Languages:** The interface is in Indonesian and can be switched to English.
- **Anomaly Detection & Keyword Extraction:** Detects high-confidence rating/text conflicts and preserves negation phrases such as `tidak ramah` in keywords.
- **Live Event Streaming (SSE):** The backend streams extraction and analysis progress to the frontend in real-time via Server-Sent Events.

---

## Technical Stack

- **Backend:** Python 3.11, FastAPI, SSE-Starlette
- **Scraping Engine:** Playwright (Chromium)
- **Machine Learning:** PyTorch, Transformers (IndoBERT)
- **Frontend:** React, Vite, Tailwind CSS

---

## Getting Started

### Prerequisites

- Windows 10/11
- Node.js 20 or newer
- Python 3.11
- Internet connection (required on first run to download Chromium and NLP models)

### Installation & Setup

**1. Clone the repository:**

```bash
git clone https://github.com/LaboNapitupulu/location-sentiment_analyzer.git
cd location-sentiment_analyzer
```

**2. Setup Backend Dependencies (using `uv`):**

```powershell
$env:UV_CACHE_DIR = "$PWD\.uv-cache"
$env:UV_PYTHON_INSTALL_DIR = "$PWD\.uv-python"
uv python install 3.11.9
uv venv backend\.venv --python 3.11.9
uv pip install --python backend\.venv\Scripts\python.exe -r backend\requirements.txt
backend\.venv\Scripts\python.exe -m playwright install chromium
```

**3. Configure Environment Variables:**

```powershell
Copy-Item .env.example .env
```

**4. Download the Models (about 3.3 GB, once):**

```powershell
cd backend
.\.venv\Scripts\python.exe download_models.py
cd ..
```

Skipping this step works too, but the first analysis then waits for the downloads and blocks other visitors.

**5. Start the API Server:**

```powershell
cd backend
.\.venv\Scripts\python.exe main.py
```

**6. Start the Frontend:**

Open a new terminal window:

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` and search for a place or paste an official Google Maps URL.

The Vite development server proxies `/api` and `/health` to the local backend. For a separate deployed backend, set `VITE_API_BASE_URL` in the frontend build environment. When it is empty, the frontend uses the same origin; there is no hard-coded tunnel URL.

### Verification

```powershell
cd backend
.\.venv\Scripts\python.exe -m unittest discover -s tests -v

cd ..\frontend
npm ci
npm run lint
npm test
npm run build
```

To rebuild the sample analysis after changing the models or the pipeline:

```powershell
cd backend
.\.venv\Scripts\python.exe -m scripts.build_demo
```

`scripts/check_api.py` and `scripts/check_scraper.py` run a live check against Google Maps the same way.

GitHub Actions runs the same backend and frontend checks on pull requests and pushes to `main`.

---

## Troubleshooting: Google Maps "Limited View"

Without a signed-in Google session, Google Maps shows a limited view with only about five reviews per place. The app still analyzes them and displays a warning, but the sample is too small to represent the place. To read more reviews, create a local authenticated browser profile, preferably with a separate Google account:

```powershell
cd backend
.\.venv\Scripts\python.exe google_maps_session.py
```

Log in manually in the Chromium window, ensure reviews are visible, and press Enter in the terminal. The profile is saved in `.browser-profile`. Update your `.env` to include: `PLAYWRIGHT_USER_DATA_DIR=.browser-profile`.

---

## Deployment Architecture (Portfolio Setup)

To keep hosting costs at zero while running heavy Machine Learning models and a headless Chromium browser, this project utilizes a hybrid deployment approach:

1. **Frontend (Cloud):**
   - Deployed on **Vercel** (`location-sentiment-analyzer.vercel.app`).
   - Automatically builds and serves the React + Vite static assets globally.

2. **Backend (Local Machine + Ngrok):**
   - The FastAPI backend, PyTorch models, and Playwright scraper run locally on the developer's machine to leverage local RAM and CPU.
   - The local backend can be exposed with **Ngrok** (e.g., `ngrok http 8001`). Set the resulting URL as `VITE_API_BASE_URL` in Vercel and add the frontend origin to `CORS_ORIGINS`.

This architecture keeps the heavy backend local, but tunnel URLs are temporary and the in-memory queue/rate limiter assume a single backend process. A durable multi-instance deployment should use a shared job queue and distributed rate limiter.

---

## Limitations

- **Accuracy is not measured.** The models have not been evaluated on a labelled set of Google Maps reviews. To measure them, export a few analyses as CSV and run `python -m scripts.evaluate prepare <files>` from `backend`, fill in the label column, then run `python -m scripts.evaluate score`. Neutral, sarcastic and mixed reviews are the most likely to be wrong.
- **Averages cover only the reviews that were read.** They can differ from the rating shown on Google Maps.
- **Translations can be wrong,** especially for slang, and only featured reviews are translated.
- **Scraping depends on Google's page markup** and can break when it changes.

## Responsible Use

This is a learning and portfolio project. Google's terms of service restrict automated access to Google Maps; check them before you use the scraper, keep request volumes low, and prefer the official Places API for production use. A signed-in session that is used for scraping may be restricted by Google.

---

## Privacy Notice

The `.gitignore` strictly blocks virtual environments, `.env` credential files, and `.browser-profile` session data. No passwords or authentication tokens are ever read by the application or pushed to version control.

## License

The source code is released under the [MIT License](LICENSE). The models are downloaded separately and keep their own terms; two of the three do not state a license in their model card metadata, so check them before commercial use. Place data comes from © OpenStreetMap contributors (ODbL) or Google Places.
