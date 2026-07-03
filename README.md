# Virtual Glasses Try-On

AI-powered eyewear try-on studio that lets a customer combine a portrait with a glasses image and generate a photorealistic preview. The v2 app includes a curated model/eyewear gallery, custom uploads, zoomable results, downloadable output, and an AI style insight.

## Business Impact

Eyewear buyers often hesitate because frame fit is hard to imagine online. This project shows how an e-commerce or retail brand can offer a try-before-you-buy experience that improves confidence, increases conversion, and can reduce returns by helping shoppers preview frame shape, color, and style before purchase.

## Product Highlights

- Upload a person photo and eyewear image.
- Select demo models and frame assets from a backend-served catalog.
- Generate a photorealistic composite using Gemini image models.
- Preserve face, lighting, expression, and frame fidelity through a strict prompt.
- Get a short AI style suggestion after the result is generated.
- Zoom, pan, reset, and download the final try-on result.
- Handles retries, model fallback, image validation, and preprocessing.

## Architecture

```text
React studio
  -> FastAPI image API
  -> Pillow preprocessing
  -> Gemini image generation
  -> Generated try-on image
  -> Gemini text style suggestion
```

## Tech Stack

- Frontend: React, Framer Motion, react-dropzone, lucide-react
- Backend: FastAPI, httpx, Pillow, python-dotenv
- AI: Gemini image and text models
- Assets: local model and eyewear catalogs served through FastAPI

## Repository Structure

```text
backend/
  main.py              FastAPI API, Gemini calls, static asset serving
  assets/models/      Demo portrait catalog
  assets/eyewear/     Demo eyewear catalog
frontend/
  src/components/     Cover page, studio page, upload controls
result/               Example generated outputs
```

## Setup

Backend:

```bash
cd backend
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

Frontend:

```bash
cd frontend
npm install
npm start
```

## Environment

Create `backend/.env` from `backend/.env.example`:

```env
GEMINI_API_KEY=your-gemini-api-key
GEMINI_PRIMARY_MODEL=gemini-3.1-flash-image-preview
GEMINI_BACKUP_MODEL=gemini-3-pro-image-preview
GEMINI_TEXT_MODEL=gemini-2.0-flash
GEMINI_TIMEOUT_SECS=180
GEMINI_MAX_RETRIES=2
MAX_IMAGE_DIMENSION=1600
```

For a deployed frontend, set `REACT_APP_API_URL` to the FastAPI origin.

## API Surface

- `GET /health` checks backend and Gemini configuration.
- `GET /api/models` lists demo portrait images.
- `GET /api/eyewear` lists available frame images.
- `POST /api/tryon` creates the try-on composite.
- `POST /api/suggest` generates the style insight.

## Design Decisions

- Portraits are converted to JPEG while glasses can retain alpha as PNG, improving frame placement quality.
- Images are resized before model calls to control latency and cost.
- The prompt explicitly removes uncertain logos/text to avoid hallucinated branding.
- A primary and backup model path improves reliability during transient API failures.

## Security Notes

API keys live in environment variables and are excluded from git. Local virtual environments, build output, and generated caches are not published.
