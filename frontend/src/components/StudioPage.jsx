import React, { useEffect, useRef, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import DropZone from './DropZone';
import styles from './StudioPage.module.css';

const STEPS = ['Select', 'Generate', 'Result'];
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const ease = [0.16, 1, 0.3, 1];
const sectionTransition = { duration: 0.65, ease };

// ── Gallery Pane ─────────────────────────────────────────────────────────────
function GalleryPane({ title, badge, images, selected, onSelect, loading, error }) {
  return (
    <div className={styles.galleryPane}>
      <div className={styles.galleryHeader}>
        <span className={styles.galleryBadge}>{badge}</span>
        <span className={styles.galleryTitle}>{title}</span>
        {loading && <span className={styles.galleryLoading}>Loading…</span>}
      </div>
      {error ? (
        <div className={styles.galleryError}>{error}</div>
      ) : (
        <div className={styles.galleryScroll}>
          {images.length === 0 && !loading && (
            <div className={styles.galleryEmpty}>
              No images found in folder
            </div>
          )}
          {images.map((src) => (
            <button
              key={src}
              className={`${styles.galleryCard} ${selected === src ? styles.galleryCardActive : ''}`}
              onClick={() => onSelect(selected === src ? null : src)}
              title={src.split('/').pop()}
            >
              <img src={src} alt="" className={styles.galleryImg} draggable="false" />
              {selected === src && (
                <motion.div
                  className={styles.galleryCheck}
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ type: 'spring', stiffness: 400, damping: 20 }}
                >
                  ✓
                </motion.div>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Suggestion Card ───────────────────────────────────────────────────────────
function SuggestionCard({ suggestion, loading }) {
  if (!loading && !suggestion) return null;
  return (
    <motion.div
      className={styles.suggestionCard}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease }}
    >
      <div className={styles.suggestionHeader}>
        <span className={styles.suggestionIcon}>✦</span>
        <span className={styles.suggestionLabel}>Style Insight</span>
      </div>
      {loading ? (
        <div className={styles.suggestionLoading}>
          <span className={styles.spinnerSm} />
          Analysing your look…
        </div>
      ) : (
        <p className={styles.suggestionText}>{suggestion}</p>
      )}
    </motion.div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function StudioPage({ onBack }) {
  const [person, setPerson] = useState(null);
  const [glasses, setGlasses] = useState(null);
  const [result, setResult] = useState(null);
  const [status, setStatus] = useState('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const [toast, setToast] = useState(null);
  const [zoom, setZoom] = useState({ scale: 1, x: 0, y: 0 });
  const [suggestion, setSuggestion] = useState(null);
  const [suggestionLoading, setSuggestionLoading] = useState(false);

  const [modelImages, setModelImages] = useState([]);
  const [eyewearImages, setEyewearImages] = useState([]);
  const [modelsLoading, setModelsLoading] = useState(true);
  const [eyewearLoading, setEyewearLoading] = useState(true);
  const [modelsError, setModelsError] = useState(null);
  const [eyewearError, setEyewearError] = useState(null);

  const [selectedModel, setSelectedModel] = useState(null);
  const [selectedEyewear, setSelectedEyewear] = useState(null);

  const viewerRef = useRef(null);
  const pointersRef = useRef(new Map());
  const dragRef = useRef(null);
  const pinchRef = useRef(null);

  const step = person && glasses ? (status === 'success' ? 2 : 1) : 0;

  // Backend base — in dev the React proxy forwards /api/* but NOT /assets/*,
  // so we explicitly point image src at the FastAPI origin (port 8000).
  const API_BASE = process.env.REACT_APP_API_URL || 'http://localhost:8000';

  // Fetch gallery data
  useEffect(() => {
    fetch(`${API_BASE}/api/models`)
      .then(r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then(d => {
        if (d.error) throw new Error(`${d.error} (path: ${d.path})`);
        const imgs = (d.images || []).map(p => `${API_BASE}${p}`);
        setModelImages(imgs);
        setModelsLoading(false);
      })
      .catch(e => { setModelsError(`Models: ${e.message}`); setModelsLoading(false); });

    fetch(`${API_BASE}/api/eyewear`)
      .then(r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then(d => {
        if (d.error) throw new Error(`${d.error} (path: ${d.path})`);
        const imgs = (d.images || []).map(p => `${API_BASE}${p}`);
        setEyewearImages(imgs);
        setEyewearLoading(false);
      })
      .catch(e => { setEyewearError(`Eyewear: ${e.message}`); setEyewearLoading(false); });
  }, [API_BASE]);

  // Handle gallery model selection → fetch + set person state
  async function handleSelectModel(src) {
    setSelectedModel(src);
    if (!src) { setPerson(null); return; }
    try {
      const res = await fetch(src);
      const blob = await res.blob();
      const file = new File([blob], src.split('/').pop(), { type: blob.type });
      const dataUrl = await readFile(file);
      const dims = await getImageDims(dataUrl);
      setPerson({ file, dataUrl, ...dims });
      setResult(null); setStatus('idle'); setSuggestion(null);
    } catch {
      showToast('Could not load model image', 'error');
    }
  }

  // Handle gallery eyewear selection → fetch + set glasses state
  async function handleSelectEyewear(src) {
    setSelectedEyewear(src);
    if (!src) { setGlasses(null); return; }
    try {
      const res = await fetch(src);
      const blob = await res.blob();
      const file = new File([blob], src.split('/').pop(), { type: blob.type });
      const dataUrl = await readFile(file);
      const dims = await getImageDims(dataUrl);
      setGlasses({ file, dataUrl, ...dims });
      setResult(null); setStatus('idle'); setSuggestion(null);
    } catch {
      showToast('Could not load eyewear image', 'error');
    }
  }

  useEffect(() => {
    setZoom({ scale: 1, x: 0, y: 0 });
    pointersRef.current.clear();
    dragRef.current = null;
    pinchRef.current = null;
  }, [result]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    function handleNativeWheel(event) {
      if (!result) return;
      event.preventDefault();
      const delta = event.deltaY < 0 ? 0.24 : -0.24;
      updateZoom(zoom.scale + delta);
    }
    function stopBrowserZoom(event) { if (!result) return; event.preventDefault(); }
    viewer.addEventListener('wheel', handleNativeWheel, { passive: false });
    viewer.addEventListener('gesturestart', stopBrowserZoom);
    viewer.addEventListener('gesturechange', stopBrowserZoom);
    return () => {
      viewer.removeEventListener('wheel', handleNativeWheel);
      viewer.removeEventListener('gesturestart', stopBrowserZoom);
      viewer.removeEventListener('gesturechange', stopBrowserZoom);
    };
  }, [result, zoom.scale, zoom.x, zoom.y]);

  function showToast(msg, type = 'info') {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  }

  async function fetchSuggestion(resultDataUrl, mimeType) {
    setSuggestionLoading(true);
    setSuggestion(null);
    try {
      // Convert dataUrl back to blob for upload
      const res = await fetch(resultDataUrl);
      const blob = await res.blob();
      const file = new File([blob], 'result.jpg', { type: mimeType || 'image/jpeg' });
      const form = new FormData();
      form.append('result_image', file);
      const r = await fetch(`${API_BASE}/api/suggest`, { method: 'POST', body: form });
      const data = await r.json();
      if (!r.ok) throw new Error(data.detail || 'Suggestion failed');
      setSuggestion(data.suggestion);
    } catch (err) {
      setSuggestion(null);
      console.warn('Suggestion failed:', err.message);
    } finally {
      setSuggestionLoading(false);
    }
  }

  async function generate() {
    if (!person || !glasses) return;
    setStatus('loading');
    setResult(null);
    setErrorMsg('');
    setSuggestion(null);
    setSuggestionLoading(false);

    const form = new FormData();
    form.append('person', person.file);
    form.append('glasses', glasses.file);

    try {
      const res = await fetch(`${API_BASE}/api/tryon`, { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Generation failed');
      const { image } = data;
      const dataUrl = `data:${image.mime_type};base64,${image.data}`;
      setResult({ dataUrl, mimeType: image.mime_type });
      setStatus('success');
      showToast('Try-on generated!', 'success');
      // Kick off suggestion immediately after
      fetchSuggestion(dataUrl, image.mime_type);
    } catch (err) {
      setStatus('error');
      setErrorMsg(err.message);
      showToast(err.message, 'error');
    }
  }

  function download() {
    if (!result) return;
    const a = document.createElement('a');
    a.href = result.dataUrl;
    a.download = 'tryon-result.png';
    a.click();
  }

  function reset() {
    setPerson(null); setGlasses(null); setResult(null);
    setStatus('idle'); setErrorMsg('');
    setSelectedModel(null); setSelectedEyewear(null);
    setSuggestion(null); setSuggestionLoading(false);
    showToast('Reset complete');
  }

  function clampZoomState(nextScale, nextX, nextY) {
    const rect = viewerRef.current?.getBoundingClientRect();
    if (!rect) return { scale: nextScale, x: nextX, y: nextY };
    const maxX = ((rect.width * nextScale) - rect.width) / 2;
    const maxY = ((rect.height * nextScale) - rect.height) / 2;
    return {
      scale: nextScale,
      x: Math.max(-maxX, Math.min(maxX, nextX)),
      y: Math.max(-maxY, Math.min(maxY, nextY)),
    };
  }

  function updateZoom(nextScale, nextX = zoom.x, nextY = zoom.y) {
    const clampedScale = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextScale));
    const nextState = clampedScale <= 1 ? { scale: 1, x: 0, y: 0 } : clampZoomState(clampedScale, nextX, nextY);
    setZoom(nextState);
    return nextState;
  }

  function handlePointerDown(event) {
    if (!result) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointersRef.current.size === 1 && zoom.scale > 1) {
      dragRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, originX: zoom.x, originY: zoom.y };
    }
    if (pointersRef.current.size === 2) {
      const [first, second] = [...pointersRef.current.values()];
      pinchRef.current = { startDistance: Math.hypot(second.x - first.x, second.y - first.y), startScale: zoom.scale, originX: zoom.x, originY: zoom.y, startMidX: (first.x + second.x) / 2, startMidY: (first.y + second.y) / 2 };
      dragRef.current = null;
    }
  }

  function handlePointerMove(event) {
    if (!result || !pointersRef.current.has(event.pointerId)) return;
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointersRef.current.size === 2 && pinchRef.current) {
      const [first, second] = [...pointersRef.current.values()];
      const distance = Math.hypot(second.x - first.x, second.y - first.y);
      const midX = (first.x + second.x) / 2;
      const midY = (first.y + second.y) / 2;
      const ratio = pinchRef.current.startDistance ? distance / pinchRef.current.startDistance : 1;
      updateZoom(pinchRef.current.startScale * ratio, pinchRef.current.originX + (midX - pinchRef.current.startMidX), pinchRef.current.originY + (midY - pinchRef.current.startMidY));
      return;
    }
    if (dragRef.current?.pointerId === event.pointerId && zoom.scale > 1) {
      updateZoom(zoom.scale, dragRef.current.originX + (event.clientX - dragRef.current.startX), dragRef.current.originY + (event.clientY - dragRef.current.startY));
    }
  }

  function handlePointerEnd(event) {
    pointersRef.current.delete(event.pointerId);
    if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
    if (pointersRef.current.size < 2) pinchRef.current = null;
    if (pointersRef.current.size === 1 && zoom.scale > 1) {
      const [pointerId, pointer] = [...pointersRef.current.entries()][0];
      dragRef.current = { pointerId, startX: pointer.x, startY: pointer.y, originX: zoom.x, originY: zoom.y };
    }
  }

  return (
    <div className={styles.page}>
      {/* Background layers */}
      <div className={styles.bgNoise} />
      <div className={styles.bgGrid} />
      <div className={`${styles.orb} ${styles.orbA}`} />
      <div className={`${styles.orb} ${styles.orbB}`} />
      <div className={`${styles.orb} ${styles.orbC}`} />
      <div className={styles.scanline} />

      {/* Nav */}
      <nav className={styles.nav}>
        <div className={styles.navLogo}>Lens<span>Studio</span></div>
        <button className={styles.navBack} onClick={onBack}>← Back</button>
      </nav>

      <div className={styles.body}>
        {/* Header */}
        <motion.div className={styles.header} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={sectionTransition}>
          <h1 className={styles.title}>Virtual Try‑On</h1>
          <p className={styles.subtitle}>Pick a model and frame from the gallery, or upload your own — then let AI do its thing.</p>
        </motion.div>

        {/* Step tracker */}
        <motion.div className={styles.steps} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ ...sectionTransition, delay: 0.06 }}>
          <div className={styles.stepsTrack} />
          {STEPS.map((label, i) => (
            <div className={styles.stepItem} key={label}>
              <div className={`${styles.stepDot} ${i === step ? styles.stepActive : ''} ${i < step ? styles.stepDone : ''}`}>{i + 1}</div>
              <span className={styles.stepLabel}>{label}</span>
            </div>
          ))}
        </motion.div>

        {/* ── Gallery: Models ── */}
        <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ ...sectionTransition, delay: 0.1 }}>
          <GalleryPane
            title="Choose a Model"
            badge="Models"
            images={modelImages}
            selected={selectedModel}
            onSelect={handleSelectModel}
            loading={modelsLoading}
            error={modelsError}
          />
        </motion.div>

        {/* ── Gallery: Eyewear ── */}
        <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ ...sectionTransition, delay: 0.16 }}>
          <GalleryPane
            title="Choose Eyewear"
            badge="Frames"
            images={eyewearImages}
            selected={selectedEyewear}
            onSelect={handleSelectEyewear}
            loading={eyewearLoading}
            error={eyewearError}
          />
        </motion.div>

        {/* ── Upload Cards ── */}
        <motion.div className={styles.uploadGrid} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ ...sectionTransition, delay: 0.22 }}>
          <div className={styles.uploadCard}>
            <div className={styles.cardLabel}><span className={styles.cardDot} />Person Photo</div>
            <DropZone
              label={'Drop portrait here\nor click to browse'}
              imageState={person}
              onFile={(f) => { setPerson(f); setSelectedModel(null); setResult(null); setStatus('idle'); setSuggestion(null); }}
              onRemove={() => { setPerson(null); setSelectedModel(null); setStatus('idle'); setResult(null); setSuggestion(null); }}
            />
          </div>
          <div className={styles.uploadCard}>
            <div className={styles.cardLabel}><span className={styles.cardDot} />Glasses Image</div>
            <DropZone
              label={'Drop glasses here\nor click to browse'}
              imageState={glasses}
              onFile={(f) => { setGlasses(f); setSelectedEyewear(null); setResult(null); setStatus('idle'); setSuggestion(null); }}
              onRemove={() => { setGlasses(null); setSelectedEyewear(null); setStatus('idle'); setResult(null); setSuggestion(null); }}
            />
          </div>
        </motion.div>

        {/* ── Actions ── */}
        <motion.div className={styles.actions} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ ...sectionTransition, delay: 0.28 }}>
          <button className={styles.btnGenerate} disabled={!person || !glasses || status === 'loading'} onClick={generate}>
            {status === 'loading' ? (<><span className={styles.spinner} />Generating…</>) : (result ? 'Generate Again' : 'Generate Try-On')}
          </button>
          <button className={styles.btnReset} onClick={reset}>Reset</button>
        </motion.div>

        {/* ── Result ── */}
        <motion.div className={styles.resultSection} initial={{ opacity: 0, y: 28 }} animate={{ opacity: 1, y: 0 }} transition={{ ...sectionTransition, delay: 0.34 }}>
          <div className={styles.resultHeader}>
            <span className={styles.resultTitle}>Generated Result</span>
            <span className={`${styles.resultBadge} ${styles['badge_' + status] || ''}`}>
              {status === 'idle' && 'Awaiting'}
              {status === 'loading' && <><span className={styles.spinnerSm} />Generating…</>}
              {status === 'success' && '✓ Ready'}
              {status === 'error' && '✗ Error'}
            </span>
          </div>

          <div className={styles.resultBody}>
            <AnimatePresence mode="wait">
              {status === 'success' && result ? (
                <motion.div key="result" className={styles.resultImageWrap} initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.4 }}>
                  <div className={styles.viewerToolbar}>
                    <span className={styles.viewerHint}>Scroll or pinch to zoom · Drag to pan</span>
                    <div className={styles.viewerControls}>
                      <button className={styles.viewerBtn} onClick={() => updateZoom(zoom.scale - 0.4)}>−</button>
                      <button className={styles.viewerBtn} onClick={() => updateZoom(zoom.scale + 0.4)}>+</button>
                      <button className={styles.viewerBtn} onClick={() => updateZoom(1, 0, 0)}>Reset</button>
                    </div>
                  </div>
                  <div
                    ref={viewerRef}
                    className={`${styles.resultViewer} ${zoom.scale > 1 ? styles.viewerZoomed : ''}`}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerEnd}
                    onPointerCancel={handlePointerEnd}
                    onPointerLeave={handlePointerEnd}
                  >
                    <img
                      src={result.dataUrl}
                      alt="Try-on result"
                      className={styles.resultImage}
                      style={{ transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})` }}
                      draggable="false"
                    />
                  </div>
                  <button className={styles.downloadBtn} onClick={download}>↓ Download Image</button>
                  {/* AI Style Suggestion */}
                  <SuggestionCard suggestion={suggestion} loading={suggestionLoading} />
                </motion.div>
              ) : status === 'error' ? (
                <motion.div key="error" className={styles.placeholder} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                  <em>Generation failed</em>
                  <span>{errorMsg}</span>
                </motion.div>
              ) : status === 'loading' ? (
                <motion.div key="loading" className={styles.placeholder} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                  <em>AI is working…</em>
                  <span>Usually takes 5 – 15 seconds.</span>
                </motion.div>
              ) : (
                <motion.div key="idle" className={styles.placeholder} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                  <em>Your try-on appears here</em>
                  <span>Pick or upload both images, then hit Generate</span>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      </div>

      {/* Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            className={`${styles.toast} ${toast.type === 'error' ? styles.toastError : toast.type === 'success' ? styles.toastSuccess : ''}`}
            initial={{ opacity: 0, y: 16, x: '-50%' }}
            animate={{ opacity: 1, y: 0, x: '-50%' }}
            exit={{ opacity: 0, y: 16, x: '-50%' }}
          >
            {toast.msg}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Utils ─────────────────────────────────────────────────────────────────────
function readFile(file) {
  return new Promise((res) => {
    const r = new FileReader();
    r.onload = (e) => res(e.target.result);
    r.readAsDataURL(file);
  });
}
function getImageDims(dataUrl) {
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => res({ width: img.width, height: img.height });
    img.src = dataUrl;
  });
}