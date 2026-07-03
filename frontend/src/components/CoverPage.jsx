import React from 'react';
import { motion } from 'framer-motion';
import styles from './CoverPage.module.css';

const ease = [0.16, 1, 0.3, 1];

export default function CoverPage({ onEnter }) {
  return (
    <div className={styles.cover}>
      <div className={styles.grid} />
      <div className={styles.noise} />

      {/* Ambient orbs */}
      <div className={`${styles.orb} ${styles.orbA}`} />
      <div className={`${styles.orb} ${styles.orbB}`} />
      <div className={`${styles.orb} ${styles.orbC}`} />

      {/* Decorative ring */}
      <div className={styles.ring} />
      <div className={styles.ringInner} />

      {/* Floating glasses graphic */}
      <motion.div
        className={styles.glassesWrap}
        initial={{ opacity: 0, y: -12, scale: 0.94 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 1.2, ease }}
      >
        <div className={styles.temple} />
        <div className={styles.lensLeft}>
          <div className={styles.lensShine} />
          <div className={styles.lensReflect} />
        </div>
        <div className={styles.bridge} />
        <div className={styles.lensRight}>
          <div className={styles.lensShine} />
          <div className={styles.lensReflect} />
        </div>
        <div className={`${styles.temple} ${styles.templeRight}`} />
        <div className={styles.glassesGlow} />
      </motion.div>

      {/* Content */}
      <motion.div
        className={styles.content}
        initial={{ opacity: 0, y: 36 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.95, ease, delay: 0.15 }}
      >
        <motion.p
          className={styles.eyebrow}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease, delay: 0.3 }}
        >
          
        </motion.p>

        <h1 className={styles.title}>
          See Every Frame
          <br />
          <em>On Your Face.</em>
        </h1>

        <p className={styles.subtitle}>
        <br />
          Try on any pair of glasses in seconds — powered by AI.
        </p>

        <motion.button
          className={styles.btn}
          onClick={onEnter}
          whileHover={{ y: -3, boxShadow: '0 20px 40px rgba(0, 180, 160, 0.36), 0 0 0 1px rgba(0, 210, 190, 0.5)' }}
          whileTap={{ scale: 0.97 }}
        >
          <span className={styles.btnInner}>Open Studio</span>
          <span className={styles.btnArrow}>→</span>
        </motion.button>

        <motion.div
          className={styles.features}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.55, duration: 0.7 }}
        >
          {[
            { icon: '◈', label: 'Photorealistic', sub: 'Face-aligned frames' },
            { icon: '◉', label: 'Instant', sub: 'Results in seconds' },
            { icon: '◎', label: 'AI Insight', sub: 'Style suggestions' },
          ].map(({ icon, label, sub }) => (
            <div className={styles.featureItem} key={label}>
              <div className={styles.featureIcon}>{icon}</div>
              <div className={styles.featureLabel}>{label}</div>
              <div className={styles.featureSub}>{sub}</div>
            </div>
          ))}
        </motion.div>
      </motion.div>

      {/* Scanline */}
      <div className={styles.scanline} />
    </div>
  );
}