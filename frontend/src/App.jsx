import React, { useState } from 'react';
import CoverPage from './components/CoverPage';
import StudioPage from './components/StudioPage';

export default function App() {
  const [page, setPage] = useState('cover');
  return page === 'cover'
    ? <CoverPage onEnter={() => setPage('studio')} />
    : <StudioPage onBack={() => setPage('cover')} />;
}
