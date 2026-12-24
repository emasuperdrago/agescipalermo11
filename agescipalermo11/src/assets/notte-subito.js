// Accende la notte prima che parta il sito (vedi index.html e services/tema.ts).
try {
  var t = localStorage.getItem('temaSito') || 'auto';
  if (t === 'scuro' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches))
    document.documentElement.classList.add('notte');
} catch (e) { /* senza memoria: resta chiaro, poi decide il sito */ }
