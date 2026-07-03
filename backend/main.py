import os
import asyncio
import base64
import io
import logging
import httpx
from pathlib import Path
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from dotenv import load_dotenv
from PIL import Image, ImageOps, UnidentifiedImageError

load_dotenv()

app = FastAPI(title="LensStudio API", version="2.0.0")
logger = logging.getLogger("uvicorn.error")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Static file serving ───────────────────────────────────────────────────────
# Resolve assets relative to this file so path is correct regardless of launch directory
BASE_DIR = Path(__file__).resolve().parent
ASSETS_DIR = BASE_DIR / "assets"
MODELS_DIR = ASSETS_DIR / "models"
EYEWEAR_DIR = ASSETS_DIR / "eyewear"

MODELS_DIR.mkdir(parents=True, exist_ok=True)
EYEWEAR_DIR.mkdir(parents=True, exist_ok=True)

app.mount("/assets", StaticFiles(directory=str(ASSETS_DIR)), name="assets")

# ── Config ────────────────────────────────────────────────────────────────────
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
GEMINI_PRIMARY_MODEL = os.getenv("GEMINI_PRIMARY_MODEL", "gemini-3.1-flash-image-preview")
GEMINI_BACKUP_MODEL = os.getenv("GEMINI_BACKUP_MODEL", "gemini-3-pro-image-preview")
GEMINI_TEXT_MODEL = os.getenv("GEMINI_TEXT_MODEL", "gemini-2.0-flash")
GEMINI_TIMEOUT_SECS = float(os.getenv("GEMINI_TIMEOUT_SECS", "180"))
GEMINI_MAX_RETRIES = int(os.getenv("GEMINI_MAX_RETRIES", "2"))
MAX_IMAGE_DIMENSION = int(os.getenv("MAX_IMAGE_DIMENSION", "1600"))
TRANSIENT_STATUS_CODES = {429, 500, 502, 503, 504}

ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}

SYSTEM_PROMPT = """You are an expert AI eyewear try-on assistant. Your task is to generate a photorealistic image of a person wearing the provided glasses.

CRITICAL INSTRUCTIONS:
1. Preserve the person's EXACT face — skin tone, facial features, hair, expression, and lighting
2. Place the glasses PRECISELY on the person's face — centered on the nose bridge, temples resting naturally on the ears
3. Adapt the glasses lighting to the person's real photo lighting exactly — match direction, intensity, warmth, exposure, reflections, highlights, and shadows to the face and scene
4. The glasses frame shape, color, material, and lens tint must match the reference glasses image as closely as possible while still blending naturally into the person's real lighting conditions
5. If any logo, brand mark, engraving, tiny label, or text on the glasses cannot be reproduced perfectly and legibly, REMOVE it completely instead of inventing, misspelling, warping, or hallucinating text
6. Never generate fake letters, fake brand names, distorted logos, or decorative text on the glasses or lenses
7. Output ONLY the final composite image — no background changes, no other modifications whatsoever
8. The result must look like a professional photograph taken in real life — indistinguishable from reality

Style: Photorealistic, editorial quality, natural lighting preserved, high fidelity."""

SUGGEST_SYSTEM_PROMPT = """You are a warm, professional eyewear style consultant with years of experience helping people find the perfect frames. 
Analyse the try-on result image and write a short, encouraging style note (2–3 sentences max).

Rules:
- Be warm, confident, and professional — never negative or critical
- Mention what specifically works (frame shape, colour contrast, face feature it complements)
- If you'd suggest an alternative, phrase it as an exciting option to explore, not a criticism
- Never use hollow filler words like "stunning" or "amazing"
- Output ONLY the suggestion paragraph — no preamble, no sign-off"""


# ── Helpers ───────────────────────────────────────────────────────────────────

def extract_error_message(resp: httpx.Response) -> str:
    try:
        payload = resp.json()
    except ValueError:
        return resp.text or "Gemini API error"
    return payload.get("error", {}).get("message", "Gemini API error")


def preprocess_image(image_bytes: bytes, content_type: str, *, keep_alpha: bool) -> tuple[bytes, str]:
    try:
        image = Image.open(io.BytesIO(image_bytes))
    except UnidentifiedImageError as exc:
        raise HTTPException(status_code=400, detail="Uploaded file is not a valid image.") from exc

    image = ImageOps.exif_transpose(image)
    image.thumbnail((MAX_IMAGE_DIMENSION, MAX_IMAGE_DIMENSION), Image.Resampling.LANCZOS)

    has_alpha = image.mode in ("RGBA", "LA") or (image.mode == "P" and "transparency" in image.info)
    output = io.BytesIO()

    if keep_alpha and has_alpha:
        image = image.convert("RGBA")
        image.save(output, format="PNG", optimize=True)
        return output.getvalue(), "image/png"

    image = image.convert("RGB")
    image.save(output, format="JPEG", quality=88, optimize=True)
    return output.getvalue(), "image/jpeg"


async def call_gemini(payload: dict, timeout_secs: float = None) -> httpx.Response:
    timeout_secs = timeout_secs or GEMINI_TIMEOUT_SECS
    timeout = httpx.Timeout(timeout_secs, connect=20.0)
    last_response = None
    models = [GEMINI_PRIMARY_MODEL]
    if GEMINI_BACKUP_MODEL and GEMINI_BACKUP_MODEL != GEMINI_PRIMARY_MODEL:
        models.append(GEMINI_BACKUP_MODEL)

    async with httpx.AsyncClient(timeout=timeout) as client:
        for model_index, model_name in enumerate(models):
            model_url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent"

            for attempt in range(GEMINI_MAX_RETRIES + 1):
                try:
                    resp = await client.post(
                        f"{model_url}?key={GEMINI_API_KEY}",
                        json=payload,
                        headers={"Content-Type": "application/json"},
                    )
                except httpx.TimeoutException as exc:
                    logger.warning("Gemini model %s timed out on attempt %s", model_name, attempt + 1)
                    if attempt >= GEMINI_MAX_RETRIES:
                        if model_index < len(models) - 1:
                            break
                        raise HTTPException(status_code=504, detail="The Gemini request timed out. Please try again.") from exc
                    await asyncio.sleep(1.5 * (attempt + 1))
                    continue
                except httpx.HTTPError as exc:
                    logger.warning("Gemini model %s was unreachable: %s", model_name, exc)
                    if model_index < len(models) - 1:
                        break
                    raise HTTPException(status_code=502, detail="Could not reach Gemini. Please try again.") from exc

                if resp.status_code == 200:
                    return resp

                last_response = resp
                error_message = extract_error_message(resp).lower()
                logger.warning("Gemini model %s returned %s: %s", model_name, resp.status_code, error_message)
                should_retry = (
                    resp.status_code in TRANSIENT_STATUS_CODES
                    or "deadline expired" in error_message
                    or "try again" in error_message
                )

                if not should_retry:
                    return resp
                if attempt >= GEMINI_MAX_RETRIES:
                    if model_index < len(models) - 1:
                        break
                    return resp
                await asyncio.sleep(1.5 * (attempt + 1))

    return last_response


async def call_gemini_text(payload: dict) -> httpx.Response:
    """Call Gemini with the text model for suggestions."""
    timeout = httpx.Timeout(60.0, connect=20.0)
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_TEXT_MODEL}:generateContent"
    async with httpx.AsyncClient(timeout=timeout) as client:
        try:
            resp = await client.post(
                f"{url}?key={GEMINI_API_KEY}",
                json=payload,
                headers={"Content-Type": "application/json"},
            )
            return resp
        except httpx.HTTPError as exc:
            logger.warning("Gemini text model unreachable: %s", exc)
            raise HTTPException(status_code=502, detail="Could not reach Gemini for suggestion.") from exc


# ── Routes ────────────────────────────────────────────────────────────────────

@app.get("/")
def health():
    return {"status": "ok", "service": "LensStudio API v2"}


@app.get("/health")
def health_check():
    if not GEMINI_API_KEY:
        return JSONResponse(status_code=500, content={"status": "error", "message": "GEMINI_API_KEY not set in .env"})
    return {"status": "ok", "gemini": "configured"}


@app.get("/api/debug")
def debug_paths():
    """Debug endpoint — shows resolved folder paths and what files are found."""
    return {
        "base_dir": str(BASE_DIR),
        "assets_dir": str(ASSETS_DIR),
        "models_dir": str(MODELS_DIR),
        "eyewear_dir": str(EYEWEAR_DIR),
        "models_exists": MODELS_DIR.exists(),
        "eyewear_exists": EYEWEAR_DIR.exists(),
        "models_files": [f.name for f in MODELS_DIR.iterdir() if f.is_file()] if MODELS_DIR.exists() else [],
        "eyewear_files": [f.name for f in EYEWEAR_DIR.iterdir() if f.is_file()] if EYEWEAR_DIR.exists() else [],
    }


@app.get("/api/models")
def list_models():
    """Return list of model image filenames from assets/models/."""
    try:
        files = [
            f.name for f in sorted(MODELS_DIR.iterdir())
            if f.is_file() and f.suffix.lower() in ALLOWED_EXTENSIONS
        ]
    except Exception as e:
        logger.error("Failed to list models dir %s: %s", MODELS_DIR, e)
        return {"images": [], "error": str(e), "path": str(MODELS_DIR)}
    return {"images": [f"/assets/models/{name}" for name in files]}


@app.get("/api/eyewear")
def list_eyewear():
    """Return list of eyewear image filenames from assets/eyewear/."""
    try:
        files = [
            f.name for f in sorted(EYEWEAR_DIR.iterdir())
            if f.is_file() and f.suffix.lower() in ALLOWED_EXTENSIONS
        ]
    except Exception as e:
        logger.error("Failed to list eyewear dir %s: %s", EYEWEAR_DIR, e)
        return {"images": [], "error": str(e), "path": str(EYEWEAR_DIR)}
    return {"images": [f"/assets/eyewear/{name}" for name in files]}


@app.post("/api/tryon")
async def tryon(
    person: UploadFile = File(..., description="Portrait photo of the person"),
    glasses: UploadFile = File(..., description="Image of the glasses to try on"),
):
    if not GEMINI_API_KEY:
        raise HTTPException(status_code=500, detail="GEMINI_API_KEY not configured. Check your .env file.")

    allowed = {"image/jpeg", "image/jpg", "image/png", "image/webp"}
    if person.content_type not in allowed:
        raise HTTPException(status_code=400, detail=f"Person image must be JPG/PNG/WEBP, got: {person.content_type}")
    if glasses.content_type not in allowed:
        raise HTTPException(status_code=400, detail=f"Glasses image must be JPG/PNG/WEBP, got: {glasses.content_type}")

    person_bytes = await person.read()
    glasses_bytes = await glasses.read()

    person_bytes, person_mime = preprocess_image(person_bytes, person.content_type, keep_alpha=False)
    glasses_bytes, glasses_mime = preprocess_image(glasses_bytes, glasses.content_type, keep_alpha=True)

    person_b64 = base64.b64encode(person_bytes).decode("utf-8")
    glasses_b64 = base64.b64encode(glasses_bytes).decode("utf-8")

    payload = {
        "contents": [
            {
                "role": "user",
                "parts": [
                    {"text": SYSTEM_PROMPT},
                    {"text": "Person photo:"},
                    {"inline_data": {"mime_type": person_mime, "data": person_b64}},
                    {"text": "Glasses to place on this person:"},
                    {"inline_data": {"mime_type": glasses_mime, "data": glasses_b64}},
                    {
                        "text": (
                            "Generate a photorealistic image of this person wearing these exact glasses. "
                            "Preserve all facial features precisely. Match the glasses lighting and reflections to the person's real photo lighting exactly. "
                            "If any logo or text on the glasses cannot be rendered perfectly, remove it completely. "
                            "Output only the final image with glasses on."
                        )
                    },
                ],
            }
        ],
        "generationConfig": {
            "responseModalities": ["IMAGE"],
            "temperature": 0.4,
        },
    }

    resp = await call_gemini(payload)

    if resp.status_code != 200:
        detail = extract_error_message(resp)
        status_code = resp.status_code
        if "deadline expired" in detail.lower():
            status_code = 504
            detail = "Gemini took too long. Please try again with smaller images."
        elif resp.status_code == 503:
            detail = "Gemini is temporarily unavailable. Please try again."
        raise HTTPException(status_code=status_code, detail=detail)

    data = resp.json()
    parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
    img_part = next((p for p in parts if "inlineData" in p), None)

    if not img_part:
        text_part = next((p["text"] for p in parts if "text" in p), "No image generated")
        raise HTTPException(status_code=502, detail=f"Gemini returned no image. Response: {text_part}")

    return {
        "success": True,
        "image": {
            "data": img_part["inlineData"]["data"],
            "mime_type": img_part["inlineData"]["mimeType"],
        },
    }


@app.post("/api/suggest")
async def suggest(
    result_image: UploadFile = File(..., description="The generated try-on result image"),
):
    """Generate a short AI style suggestion for the try-on result."""
    if not GEMINI_API_KEY:
        raise HTTPException(status_code=500, detail="GEMINI_API_KEY not configured.")

    result_bytes = await result_image.read()
    result_bytes, result_mime = preprocess_image(result_bytes, result_image.content_type, keep_alpha=False)
    result_b64 = base64.b64encode(result_bytes).decode("utf-8")

    payload = {
        "contents": [
            {
                "role": "user",
                "parts": [
                    {"text": SUGGEST_SYSTEM_PROMPT},
                    {"text": "Here is the try-on result image. Please provide your style suggestion:"},
                    {"inline_data": {"mime_type": result_mime, "data": result_b64}},
                ],
            }
        ],
        "generationConfig": {
            "responseModalities": ["TEXT"],
            "temperature": 0.7,
            "maxOutputTokens": 150,
        },
    }

    # Use text model URL directly
    timeout = httpx.Timeout(60.0, connect=20.0)
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_TEXT_MODEL}:generateContent"
    async with httpx.AsyncClient(timeout=timeout) as client:
        try:
            resp = await client.post(
                f"{url}?key={GEMINI_API_KEY}",
                json=payload,
                headers={"Content-Type": "application/json"},
            )
        except httpx.HTTPError as exc:
            logger.warning("Gemini text model unreachable: %s", exc)
            raise HTTPException(status_code=502, detail="Could not reach Gemini for suggestion.") from exc

    if resp.status_code != 200:
        logger.warning("Suggest endpoint got %s: %s", resp.status_code, resp.text)
        raise HTTPException(status_code=resp.status_code, detail="Could not generate style suggestion.")

    data = resp.json()
    parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
    text = next((p["text"] for p in parts if "text" in p), None)

    if not text:
        raise HTTPException(status_code=502, detail="No suggestion returned.")

    return {"suggestion": text.strip()}