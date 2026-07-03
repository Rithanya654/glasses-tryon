import React, { useCallback } from 'react';
import { useDropzone } from 'react-dropzone';
import { motion } from 'framer-motion';
import styles from './DropZone.module.css';

export default function DropZone({ label, onFile, imageState, onRemove }) {
  const onDrop = useCallback(async (accepted) => {
    if (!accepted.length) return;
    const file = accepted[0];
    const dataUrl = await readFile(file);
    const dims = await getImageDims(dataUrl);
    onFile({ file, dataUrl, ...dims });
  }, [onFile]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { 'image/*': ['.jpg', '.jpeg', '.png', '.webp'] },
    multiple: false,
  });

  const lowRes = imageState && Math.max(imageState.width, imageState.height) < 800;

  return (
    <div className={styles.wrap}>
      <div
        {...getRootProps()}
        className={`${styles.zone} ${isDragActive ? styles.dragOver : ''} ${imageState ? styles.hasImage : ''}`}
      >
        <input {...getInputProps()} />

        {imageState ? (
          <>
            <img src={imageState.dataUrl} alt="uploaded" className={styles.preview} />
            <button
              className={styles.remove}
              onClick={(e) => { e.stopPropagation(); onRemove(); }}
              title="Remove"
            >
              Remove
            </button>
          </>
        ) : (
          <div className={styles.empty}>
            <span className={styles.badge}>Upload</span>
            <span className={styles.label}>{label}</span>
            <span className={styles.hint}>JPG · PNG · WEBP</span>
          </div>
        )}
      </div>

      {imageState && (
        <p className={styles.meta}>{imageState.width} × {imageState.height}px</p>
      )}

      {lowRes && (
        <motion.div
          className={styles.alert}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <span>Low resolution. Quality may be reduced.</span>
        </motion.div>
      )}
    </div>
  );
}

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
